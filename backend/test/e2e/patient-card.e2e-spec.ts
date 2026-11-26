import { Types } from 'mongoose';
import { at, Clinic, Staff, startApp, TestApp } from './app';

/** F21: treating dentist, the patient list's balance / next visit, filters (debt, recall, birthday, dentist), the admin export. */
describe('Patient card and list (e2e)', () => {
    let t: TestApp;
    let C: Clinic;
    let dentist: Staff, other: Staff, recep: Staff, assistant: Staff;

    beforeAll(async () => {
        t = await startApp();
        C = await t.registerClinic('Card');
        dentist = await t.addStaff(C, 'dentist', 'CardDoc');
        other = await t.addStaff(C, 'dentist', 'OtherDoc');
        recep = await t.addStaff(C, 'receptionist');
        assistant = await t.addStaff(C, 'assistant');
    });
    afterAll(() => t.close());

    const list = async (token: string, query = '') => (await t.api.get(`/patients?limit=100${query}`, token)).data.data as any[];
    const ids = (rows: any[]) => rows.map((r) => r._id).sort();
    const setPatient = (id: string, $set: Record<string, unknown>) =>
        t.db().collection('patients').updateOne({ _id: new Types.ObjectId(id) }, { $set });

    it('a treating dentist: set, checked, cleared, and filled by the first completed visit', async () => {
        const p = await t.addPatient(C.token, 'Treated');
        const set = await t.api.patch(`/patients/${p._id}`, recep.token, { dentistId: dentist.authId });
        expect(set.status).toBe(200);
        expect((await t.api.get(`/patients/${p._id}`, recep.token)).data.dentistId).toMatchObject({ firstName: 'CardDoc' });
        expect((await t.api.patch(`/patients/${p._id}`, recep.token, { dentistId: recep.authId })).status).toBeGreaterThanOrEqual(400);
        expect(ids(await list(recep.token, `&dentistId=${dentist.authId}`))).toContain(p._id);

        await t.api.patch(`/patients/${p._id}`, recep.token, { dentistId: null });
        expect((await t.api.get(`/patients/${p._id}`, recep.token)).data.dentistId).toBeUndefined();

        // The first completed visit names its dentist; a later one by someone else doesn't replace it.
        const visit = async (doc: Staff, day: number) => {
            const a = (await t.api.post('/appointments', recep.token, { patientId: p._id, dentistId: doc.authId, startTime: at(day, 9), endTime: at(day, 10), allowOutsideHours: true })).data;
            await t.api.patch(`/appointments/${a._id}/status`, doc.token, { status: 'in_progress' });
            const done = await t.api.patch(`/appointments/${a._id}/status`, doc.token, { status: 'completed' });
            expect(done.status).toBe(200);
        };
        await visit(other, -3);
        await visit(dentist, -2);
        expect((await t.api.get(`/patients/${p._id}`, recep.token)).data.dentistId).toMatchObject({ firstName: 'OtherDoc' });
    });

    it('each row has its next visit and balance (not for assistants); the debt filter', async () => {
        const owes = await t.addPatient(C.token, 'Owes');
        const credit = await t.addPatient(C.token, 'Credit');
        const clear = await t.addPatient(C.token, 'Clear');
        const inv = (await t.api.post('/billing/invoices', recep.token, { patientId: owes._id, items: [{ description: 'Crown', unitPrice: 10000 }], issue: true })).data;
        await t.api.post(`/billing/invoices/${inv._id}/payments`, recep.token, { method: 'cash', amount: 3000 });
        expect((await t.api.post(`/billing/patients/${credit._id}/payments`, recep.token, { method: 'cash', amount: 5000 })).status).toBe(201);
        const booked = (await t.api.post('/appointments', recep.token, { patientId: clear._id, dentistId: dentist.authId, startTime: at(5, 9), endTime: at(5, 10), allowOutsideHours: true })).data;

        const rows = await list(recep.token);
        const row = (id: string) => rows.find((r) => r._id === id);
        expect(row(owes._id)).toMatchObject({ balance: 7000, currency: 'AMD', nextVisit: null });
        expect(row(credit._id).balance).toBe(-5000);
        expect(row(clear._id)).toMatchObject({ balance: 0, nextVisit: { appointmentId: booked._id } });

        const forAssistant = (await list(assistant.token)).find((r) => r._id === owes._id);
        expect(forAssistant.balance).toBeUndefined();
        expect(forAssistant.nextVisit).toBeNull();

        // The card's header.
        expect((await t.api.get(`/patients/${clear._id}/summary`, recep.token)).data).toMatchObject({
            balance: 0,
            nextVisit: { appointmentId: booked._id, dentist: { firstName: 'CardDoc' } },
        });
        expect((await t.api.get(`/patients/${owes._id}/summary`, assistant.token)).data).toEqual({ nextVisit: null });

        expect(ids(await list(recep.token, '&debt=true'))).toEqual([owes._id]);
        // Assistants don't see money, so the filter does nothing for them.
        expect((await list(assistant.token, '&debt=true')).length).toBeGreaterThan(1);
    });

    it('recall: last visit 6+ months ago and nothing booked; never seen is left out', async () => {
        const old = new Date();
        old.setMonth(old.getMonth() - 8);
        const due = await t.addPatient(C.token, 'Due');
        const bookedAgain = await t.addPatient(C.token, 'Booked');
        const recent = await t.addPatient(C.token, 'Recent');
        const never = await t.addPatient(C.token, 'Never');
        await setPatient(due._id, { lastVisit: old });
        await setPatient(bookedAgain._id, { lastVisit: old });
        await setPatient(recent._id, { lastVisit: new Date(Date.now() - 30 * 86_400_000) });
        await t.api.post('/appointments', recep.token, { patientId: bookedAgain._id, dentistId: dentist.authId, startTime: at(7, 9), endTime: at(7, 10), allowOutsideHours: true });

        const recall = ids(await list(recep.token, '&recall=true'));
        expect(recall).toContain(due._id);
        expect(recall).not.toContain(bookedAgain._id);
        expect(recall).not.toContain(recent._id);
        expect(recall).not.toContain(never._id);
    });

    it("birthdays today, this week, this month on the clinic's calendar", async () => {
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Yerevan' }).format(new Date());
        const shift = (days: number) => new Date(Date.parse(`${today}T12:00:00Z`) + days * 86_400_000).toISOString().slice(5, 10);
        const born = (mmdd: string) => `1990-${mmdd}`;
        const make = async (name: string, mmdd: string) => {
            const p = await t.addPatient(C.token, name);
            await setPatient(p._id, { dateOfBirth: new Date(`${born(mmdd)}T00:00:00Z`) });
            return p._id;
        };
        const todayId = await make('Today', shift(0));
        const soonId = await make('Soon', shift(3));
        const laterId = await make('Later', shift(60));

        expect(ids(await list(recep.token, '&birthday=today'))).toEqual([todayId]);
        const week = ids(await list(recep.token, '&birthday=week'));
        expect(week).toEqual([todayId, soonId].sort());
        const month = ids(await list(recep.token, '&birthday=month'));
        expect(month).toContain(todayId);
        expect(month).not.toContain(laterId);
        expect((await t.api.get('/patients?birthday=year', recep.token)).status).toBe(400);
    });

    it('the export: admins only, the whole filtered list, written to the audit log', async () => {
        const all = await t.api.get('/patients/export?debt=true', C.token);
        expect(all.status).toBe(200);
        expect(all.data.data.length).toBe(all.data.total);
        expect(all.data.data.every((r: any) => r.balance > 0)).toBe(true);
        expect((await t.api.get('/patients/export', recep.token)).status).toBe(403);

        const log = (await t.api.get('/audit?area=patients&limit=50', C.token)).data;
        const entries = log.data ?? log.items ?? log;
        const entry = entries.find((e: any) => e.event === 'patients.exportList');
        expect(entry).toBeTruthy();
        expect(entry.details).toMatchObject({ count: all.data.total, filters: JSON.stringify({ debt: 'true' }) });
    });
});
