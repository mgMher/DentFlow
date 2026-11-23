import { at, Clinic, Staff, startApp, TestApp } from './app';

/** F16: one invoice for the work of several visits; each line keeps its visit and dentist. */
describe('Invoices across visits (e2e)', () => {
    let t: TestApp;
    let C: Clinic;
    let d1: Staff, d2: Staff, recep: Staff;
    let hour = 7;

    beforeAll(async () => {
        t = await startApp();
        C = await t.registerClinic('Across');
        d1 = await t.addStaff(C, 'dentist', 'FirstDoc');
        d2 = await t.addStaff(C, 'dentist', 'SecondDoc');
        recep = await t.addStaff(C, 'receptionist');
    });
    afterAll(() => t.close());

    const ref = (x: any) => (x && typeof x === 'object' ? x._id : x);
    const visit = async (patient: any, dentist: Staff) => {
        hour += 1;
        const r = await t.api.post('/appointments', recep.token, {
            patientId: patient._id,
            dentistId: dentist.authId,
            startTime: at(-1, hour),
            endTime: at(-1, hour, 30),
            allowOutsideHours: true,
        });
        expect(r.status).toBe(201);
        return r.data;
    };
    const done = async (patient: any, dentist: Staff, appointment: any, name: string, cost: number) => {
        const r = await t.api.post(`/dental-records/${patient._id}/treatment-entry`, dentist.token, {
            treatmentName: name,
            status: 'done',
            cost,
            teeth: [16],
            appointmentId: appointment._id,
        });
        expect(r.status).toBe(201);
        return r.data;
    };
    const line = (entry: any, price: number) => ({ description: entry.treatmentName, unitPrice: price, treatmentEntryId: entry._id });
    const visitState = async (patientId: string) =>
        Object.fromEntries(
            ((await t.api.get(`/billing/patients/${patientId}/visit-billing`, recep.token)).data as any[]).map((v) => [String(v.appointmentId), v.state]),
        );

    it('bills work of two visits in one invoice; the rest stays unbilled, grouped by its visit', async () => {
        const p = await t.addPatient(C.token, 'TwoVisits');
        const [v1, v2] = [await visit(p, d1), await visit(p, d2)];
        const filling = await done(p, d1, v1, 'Filling', 20000);
        const xray = await done(p, d1, v1, 'X-ray', 3000);
        const cleaning = await done(p, d2, v2, 'Cleaning', 25000);

        // Before: everything unbilled, on the account too.
        expect(await visitState(p._id)).toEqual({ [v1._id]: 'unbilled', [v2._id]: 'unbilled' });
        const before = (await t.api.get(`/billing/patients/${p._id}/account`, recep.token)).data;
        expect(before.unbilled).toEqual({ count: 3, amount: 48000 });

        const r = await t.api.post('/billing/invoices', recep.token, {
            patientId: p._id,
            items: [line(filling, 20000), line(cleaning, 25000)],
            issue: true,
        });
        expect(r.status).toBe(201);
        expect(r.data.appointmentIds.map(ref).sort()).toEqual([v1._id, v2._id].sort());
        expect(r.data.appointmentId).toBeFalsy();
        const byName = Object.fromEntries(r.data.items.map((i: any) => [i.description, i]));
        expect(ref(byName.Filling.dentistId)).toBe(d1.authId);
        expect(String(byName.Filling.appointmentId)).toBe(v1._id);
        expect(ref(byName.Cleaning.dentistId)).toBe(d2.authId);

        expect(await visitState(p._id)).toEqual({ [v1._id]: 'partly', [v2._id]: 'billed' });
        // The unbilled list carries its visit, for grouping.
        const unbilled = (await t.api.get(`/billing/patients/${p._id}/unbilled-treatments`, recep.token)).data;
        expect(unbilled.map((e: any) => e._id)).toEqual([xray._id]);
        expect(ref(unbilled[0].appointmentId)).toBe(v1._id);
        expect(unbilled[0].appointmentId.startTime).toBeTruthy();
        expect(ref(unbilled[0].appointmentId.dentistId)).toBe(d1.authId);

        const after = (await t.api.get(`/billing/patients/${p._id}/account`, recep.token)).data;
        expect(after.unbilled).toEqual({ count: 1, amount: 3000 });
        expect(after.balance).toBe(45000);

        // The visit panel shows the shared invoice on both visits.
        const panel = (await t.api.get(`/visits/${v2._id}`, recep.token)).data;
        expect(panel.billing).toBe('billed');
        expect(panel.invoices.map((i: any) => i._id)).toEqual([r.data._id]);

        // Debtors and reception's list of unbilled work.
        const debtors = (await t.api.get('/billing/debtors', recep.token)).data.debtors;
        expect(debtors.find((d: any) => d.patient._id === p._id).unbilled).toBe(3000);
        const todo = (await t.api.get('/billing/unbilled-work', recep.token)).data;
        expect(todo.patients.find((x: any) => x.patient._id === p._id)).toMatchObject({ count: 1, amount: 3000 });
    });

    it('a typed line can name its visit and dentist; another patient\'s visit or a non-dentist is refused', async () => {
        const p = await t.addPatient(C.token, 'Typed');
        const v = await visit(p, d1);
        const r = await t.api.post('/billing/invoices', recep.token, {
            patientId: p._id,
            items: [{ description: 'Consultation', unitPrice: 5000, appointmentId: v._id, dentistId: d2.authId }],
        });
        expect(r.status).toBe(201);
        expect(r.data.appointmentIds.map(ref)).toEqual([v._id]);
        expect(ref(r.data.appointmentId)).toBe(v._id);
        expect(ref(r.data.items[0].dentistId)).toBe(d2.authId);

        const other = await visit(await t.addPatient(C.token, 'Other'), d1);
        const wrongVisit = await t.api.post('/billing/invoices', recep.token, {
            patientId: p._id,
            items: [{ description: 'X', unitPrice: 1, appointmentId: other._id }],
        });
        expect(wrongVisit.status).toBe(404);
        const wrongDentist = await t.api.post('/billing/invoices', recep.token, {
            patientId: p._id,
            items: [{ description: 'X', unitPrice: 1, dentistId: recep.authId }],
        });
        expect(wrongDentist.status).toBe(404);
    });

    it("a draft's visits follow its lines; one visit's work can be split over two invoices", async () => {
        const p = await t.addPatient(C.token, 'Split');
        const [v1, v2] = [await visit(p, d1), await visit(p, d1)];
        const a = await done(p, d1, v1, 'Crown prep', 30000);
        const b = await done(p, d1, v1, 'Temporary crown', 10000);
        const c = await done(p, d1, v2, 'Crown fitting', 60000);

        const draft = (await t.api.post('/billing/invoices', recep.token, { patientId: p._id, items: [line(a, 30000)] })).data;
        expect(draft.appointmentIds.map(ref)).toEqual([v1._id]);
        const changed = (await t.api.patch(`/billing/invoices/${draft._id}`, recep.token, { items: [line(a, 30000), line(c, 60000)] })).data;
        expect(changed.appointmentIds.map(ref).sort()).toEqual([v1._id, v2._id].sort());

        // The rest of visit 1 goes to a second invoice.
        const second = await t.api.post('/billing/invoices', recep.token, { patientId: p._id, items: [line(b, 10000)] });
        expect(second.data.appointmentIds.map(ref)).toEqual([v1._id]);
        expect(await visitState(p._id)).toEqual({ [v1._id]: 'billed', [v2._id]: 'billed' });
        // Still never twice.
        expect((await t.api.post('/billing/invoices', recep.token, { patientId: p._id, items: [line(b, 10000)] })).body.code).toBe(
            'treatmentAlreadyBilled',
        );
    });

    it("commission goes to each line's dentist, also when one invoice bills two dentists' visits", async () => {
        await t.api.put('/commission/rates', C.token, { defaultRate: 10 });
        const p = await t.addPatient(C.token, 'Commission');
        const [v1, v2] = [await visit(p, d1), await visit(p, d2)];
        const e1 = await done(p, d1, v1, 'Implant', 100000);
        const e2 = await done(p, d2, v2, 'Hygiene', 20000);
        const inv = (
            await t.api.post('/billing/invoices', recep.token, {
                patientId: p._id,
                items: [line(e1, 100000), line(e2, 20000), { description: 'Anaesthesia', unitPrice: 5000, appointmentId: v2._id }],
                issue: true,
            })
        ).data;
        expect((await t.api.post(`/billing/invoices/${inv._id}/payments`, recep.token, { method: 'cash', amount: 125000 })).status).toBe(201);

        const month = new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 7);
        const s = (await t.api.get(`/commission/${month}`, C.token)).data;
        const mine = s.lines.filter((l: any) => l.patient?.includes('Commission'));
        const by = (d: Staff) => mine.filter((l: any) => l.dentistId === d.authId).map((l: any) => l.description).sort();
        expect(by(d1)).toEqual(['Implant']);
        // A typed line on visit 2 belongs to that visit's dentist.
        expect(by(d2)).toEqual(['Anaesthesia', 'Hygiene']);
    });
});
