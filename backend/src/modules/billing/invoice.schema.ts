import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { Currency } from 'src/common/utils';

export type InvoiceDocument = Invoice & Document;

/**
 * draft → issued → partial → paid, or cancelled from draft/issued while
 * nothing is paid. "Overdue" is not stored: it is an issued or partly paid
 * invoice past its due date, computed when read (it used to be a status
 * nothing ever set).
 */
export enum InvoiceStatus {
    DRAFT = 'draft',
    ISSUED = 'issued',
    PARTIAL = 'partial',
    PAID = 'paid',
    CANCELLED = 'cancelled',
}

/** F22: how the whole-invoice discount is given. */
export enum InvoiceDiscountType {
    PERCENT = 'percent',
    AMOUNT = 'amount',
}

/** Statuses a payment can be added to (and that can become overdue). */
export const OPEN_STATUSES = [InvoiceStatus.ISSUED, InvoiceStatus.PARTIAL];

/** All amounts on invoices and payments are integers in the currency's smallest unit (see money.util). */
@Schema({ _id: false })
export class InvoiceItem {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Treatment' })
    treatmentId: Types.ObjectId;

    /** The chart entry this line bills; an entry is on at most one live invoice. */
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'TreatmentEntry' })
    treatmentEntryId: Types.ObjectId;

    /** F16: the visit this line's work was done in (from its chart entry, or chosen). */
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Appointment' })
    appointmentId: Types.ObjectId;

    /** F16: who did it — commission goes by this (from the chart entry, or chosen for a typed line). */
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    dentistId: Types.ObjectId;

    @Prop({ required: true, trim: true })
    description: string;

    /** F22: the teeth this line is for (FDI) — from its chart entry, or chosen. */
    @Prop({ type: [Number], default: undefined })
    teeth?: number[];

    @Prop({ required: true, default: 1, min: 1 })
    quantity: number;

    @Prop({ required: true, min: 0 })
    unitPrice: number;

    /** Percent, 0–100. */
    @Prop({ default: 0, min: 0, max: 100 })
    discount: number;

    @Prop({ required: true, min: 0 })
    total: number;
}

export const InvoiceItemSchema = SchemaFactory.createForClass(InvoiceItem);

@Schema({ timestamps: true })
export class Invoice {
    @Prop({
        type: MongooseSchema.Types.ObjectId,
        ref: 'Clinic',
        required: true,
        index: true,
    })
    clinicId: Types.ObjectId;

    @Prop({
        type: MongooseSchema.Types.ObjectId,
        ref: 'Patient',
        required: true,
        index: true,
    })
    patientId: Types.ObjectId;

    /** The only visit, when the invoice has exactly one (kept for older invoices and simple links). */
    @Prop({
        type: MongooseSchema.Types.ObjectId,
        ref: 'Appointment',
    })
    appointmentId: Types.ObjectId;

    /** F16: every visit the invoice's lines come from (one invoice may bill several visits). */
    @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Appointment' }], default: [] })
    appointmentIds: Types.ObjectId[];

    @Prop({ required: true, trim: true })
    invoiceNumber: string;

    @Prop({ type: [InvoiceItemSchema], default: [] })
    items: InvoiceItem[];

    @Prop({ required: true, min: 0 })
    subtotal: number;

    /** Line discounts plus the invoice's own discount. */
    @Prop({ default: 0, min: 0 })
    discountTotal: number;

    /** F22: a discount on the whole invoice, after line discounts — a percent or a sum. */
    @Prop({ enum: InvoiceDiscountType })
    invoiceDiscountType?: InvoiceDiscountType;

    /** The percent (0–100), or for a sum its amount in minor units. */
    @Prop({ min: 0 })
    invoiceDiscountValue?: number;

    /** What the invoice discount came to, in minor units (included in discountTotal). */
    @Prop({ default: 0, min: 0 })
    invoiceDiscount: number;

    @Prop({ default: 0, min: 0 })
    taxAmount: number;

    @Prop({ required: true, min: 0 })
    totalAmount: number;

    /** Net of voided/refunded payments. */
    @Prop({ default: 0, min: 0 })
    paidAmount: number;

    @Prop({
        required: true,
        enum: Currency,
        default: Currency.AMD,
    })
    currency: Currency;

    @Prop({
        required: true,
        enum: InvoiceStatus,
        default: InvoiceStatus.DRAFT,
    })
    status: InvoiceStatus;

    /** A calendar date (UTC midnight of the day). */
    @Prop()
    dueDate: Date;

    @Prop({ trim: true })
    notes: string;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    createdBy: Types.ObjectId;

    @Prop()
    issuedAt: Date;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    issuedBy: Types.ObjectId;

    @Prop()
    cancelledAt: Date;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    cancelledBy: Types.ObjectId;

    @Prop({ trim: true })
    cancelReason: string;

    // ── F22: the patient's private link (no sign-in) ─────────────────────

    /** Random, 32 bytes; kept so "copy link" gives the same link that was emailed. */
    @Prop({ select: false })
    shareToken?: string;

    @Prop()
    shareExpiresAt?: Date;

    /** When the patient last opened the link. */
    @Prop()
    shareViewedAt?: Date;

    /** The last email of the invoice: when and to whom. */
    @Prop()
    sentAt?: Date;

    @Prop({ trim: true, lowercase: true })
    sentTo?: string;

    /** Invoices written before 2026-10 stored decimals; converted once at startup. */
    @Prop({ enum: ['minor'], default: 'minor' })
    moneyUnits: string;
}

export const InvoiceSchema = SchemaFactory.createForClass(Invoice);
InvoiceSchema.index({ clinicId: 1, appointmentIds: 1 });

InvoiceSchema.index({ clinicId: 1, invoiceNumber: 1 }, { unique: true });
InvoiceSchema.index({ clinicId: 1, status: 1 });
InvoiceSchema.index({ clinicId: 1, patientId: 1 });
InvoiceSchema.index({ clinicId: 1, createdAt: -1 });
InvoiceSchema.index({ shareToken: 1 }, { unique: true, sparse: true });
