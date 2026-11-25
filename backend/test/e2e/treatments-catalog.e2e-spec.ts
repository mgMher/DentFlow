import { Types } from 'mongoose';
import { TreatmentsService } from 'src/modules/treatments/treatments.service';
import { Clinic, Staff, startApp, TestApp } from './app';

/** F19: the catalogue in the clinic's language, the clinic's own categories, price per tooth / jaw / visit. */
describe('Treatment catalogue (e2e)', () => {
    let t: TestApp;
    let C: Clinic;
    let dentist: Staff;

    beforeAll(async () => {
        t = await startApp();
        C = await t.registerClinic('Catalog');
        dentist = await t.addStaff(C, 'dentist', 'CatDoc');
    });
    afterAll(() => t.close());

    const all = async (token: string, query = '') => (await t.api.get(`/treatments?limit=100${query}`, token)).data.data as any[];

    it('a new clinic starts from the Armenian catalogue: numbered codes, its own sections, prices per unit', async () => {
        const categories = (await t.api.get('/treatments/categories', C.token)).data;
        expect(categories.map((c: any) => c.name)).toEqual([
            'Խորհրդատվություն և ախտորոշում',
            'Թերապիա',
            'Էնդոդոնտիա',
            'Վիրաբուժություն',
            'Պրոթեզավորում',
            'Իմպլանտոլոգիա',
            'Օրթոդոնտիա',
            'Հիգիենա և սպիտակեցում',
            'Մանկական ստոմատոլոգիա',
        ]);
        expect(categories.every((c: any) => c.treatmentCount > 0)).toBe(true);

        const items = await all(C.token);
        expect(items.length).toBeGreaterThan(50);
        // Read in catalogue order: sections first, codes within them.
        expect(items.slice(0, 3).map((i) => i.code)).toEqual(['101', '102', '103']);
        expect(items.every((i) => /^\d{3}$/.test(i.code))).toBe(true);

        const consult = items.find((i) => i.code === '101');
        expect(consult).toMatchObject({ name: 'Առաջնային խորհրդատվություն', nameEn: 'Initial consultation', unit: 'visit' });
        expect(consult.nameHy).toBeUndefined();
        expect(consult.categoryId).toBe(categories[0]._id);
        expect(items.find((i) => i.code === '601')).toMatchObject({ unit: 'tooth', toothStatus: 'implant', price: { amount: 220000, currency: 'AMD' } });
        expect(items.find((i) => i.code === '702')).toMatchObject({ unit: 'jaw' });

        // Search finds the Armenian item by its English or Russian name too.
        expect((await all(C.token, '&search=wisdom')).map((i) => i.code)).toEqual(['403', '404']);
        expect((await all(C.token, `&search=${encodeURIComponent('мудрости')}`)).map((i) => i.code)).toEqual(['403', '404']);
        expect((await all(C.token, `&categoryId=${categories[5]._id}`)).every((i) => i.code.startsWith('6'))).toBe(true);
    });

    it("a Russian-speaking clinic's catalogue is in Russian", async () => {
        const R = await t.registerClinic('Russian');
        const db = t.db();
        await db.collection('treatments').deleteMany({ clinicId: new Types.ObjectId(R.clinicId) });
        await db.collection('treatment_categories').deleteMany({ clinicId: new Types.ObjectId(R.clinicId) });
        await db.collection('clinics').updateOne({ _id: new Types.ObjectId(R.clinicId) }, { $set: { language: 'ru' } });

        expect((await t.api.post('/treatments/seed-defaults', R.token)).status).toBe(201);
        const items = await all(R.token);
        expect(items.find((i) => i.code === '401')).toMatchObject({ name: 'Удаление зуба (простое)', nameHy: 'Ատամի հեռացում (պարզ)', nameEn: 'Tooth extraction (simple)' });
        expect((await t.api.get('/treatments/categories', R.token)).data[0].name).toBe('Консультации и диагностика');
    });

    it('the admin adds, renames, reorders, hides and deletes categories; one in use cannot be deleted', async () => {
        const created = await t.api.post('/treatments/categories', C.token, { name: 'Laser' });
        expect(created.status).toBe(201);
        const laser = created.data;
        expect((await t.api.post('/treatments/categories', C.token, { name: 'laser' })).body.code).toBe('categoryNameTaken');
        expect((await t.api.post('/treatments/categories', dentist.token, { name: 'Mine' })).status).toBe(403);

        const renamed = await t.api.patch(`/treatments/categories/${laser._id}`, C.token, { name: 'Լազեր' });
        expect(renamed.data.name).toBe('Լազեր');
        expect((await t.api.patch(`/treatments/categories/${laser._id}`, C.token, { name: 'Թերապիա' })).body.code).toBe('categoryNameTaken');

        // Moved to the top; the others keep their order after it.
        const before = (await t.api.get('/treatments/categories', C.token)).data;
        const reordered = (await t.api.put('/treatments/categories/order', C.token, { ids: [laser._id] })).data;
        expect(reordered.map((c: any) => c._id)).toEqual([laser._id, ...before.filter((c: any) => c._id !== laser._id).map((c: any) => c._id)]);

        // A treatment in it; the catalogue now lists it first.
        const item = (await t.api.post('/treatments', C.token, { name: 'Լազերային սպիտակեցում', categoryId: laser._id, code: '850', price: { amount: 70000 } })).data;
        expect((await all(C.token))[0]._id).toBe(item._id);

        const inUse = await t.api.del(`/treatments/categories/${laser._id}`, C.token);
        expect(inUse.status).toBe(409);
        expect(inUse.body.code).toBe('categoryInUse');

        const hidden = await t.api.patch(`/treatments/categories/${laser._id}`, C.token, { isActive: false });
        expect(hidden.data.isActive).toBe(false);

        // Without a category the treatment goes last; the empty category can go.
        expect((await t.api.patch(`/treatments/${item._id}`, C.token, { categoryId: '' })).data.categoryId).toBeUndefined();
        expect((await t.api.del(`/treatments/categories/${laser._id}`, C.token)).status).toBe(200);
        const list = await all(C.token);
        expect(list[list.length - 1]._id).toBe(item._id);

        // Another clinic's category is refused.
        const other = await t.registerClinic('Other');
        const foreign = (await t.api.get('/treatments/categories', other.token)).data[0]._id;
        expect((await t.api.post('/treatments', C.token, { name: 'X', categoryId: foreign })).body.code).toBe('categoryNotFound');
    });

    it('the quantity follows the price unit: per tooth, per jaw touched, once per visit', async () => {
        const items = await all(C.token);
        const byCode = (code: string) => items.find((i) => i.code === code);
        const p = await t.addPatient(C.token, 'Units');
        const plan = (await t.api.post('/treatment-plans', dentist.token, { patientId: p._id, title: 'Units' })).data;
        const add = async (code: string, teeth: number[]) => {
            const tr = byCode(code);
            const res = (await t.api.post(`/treatment-plans/${plan._id}/items`, dentist.token, { treatmentId: tr._id, treatmentName: tr.name, teeth, cost: tr.price.amount })).data;
            return res.items.find((i: any) => i.treatmentId === tr._id || i.treatmentId?._id === tr._id);
        };
        expect((await add('202', [16, 26, 36])).quantity).toBe(3); // per tooth
        expect((await add('802', [16, 26, 36])).quantity).toBe(2); // per jaw: upper and lower
        expect((await add('706', [33, 43])).quantity).toBe(1); // per jaw: lower only
        expect((await add('801', [16, 26, 36])).quantity).toBe(1); // per visit
        expect((await add('801', [])).quantity).toBe(1);

        const scaling = byCode('802');
        const entry = (
            await t.api.post(`/dental-records/${p._id}/treatment-entry`, dentist.token, {
                treatmentId: scaling._id,
                treatmentName: scaling.name,
                status: 'done',
                teeth: [11, 41, 51],
                cost: scaling.price.amount,
            })
        ).data;
        expect(entry.quantity).toBe(2);
    });

    it('an existing clinic is migrated: names in its language, its own categories, units by the old codes', async () => {
        const M = await t.registerClinic('Legacy');
        const clinicId = new Types.ObjectId(M.clinicId);
        const db = t.db();
        await db.collection('treatments').deleteMany({ clinicId });
        await db.collection('treatment_categories').deleteMany({ clinicId });
        const { insertedIds } = await db.collection('treatments').insertMany([
            { clinicId, name: 'Tooth Filling', nameHy: 'Ատամի լցում', nameRu: 'Пломбирование', category: 'general', code: 'D2140', duration: 45, price: { amount: 15000, currency: 'AMD' }, isCustom: false, isActive: true },
            { clinicId, name: 'Dental Examination', nameHy: 'Ատամնաբուժական զննում', category: 'diagnostic', code: 'D0150', duration: 20, price: { amount: 5000, currency: 'AMD' }, isCustom: false, isActive: true },
            { clinicId, name: 'Custom thing', category: 'cosmetic', duration: 30, price: { amount: 1000, currency: 'AMD' }, isCustom: true, isActive: true },
        ]);
        const p = await t.addPatient(M.token, 'Legacy');
        const entry = (
            await t.api.post(`/dental-records/${p._id}/treatment-entry`, M.token, { treatmentId: String(insertedIds[0]), treatmentName: 'Tooth Filling', status: 'planned', teeth: [36], cost: 15000, dentistId: (await t.addStaff(M, 'dentist', 'LegacyDoc')).authId })
        ).data;

        await t.app.get(TreatmentsService).migrateToClinicCatalog();

        const categories = (await t.api.get('/treatments/categories', M.token)).data;
        expect(categories).toHaveLength(10);
        const nameOf = (id: string) => categories.find((c: any) => c._id === id)?.name;
        const items = await all(M.token);
        const filling = items.find((i) => i.code === 'D2140');
        expect(filling).toMatchObject({ name: 'Ատամի լցում', nameEn: 'Tooth Filling', nameRu: 'Пломбирование', unit: 'tooth' });
        expect(filling.nameHy).toBeUndefined();
        expect(filling.category).toBeUndefined();
        expect(nameOf(filling.categoryId)).toBe('Թերապիա');
        expect(items.find((i) => i.code === 'D0150')).toMatchObject({ name: 'Ատամնաբուժական զննում', unit: 'visit' });
        // No Armenian name: the English one stays the main one.
        const custom = items.find((i) => i.name === 'Custom thing');
        expect(nameOf(custom.categoryId)).toBe('Էսթետիկ ստոմատոլոգիա');

        // Planned work on the chart follows the new name.
        const stored = await db.collection('treatmententries').findOne({ _id: new Types.ObjectId(entry._id) });
        expect(stored?.treatmentName).toBe('Ատամի լցում');

        // Running it again changes nothing.
        expect(await t.app.get(TreatmentsService).migrateToClinicCatalog()).toBe(0);
    });
});
