import { ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, FilterQuery, Model, Types } from 'mongoose';
import { Treatment, TreatmentDocument, CODE_INDEX, PriceUnit } from './treatment.schema';
import { TreatmentCategory, TreatmentCategoryDocument } from './treatment-category.schema';
import { DEFAULT_CATALOG, DEFAULT_SECTIONS, DefaultSection, LEGACY_SECTIONS, LEGACY_UNITS, namesFor } from './default-catalog';
import { ToothStatus } from 'src/modules/dental-records/dental-record.schema';
import { runOnce } from 'src/common/migrations/run-once';
import { Currency, errorBody, escapeRegex } from 'src/common/utils';
import {
    CreateTreatmentDto,
    UpdateTreatmentDto,
    QueryTreatmentDto,
    CreateCategoryDto,
    UpdateCategoryDto,
    ReorderCategoriesDto,
} from './dto';

/** Before F19: what the old default items did to a tooth, by their US code (for databases that never ran the backfill). */
const LEGACY_TOOTH_STATUS: Record<string, ToothStatus> = {
    D2330: ToothStatus.FILLED,
    D2391: ToothStatus.FILLED,
    D3310: ToothStatus.ROOT_CANAL,
    D3330: ToothStatus.ROOT_CANAL,
    D7140: ToothStatus.MISSING,
    D7210: ToothStatus.MISSING,
    D7230: ToothStatus.MISSING,
    D2740: ToothStatus.CROWN,
    D6240: ToothStatus.BRIDGE,
    D2962: ToothStatus.VENEER,
};

@Injectable()
export class TreatmentsService implements OnModuleInit {
    private readonly logger = new Logger(TreatmentsService.name);

    constructor(
        @InjectModel(Treatment.name) private readonly treatmentModel: Model<TreatmentDocument>,
        @InjectModel(TreatmentCategory.name) private readonly categoryModel: Model<TreatmentCategoryDocument>,
        @InjectConnection() private readonly connection: Connection,
    ) {}

    /** One-off data fixes; each runs once per database (see `runOnce`). */
    async onModuleInit(): Promise<void> {
        await runOnce(this.connection, '2026-10-treatment-code-unique', this.logger, () => this.makeCodesUnique());
        await runOnce(this.connection, '2026-10-treatment-tooth-status', this.logger, () => this.backfillToothStatus());
        await runOnce(this.connection, '2026-11-treatment-clinic-catalog', this.logger, () => this.migrateToClinicCatalog());
    }

    /**
     * F19. Each clinic gets its own categories (the ten old fixed ones, named
     * in its language); every treatment points at one, gets a price unit, and
     * its name in the clinic's language becomes the main one (the old English
     * name kept as `nameEn`). Plan items and chart work that still carry the
     * old English name follow; invoices keep what was printed.
     */
    async migrateToClinicCatalog(): Promise<number> {
        const raw = this.treatmentModel.collection;
        const legacy = await raw.find({ $or: [{ category: { $exists: true } }, { unit: { $exists: false } }] }).toArray();
        if (!legacy.length) return 0;

        const clinics = await this.connection
            .collection('clinics')
            .find({ _id: { $in: [...new Set(legacy.map((t) => String(t.clinicId)))].map((id) => new Types.ObjectId(id)) } })
            .project({ language: 1 })
            .toArray();
        const langOf = new Map(clinics.map((c) => [String(c._id), (c.language as string) ?? 'hy']));
        const entries = this.connection.collection('treatmententries');

        const byClinic = new Map<string, typeof legacy>();
        for (const t of legacy) byClinic.set(String(t.clinicId), [...(byClinic.get(String(t.clinicId)) ?? []), t]);

        for (const [clinic, items] of byClinic) {
            const clinicId = new Types.ObjectId(clinic);
            const lang = langOf.get(clinic) ?? 'hy';
            const sections = await this.ensureSections(clinicId, LEGACY_SECTIONS, lang);
            for (const t of items) {
                const $set: Record<string, unknown> = {};
                const $unset: Record<string, ''> = {};
                if (t.category !== undefined) {
                    const id = sections.get(t.category) ?? sections.get('general');
                    if (id && !t.categoryId) $set.categoryId = id;
                    $unset.category = '';
                }
                if (!t.unit) $set.unit = LEGACY_UNITS[t.code] ?? PriceUnit.TOOTH;
                const field = lang === 'hy' ? 'nameHy' : lang === 'ru' ? 'nameRu' : undefined;
                const translated: string | undefined = field ? t[field]?.trim() : undefined;
                if (field && translated && translated !== t.name) {
                    $set.name = translated;
                    if (!t.nameEn) $set.nameEn = t.name;
                    $unset[field] = '';
                    await entries.updateMany(
                        { clinicId, treatmentId: t._id, treatmentName: t.name },
                        { $set: { treatmentName: translated } },
                    );
                }
                await raw.updateOne({ _id: t._id }, { $set, ...(Object.keys($unset).length ? { $unset } : {}) });
            }
        }
        return legacy.length;
    }

    /** The clinic's categories for these sections (made when missing, matched by key or name); key → id. */
    private async ensureSections(clinicId: Types.ObjectId, sections: DefaultSection[], lang: string) {
        const existing = await this.categoryModel.find({ clinicId }).lean();
        let order = existing.reduce((max, c) => Math.max(max, c.order ?? 0), -1) + 1;
        const out = new Map<string, Types.ObjectId>();
        for (const section of sections) {
            const name = namesFor(section.names, lang).name;
            const found = existing.find((c) => c.key === section.key) ?? existing.find((c) => c.name.toLowerCase() === name.toLowerCase());
            if (found) {
                out.set(section.key, found._id as Types.ObjectId);
                continue;
            }
            const made = await this.categoryModel.create({ clinicId, name, order: order++, key: section.key });
            out.set(section.key, made._id as Types.ObjectId);
        }
        return out;
    }

    private async clinicLanguage(clinicId: Types.ObjectId): Promise<string> {
        const clinic = await this.connection.collection('clinics').findOne({ _id: clinicId }, { projection: { language: 1 } });
        return (clinic?.language as string) ?? 'hy';
    }

    // ── Categories ───────────────────────────────────────────────────────────

    /** The clinic's categories in order, each with how many treatments use it. */
    async listCategories(clinicId: Types.ObjectId) {
        const [categories, counts] = await Promise.all([
            this.categoryModel.find({ clinicId }).sort({ order: 1, _id: 1 }).lean(),
            this.treatmentModel.aggregate<{ _id: Types.ObjectId; count: number }>([
                { $match: { clinicId, categoryId: { $exists: true } } },
                { $group: { _id: '$categoryId', count: { $sum: 1 } } },
            ]),
        ]);
        const countOf = new Map(counts.map((c) => [String(c._id), c.count]));
        return categories.map((c) => ({ ...c, treatmentCount: countOf.get(String(c._id)) ?? 0 }));
    }

    private async assertCategoryNameFree(clinicId: Types.ObjectId, name: string, exceptId?: Types.ObjectId) {
        const taken = await this.categoryModel.exists({
            clinicId,
            name: new RegExp(`^${escapeRegex(name.trim())}$`, 'i'),
            ...(exceptId ? { _id: { $ne: exceptId } } : {}),
        });
        if (taken) throw new ConflictException(errorBody('categoryNameTaken', `A category named ${name} already exists`));
    }

    private async getCategory(clinicId: Types.ObjectId, id: Types.ObjectId | string) {
        const category = await this.categoryModel.findOne({ _id: id, clinicId });
        if (!category) throw new NotFoundException(errorBody('categoryNotFound', 'Category not found'));
        return category;
    }

    async createCategory(clinicId: Types.ObjectId, dto: CreateCategoryDto) {
        await this.assertCategoryNameFree(clinicId, dto.name);
        const last = await this.categoryModel.findOne({ clinicId }).sort({ order: -1 }).select('order').lean();
        return this.categoryModel.create({ clinicId, name: dto.name, order: (last?.order ?? -1) + 1 });
    }

    async updateCategory(clinicId: Types.ObjectId, id: Types.ObjectId, dto: UpdateCategoryDto) {
        const category = await this.getCategory(clinicId, id);
        if (dto.name !== undefined) {
            await this.assertCategoryNameFree(clinicId, dto.name, id);
            category.name = dto.name;
        }
        if (dto.isActive !== undefined) category.isActive = dto.isActive;
        return category.save();
    }

    /** The ids in their new order; ids left out keep their place after them. */
    async reorderCategories(clinicId: Types.ObjectId, dto: ReorderCategoriesDto) {
        const ids = [...new Set(dto.ids)];
        const found = await this.categoryModel.countDocuments({ clinicId, _id: { $in: ids } });
        if (found !== ids.length) throw new NotFoundException(errorBody('categoryNotFound', 'Category not found'));
        const rest = await this.categoryModel
            .find({ clinicId, _id: { $nin: ids } })
            .sort({ order: 1, _id: 1 })
            .select('_id')
            .lean();
        const all = [...ids, ...rest.map((c) => String(c._id))];
        await this.categoryModel.bulkWrite(
            all.map((id, order) => ({ updateOne: { filter: { _id: new Types.ObjectId(id), clinicId }, update: { $set: { order } } } })),
        );
        return this.listCategories(clinicId);
    }

    /** Only an empty category can go; one in use can be hidden instead. */
    async deleteCategory(clinicId: Types.ObjectId, id: Types.ObjectId) {
        await this.getCategory(clinicId, id);
        const inUse = await this.treatmentModel.countDocuments({ clinicId, categoryId: id });
        if (inUse) {
            throw new ConflictException(errorBody('categoryInUse', `${inUse} treatments use this category`));
        }
        await this.categoryModel.deleteOne({ _id: id, clinicId });
        return { deleted: true };
    }

    private async assertCategoryOf(clinicId: Types.ObjectId, categoryId?: string) {
        if (categoryId) await this.getCategory(clinicId, categoryId);
    }

    /**
     * Codes become unique per clinic. Existing duplicates (the demo seed and
     * the register seed both used the same codes) get a `-2`, `-3` suffix so
     * the index can be built; the old non-unique index is dropped.
     */
    private async makeCodesUnique(): Promise<number> {
        const collection = this.treatmentModel.collection;
        const duplicates = await collection
            .aggregate<{ ids: Types.ObjectId[]; code: string }>([
                { $match: { code: { $type: 'string', $gt: '' } } },
                { $sort: { createdAt: 1, _id: 1 } },
                { $group: { _id: { clinicId: '$clinicId', code: { $toUpper: '$code' } }, ids: { $push: '$_id' } } },
                { $match: { 'ids.1': { $exists: true } } },
                { $project: { ids: 1, code: '$_id.code' } },
            ])
            .toArray();

        let renamed = 0;
        for (const { ids, code } of duplicates) {
            for (const [i, id] of ids.slice(1).entries()) {
                await collection.updateOne({ _id: id }, { $set: { code: `${code}-${i + 2}` } });
                this.logger.warn(`Treatment ${id}: duplicate code ${code} renamed to ${code}-${i + 2}`);
                renamed++;
            }
        }
        // Stored codes were not upper-cased before.
        await collection.updateMany({ code: { $type: 'string', $regex: /[a-z]/ } }, [
            { $set: { code: { $toUpper: '$code' } } },
        ]);

        const indexes = await collection.indexes();
        const legacy = indexes.find((i) => i.name === 'clinicId_1_code_1');
        if (legacy) await collection.dropIndex('clinicId_1_code_1');
        if (!indexes.some((i) => i.name === CODE_INDEX)) {
            await collection.createIndex(
                { clinicId: 1, code: 1 },
                { name: CODE_INDEX, unique: true, partialFilterExpression: { code: { $type: 'string', $gt: '' } } },
            );
        }
        return renamed;
    }

    /** Default catalogue items learn what they do to a tooth (filling → filled), by code. */
    private async backfillToothStatus(): Promise<number> {
        let changed = 0;
        for (const [code, toothStatus] of Object.entries(LEGACY_TOOTH_STATUS)) {
            const res = await this.treatmentModel.updateMany(
                { code, isCustom: false, toothStatus: { $exists: false } },
                { $set: { toothStatus } },
            );
            changed += res.modifiedCount;
        }
        return changed;
    }

    /**
     * Optional text fields: an empty string means "clear it". Editing used to
     * drop empty fields, so a description or translation could never be removed.
     */
    private toUpdate(dto: UpdateTreatmentDto) {
        const $set: Record<string, unknown> = {};
        const $unset: Record<string, ''> = {};
        for (const [key, value] of Object.entries(dto)) {
            if (value === undefined) continue;
            if (value === '' && key !== 'name') $unset[key] = '';
            else $set[key] = value;
        }
        return { $set, ...(Object.keys($unset).length ? { $unset } : {}) };
    }

    private async assertCodeFree(clinicId: Types.ObjectId, code: string | undefined, exceptId?: Types.ObjectId) {
        if (!code) return;
        const taken = await this.treatmentModel.exists({
            clinicId,
            code,
            ...(exceptId ? { _id: { $ne: exceptId } } : {}),
        });
        if (taken) throw this.codeTaken(code);
    }

    private codeTaken(code?: string) {
        return new ConflictException(
            errorBody('treatmentCodeTaken', `Another treatment already uses code ${code ?? ''}`.trim()),
        );
    }

    /** Runs a write; the unique index still catches a race past `assertCodeFree`. */
    private async guardCode<T>(code: string | undefined, write: () => Promise<T>): Promise<T> {
        try {
            return await write();
        } catch (err) {
            if ((err as { code?: number })?.code === 11000) throw this.codeTaken(code);
            throw err;
        }
    }

    async create(clinicId: Types.ObjectId, dto: CreateTreatmentDto): Promise<TreatmentDocument> {
        const { $set } = this.toUpdate(dto);
        await this.assertCategoryOf(clinicId, dto.categoryId);
        await this.assertCodeFree(clinicId, dto.code);
        return this.guardCode(dto.code, () =>
            this.treatmentModel.create({ ...$set, clinicId, isCustom: dto.isCustom ?? true }),
        );
    }

    /**
     * Treatments for a clinic: search (name in any language, code,
     * description), category, active filter, pagination. Pickers ask for
     * `isActive=true`; the catalogue page shows both. Sorted like the
     * catalogue reads: by the clinic's category order, then code (101 before
     * 1001), then name.
     */
    async findAll(clinicId: Types.ObjectId, query: QueryTreatmentDto) {
        const { categoryId, search, isActive, page = 1, limit = 20 } = query;
        const skip = (page - 1) * limit;

        const filter: FilterQuery<TreatmentDocument> = { clinicId };

        if (categoryId) {
            filter.categoryId = new Types.ObjectId(categoryId);
        }

        if (typeof isActive === 'boolean') {
            filter.isActive = isActive;
        }

        if (search?.trim()) {
            const regex = new RegExp(escapeRegex(search.trim()), 'i');
            filter.$or = [
                { name: regex },
                { nameEn: regex },
                { nameHy: regex },
                { nameRu: regex },
                { code: regex },
                { description: regex },
            ];
        }

        const [treatments, total] = await Promise.all([
            this.treatmentModel
                .aggregate([
                    { $match: filter },
                    { $lookup: { from: 'treatment_categories', localField: 'categoryId', foreignField: '_id', as: '_cat' } },
                    {
                        $addFields: {
                            _catOrder: { $ifNull: [{ $arrayElemAt: ['$_cat.order', 0] }, 1e9] },
                            _noCode: { $cond: [{ $gt: ['$code', ''] }, 0, 1] },
                        },
                    },
                    { $sort: { isActive: -1, _catOrder: 1, _noCode: 1, code: 1, name: 1, _id: 1 } },
                    { $skip: skip },
                    { $limit: limit },
                    { $project: { _cat: 0, _catOrder: 0, _noCode: 0 } },
                ])
                .collation({ locale: 'en', numericOrdering: true }),
            this.treatmentModel.countDocuments(filter),
        ]);

        return {
            data: treatments,
            pagination: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
            },
        };
    }

    /**
     * Find a single treatment by ID, scoped to a clinic.
     */
    async findById(clinicId: Types.ObjectId, treatmentId: Types.ObjectId): Promise<TreatmentDocument> {
        const treatment = await this.treatmentModel.findOne({
            _id: treatmentId,
            clinicId,
        });

        if (!treatment) {
            throw new NotFoundException(errorBody('treatmentNotFound', 'Treatment not found'));
        }

        return treatment;
    }

    /** Only fields present in the DTO change; an empty optional field is cleared. */
    async update(
        clinicId: Types.ObjectId,
        treatmentId: Types.ObjectId,
        dto: UpdateTreatmentDto,
    ): Promise<TreatmentDocument> {
        await this.assertCategoryOf(clinicId, dto.categoryId);
        await this.assertCodeFree(clinicId, dto.code, treatmentId);
        const treatment = await this.guardCode(dto.code, () =>
            this.treatmentModel.findOneAndUpdate({ _id: treatmentId, clinicId }, this.toUpdate(dto), {
                new: true,
                runValidators: true,
            }),
        );

        if (!treatment) {
            throw new NotFoundException(errorBody('treatmentNotFound', 'Treatment not found'));
        }

        return treatment;
    }

    /**
     * Hide a treatment from pickers. Past appointments, chart entries and
     * invoices keep pointing at it, so it is never deleted; `reactivate`
     * brings it back.
     */
    async setActive(clinicId: Types.ObjectId, treatmentId: Types.ObjectId, isActive: boolean): Promise<TreatmentDocument> {
        const treatment = await this.treatmentModel.findOneAndUpdate(
            { _id: treatmentId, clinicId },
            { $set: { isActive } },
            { new: true },
        );

        if (!treatment) {
            throw new NotFoundException(errorBody('treatmentNotFound', 'Treatment not found'));
        }

        return treatment;
    }

    /**
     * The default catalogue for a clinic with an empty one (also done on
     * register): names in the clinic's language, its sections as the clinic's
     * categories (made when missing).
     */
    async seedDefaultTreatments(clinicId: Types.ObjectId): Promise<{ created: number; message: string }> {
        const existingCount = await this.treatmentModel.countDocuments({ clinicId });

        if (existingCount > 0) {
            return {
                created: 0,
                message: `Clinic already has ${existingCount} treatments. Seeding skipped.`,
            };
        }

        const lang = await this.clinicLanguage(clinicId);
        const sections = await this.ensureSections(clinicId, DEFAULT_SECTIONS, lang);
        const result = await this.treatmentModel.insertMany(
            DEFAULT_CATALOG.map((item) => ({
                ...namesFor(item.names, lang),
                clinicId,
                categoryId: sections.get(item.section),
                code: item.code,
                unit: item.unit,
                duration: item.duration,
                price: { amount: item.price, currency: Currency.AMD },
                ...(item.toothStatus ? { toothStatus: item.toothStatus } : {}),
                isCustom: false,
                isActive: true,
            })),
        );

        return {
            created: result.length,
            message: `Successfully seeded ${result.length} default treatments.`,
        };
    }
}
