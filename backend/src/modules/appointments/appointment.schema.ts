import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';

export enum AppointmentStatus {
    SCHEDULED = 'scheduled',
    CONFIRMED = 'confirmed',
    /** F14: the patient is in the clinic, waiting. */
    ARRIVED = 'arrived',
    IN_PROGRESS = 'in_progress',
    COMPLETED = 'completed',
    CANCELLED = 'cancelled',
    NO_SHOW = 'no_show',
}

/**
 * Why an appointment was cancelled. Older records hold free text in
 * `cancelReason`; the UI shows those as-is.
 */
export enum CancelReason {
    PATIENT_REQUEST = 'patient_request',
    PATIENT_ILLNESS = 'patient_illness',
    CLINIC_RESCHEDULED = 'clinic_rescheduled',
    DENTIST_UNAVAILABLE = 'dentist_unavailable',
    /** Set by the system when the patient is archived or marked deceased. */
    PATIENT_LEFT = 'patient_left',
    /** Set by the system when the dentist is deactivated. */
    DENTIST_LEFT = 'dentist_left',
    OTHER = 'other',
}

export enum RecurringFrequency {
    DAILY = 'daily',
    WEEKLY = 'weekly',
    MONTHLY = 'monthly',
}

@Schema({ _id: false })
export class RecurringPattern {
    @Prop({ required: true, enum: RecurringFrequency })
    frequency: RecurringFrequency;

    @Prop({ required: true, min: 1, default: 1 })
    interval: number;

    @Prop({ required: true })
    endDate: Date;

    @Prop({ type: [Number] })
    daysOfWeek: number[];
}

export const RecurringPatternSchema = SchemaFactory.createForClass(RecurringPattern);

export type AppointmentDocument = Appointment & Document;

@Schema({ timestamps: true })
export class Appointment {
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

    @Prop({
        type: MongooseSchema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true,
    })
    dentistId: Types.ObjectId;

    @Prop({
        type: MongooseSchema.Types.ObjectId,
        ref: 'TreatmentRoom',
    })
    treatmentRoomId: Types.ObjectId;

    // Optional: the UI falls back to the planned treatments. It used to be filled with a hardcoded English "Appointment".
    @Prop({ trim: true })
    title: string;

    @Prop({ required: true, index: true })
    startTime: Date;

    @Prop({ required: true })
    endTime: Date;

    @Prop({ type: Number })
    duration: number;

    @Prop({
        required: true,
        enum: AppointmentStatus,
        default: AppointmentStatus.SCHEDULED,
    })
    status: AppointmentStatus;

    @Prop({ trim: true })
    treatmentType: string;

    @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Treatment' }] })
    treatmentIds: Types.ObjectId[];

    @Prop({ trim: true })
    notes: string;

    @Prop({ trim: true })
    cancelReason: string;

    @Prop({ trim: true, maxlength: 500 })
    cancelNote: string;

    /** F14: when the patient arrived, the visit started and ended (set by the status changes). */
    @Prop()
    arrivedAt: Date;

    @Prop()
    startedAt: Date;

    @Prop()
    completedAt: Date;

    @Prop()
    cancelledAt: Date;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    cancelledBy: Types.ObjectId;

    /** Shared by every occurrence created from one recurring booking. */
    @Prop({ type: MongooseSchema.Types.ObjectId, index: true })
    seriesId: Types.ObjectId;

    @Prop({ default: false })
    isRecurring: boolean;

    @Prop({ type: RecurringPatternSchema })
    recurringPattern: RecurringPattern;

    @Prop({ trim: true })
    color: string;
}

export const AppointmentSchema = SchemaFactory.createForClass(Appointment);

AppointmentSchema.index({ clinicId: 1, dentistId: 1, startTime: 1 });
AppointmentSchema.index({ clinicId: 1, patientId: 1, startTime: -1 });
AppointmentSchema.index({ clinicId: 1, startTime: 1 });
