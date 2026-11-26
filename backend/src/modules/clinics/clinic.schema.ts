import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { Currency } from 'src/common/utils';

export type ClinicDocument = Clinic & Document;

export enum SubscriptionStatus {
    ACTIVE = 'active',
    TRIAL = 'trial',
    EXPIRED = 'expired',
    CANCELLED = 'cancelled',
}

export enum SupportedLanguage {
    HY = 'hy',
    RU = 'ru',
    EN = 'en',
}

@Schema({ _id: false })
export class Address {
    @Prop({ trim: true })
    street: string;

    @Prop({ trim: true })
    city: string;

    @Prop({ trim: true })
    state: string;

    @Prop({ trim: true })
    zipCode: string;

    @Prop({ trim: true })
    country: string;
}

export const AddressSchema = SchemaFactory.createForClass(Address);

@Schema({ _id: false })
export class WorkingHour {
    @Prop({ required: true, min: 0, max: 6 })
    dayOfWeek: number;

    @Prop({ required: true })
    startTime: string;

    @Prop({ required: true })
    endTime: string;

    @Prop({ default: true })
    isOpen: boolean;

    /** F22: the clinic's break that day (lunch), e.g. 13:00–14:00; nobody is booked in it. */
    @Prop()
    breakStart?: string;

    @Prop()
    breakEnd?: string;
}

export const WorkingHourSchema = SchemaFactory.createForClass(WorkingHour);

/** F22: a day the whole clinic is closed (a public holiday, a team day). */
@Schema({ _id: false })
export class ClosedDate {
    /** A clinic calendar day, `YYYY-MM-DD`. */
    @Prop({ required: true })
    date: string;

    @Prop({ trim: true })
    title: string;
}

export const ClosedDateSchema = SchemaFactory.createForClass(ClosedDate);

@Schema({ _id: false })
export class Subscription {
    @Prop({ trim: true })
    plan: string;

    @Prop({
        enum: SubscriptionStatus,
        default: SubscriptionStatus.TRIAL,
    })
    status: SubscriptionStatus;

    @Prop()
    expiresAt: Date;
}

export const SubscriptionSchema = SchemaFactory.createForClass(Subscription);

@Schema({ timestamps: true })
export class Clinic {
    @Prop({ required: true, trim: true })
    name: string;

    @Prop({ type: AddressSchema })
    address: Address;

    @Prop({ trim: true })
    phone: string;

    @Prop({ trim: true, lowercase: true })
    email: string;

    /** A small image (data URL) or an https link; printed on invoices and records (F22). */
    @Prop({ trim: true })
    logo: string;

    // ── F22: what printed documents carry ────────────────────────────────

    /** The registered name, e.g. «Սմայլ» ՍՊԸ, when it differs from the clinic's name. */
    @Prop({ trim: true })
    legalName?: string;

    /** ՀՎՀՀ, the 8-digit Armenian taxpayer number. */
    @Prop({ trim: true })
    taxId?: string;

    @Prop({ trim: true })
    bankName?: string;

    @Prop({ trim: true })
    bankAccount?: string;

    /** F22: invoice numbers read `<prefix>-<year>-<counter>`; a new prefix applies to new invoices. */
    @Prop({ trim: true, default: 'INV' })
    invoicePrefix: string;

    /** F22: days the clinic is closed; nobody is booked on them. */
    @Prop({ type: [ClosedDateSchema], default: [] })
    closedDates: ClosedDate[];

    /** F22: an admin hid the new-clinic setup checklist. */
    @Prop()
    setupDismissedAt?: Date;

    @Prop({ type: [WorkingHourSchema], default: [] })
    workingHours: WorkingHour[];

    /** F11: default dentist commission, % of money collected for their work. */
    @Prop({ default: 0, min: 0, max: 100 })
    commissionRate: number;

    @Prop({ default: 'Asia/Yerevan' })
    timezone: string;

    @Prop({
        enum: SupportedLanguage,
        default: SupportedLanguage.HY,
    })
    language: SupportedLanguage;

    @Prop({
        enum: Currency,
        default: Currency.AMD,
    })
    currency: Currency;

    @Prop({ type: SubscriptionSchema })
    subscription: Subscription;

    @Prop({ default: true })
    isActive: boolean;

    /** F13: why and when the platform suspended the clinic. */
    @Prop()
    suspendedAt?: Date;

    @Prop({ trim: true })
    suspendReason?: string;

    /**
     * F13: until when DentFlow support may look at the clinic (read-only),
     * as allowed by one of its admins; empty means no access.
     */
    @Prop()
    supportAccessUntil?: Date;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    supportAccessGrantedBy?: Types.ObjectId;
}

export const ClinicSchema = SchemaFactory.createForClass(Clinic);
