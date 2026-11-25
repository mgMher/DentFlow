import { at, Clinic, Staff, startApp, TestApp } from './app';

/** F17: one unit per tooth (plan items, chart work, their invoice lines); a dentist's own dashboard activity. */
describe('Quick fixes (e2e)', () => {
    let t: TestApp;
    let C: Clinic;
    let dentist: Staff, other: Staff, recep: Staff;

    beforeAll(async () => {
        t = await startApp();
        C = await t.registerClinic('Fixes');
        dentist = await t.addStaff(C, 'dentist', 'OwnDoc');
        other = await t.addStaff(C, 'dentist', 'OtherDoc');
        recep = await t.addStaff(C, 'receptionist');
    });
    afterAll(() => t.close());

    it('a plan item on two teeth is priced twice; the quantity can be set by hand', async () => {
        const p = await t.addPatient(C.token, 'Implants');
        const plan = (await t.api.post('/treatment-plans', dentist.token, { patientId: p._id, title: 'Implants' })).data;
        const two = (await t.api.post(`/treatment-plans/${plan._id}/items`, dentist.token, { treatmentName: 'Implant', teeth: [36, 46], cost: 350000 })).data;
        const implant = two.items.find((i: any) => i.treatmentName === 'Implant');
        expect(implant.quantity).toBe(2);
        expect(implant.net).toBe(700000);
        expect(two.summary.total).toBe(700000);

        // A 3-unit bridge on its two abutments: quantity set by hand.
        const bridge = (
            await t.api.post(`/treatment-plans/${plan._id}/items`, dentist.token, { treatmentName: 'Bridge', teeth: [35, 37], quantity: 3, cost: 100000, discount: 10 })
        ).data;
        const b = bridge.items.find((i: any) => i.treatmentName === 'Bridge');
        expect(b.quantity).toBe(3);
        expect(b.net).toBe(270000);
        expect(bridge.summary).toMatchObject({ subtotal: 1000000, total: 970000 });

        // Changing it back to one unit.
        const changed = (
            await t.api.patch(`/treatment-plans/${plan._id}/items/${implant._id}`, dentist.token, { treatmentName: 'Implant', teeth: [36, 46], quantity: 1, cost: 350000 })
        ).data;
        expect(changed.items.find((i: any) => i._id === implant._id).net).toBe(350000);
        expect((await t.api.post(`/treatment-plans/${plan._id}/items`, dentist.token, { treatmentName: 'X', cost: 1, quantity: 0 })).status).toBe(400);
    });

    it('chart work on two teeth counts twice in the unbilled total and becomes a 2 × price invoice line', async () => {
        const p = await t.addPatient(C.token, 'Fillings');
        const visit = (
            await t.api.post('/appointments', recep.token, {
                patientId: p._id,
                dentistId: dentist.authId,
                startTime: at(-1, 9),
                endTime: at(-1, 10),
                allowOutsideHours: true,
            })
        ).data;
        const entry = (
            await t.api.post(`/dental-records/${p._id}/treatment-entry`, dentist.token, {
                treatmentName: 'Sealant',
                status: 'done',
                teeth: [36, 46],
                cost: 8000,
                appointmentId: visit._id,
            })
        ).data;
        expect(entry.quantity).toBe(2);
        expect((await t.api.get(`/billing/patients/${p._id}/account`, recep.token)).data.unbilled).toEqual({ count: 1, amount: 16000 });

        const finished = (await t.api.post(`/visits/${visit._id}/finish`, recep.token, { createInvoice: true })).data;
        expect(finished.invoice.items[0]).toMatchObject({ quantity: 2, unitPrice: 8000, total: 16000 });
        expect(finished.invoice.totalAmount).toBe(16000);
    });

    it("a dentist's dashboard shows their own work only, without the clinic's money", async () => {
        const p = await t.addPatient(C.token, 'Activity');
        await t.api.post(`/dental-records/${p._id}/treatment-entry`, dentist.token, { treatmentName: 'Mine', status: 'done', cost: 1000 });
        await t.api.post(`/dental-records/${p._id}/treatment-entry`, other.token, { treatmentName: 'Theirs', status: 'done', cost: 1000 });
        const inv = (await t.api.post('/billing/invoices', recep.token, { patientId: p._id, items: [{ description: 'X', unitPrice: 500 }], issue: true })).data;
        await t.api.post(`/billing/invoices/${inv._id}/payments`, recep.token, { method: 'cash', amount: 500 });

        const mine = (await t.api.get('/reports/dashboard', dentist.token)).data.recentActivity;
        const kinds = new Set(mine.map((a: any) => a.type));
        expect(kinds.has('payment')).toBe(false);
        expect(kinds.has('invoice')).toBe(false);
        expect(kinds.has('patient')).toBe(false);
        const treatments = mine.filter((a: any) => a.type === 'treatment').map((a: any) => a.treatmentName);
        expect(treatments).toContain('Mine');
        expect(treatments).not.toContain('Theirs');

        // Reception still sees the whole clinic.
        const all = (await t.api.get('/reports/dashboard', recep.token)).data.recentActivity.map((a: any) => a.type);
        expect(all).toEqual(expect.arrayContaining(['payment', 'patient']));
    });
});
