import {
    BadRequestException,
    ConflictException,
    Injectable,
    Logger,
    NotFoundException,
    OnModuleInit,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { AnyBulkWriteOperation, Connection, FilterQuery, Model, Types, UpdateQuery } from 'mongoose';
import { runOnce } from 'src/common/migrations/run-once';
import {
    Patient,
    PatientDocument,
    PatientStatus,
    PatientStatusChange,
} from './patient.schema';
import { ARMENIAN_PHONE_E164, errorBody, escapeRegex, normalizeArmenianPhone } from 'src/common/utils';
import { CreatePatientDto, DuplicatePatientQueryDto, QueryPatientDto, UpdatePatientDto } from './dto';
import { ClinicRefsService, UpcomingAppointmentsService } from 'src/common/clinic-refs';
import { clinicMonth, toClinicDateString, toMajor, Currency } from 'src/common/utils';
import { Role } from 'src/common/decorators';
import { OPEN_STATUSES as OPEN_INVOICE_STATUSES } from 'src/modules/billing/invoice.schema';
import { AppointmentStatus } from 'src/modules/appointments/appointment.schema';
import { BirthdayWindow } from './dto/query-patient.dto';

export interface PaginatedPatients {
    data: Record<string, unknown>[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}

import { patientSearchClauses } from './patient-search';

/** F21: who sees balances in the patient list (billing.controller BILLING_VIEWERS). */
const BILLING_VIEWERS = [Role.SUPER_ADMIN, Role.CLINIC_ADMIN, Role.RECEPTIONIST, Role.DENTIST];
const UPCOMING = [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED, AppointmentStatus.ARRIVED];
const RECALL_MONTHS = 6;
const EXPORT_LIMIT = 5000;

@Injectable()
export class PatientsService implements OnModuleInit {
    private readonly logger = new Logger(PatientsService.name);

    constructor(
        @InjectModel(Patient.name)
        private readonly patientModel: Model<PatientDocument>,
        @InjectConnection() private readonly connection: Connection,
        private readonly clinicRefs: ClinicRefsService,
        private readonly upcoming: UpcomingAppointmentsService,
    ) {}

    /** One-off data fixes; each runs once per database (see `runOnce`). */
    async onModuleInit(): Promise<void> {
        await runOnce(this.connection, '2026-09-patient-status-backfill', this.logger, () => this.backfillStatus());
        await runOnce(this.connection, '2026-10-patient-phone-normalize', this.logger, () => this.normalizeStoredPhones());
        await runOnce(this.connection, '2026-10-patient-email-not-unique', this.logger, () => this.dropUniqueEmailIndex());
        // The schema kept declaring the index, so autoIndex built it again on
        // any database the first run found without it (every fresh install).
        await runOnce(this.connection, '2026-10-patient-email-not-unique-again', this.logger, () => this.dropUniqueEmailIndex());
    }

    /**
     * Families register several patients (children) under one parent's email,
     * so the per-clinic unique index on email is dropped; the create form warns
     * about matches instead. A schema change alone never drops an index.
     */
    private async dropUniqueEmailIndex(): Promise<number> {
        const indexes = await this.patientModel.collection.indexes();
        if (!indexes.some((i) => i.name === 'clinicId_1_email_1_unique')) return 0;
        await this.patientModel.collection.dropIndex('clinicId_1_email_1_unique');
        this.logger.log('Dropped unique index on patient email');
        return 1;
    }

    /** `status` for patients created before the field existed. */
    private async backfillStatus(): Promise<number> {
        const [activated, deactivated] = await Promise.all([
            this.patientModel.updateMany(
                { status: { $exists: false }, isActive: { $ne: false } },
                { $set: { status: PatientStatus.ACTIVE } },
            ),
            this.patientModel.updateMany(
                { status: { $exists: false }, isActive: false },
                { $set: { status: PatientStatus.INACTIVE } },
            ),
        ]);
        const migrated = activated.modifiedCount + deactivated.modifiedCount;
        if (migrated) this.logger.log(`Backfilled status for ${migrated} patient(s)`);
        return migrated;
    }

    /**
     * Phones (patient and emergency contact) entered before validation existed
     * are in whatever format was typed. Rewrite those that map cleanly onto
     * +374XXXXXXXX; list the rest by id only — phone numbers are personal data
     * and do not belong in logs.
     */
    private async normalizeStoredPhones(): Promise<number> {
        const notCanonical = { $exists: true, $nin: [null, ''], $not: ARMENIAN_PHONE_E164 };
        const patients = await this.patientModel
            .find({ $or: [{ phone: notCanonical }, { 'emergencyContact.phone': notCanonical }] }, { phone: 1, emergencyContact: 1 })
            .lean();

        const updates: AnyBulkWriteOperation<PatientDocument>[] = [];
        const unparseable: string[] = [];

        for (const patient of patients) {
            const set: Record<string, string> = {};
            for (const [path, value] of [
                ['phone', patient.phone],
                ['emergencyContact.phone', patient.emergencyContact?.phone],
            ] as const) {
                if (!value || ARMENIAN_PHONE_E164.test(value)) continue;
                const normalized = normalizeArmenianPhone(value);
                if (typeof normalized === 'string' && ARMENIAN_PHONE_E164.test(normalized)) set[path] = normalized;
                else unparseable.push(`${patient._id} (${path})`);
            }
            if (Object.keys(set).length) {
                updates.push({ updateOne: { filter: { _id: patient._id }, update: { $set: set } } });
            }
        }

        if (updates.length) {
            await this.patientModel.bulkWrite(updates, { ordered: false });
            this.logger.log(`Normalized phone numbers on ${updates.length} patient(s) to +374XXXXXXXX`);
        }
        if (unparseable.length) {
            this.logger.warn(
                `${unparseable.length} phone number(s) need fixing by hand: ${unparseable.slice(0, 20).join(', ')}${unparseable.length > 20 ? ', …' : ''}`,
            );
        }
        return updates.length;
    }

    async create(
        clinicId: Types.ObjectId,
        dto: CreatePatientDto,
        userId?: Types.ObjectId,
    ): Promise<PatientDocument> {
        if (dto.dateOfBirth) this.assertValidDateOfBirth(dto.dateOfBirth);
        if (dto.dentistId) await this.clinicRefs.assertDentist(clinicId, dto.dentistId);

        // On create, `null` just means "not provided" — don't persist empty values.
        const source = dto as unknown as Record<string, unknown>;
        const fields: Record<string, unknown> = {};
        Object.keys(source).forEach((key) => {
            const value = source[key];
            if (value !== null && value !== undefined) {
                fields[key] = value;
            }
        });

        const patient = new this.patientModel({
            ...fields,
            clinicId,
            status: PatientStatus.ACTIVE,
            isActive: true,
            statusHistory: [{ to: PatientStatus.ACTIVE, changedBy: userId, changedAt: new Date() }],
        });
        return patient.save();
    }

    async findAll(clinicId: Types.ObjectId, query: QueryPatientDto, role?: Role): Promise<PaginatedPatients> {
        const page = query.page && query.page > 0 ? query.page : 1;
        const limit = query.limit && query.limit > 0 ? query.limit : 20;
        const skip = (page - 1) * limit;
        const money = !role || BILLING_VIEWERS.includes(role);
        // The token's clinicId is a string; raw collection queries below need the ObjectId.
        clinicId = new Types.ObjectId(String(clinicId));

        const filter = await this.listFilter(clinicId, query, money);
        const [docs, total] = await Promise.all([
            this.patientModel
                .find(filter)
                .select('-statusHistory')
                .populate('dentistId', 'firstName lastName')
                .sort(this.listSort(query))
                .skip(skip)
                .limit(limit)
                .exec(),
            this.patientModel.countDocuments(filter).exec(),
        ]);

        return {
            data: await this.withSummary(clinicId, docs, money),
            total,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(total / limit)),
        };
    }

    /** F21: the card's header — the next visit (with its dentist) and, for those who see money, the balance. */
    async summary(clinicId: Types.ObjectId, patientId: Types.ObjectId, role?: Role) {
        clinicId = new Types.ObjectId(String(clinicId));
        await this.clinicRefs.assertPatient(clinicId, patientId);
        const money = !role || BILLING_VIEWERS.includes(role);
        const { currency } = await this.clinicRefs.localeOf(clinicId);
        const [next, balances] = await Promise.all([
            this.connection
                .collection('appointments')
                .find({ clinicId, patientId, status: { $in: UPCOMING }, startTime: { $gte: new Date() } })
                .sort({ startTime: 1 })
                .limit(1)
                .project({ startTime: 1, dentistId: 1, status: 1 })
                .toArray(),
            money ? this.balances(clinicId, currency, [patientId]) : Promise.resolve(new Map<string, number>()),
        ]);
        const dentist = next[0]?.dentistId
            ? await this.connection.collection('users').findOne({ _id: next[0].dentistId }, { projection: { firstName: 1, lastName: 1 } })
            : null;
        return {
            nextVisit: next[0] ? { appointmentId: next[0]._id, startTime: next[0].startTime, status: next[0].status, dentist } : null,
            ...(money ? { balance: toMajor(balances.get(String(patientId)) ?? 0, currency), currency } : {}),
        };
    }

    /** F21: the whole filtered list for an export (admins; the request is in the audit log). */
    async exportList(clinicId: Types.ObjectId, query: QueryPatientDto) {
        clinicId = new Types.ObjectId(String(clinicId));
        const filter = await this.listFilter(clinicId, query, true);
        const docs = await this.patientModel
            .find(filter)
            .select('-statusHistory -photo')
            .populate('dentistId', 'firstName lastName')
            .sort(this.listSort(query))
            .limit(EXPORT_LIMIT)
            .exec();
        const total = await this.patientModel.countDocuments(filter);
        return { data: await this.withSummary(clinicId, docs, true), total, truncated: total > EXPORT_LIMIT };
    }

    private listSort(query: QueryPatientDto): Record<string, 1 | -1> {
        const sortField = query.sortBy || 'lastName';
        const sortDirection = query.sortOrder === 'desc' ? -1 : 1;
        // `_id` last: without a unique tie-breaker, rows with equal values (e.g. no
        // last visit yet) could appear on two pages or on none.
        return sortField === 'lastName'
            ? { lastName: sortDirection, firstName: sortDirection, _id: 1 }
            : { [sortField]: sortDirection, _id: 1 };
    }

    /** Search, status, gender, and the F21 filters: treating dentist, debt, recall, birthday. */
    private async listFilter(clinicId: Types.ObjectId, query: QueryPatientDto, money: boolean) {
        const filter: FilterQuery<PatientDocument> = { clinicId };
        const and: FilterQuery<PatientDocument>[] = [];

        if (query.search?.trim()) and.push(...patientSearchClauses(query.search));
        if (query.gender) filter.gender = query.gender;
        if (query.status) {
            filter.status = query.status;
        } else if (query.isActive !== undefined) {
            filter.isActive = query.isActive;
        }
        if (query.dentistId) filter.dentistId = new Types.ObjectId(query.dentistId);

        if (query.debt && money) {
            const { currency } = await this.clinicRefs.localeOf(clinicId);
            const owing = [...(await this.balances(clinicId, currency)).entries()].filter(([, net]) => net > 0).map(([id]) => new Types.ObjectId(id));
            and.push({ _id: { $in: owing } });
        }
        if (query.recall) {
            const cutoff = new Date();
            cutoff.setMonth(cutoff.getMonth() - RECALL_MONTHS);
            const booked = await this.connection.collection('appointments').distinct('patientId', {
                clinicId,
                status: { $in: UPCOMING },
                startTime: { $gte: new Date() },
            });
            and.push({ lastVisit: { $lt: cutoff } }, { _id: { $nin: booked } });
        }
        if (query.birthday) {
            const days = this.birthdayDays(query.birthday, await this.clinicRefs.timezoneOf(clinicId));
            // Dates of birth are stored as UTC midnight of the day.
            and.push({ $expr: { $in: [{ $dateToString: { format: query.birthday === 'month' ? '%m' : '%m-%d', date: '$dateOfBirth', timezone: 'UTC' } }, days] } });
        }
        if (and.length) filter.$and = and;
        return filter;
    }

    /** `MM-DD` for today and the next six days, or `MM` for this month, on the clinic's calendar. */
    private birthdayDays(window: BirthdayWindow, timezone: string): string[] {
        const today = toClinicDateString(new Date(), timezone);
        if (window === 'month') return [today.slice(5, 7)];
        const count = window === 'week' ? 7 : 1;
        const base = Date.parse(`${today}T12:00:00Z`);
        return Array.from({ length: count }, (_, i) => new Date(base + i * 86_400_000).toISOString().slice(5, 10));
    }

    /** Net balance per patient in the clinic currency (minor units): open invoices less money on account. */
    private async balances(clinicId: Types.ObjectId, currency: Currency, patientIds?: Types.ObjectId[]) {
        const scope = patientIds ? { patientId: { $in: patientIds } } : {};
        const [owed, credit] = await Promise.all([
            this.connection
                .collection('invoices')
                .aggregate<{ _id: Types.ObjectId; owed: number }>([
                    { $match: { clinicId, currency, status: { $in: OPEN_INVOICE_STATUSES }, ...scope } },
                    { $group: { _id: '$patientId', owed: { $sum: { $subtract: ['$totalAmount', '$paidAmount'] } } } },
                ])
                .toArray(),
            this.connection
                .collection('payments')
                .aggregate<{ _id: Types.ObjectId; credit: number }>([
                    { $match: { clinicId, currency, invoiceId: null, voidedAt: null, ...scope } },
                    { $group: { _id: '$patientId', credit: { $sum: '$amount' } } },
                ])
                .toArray(),
        ]);
        const net = new Map<string, number>();
        for (const o of owed) net.set(String(o._id), o.owed);
        for (const c of credit) net.set(String(c._id), (net.get(String(c._id)) ?? 0) - c.credit);
        return net;
    }

    /** F21: each row gets its next visit and, for those who see money, its balance (major units). */
    private async withSummary(clinicId: Types.ObjectId, docs: PatientDocument[], money: boolean) {
        const ids = docs.map((d) => d._id as Types.ObjectId);
        if (!ids.length) return [];
        const { currency } = await this.clinicRefs.localeOf(clinicId);
        const [next, balances] = await Promise.all([
            this.connection
                .collection('appointments')
                .aggregate<{ _id: Types.ObjectId; appointmentId: Types.ObjectId; startTime: Date }>([
                    { $match: { clinicId, patientId: { $in: ids }, status: { $in: UPCOMING }, startTime: { $gte: new Date() } } },
                    { $sort: { startTime: 1 } },
                    { $group: { _id: '$patientId', appointmentId: { $first: '$_id' }, startTime: { $first: '$startTime' } } },
                ])
                .toArray(),
            money ? this.balances(clinicId, currency, ids) : Promise.resolve(new Map<string, number>()),
        ]);
        const nextOf = new Map(next.map((n) => [String(n._id), { appointmentId: n.appointmentId, startTime: n.startTime }]));
        return docs.map((d) => ({
            ...d.toObject(),
            nextVisit: nextOf.get(String(d._id)) ?? null,
            ...(money ? { balance: toMajor(balances.get(String(d._id)) ?? 0, currency), currency } : {}),
        }));
    }

    async findById(clinicId: Types.ObjectId, patientId: Types.ObjectId): Promise<PatientDocument> {
        const patient = await this.patientModel
            .findOne({ _id: patientId, clinicId })
            .populate('statusHistory.changedBy', 'firstName lastName')
            .populate('dentistId', 'firstName lastName')
            .exec();

        if (!patient) {
            throw new NotFoundException(
                errorBody('patientNotFound', `Patient with ID "${patientId}" not found`),
            );
        }

        return patient;
    }

    async update(
        clinicId: Types.ObjectId,
        patientId: Types.ObjectId,
        dto: UpdatePatientDto,
        userId?: Types.ObjectId,
    ): Promise<PatientDocument> {
        if (dto.dateOfBirth) {
            this.assertValidDateOfBirth(dto.dateOfBirth);
        }
        if (dto.dentistId) await this.clinicRefs.assertDentist(clinicId, dto.dentistId);

        const set: Record<string, unknown> = {};
        const unset: Record<string, ''> = {};

        // An explicit `null` means "clear this field"; a key that is absent (or
        // `undefined`) means "leave it untouched". This applies to every
        // optional field, so clearing patronymic, the emergency contact or the
        // insurance block in the UI actually removes it.
        const source = dto as unknown as Record<string, unknown>;
        Object.keys(source).forEach((key) => {
            const value = source[key];
            if (value === null) {
                unset[key] = '';
            } else if (value !== undefined) {
                set[key] = value;
            }
        });

        const updateQuery: UpdateQuery<PatientDocument> = {};
        if (Object.keys(set).length) updateQuery.$set = set;
        if (Object.keys(unset).length) updateQuery.$unset = unset;

        if (!Object.keys(updateQuery).length) {
            return this.findById(clinicId, patientId);
        }

        const patient = await this.patientModel
            .findOneAndUpdate({ _id: patientId, clinicId }, updateQuery, { new: true, runValidators: true })
            .populate('statusHistory.changedBy', 'firstName lastName')
            .exec();

        if (!patient) {
            throw new NotFoundException(
                errorBody('patientNotFound', `Patient with ID "${patientId}" not found`),
            );
        }

        return patient;
    }

    /**
     * Move a patient between lifecycle statuses (active / inactive / archived /
     * deceased). `isActive` is kept in sync for the reports that still read it.
     *
     * The update is conditional on the status we read, so two people changing
     * it at once cannot both write a history entry with the same `from`.
     * Optionally cancels the patient's upcoming appointments.
     */
    async updateStatus(
        clinicId: Types.ObjectId,
        patientId: Types.ObjectId,
        status: PatientStatus,
        userId?: Types.ObjectId,
        reason?: string,
        cancelUpcomingAppointments = false,
    ): Promise<PatientDocument & { cancelledAppointments?: number }> {
        const current = await this.patientModel.findOne({ _id: patientId, clinicId }, { status: 1 }).lean();

        if (!current) {
            throw new NotFoundException(errorBody('patientNotFound', `Patient with ID "${patientId}" not found`));
        }

        // Re-selecting the same status is a no-op, not an audit event.
        if (current.status === status) {
            return this.findById(clinicId, patientId);
        }

        const patient = await this.patientModel
            .findOneAndUpdate(
                { _id: patientId, clinicId, status: current.status },
                {
                    $set: { status, isActive: status === PatientStatus.ACTIVE },
                    $push: {
                        statusHistory: {
                            from: current.status,
                            to: status,
                            reason: reason?.trim() || undefined,
                            changedBy: userId,
                            changedAt: new Date(),
                        } as PatientStatusChange,
                    },
                },
                { new: true },
            )
            .populate('statusHistory.changedBy', 'firstName lastName')
            .exec();

        if (!patient) {
            throw new ConflictException(
                errorBody('patientStatusChanged', 'The status was changed by someone else; reload and try again'),
            );
        }

        let cancelledAppointments: number | undefined;
        if (cancelUpcomingAppointments && status !== PatientStatus.ACTIVE) {
            cancelledAppointments = await this.upcoming.cancel(clinicId, { patientId }, `Patient ${status}`, userId);
        }

        return Object.assign(patient.toObject(), { cancelledAppointments }) as PatientDocument & {
            cancelledAppointments?: number;
        };
    }

    /** How many booked appointments are still ahead for this patient (for the status dialog). */
    async countUpcomingAppointments(clinicId: Types.ObjectId, patientId: Types.ObjectId): Promise<{ count: number }> {
        await this.clinicRefs.assertPatient(clinicId, patientId);
        return { count: await this.upcoming.count(clinicId, { patientId }) };
    }

    /**
     * Patients who are probably the same person: same name and date of birth,
     * or the same phone, or the same email. Exact matches on the server — the
     * old client-side check searched 50 last-name substrings and missed real
     * duplicates whenever the surname was common.
     */
    async findPossibleDuplicates(clinicId: Types.ObjectId, query: DuplicatePatientQueryDto) {
        const exact = (value: string) => new RegExp(`^${escapeRegex(value.trim())}$`, 'i');
        const or: FilterQuery<PatientDocument>[] = [];

        if (query.firstName?.trim() && query.lastName?.trim() && query.dateOfBirth) {
            const day = new Date(query.dateOfBirth);
            if (!Number.isNaN(day.getTime())) {
                // Dates of birth are stored as UTC midnight of the calendar day.
                const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
                or.push({
                    firstName: exact(query.firstName),
                    lastName: exact(query.lastName),
                    dateOfBirth: { $gte: start, $lt: new Date(start.getTime() + 86_400_000) },
                });
            }
        }
        if (query.phone && ARMENIAN_PHONE_E164.test(query.phone)) or.push({ phone: query.phone });
        if (query.email?.trim()) or.push({ email: query.email.trim().toLowerCase() });

        if (!or.length) return [];

        const filter: FilterQuery<PatientDocument> = { clinicId, $or: or };
        if (query.excludeId && Types.ObjectId.isValid(query.excludeId)) {
            filter._id = { $ne: new Types.ObjectId(query.excludeId) };
        }

        return this.patientModel
            .find(filter)
            .select('firstName lastName patronymic dateOfBirth phone email status')
            .limit(5)
            .lean();
    }

    /** Records a completed visit so the patients list can show "last visit". */
    async touchLastVisit(
        clinicId: Types.ObjectId,
        patientId: Types.ObjectId,
        visitedAt: Date = new Date(),
        dentistId?: Types.ObjectId,
    ): Promise<void> {
        await this.patientModel
            .updateOne(
                { _id: patientId, clinicId },
                { $max: { lastVisit: visitedAt } },
            )
            .exec();
        // F21: the first completed visit names the treating dentist when none is set.
        if (dentistId) {
            await this.patientModel.updateOne({ _id: patientId, clinicId, dentistId: null }, { $set: { dentistId } }).exec();
        }
    }

    async getPatientStats(clinicId: Types.ObjectId): Promise<{
        totalPatients: number;
        activePatients: number;
        inactivePatients: number;
        newPatientsThisMonth: number;
        byStatus: Record<string, number>;
    }> {
        // "This month" on the clinic's calendar, not the server's (UTC).
        const { start: startOfMonth } = clinicMonth(await this.clinicRefs.timezoneOf(clinicId));

        const [totalPatients, newPatientsThisMonth, grouped] = await Promise.all([
            this.patientModel.countDocuments({ clinicId }).exec(),
            this.patientModel
                .countDocuments({ clinicId, createdAt: { $gte: startOfMonth } })
                .exec(),
            this.patientModel
                .aggregate<{ _id: string | null; count: number }>([
                    // Aggregations are not cast by the schema: the JWT gives a string.
                    { $match: { clinicId: new Types.ObjectId(clinicId.toString()) } },
                    { $group: { _id: '$status', count: { $sum: 1 } } },
                ])
                .exec(),
        ]);

        const byStatus = Object.values(PatientStatus).reduce<Record<string, number>>(
            (acc, status) => ({ ...acc, [status]: 0 }),
            {},
        );

        grouped.forEach(({ _id, count }) => {
            // Documents created before `status` existed count as active.
            const key = _id && _id in byStatus ? _id : PatientStatus.ACTIVE;
            byStatus[key] += count;
        });

        return {
            totalPatients,
            activePatients: byStatus[PatientStatus.ACTIVE],
            inactivePatients: totalPatients - byStatus[PatientStatus.ACTIVE],
            newPatientsThisMonth,
            byStatus,
        };
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private assertValidDateOfBirth(dateOfBirth: string): void {
        const date = new Date(dateOfBirth);

        if (Number.isNaN(date.getTime())) {
            throw new BadRequestException(
                errorBody('invalidDateOfBirth', 'dateOfBirth is not a valid date'),
            );
        }
        if (date.getTime() > Date.now()) {
            throw new BadRequestException(
                errorBody('futureDateOfBirth', 'dateOfBirth cannot be in the future'),
            );
        }
        if (date.getFullYear() < 1900) {
            throw new BadRequestException(
                errorBody('dateOfBirthTooOld', 'dateOfBirth must be after 1900'),
            );
        }
    }
}
