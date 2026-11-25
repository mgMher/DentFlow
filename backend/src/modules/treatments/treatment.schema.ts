import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { ToothStatus } from 'src/modules/dental-records/dental-record.schema';
import { Currency } from 'src/common/utils';

/** F19: what one unit of the price covers; sets the quantity from the teeth chosen. */
export enum PriceUnit {
    TOOTH = 'tooth',
    JAW = 'jaw',
    VISIT = 'visit',
}

/** Upper jaw: quadrants 1, 2 (and 5, 6 for baby teeth); lower: 3, 4, 7, 8. */
const jawOf = (tooth: number) => ([1, 2, 5, 6].includes(Math.floor(tooth / 10)) ? 'upper' : 'lower');

/** Units for the teeth chosen: one per tooth, one per jaw touched, or one per visit. At least one. */
export const unitQuantity = (unit: PriceUnit | string | undefined, teeth: number[] = []): number => {
    if (unit === PriceUnit.VISIT) return 1;
    if (unit === PriceUnit.JAW) return Math.max(new Set(teeth.map(jawOf)).size, 1);
    return Math.max(teeth.length, 1);
};

@Schema({ _id: false })
export class TreatmentPrice {
    @Prop({ required: true, min: 0 })
    amount: number;

    @Prop({ required: true, enum: Currency, default: Currency.AMD })
    currency: Currency;
}

export const TreatmentPriceSchema = SchemaFactory.createForClass(TreatmentPrice);

export type TreatmentDocument = Treatment & Document;

@Schema({ timestamps: true })
export class Treatment {
    @Prop({
        type: MongooseSchema.Types.ObjectId,
        ref: 'Clinic',
        required: true,
        index: true,
    })
    clinicId: Types.ObjectId;

    /** The name in the clinic's language (F19) — the one shown everywhere. */
    @Prop({ required: true, trim: true })
    name: string;

    /** Translations, used for search only. */
    @Prop({ trim: true })
    nameEn: string;

    @Prop({ trim: true })
    nameHy: string;

    @Prop({ trim: true })
    nameRu: string;

    /** The clinic's own category (F19); none is allowed. */
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'TreatmentCategory' })
    categoryId?: Types.ObjectId;

    @Prop({ enum: PriceUnit, default: PriceUnit.TOOTH })
    unit: PriceUnit;

    @Prop({ trim: true })
    description: string;

    /** Unique per clinic when set; stored upper-case. */
    @Prop({ trim: true, uppercase: true })
    code: string;

    @Prop({ default: 30, min: 5 })
    duration: number;

    @Prop({ type: TreatmentPriceSchema, default: () => ({ amount: 0, currency: Currency.AMD }) })
    price: TreatmentPrice;

    /** What a tooth becomes once this is done (filling → filled). Prefills chart entries. */
    @Prop({ enum: ToothStatus })
    toothStatus: ToothStatus;

    @Prop({ default: false })
    isCustom: boolean;

    @Prop({ default: true })
    isActive: boolean;
}

export const TreatmentSchema = SchemaFactory.createForClass(Treatment);

export const CODE_INDEX = 'clinicId_code_unique';

TreatmentSchema.index({ clinicId: 1, name: 1 });
TreatmentSchema.index({ clinicId: 1, categoryId: 1 });
TreatmentSchema.index(
    { clinicId: 1, code: 1 },
    { name: CODE_INDEX, unique: true, partialFilterExpression: { code: { $type: 'string', $gt: '' } } },
);
TreatmentSchema.index({ clinicId: 1, isActive: 1 });
