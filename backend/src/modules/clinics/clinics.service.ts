import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { errorBody } from 'src/common/utils';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { ClinicStatusService } from 'src/common/clinic-refs/clinic-status.service';
import { Clinic, ClinicDocument } from './clinic.schema';
import { UpdateClinicDto, UpdateWorkingHoursDto, UpdateSettingsDto, UpdateWorkingHourDto, UpdateClosedDatesDto } from './dto';
import { clinicDayRange, toClinicDateString } from 'src/common/utils';
import { SLOT_HOLDING_STATUSES } from '../schedule/schedule.service';
import { armenianHolidays } from './armenian-holidays';

/**
 * The scheduler reads open days as bookable windows, so a day listed twice or
 * an open day that ends before it starts is rejected rather than stored.
 * Same codes as staff availability, which has the same rules.
 */
const assertValidWorkingHours = (hours: UpdateWorkingHourDto[]) => {
    const seen = new Set<number>();
    for (const day of hours) {
        if (seen.has(day.dayOfWeek)) {
            throw new BadRequestException(errorBody('duplicateAvailabilityDay', `Day ${day.dayOfWeek} is listed twice`));
        }
        seen.add(day.dayOfWeek);
        if (day.isOpen !== false && day.endTime <= day.startTime) {
            throw new BadRequestException(
                errorBody('availabilityEndBeforeStart', `Day ${day.dayOfWeek}: endTime must be after startTime`),
            );
        }
        // F22: a break has both ends and lies inside the open hours.
        const start = day.breakStart || '';
        const end = day.breakEnd || '';
        if (!start && !end) {
            day.breakStart = undefined;
            day.breakEnd = undefined;
            continue;
        }
        if (!start || !end || end <= start || start <= day.startTime || end >= day.endTime) {
            throw new BadRequestException(
                errorBody('breakOutsideHours', `Day ${day.dayOfWeek}: the break must start and end inside the opening hours`),
            );
        }
    }
};

/** F22: the new-clinic checklist, in the order it is shown. */
export const SETUP_STEPS = ['details', 'legal', 'logo', 'hours', 'prices', 'staff', 'patient', 'appointment'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

@Injectable()
export class ClinicsService {
    constructor(
        @InjectModel(Clinic.name) private readonly clinicModel: Model<ClinicDocument>,
        private readonly clinicStatus: ClinicStatusService,
        @InjectConnection() private readonly connection: Connection,
    ) {}

    /** F13: support may look in (read-only) until now + `hours`. */
    async grantSupportAccess(clinicId: string, userId: string, hours: number) {
        const until = new Date(Date.now() + hours * 3_600_000);
        await this.clinicModel.updateOne(
            { _id: clinicId },
            { $set: { supportAccessUntil: until, supportAccessGrantedBy: new Types.ObjectId(userId) } },
        );
        this.clinicStatus.invalidate(clinicId);
        return { supportAccessUntil: until };
    }

    /** F13: no more support access; support views open right now end too. */
    async revokeSupportAccess(clinicId: string) {
        await this.clinicModel.updateOne({ _id: clinicId }, { $unset: { supportAccessUntil: 1, supportAccessGrantedBy: 1 } });
        await this.connection
            .collection('auth_sessions')
            .updateMany({ supportClinicId: new Types.ObjectId(clinicId), revokedAt: null }, { $set: { revokedAt: new Date() } });
        this.clinicStatus.invalidate(clinicId);
        return { supportAccessUntil: null };
    }

    /**
     * Retrieve a clinic by its ID.
     * The clinicId IS the document _id for clinics.
     */
    async getClinic(clinicId: string): Promise<ClinicDocument> {
        const clinic = await this.clinicModel.findById(clinicId).lean();

        if (!clinic) {
            throw new NotFoundException(errorBody('clinicNotFound', 'Clinic not found'));
        }

        return clinic as ClinicDocument;
    }

    /**
     * Update a clinic's general information.
     * Only the fields provided in the DTO are updated.
     */
    async updateClinic(clinicId: string, dto: UpdateClinicDto): Promise<ClinicDocument> {
        const updatePayload: Record<string, any> = {};

        // Handle top-level fields
        if (dto.name !== undefined) updatePayload.name = dto.name;
        if (dto.phone !== undefined) updatePayload.phone = dto.phone;
        if (dto.email !== undefined) updatePayload.email = dto.email;
        if (dto.logo !== undefined) updatePayload.logo = dto.logo;
        for (const field of ['legalName', 'taxId', 'bankName', 'bankAccount', 'invoicePrefix'] as const) {
            if (dto[field] !== undefined) updatePayload[field] = dto[field];
        }
        if (dto.timezone !== undefined) updatePayload.timezone = dto.timezone;
        if (dto.language !== undefined) updatePayload.language = dto.language;
        if (dto.currency !== undefined) updatePayload.currency = dto.currency;
        if (dto.workingHours !== undefined) {
            assertValidWorkingHours(dto.workingHours);
            updatePayload.workingHours = dto.workingHours;
        }

        // Handle nested address with dot notation to allow partial updates
        if (dto.address) {
            if (dto.address.street !== undefined) updatePayload['address.street'] = dto.address.street;
            if (dto.address.city !== undefined) updatePayload['address.city'] = dto.address.city;
            if (dto.address.state !== undefined) updatePayload['address.state'] = dto.address.state;
            if (dto.address.zipCode !== undefined) updatePayload['address.zipCode'] = dto.address.zipCode;
            if (dto.address.country !== undefined) updatePayload['address.country'] = dto.address.country;
        }

        const clinic = await this.clinicModel
            .findByIdAndUpdate(clinicId, { $set: updatePayload }, { new: true, runValidators: true })
            .lean();

        if (!clinic) {
            throw new NotFoundException(errorBody('clinicNotFound', 'Clinic not found'));
        }

        return clinic as ClinicDocument;
    }

    /**
     * Replace the entire workingHours array for a clinic.
     */
    async updateWorkingHours(clinicId: string, dto: UpdateWorkingHoursDto): Promise<ClinicDocument> {
        assertValidWorkingHours(dto.workingHours);
        const clinic = await this.clinicModel
            .findByIdAndUpdate(
                clinicId,
                { $set: { workingHours: dto.workingHours } },
                { new: true, runValidators: true },
            )
            .lean();

        if (!clinic) {
            throw new NotFoundException(errorBody('clinicNotFound', 'Clinic not found'));
        }

        return clinic as ClinicDocument;
    }

    /**
     * Update clinic settings: language, currency, and timezone.
     * Only the provided fields are updated.
     */
    async updateSettings(
        clinicId: string,
        settings: UpdateSettingsDto,
    ): Promise<ClinicDocument> {
        const updatePayload: Record<string, any> = {};

        if (settings.language !== undefined) updatePayload.language = settings.language;
        if (settings.currency !== undefined) updatePayload.currency = settings.currency;
        if (settings.timezone !== undefined) updatePayload.timezone = settings.timezone;

        const clinic = await this.clinicModel
            .findByIdAndUpdate(clinicId, { $set: updatePayload }, { new: true, runValidators: true })
            .lean();

        if (!clinic) {
            throw new NotFoundException(errorBody('clinicNotFound', 'Clinic not found'));
        }

        return clinic as ClinicDocument;
    }

    // ── F22: closed days, holidays, the setup checklist ─────────────────

    /**
     * Replace the clinic's closed days (each day once, in order). Also says
     * which of them already have visits booked, so reception can move them.
     */
    async updateClosedDates(clinicId: string, dto: UpdateClosedDatesDto) {
        const byDate = new Map<string, { date: string; title: string }>();
        for (const d of dto.closedDates) if (!byDate.has(d.date)) byDate.set(d.date, { date: d.date, title: d.title ?? '' });
        const closedDates = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
        const clinic = await this.clinicModel
            .findByIdAndUpdate(clinicId, { $set: { closedDates } }, { new: true, runValidators: true })
            .lean();
        if (!clinic) throw new NotFoundException(errorBody('clinicNotFound', 'Clinic not found'));

        const tz = clinic.timezone || 'Asia/Yerevan';
        const today = toClinicDateString(new Date(), tz);
        const ahead = closedDates.filter((d) => d.date >= today);
        const counts = await Promise.all(
            ahead.map(async (d) => {
                const { start, end } = clinicDayRange(d.date, tz);
                const count = await this.connection.collection('appointments').countDocuments({
                    clinicId: new Types.ObjectId(clinicId),
                    status: { $in: SLOT_HOLDING_STATUSES },
                    startTime: { $gte: start, $lt: end },
                });
                return { date: d.date, count };
            }),
        );
        return { clinic, bookedOnClosedDays: counts.filter((c) => c.count > 0) };
    }

    /** Armenia's public holidays of `year`, named in the clinic's language. */
    async holidays(clinicId: string, year: number) {
        const clinic = await this.clinicModel.findById(clinicId).select('language').lean();
        return armenianHolidays(year, clinic?.language);
    }

    /**
     * What a new clinic still has to do: its details, legal details, logo,
     * opening hours, its own prices, a colleague, a patient, a visit.
     * `dismissed` once an admin hid it; it also stops showing when all is done.
     */
    async setupChecklist(clinicId: string) {
        const id = new Types.ObjectId(clinicId);
        const clinic = await this.clinicModel.findById(id).lean();
        if (!clinic) throw new NotFoundException(errorBody('clinicNotFound', 'Clinic not found'));
        const created = (clinic as any).createdAt ? new Date((clinic as any).createdAt).getTime() : 0;
        const db = this.connection;
        const [staff, patient, appointment, ownPrice] = await Promise.all([
            db.collection('user_profiles').countDocuments({ clinicId: id, isActive: true }),
            db.collection('patients').findOne({ clinicId: id }, { projection: { _id: 1 } }),
            db.collection('appointments').findOne({ clinicId: id }, { projection: { _id: 1 } }),
            // The starting catalogue comes priced; "done" once the clinic changed or added a treatment.
            db.collection('treatments').findOne(
                {
                    clinicId: id,
                    $or: [
                        { $expr: { $gt: ['$updatedAt', '$createdAt'] } },
                        { createdAt: { $gt: new Date(created + 60_000) } },
                    ],
                },
                { projection: { _id: 1 } },
            ),
        ]);
        const done: Record<SetupStep, boolean> = {
            details: !!(clinic.phone && (clinic.address?.street || clinic.address?.city)),
            legal: !!(clinic.legalName && clinic.taxId),
            logo: !!clinic.logo,
            hours: (clinic.workingHours ?? []).some((h) => h.isOpen !== false),
            prices: !!ownPrice,
            // The admin who registered is the first member; a colleague makes two.
            staff: staff > 1,
            patient: !!patient,
            appointment: !!appointment,
        };
        const steps = SETUP_STEPS.map((key) => ({ key, done: done[key] }));
        return {
            steps,
            doneCount: steps.filter((s) => s.done).length,
            complete: steps.every((s) => s.done),
            dismissed: !!clinic.setupDismissedAt,
        };
    }

    async dismissSetup(clinicId: string, dismissed: boolean) {
        await this.clinicModel.updateOne(
            { _id: clinicId },
            dismissed ? { $set: { setupDismissedAt: new Date() } } : { $unset: { setupDismissedAt: 1 } },
        );
        return this.setupChecklist(clinicId);
    }
}
