import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';

export type NoteTemplateDocument = NoteTemplate & Document;

/**
 * F15: fills a clinical note in one click ("Caries treatment", "Extraction").
 * Clinic templates (no owner) are made by admins for everyone; a dentist's
 * own templates (owner set) are only theirs.
 */
@Schema({ timestamps: true, collection: 'note_templates' })
export class NoteTemplate {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Clinic', required: true, index: true })
    clinicId: Types.ObjectId;

    /** `null`: a clinic template. Otherwise the auth User whose own template it is. */
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
    ownerId: Types.ObjectId | null;

    @Prop({ required: true, trim: true, maxlength: 100 })
    name: string;

    @Prop({ trim: true, default: '' }) complaint: string;
    @Prop({ trim: true, default: '' }) findings: string;
    @Prop({ trim: true, default: '' }) diagnosis: string;
    @Prop({ trim: true, default: '' }) treatment: string;
    @Prop({ trim: true, default: '' }) recommendations: string;
}

export const NoteTemplateSchema = SchemaFactory.createForClass(NoteTemplate);
NoteTemplateSchema.index({ clinicId: 1, ownerId: 1, name: 1 });
