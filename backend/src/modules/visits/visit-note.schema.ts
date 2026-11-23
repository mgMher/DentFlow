import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';

export type VisitNoteDocument = VisitNote & Document;

/** The written parts of a clinical note, in the order a dentist fills them in. */
export const NOTE_FIELDS = ['complaint', 'findings', 'diagnosis', 'treatment', 'recommendations'] as const;
export type NoteField = (typeof NOTE_FIELDS)[number];

/**
 * F15: the clinical note of one visit (one per appointment). Dentists,
 * assistants and admins write it; it can be changed later, and every change
 * is in the audit log with the old and new text.
 */
@Schema({ timestamps: true, collection: 'visit_notes' })
export class VisitNote {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Clinic', required: true, index: true })
    clinicId: Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Appointment', required: true })
    appointmentId: Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Patient', required: true, index: true })
    patientId: Types.ObjectId;

    /** The visit's dentist when the note was written (auth User id). */
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    dentistId: Types.ObjectId;

    @Prop({ trim: true, default: '' }) complaint: string;
    @Prop({ trim: true, default: '' }) findings: string;
    @Prop({ trim: true, default: '' }) diagnosis: string;
    /** What was done, in words (the priced work is the visit's chart entries). */
    @Prop({ trim: true, default: '' }) treatment: string;
    @Prop({ trim: true, default: '' }) recommendations: string;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    createdBy: Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    updatedBy: Types.ObjectId;

    createdAt: Date;
    updatedAt: Date;
}

export const VisitNoteSchema = SchemaFactory.createForClass(VisitNote);
VisitNoteSchema.index({ clinicId: 1, appointmentId: 1 }, { unique: true });
