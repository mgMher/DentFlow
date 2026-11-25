import { at, Clinic, Staff, startApp, TestApp } from './app';

/** F15: the visit panel — summary, work done in the visit, clinical note, templates, finishing with a bill. */
describe('Visits (e2e)', () => {
    let t: TestApp;
    let C: Clinic;
    let dentist: Staff, other: Staff, recep: Staff, assistant: Staff;
    let catalogue: any[];
    let day = -1;

    beforeAll(async () => {
        t = await startApp();
        C = await t.registerClinic('Visit');
        dentist = await t.addStaff(C, 'dentist', 'VisitDoc');
        other = await t.addStaff(C, 'dentist', 'OtherDoc');
        recep = await t.addStaff(C, 'receptionist');
        assistant = await t.addStaff(C, 'assistant');
        const list = (await t.api.get('/treatments?limit=100', C.token)).data;
        catalogue = (list.data ?? list).filter((x: any) => x.price?.amount > 0 && x.unit === 'tooth'); // F19: priced per tooth
    });
    afterAll(() => t.close());

    const ref = (x: any) => (x && typeof x === 'object' ? x._id : x);
    /** A visit yesterday (so it can be started and finished), each on its own hour. */
    let hour = 7;
    const visit = async (patient: any, treatmentIds: string[] = []) => {
        hour += 1;
        const r = await t.api.post('/appointments', recep.token, {
            patientId: patient._id,
            dentistId: dentist.authId,
            startTime: at(day, hour),
            endTime: at(day, hour, 45),
            treatmentIds,
            allowOutsideHours: true,
        });
        expect(r.status).toBe(201);
        return r.data;
    };
    const summary = async (id: string, token = dentist.token) => {
        const r = await t.api.get(`/visits/${id}`, token);
        expect(r.status).toBe(200);
        return r.data;
    };
    const recordDone = (patientId: string, body: Record<string, unknown>) =>
        t.api.post(`/dental-records/${patientId}/treatment-entry`, dentist.token, { status: 'done', ...body });

    describe('summary and work done in the visit', () => {
        it('shows alerts, balance, booked treatments not done yet, agreed plan items; work recorded in the visit joins it', async () => {
            const p = await t.addPatient(C.token, 'Alerts');
            await t.api.patch(`/patients/${p._id}`, C.token, { medicalHistory: { allergies: ['Penicillin'], conditions: ['Diabetes'], medications: [] } });
            const [t1, t2] = catalogue;
            const a = await visit(p, [t1._id, t2._id]);

            let s = await summary(a._id);
            expect(s.patient.medicalHistory.allergies).toEqual(['Penicillin']);
            expect(s.account).toMatchObject({ balance: 0 });
            expect(s.suggestions.booked.map(ref).sort()).toEqual([t1._id, t2._id].sort());
            expect(s.work).toEqual([]);
            expect(s.note).toBeNull();

            // An agreed plan item is offered; a draft plan's is not.
            const plan = (await t.api.post('/treatment-plans', dentist.token, { patientId: p._id, title: 'Plan' })).data;
            const withItem = (await t.api.post(`/treatment-plans/${plan._id}/items`, dentist.token, { treatmentName: 'Scaling', cost: 25000, discount: 10, stage: 1 })).data;
            const item = withItem.items[0];
            expect((await summary(a._id)).suggestions.planItems).toEqual([]);
            const accepted = await t.api.patch(`/treatment-plans/${plan._id}/accept`, dentist.token, { revision: withItem.revision ?? 0 });
            expect(accepted.status).toBe(200);
            s = await summary(a._id);
            expect(s.suggestions.planItems.map((x: any) => x._id)).toEqual([item._id]);
            expect(s.suggestions.planItems[0].planName).toBe('Plan');

            // Recording a booked treatment in the visit: it moves from "could be done" to "done today".
            const done = await recordDone(p._id, { treatmentId: t1._id, treatmentName: 'Filling', teeth: [36], surfaces: ['occlusal'], appointmentId: a._id, cost: 20000 });
            expect(done.status).toBe(201);
            // Completing the plan item in the visit links it, with who did it.
            const completed = await t.api.patch(`/dental-records/${p._id}/treatment-entry/${item._id}/complete`, dentist.token, {
                appointmentId: a._id,
                dentistId: other.authId,
            });
            expect(completed.status).toBe(200);

            s = await summary(a._id);
            expect(s.work.map((w: any) => w.treatmentName)).toEqual(['Filling', 'Scaling']);
            expect(ref(s.work[1].dentistId)).toBe(other.authId);
            expect(s.suggestions.booked.map(ref)).toEqual([t2._id]);
            expect(s.suggestions.planItems).toEqual([]);

            // An assistant sees the visit but no money.
            const asAssistant = await summary(a._id, assistant.token);
            expect(asAssistant.account).toBeNull();
            expect(asAssistant.work[0].cost).toBeUndefined();
            expect(asAssistant.invoices).toEqual([]);

            // Another patient's visit can't be used for this patient's work.
            const stranger = await visit(await t.addPatient(C.token, 'Stranger'));
            expect((await recordDone(p._id, { treatmentName: 'X', appointmentId: stranger._id })).status).toBe(404);
        });
    });

    describe('clinical note', () => {
        it('dentists and assistants write it; reception cannot; changes are logged with old and new text', async () => {
            const p = await t.addPatient(C.token, 'Note');
            const a = await visit(p);
            const first = await t.api.put(`/visits/${a._id}/note`, assistant.token, { complaint: 'Pain on cold', findings: 'Caries 36' });
            expect(first.status).toBe(200);
            expect(first.data).toMatchObject({ complaint: 'Pain on cold', findings: 'Caries 36', diagnosis: '' });

            const second = await t.api.put(`/visits/${a._id}/note`, dentist.token, { diagnosis: 'K02.1', findings: 'Deep caries 36 OD' });
            expect(second.data).toMatchObject({ complaint: 'Pain on cold', findings: 'Deep caries 36 OD', diagnosis: 'K02.1' });
            expect((await summary(a._id)).note.diagnosis).toBe('K02.1');

            expect((await t.api.put(`/visits/${a._id}/note`, recep.token, { complaint: 'x' })).status).toBe(403);

            const history = (await t.api.get(`/patients/${p._id}/history?limit=50`, C.token)).data.items;
            const change = history.find((e: any) => e.event === 'visits.saveNote' && e.changes?.some((c: any) => c.field === 'findings' && c.to === 'Deep caries 36 OD'));
            expect(change.changes.find((c: any) => c.field === 'findings').from).toBe('Caries 36');

            const cancelled = await visit(p);
            await t.api.patch(`/appointments/${cancelled._id}/cancel`, recep.token, { reason: 'other' });
            expect((await t.api.put(`/visits/${cancelled._id}/note`, dentist.token, { complaint: 'x' })).body.code).toBe('visitNotHeld');
        });
    });

    describe('note templates', () => {
        it('clinic templates by admins, own templates by anyone who writes notes, each changed only by its owner', async () => {
            const tpl = { complaint: 'Pain', findings: 'Caries', diagnosis: 'K02.1', treatment: 'Filling', recommendations: 'Check-up' };
            expect((await t.api.post('/note-templates', dentist.token, { name: 'Shared', ...tpl })).body.code).toBe('templateAdminsOnly');
            const mine = (await t.api.post('/note-templates', dentist.token, { name: 'My caries', personal: true, ...tpl })).data;
            const clinicWide = (await t.api.post('/note-templates', C.token, { name: 'Extraction', ...tpl })).data;
            expect(mine.ownerId).toBeTruthy();
            expect(clinicWide.ownerId).toBeNull();

            const names = async (token: string) => (await t.api.get('/note-templates', token)).data.map((x: any) => x.name);
            expect(await names(dentist.token)).toEqual(expect.arrayContaining(['My caries', 'Extraction']));
            expect(await names(other.token)).toEqual(['Extraction']);

            expect((await t.api.patch(`/note-templates/${mine._id}`, other.token, { name: 'Mine now' })).body.code).toBe('templateNotYours');
            expect((await t.api.patch(`/note-templates/${clinicWide._id}`, dentist.token, { name: 'x' })).body.code).toBe('templateNotYours');
            expect((await t.api.patch(`/note-templates/${clinicWide._id}`, C.token, { name: 'Simple extraction' })).data.name).toBe('Simple extraction');
            expect((await t.api.del(`/note-templates/${mine._id}`, dentist.token)).status).toBe(200);
            expect(await names(dentist.token)).toEqual(['Simple extraction']);
            expect((await t.api.post('/note-templates', recep.token, { name: 'x', personal: true })).status).toBe(403);
        });
    });

    describe('finishing a visit', () => {
        const withWork = async (name: string) => {
            const p = await t.addPatient(C.token, name);
            const a = await visit(p);
            await recordDone(p._id, { treatmentId: catalogue[0]._id, treatmentName: 'Filling', teeth: [36, 37], appointmentId: a._id, cost: 20000 });
            await recordDone(p._id, { treatmentName: 'Anaesthesia', appointmentId: a._id, cost: 3000 });
            return { p, a };
        };

        it("a dentist's finish leaves a draft invoice for reception with the visit's work", async () => {
            const { p, a } = await withWork('DentistFinish');
            const r = await t.api.post(`/visits/${a._id}/finish`, dentist.token, { createInvoice: true });
            expect(r.status).toBe(201);
            expect(r.data.appointment.status).toBe('completed');
            expect(r.data.draft).toBe(true);
            expect(r.data.invoice.status).toBe('draft');
            expect(r.data.invoice.items.map((i: any) => i.description)).toEqual(['Filling (36, 37)', 'Anaesthesia']);
            // F17: the filling is on two teeth, so two units.
            expect(r.data.invoice.totalAmount).toBe(43000);

            // The visit shows its invoice; the work is billed.
            const s = await summary(a._id);
            expect(s.invoices.map((i: any) => i.status)).toEqual(['draft']);
            expect(s.work.every((w: any) => !!w.invoiceId)).toBe(true);
            // Reception finds it among the drafts and issues it.
            const drafts = (await t.api.get(`/billing/invoices?status=draft&patientId=${p._id}`, recep.token)).data;
            expect((drafts.data ?? drafts).length).toBe(1);
            expect((await t.api.patch(`/billing/invoices/${r.data.invoice._id}/issue`, recep.token, {})).status).toBe(200);
        });

        it("reception's finish issues the invoice; nothing left to bill the second time; without the box no invoice", async () => {
            const { a } = await withWork('RecepFinish');
            const r = await t.api.post(`/visits/${a._id}/finish`, recep.token, { createInvoice: true });
            expect(r.data.invoice.status).toBe('issued');
            const again = await t.api.post(`/visits/${a._id}/finish`, recep.token, { createInvoice: true });
            expect(again.data).toMatchObject({ invoice: null, nothingToBill: true });

            const { a: unbilled } = await withWork('NoInvoice');
            const plain = await t.api.post(`/visits/${unbilled._id}/finish`, dentist.token, {});
            expect(plain.data).toMatchObject({ invoice: null });
            expect(plain.data.appointment.status).toBe('completed');
            expect((await summary(unbilled._id)).work.every((w: any) => !w.invoiceId)).toBe(true);
        });

        it('a later day cannot be finished; an assistant cannot finish', async () => {
            const p = await t.addPatient(C.token, 'Tomorrow');
            const r = await t.api.post('/appointments', recep.token, {
                patientId: p._id,
                dentistId: dentist.authId,
                startTime: at(3, 9),
                endTime: at(3, 9, 30),
                allowOutsideHours: true,
            });
            expect((await t.api.post(`/visits/${r.data._id}/finish`, dentist.token, {})).body.code).toBe('appointmentNotToday');
            expect((await t.api.post(`/visits/${r.data._id}/finish`, assistant.token, {})).status).toBe(403);
            void day;
        });
    });
});
