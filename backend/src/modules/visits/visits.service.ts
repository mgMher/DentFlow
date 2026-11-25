import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Role } from 'src/common/decorators';
import { ClinicRefsService } from 'src/common/clinic-refs';
import { Currency, errorBody, toMajor } from 'src/common/utils';
import { AppointmentsService } from '../appointments/appointments.service';
import { AppointmentStatus } from '../appointments/appointment.schema';
import { AccountService } from '../billing/account.service';
import { BillingService } from '../billing/billing.service';
import { Invoice, InvoiceDocument } from '../billing/invoice.schema';
import { TreatmentEntry, TreatmentEntryDocument, TreatmentEntryStatus } from '../dental-records/treatment-entry.schema';
import { TreatmentPlan, TreatmentPlanDocument, TreatmentPlanStatus } from '../dental-records/treatment-plan.schema';
import { Patient, PatientDocument } from '../patients/patient.schema';
import { CreateNoteTemplateDto, FinishVisitDto, SaveVisitNoteDto, UpdateNoteTemplateDto } from './dto/visit.dto';
import { NOTE_FIELDS, VisitNote, VisitNoteDocument } from './visit-note.schema';
import { NoteTemplate, NoteTemplateDocument } from './note-template.schema';

type Id = string | Types.ObjectId;
const oid = (id: Id) => new Types.ObjectId(id.toString());
const refId = (ref: unknown): string =>
    ref && typeof ref === 'object' && '_id' in (ref as object) ? String((ref as { _id: unknown })._id) : String(ref);

export interface Viewer {
    clinicId: string;
    userId: string;
    role: Role;
}

const ADMINS = [Role.SUPER_ADMIN, Role.CLINIC_ADMIN];
/** May issue invoices (billing.controller BILLING_EDITORS); a dentist's finish leaves a draft. */
const BILLERS = [Role.SUPER_ADMIN, Role.CLINIC_ADMIN, Role.RECEPTIONIST];
/** May see money (billing.controller BILLING_VIEWERS). */
const MONEY_VIEWERS = [...BILLERS, Role.DENTIST];
/** A note is about a visit that happened (or is happening). */
const NOT_HELD = [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW];
/** Plan items offered during a visit: agreed ones, and loose planned items from the chart. */
const OFFERED_PLAN_STATUSES = [TreatmentPlanStatus.ACCEPTED];
const PERSON = 'firstName lastName';

/**
 * F15: what the visit panel needs in one place — the visit, the patient's
 * alerts and balance, the work recorded today, what could be done today
 * (the booking's planned treatments, agreed plan items), the clinical note
 * and the visit's invoices — and finishing the visit with its bill.
 */
@Injectable()
export class VisitsService {
    constructor(
        @InjectModel(VisitNote.name) private readonly noteModel: Model<VisitNoteDocument>,
        @InjectModel(NoteTemplate.name) private readonly templateModel: Model<NoteTemplateDocument>,
        @InjectModel(TreatmentEntry.name) private readonly entryModel: Model<TreatmentEntryDocument>,
        @InjectModel(TreatmentPlan.name) private readonly planModel: Model<TreatmentPlanDocument>,
        @InjectModel(Invoice.name) private readonly invoiceModel: Model<InvoiceDocument>,
        @InjectModel(Patient.name) private readonly patientModel: Model<PatientDocument>,
        private readonly appointments: AppointmentsService,
        private readonly billing: BillingService,
        private readonly accounts: AccountService,
        private readonly clinicRefs: ClinicRefsService,
    ) {}

    async summary(viewer: Viewer, appointmentId: Id) {
        const clinicId = oid(viewer.clinicId);
        const appointment = await this.appointments.findById(viewer.clinicId, appointmentId);
        const patientId = oid(refId(appointment.patientId));
        const seesMoney = MONEY_VIEWERS.includes(viewer.role);

        const [patient, work, planned, note, account] = await Promise.all([
            this.patientModel
                .findOne({ _id: patientId, clinicId })
                .select('firstName lastName patronymic dateOfBirth gender phone medicalHistory status photo')
                .lean(),
            this.entryModel
                .find({ clinicId, patientId, appointmentId: appointment._id, status: TreatmentEntryStatus.DONE, voidedAt: null })
                .sort({ date: 1, _id: 1 })
                .populate('dentistId', PERSON)
                .populate('treatmentId', 'name nameHy nameRu code price')
                .lean(),
            this.offeredPlanItems(clinicId, patientId),
            this.noteModel.findOne({ clinicId, appointmentId: appointment._id }).populate('updatedBy', PERSON).lean(),
            seesMoney ? this.accounts.getAccount(clinicId, patientId).catch(() => null) : Promise.resolve(null),
        ]);

        // The booking's planned treatments not recorded yet today.
        const recorded = new Set(work.map((e) => (e.treatmentId ? refId(e.treatmentId) : '')).filter(Boolean));
        const bookedTreatments = ((appointment.treatmentIds ?? []) as unknown[])
            .filter((tr) => tr && typeof tr === 'object')
            .filter((tr) => !recorded.has(refId(tr)));

        // Invoices of the visit: by the visit, or holding one of its lines.
        const lineInvoices = work.map((e) => e.invoiceId).filter(Boolean) as Types.ObjectId[];
        const visitInvoices = seesMoney
            ? await this.invoiceModel
                  .find({ clinicId, $or: [{ appointmentId: appointment._id }, { appointmentIds: appointment._id }, { _id: { $in: lineInvoices } }] })
                  .select('invoiceNumber status totalAmount paidAmount currency createdAt')
                  .sort({ createdAt: 1 })
                  .lean()
            : [];

        return {
            appointment,
            patient,
            account: account ? { currency: account.currency, balance: account.balance, credit: account.credit } : null,
            work: work.map((e) => (seesMoney ? e : { ...e, cost: undefined })),
            suggestions: { booked: bookedTreatments, planItems: planned },
            note,
            // F16: how far this visit's work is billed.
            billing: !work.length ? 'none' : work.every((w) => w.invoiceId) ? 'billed' : work.some((w) => w.invoiceId) ? 'partly' : 'unbilled',
            invoices: visitInvoices.map((i) => ({
                _id: i._id,
                invoiceNumber: i.invoiceNumber,
                status: i.status,
                currency: i.currency,
                total: toMajor(i.totalAmount, i.currency as Currency),
                paid: toMajor(i.paidAmount, i.currency as Currency),
            })),
        };
    }

    async saveNote(viewer: Viewer, appointmentId: Id, dto: SaveVisitNoteDto) {
        const clinicId = oid(viewer.clinicId);
        const appointment = await this.appointments.findById(viewer.clinicId, appointmentId);
        if (NOT_HELD.includes(appointment.status)) {
            throw new BadRequestException(errorBody('visitNotHeld', 'A cancelled or missed appointment has no clinical note'));
        }
        const set: Record<string, unknown> = { updatedBy: oid(viewer.userId) };
        for (const field of NOTE_FIELDS) if (dto[field] !== undefined) set[field] = dto[field];
        return this.noteModel
            .findOneAndUpdate(
                { clinicId, appointmentId: appointment._id },
                {
                    $set: set,
                    $setOnInsert: {
                        patientId: oid(refId(appointment.patientId)),
                        dentistId: oid(refId(appointment.dentistId)),
                        createdBy: oid(viewer.userId),
                    },
                },
                { new: true, upsert: true, runValidators: true },
            )
            .populate('updatedBy', PERSON)
            .lean();
    }

    /**
     * Ends the visit (if it isn't already) and, when asked, bills today's
     * unbilled work: issued for admins and reception, a draft for reception
     * when a dentist finishes. Work without a price leaves a draft too.
     */
    async finish(viewer: Viewer, appointmentId: Id, dto: FinishVisitDto) {
        const clinicId = oid(viewer.clinicId);
        let appointment = await this.appointments.findById(viewer.clinicId, appointmentId);
        if (appointment.status !== AppointmentStatus.COMPLETED) {
            appointment = await this.appointments.updateStatus(viewer.clinicId, appointment._id, AppointmentStatus.COMPLETED, viewer.userId);
        }
        if (!dto.createInvoice) return { appointment, invoice: null };

        const entries = await this.entryModel
            .find({
                clinicId,
                patientId: oid(refId(appointment.patientId)),
                appointmentId: appointment._id,
                status: TreatmentEntryStatus.DONE,
                voidedAt: null,
                invoiceId: null,
            })
            .sort({ date: 1, _id: 1 })
            .populate('treatmentId', 'price')
            .lean();
        if (!entries.length) return { appointment, invoice: null, nothingToBill: true };

        // As the invoice form does: the entry's own price (with the plan's discount), else the catalogue's.
        const items = entries.map((e) => {
            const catalogue = e.treatmentId as unknown as { _id: Types.ObjectId; price?: { amount: number } } | null;
            const ownPrice = typeof e.cost === 'number';
            return {
                treatmentEntryId: String(e._id),
                ...(catalogue?._id ? { treatmentId: String(catalogue._id) } : {}),
                description: e.teeth?.length ? `${e.treatmentName} (${e.teeth.join(', ')})` : e.treatmentName,
                quantity: e.quantity ?? 1,
                unitPrice: ownPrice ? e.cost : catalogue?.price?.amount ?? 0,
                discount: ownPrice && e.discount ? e.discount : 0,
            };
        });
        const total = items.reduce((s, i) => s + i.unitPrice * i.quantity * (1 - i.discount / 100), 0);
        const issue = BILLERS.includes(viewer.role) && total > 0;
        const invoice = await this.billing.createInvoice(clinicId, oid(viewer.userId), {
            patientId: refId(appointment.patientId),
            appointmentId: String(appointment._id),
            items,
            issue,
        });
        return { appointment, invoice, draft: !issue };
    }

    // ── Templates ────────────────────────────────────────────────────────────

    /** Clinic templates and the viewer's own, by name. */
    listTemplates(viewer: Viewer) {
        return this.templateModel
            .find({ clinicId: oid(viewer.clinicId), $or: [{ ownerId: null }, { ownerId: oid(viewer.userId) }] })
            .sort({ ownerId: 1, name: 1 })
            .lean();
    }

    async createTemplate(viewer: Viewer, dto: CreateNoteTemplateDto) {
        if (!dto.personal && !ADMINS.includes(viewer.role)) {
            throw new ForbiddenException(errorBody('templateAdminsOnly', 'Only admins make clinic templates; save it as your own'));
        }
        const { personal, ...fields } = dto;
        const created = await this.templateModel.create({
            ...fields,
            clinicId: oid(viewer.clinicId),
            ownerId: personal ? oid(viewer.userId) : null,
        });
        return created.toObject();
    }

    async updateTemplate(viewer: Viewer, id: Id, dto: UpdateNoteTemplateDto) {
        const template = await this.ownTemplate(viewer, id);
        const { personal: _ignored, ...fields } = dto;
        void _ignored;
        return this.templateModel.findByIdAndUpdate(template._id, { $set: fields }, { new: true, runValidators: true }).lean();
    }

    async removeTemplate(viewer: Viewer, id: Id) {
        const template = await this.ownTemplate(viewer, id);
        await this.templateModel.deleteOne({ _id: template._id });
        return { removed: true };
    }

    // ── Internals ────────────────────────────────────────────────────────────

    /** A template the viewer may change: their own, or a clinic one if they are an admin. */
    private async ownTemplate(viewer: Viewer, id: Id) {
        const template = await this.templateModel.findOne({ _id: oid(id), clinicId: oid(viewer.clinicId) }).lean();
        if (!template) throw new NotFoundException(errorBody('templateNotFound', 'Template not found'));
        const mine = template.ownerId && String(template.ownerId) === viewer.userId;
        const clinicWide = !template.ownerId;
        if (!mine && !(clinicWide && ADMINS.includes(viewer.role))) {
            throw new ForbiddenException(errorBody('templateNotYours', 'Only its owner (or an admin, for clinic templates) can change it'));
        }
        return template;
    }

    /** Planned items of agreed plans and loose planned chart items, plan by plan, stage by stage. */
    private async offeredPlanItems(clinicId: Types.ObjectId, patientId: Types.ObjectId) {
        const plans = await this.planModel
            .find({ clinicId, patientId, status: { $in: OFFERED_PLAN_STATUSES } })
            .select('title status')
            .lean();
        const planName = new Map(plans.map((p) => [String(p._id), p.title]));
        const items = await this.entryModel
            .find({
                clinicId,
                patientId,
                status: TreatmentEntryStatus.PLANNED,
                voidedAt: null,
                $or: [{ planId: { $in: plans.map((p) => p._id) } }, { planId: null }],
            })
            .sort({ planId: 1, stage: 1, date: 1 })
            .limit(30)
            .populate('treatmentId', 'name nameHy nameRu code price')
            .lean();
        return items.map((e) => ({ ...e, planName: e.planId ? planName.get(String(e.planId)) ?? null : null }));
    }
}
