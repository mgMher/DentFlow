import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';

export type TreatmentCategoryDocument = TreatmentCategory & Document;

/** F19: a clinic's own treatment category (named in the clinic's language, ordered by the admin). */
@Schema({ timestamps: true, collection: 'treatment_categories' })
export class TreatmentCategory {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Clinic', required: true, index: true })
    clinicId: Types.ObjectId;

    @Prop({ required: true, trim: true })
    name: string;

    @Prop({ default: 0 })
    order: number;

    /** Hidden categories are not offered for new treatments; their treatments stay. */
    @Prop({ default: true })
    isActive: boolean;

    /** Which default section it was made from (`diagnostic`, `implant`…), so the default catalogue finds it. */
    @Prop()
    key?: string;
}

export const TreatmentCategorySchema = SchemaFactory.createForClass(TreatmentCategory);

TreatmentCategorySchema.index({ clinicId: 1, order: 1 });
