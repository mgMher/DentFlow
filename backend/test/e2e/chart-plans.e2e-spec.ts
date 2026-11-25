import { Types } from 'mongoose';
import { TreatmentPlansService } from 'src/modules/dental-records/treatment-plans.service';
import { Clinic, Staff, startApp, TestApp } from './app';

/** F20: planned chart work in plans, new tooth states and marks, several teeth at once, ICD-10 diagnoses. */
describe('Chart and plans (e2e)', () => {
    let t: TestApp;
    let C: Clinic;
    let dentist: Staff, recep: Staff;

    beforeAll(async () => {
        t = await startApp();
        C = await t.registerClinic('Chart20');
        dentist = await t.addStaff(C, 'dentist', 'ChartDoc');
        recep = await t.addStaff(C, 'receptionist');
    });
    afterAll(() => t.close());

    const chartOf = async (patientId: string) => (await t.api.get(`/dental-records/${patientId}/chart`, dentist.token)).data;
    const toothOf = (chart: any, n: number) => chart.teeth.find((x: any) => x.toothNumber === n);
    const plan = (patientId: string, body: Record<string, unknown>, token = dentist.token) =>
        t.api.post(`/dental-records/${patientId}/treatment-entry`, token, { status: 'planned', ...body });

    it('planned chart work goes into the newest draft plan, else a new "Current plan"', async () => {
        const p = await t.addPatient(C.token, 'Planned');
        const first = await plan(p._id, { treatmentName: 'Crown', teeth: [16], cost: 60000 });
        expect(first.status).toBe(201);
        expect(first.data.planId).toMatchObject({ title: 'Ընթացիկ պլան', status: 'draft' });
        const second = (await plan(p._id, { treatmentName: 'Filling', teeth: [36, 37] })).data;
        expect(second.planId._id).toBe(first.data.planId._id);
        expect(second.cost).toBe(0);

        const plans = (await t.api.get(`/treatment-plans?patientId=${p._id}`, dentist.token)).data;
        const list = plans.data ?? plans;
        expect(list).toHaveLength(1);
        const full = (await t.api.get(`/treatment-plans/${first.data.planId._id}`, dentist.token)).data;
        expect(full.summary).toMatchObject({ items: 2, total: 60000 });

        // The chart marks the teeth with open planned work.
        expect((await chartOf(p._id)).plannedTeeth).toEqual([16, 36, 37]);

        // A named plan: another patient's is refused; a presented one can't take items.
        const other = await t.addPatient(C.token, 'Other');
        const otherPlan = (await t.api.post('/treatment-plans', dentist.token, { patientId: other._id, title: 'Theirs' })).data;
        expect((await plan(p._id, { treatmentName: 'X', planId: otherPlan._id })).body.code).toBe('treatmentPlanNotFound');
        await t.api.patch(`/treatment-plans/${first.data.planId._id}/present`, dentist.token, {});
        expect((await plan(p._id, { treatmentName: 'X', planId: first.data.planId._id })).body.code).toBe('planNotEditable');

        // With no draft left a new "Current plan" is made; an admin must name its dentist.
        expect((await plan(p._id, { treatmentName: 'Implant', teeth: [46] }, C.token)).body.code).toBe('planDentistRequired');
        const third = (await plan(p._id, { treatmentName: 'Implant', teeth: [46], dentistId: dentist.authId }, C.token)).data;
        expect(third.planId._id).not.toBe(first.data.planId._id);

        // Done straight from the chart, as before.
        const done = await t.api.patch(`/dental-records/${p._id}/treatment-entry/${third._id}/complete`, dentist.token, {});
        expect(done.status).toBe(200);
        expect((await chartOf(p._id)).plannedTeeth).toEqual([16, 36, 37]);
    });

    it('new states clear the surfaces, a temporary filling is a surface finding, marks combine with one mobility grade', async () => {
        const p = await t.addPatient(C.token, 'States');
        const url = `/dental-records/${p._id}/tooth`;
        await t.api.patch(url, dentist.token, { toothNumber: 26, status: 'decayed', surfaces: [{ surface: 'occlusal', status: 'decayed' }] });
        const root = (await t.api.patch(url, dentist.token, { toothNumber: 26, status: 'residual_root' })).data;
        expect(toothOf(root, 26)).toMatchObject({ status: 'residual_root', surfaces: [] });
        expect(toothOf((await t.api.patch(url, dentist.token, { toothNumber: 38, status: 'impacted' })).data, 38).status).toBe('impacted');

        const temp = (await t.api.patch(url, dentist.token, { toothNumber: 46, surfaces: [{ surface: 'occlusal', status: 'temporary' }] })).data;
        expect(toothOf(temp, 46).surfaces).toEqual([{ surface: 'occlusal', status: 'temporary' }]);

        const marked = (await t.api.patch(url, dentist.token, { toothNumber: 11, conditions: ['fracture', 'periapical_lesion', 'mobility_2', 'abrasion'] })).data;
        expect(toothOf(marked, 11).conditions).toEqual(['fracture', 'periapical_lesion', 'mobility_2', 'abrasion']);
        expect((await t.api.patch(url, dentist.token, { toothNumber: 11, conditions: ['mobility_1', 'mobility_3'] })).body.code).toBe('oneMobilityGrade');
        expect((await t.api.patch(url, dentist.token, { toothNumber: 11, conditions: ['wobbly'] })).status).toBe(400);
        expect(toothOf(await chartOf(p._id), 11).history.length).toBe(1);
    });

    it('several teeth at once: a state, a mark', async () => {
        const p = await t.addPatient(C.token, 'Several');
        const url = `/dental-records/${p._id}/teeth`;
        const missing = (await t.api.patch(url, dentist.token, { teeth: [18, 28, 38, 48].map((toothNumber) => ({ toothNumber, status: 'missing' })) })).data;
        expect([18, 28, 38, 48].map((n) => toothOf(missing, n).status)).toEqual(['missing', 'missing', 'missing', 'missing']);
        const mobile = (await t.api.patch(url, dentist.token, { teeth: [31, 41].map((toothNumber) => ({ toothNumber, conditions: ['mobility_1'] })) })).data;
        expect(toothOf(mobile, 31).conditions).toEqual(['mobility_1']);
        expect(toothOf(mobile, 41).conditions).toEqual(['mobility_1']);
    });

    it('ICD-10 diagnoses: the list, on several teeth, resolved, removed; clinicians only', async () => {
        const codes = (await t.api.get('/dental-records/diagnosis-codes', recep.token)).data;
        expect(codes.find((c: any) => c.code === 'K02.1')).toEqual({ code: 'K02.1', group: 'K02', hy: 'Դենտինի կարիես', ru: 'Кариес дентина', en: 'Caries of dentine' });
        expect(codes.every((c: any) => /^K0[0-8]\.\d$/.test(c.code))).toBe(true);

        const p = await t.addPatient(C.token, 'Diagnosis');
        const url = `/dental-records/${p._id}/diagnoses`;
        const added = await t.api.post(url, dentist.token, { teeth: [36, 37], code: 'K02.1', notes: 'Deep' });
        expect(added.status).toBe(201);
        const d36 = toothOf(added.data, 36).diagnoses[0];
        expect(d36).toMatchObject({ code: 'K02.1', notes: 'Deep', dentistId: dentist.authId });
        expect(toothOf(added.data, 37).diagnoses[0].code).toBe('K02.1');

        expect((await t.api.post(url, dentist.token, { teeth: [36], code: 'J45' })).status).toBe(400);
        expect((await t.api.post(url, dentist.token, { teeth: [85], code: 'K02.1' })).body.code).toBe('toothNotInChart');
        expect((await t.api.post(url, recep.token, { teeth: [36], code: 'K02.1' })).status).toBe(403);

        const resolved = (await t.api.patch(`${url}/${d36._id}/resolve`, dentist.token, { resolved: true })).data;
        expect(toothOf(resolved, 36).diagnoses[0].resolvedAt).toBeTruthy();
        const history = (await t.api.get(`/dental-records/${p._id}/tooth/36/history`, dentist.token)).data;
        expect(history.current.diagnoses[0]).toMatchObject({ code: 'K02.1', dentistId: { firstName: 'ChartDoc' }, resolvedBy: { firstName: 'ChartDoc' } });
        const reopened = (await t.api.patch(`${url}/${d36._id}/resolve`, dentist.token, { resolved: false })).data;
        expect(toothOf(reopened, 36).diagnoses[0].resolvedAt).toBeUndefined();

        const removed = (await t.api.del(`${url}/${d36._id}`, dentist.token)).data;
        expect(toothOf(removed, 36).diagnoses).toEqual([]);
        expect(toothOf(removed, 37).diagnoses).toHaveLength(1);
        expect((await t.api.del(`${url}/${d36._id}`, dentist.token)).body.code).toBe('diagnosisNotFound');
    });

    it('planned work recorded before F20 is moved into one "Current plan" per patient', async () => {
        const p = await t.addPatient(C.token, 'Legacy');
        const db = t.db();
        const base = { clinicId: new Types.ObjectId(C.clinicId), patientId: new Types.ObjectId(p._id), dentistId: new Types.ObjectId(dentist.authId), status: 'planned', quantity: 1, surfaces: [], images: [] };
        await db.collection('treatmententries').insertMany([
            { ...base, treatmentName: 'Old crown', teeth: [14], cost: 50000, date: new Date('2026-01-01') },
            { ...base, treatmentName: 'Old filling', teeth: [15], date: new Date('2026-01-02') },
        ]);
        expect(await t.app.get(TreatmentPlansService).movePlannedIntoPlans()).toBe(2);

        const plans = (await t.api.get(`/treatment-plans?patientId=${p._id}`, dentist.token)).data;
        const list = plans.data ?? plans;
        expect(list).toHaveLength(1);
        expect(list[0]).toMatchObject({ title: 'Ընթացիկ պլան', status: 'draft' });
        const full = (await t.api.get(`/treatment-plans/${list[0]._id}`, dentist.token)).data;
        expect(full.summary).toMatchObject({ items: 2, total: 50000 });
        expect(await t.app.get(TreatmentPlansService).movePlannedIntoPlans()).toBe(0);
    });
});
