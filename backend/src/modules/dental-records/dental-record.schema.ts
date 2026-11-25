import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';

export type DentalRecordDocument = DentalRecord & Document;

export enum ToothStatus {
    HEALTHY = 'healthy',
    FILLED = 'filled',
    CROWN = 'crown',
    MISSING = 'missing',
    IMPLANT = 'implant',
    NEEDS_TREATMENT = 'needs_treatment',
    ROOT_CANAL = 'root_canal',
    DECAYED = 'decayed',
    BRIDGE = 'bridge',
    VENEER = 'veneer',
    /** F20: only the root is left. */
    RESIDUAL_ROOT = 'residual_root',
    /** F20: unerupted, held in the bone. */
    IMPACTED = 'impacted',
}

/**
 * F20: marks that can be combined on one tooth, separate from its state and
 * surfaces. Mobility has one grade at a time.
 */
export enum ToothCondition {
    FRACTURE = 'fracture',
    PERIAPICAL_LESION = 'periapical_lesion',
    ABRASION = 'abrasion',
    MOBILITY_1 = 'mobility_1',
    MOBILITY_2 = 'mobility_2',
    MOBILITY_3 = 'mobility_3',
}

/**
 * Anatomical tooth surfaces.
 *
 * `occlusal` is the chewing surface of premolars/molars, `incisal` its
 * equivalent on incisors and canines. `buccal` (a.k.a. facial/labial) faces the
 * cheek, `lingual` the tongue, and `palatal` is the upper-jaw name for the same
 * side. `cervical` is the gum-line band around the tooth.
 */
export enum ToothSurface {
    MESIAL = 'mesial',
    DISTAL = 'distal',
    OCCLUSAL = 'occlusal',
    INCISAL = 'incisal',
    BUCCAL = 'buccal',
    LINGUAL = 'lingual',
    PALATAL = 'palatal',
    CERVICAL = 'cervical',
}

/** What is on one surface. A tooth can be decayed mesially and filled occlusally. */
export enum SurfaceStatus {
    DECAYED = 'decayed',
    FILLED = 'filled',
    SEALANT = 'sealant',
    /** F20: a temporary filling. */
    TEMPORARY = 'temporary',
}

@Schema({ _id: false })
export class SurfaceState {
    @Prop({ required: true, enum: ToothSurface })
    surface: ToothSurface;

    @Prop({ required: true, enum: SurfaceStatus })
    status: SurfaceStatus;
}

export const SurfaceStateSchema = SchemaFactory.createForClass(SurfaceState);

/**
 * One snapshot of a tooth taken every time its status/surfaces/notes change, so
 * the previous state is never silently overwritten.
 */
@Schema({ timestamps: false })
export class ToothStatusChange {
    @Prop({ enum: ToothStatus })
    previousStatus: ToothStatus;

    @Prop({ required: true, enum: ToothStatus })
    status: ToothStatus;

    @Prop({ type: [SurfaceStateSchema], default: [] })
    surfaces: SurfaceState[];

    @Prop({ type: [String], default: [] })
    conditions: string[];

    @Prop({ trim: true })
    notes: string;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    changedBy: Types.ObjectId;

    @Prop({ required: true, default: () => new Date() })
    changedAt: Date;

    /** Set when the change came from completing a treatment entry. */
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'TreatmentEntry' })
    treatmentEntryId: Types.ObjectId;
}

export const ToothStatusChangeSchema = SchemaFactory.createForClass(ToothStatusChange);

/** F20: an ICD-10 diagnosis (K00–K08) on a tooth; resolved rather than deleted once treated. */
@Schema({ _id: true })
export class ToothDiagnosis {
    _id: Types.ObjectId;

    @Prop({ required: true })
    code: string;

    @Prop({ required: true })
    date: Date;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    dentistId: Types.ObjectId;

    @Prop({ trim: true })
    notes: string;

    @Prop()
    resolvedAt: Date;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    resolvedBy: Types.ObjectId;
}

export const ToothDiagnosisSchema = SchemaFactory.createForClass(ToothDiagnosis);

@Schema({ _id: false })
export class ToothRecord {
    @Prop({ required: true })
    toothNumber: number; // FDI, see tooth-numbering.ts

    /** The whole tooth. Surface findings (caries, fillings) live in `surfaces`. */
    @Prop({ enum: ToothStatus, default: ToothStatus.HEALTHY })
    status: ToothStatus;

    /** At most one entry per surface. */
    @Prop({ type: [SurfaceStateSchema], default: [] })
    surfaces: SurfaceState[];

    /** F20: `ToothCondition` marks (older charts may hold free text). */
    @Prop({ type: [String], default: [] })
    conditions: string[];

    @Prop({ trim: true })
    notes: string;

    @Prop({ type: [ToothDiagnosisSchema], default: [] })
    diagnoses: ToothDiagnosis[];

    /** Newest last. Every change to this tooth appends an entry. */
    @Prop({ type: [ToothStatusChangeSchema], default: [] })
    history: ToothStatusChange[];

    @Prop()
    updatedAt: Date;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    updatedBy: Types.ObjectId;
}

export const ToothRecordSchema = SchemaFactory.createForClass(ToothRecord);

/** The teeth of a chart type the patient was switched away from, kept so a switch never loses data. */
@Schema({ _id: false })
export class ArchivedChart {
    @Prop({ required: true, enum: ['adult', 'pediatric', 'mixed'] })
    chartType: string;

    @Prop({ type: [ToothRecordSchema], default: [] })
    teeth: ToothRecord[];

    @Prop({ required: true })
    archivedAt: Date;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    archivedBy: Types.ObjectId;
}

export const ArchivedChartSchema = SchemaFactory.createForClass(ArchivedChart);

@Schema({ _id: false })
export class ReplacedTooth {
    @Prop({ type: ToothRecordSchema, required: true })
    tooth: ToothRecord;

    @Prop({ required: true })
    replacedAt: Date;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    replacedBy: Types.ObjectId;
}

export const ReplacedToothSchema = SchemaFactory.createForClass(ReplacedTooth);

// Optimistic concurrency: two people saving the same chart used to end in a
// 500 (VersionError) or, worse, one silently overwriting the other.
@Schema({ timestamps: true, optimisticConcurrency: true })
export class DentalRecord {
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

    @Prop({ type: [ToothRecordSchema], default: [] })
    teeth: ToothRecord[];

    @Prop({ enum: ['adult', 'pediatric', 'mixed'], default: 'adult' })
    chartType: string;

    /** Charts without it still use Universal numbers and are converted at startup. */
    @Prop({ enum: ['fdi'], default: 'fdi' })
    numbering: string;

    @Prop({ type: [ArchivedChartSchema], default: [] })
    archivedCharts: ArchivedChart[];

    /**
     * F12, mixed dentition: teeth taken off the chart when the next one erupted
     * (a primary tooth replaced by its permanent successor), kept with their
     * history; undoing an eruption brings them back.
     */
    @Prop({ type: [ReplacedToothSchema], default: [] })
    replacedTeeth: ReplacedTooth[];

    @Prop({ trim: true })
    notes: string;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
    lastUpdatedBy: Types.ObjectId;
}

export const DentalRecordSchema = SchemaFactory.createForClass(DentalRecord);

DentalRecordSchema.index({ clinicId: 1, patientId: 1 }, { unique: true });
