import { at, Clinic, Staff, startApp, TestApp } from './app';

/** F14: editing appointments, the "arrived" status, starting a visit early, and patients without a birth date. */
describe('Appointment editing and arrival (e2e)', () => {
    let t: TestApp;
    let C: Clinic;
    let recep: Staff, d1: Staff, d2: Staff;
    let room1: any, room2: any;
    let treatments: any[];
    let day = 40;

    beforeAll(async () => {
        t = await startApp();
        C = await t.registerClinic('Edit');
        recep = await t.addStaff(C, 'receptionist');
        d1 = await t.addStaff(C, 'dentist', 'EditOne');
        d2 = await t.addStaff(C, 'dentist', 'EditTwo');
        room1 = (await t.api.post('/schedule/rooms', C.token, { name: 'Chair 1' })).data;
        room2 = (await t.api.post('/schedule/rooms', C.token, { name: 'Chair 2' })).data;
        const list = (await t.api.get('/treatments?limit=100', C.token)).data;
        treatments = list.data ?? list;
    });
    afterAll(() => t.close());

    const nextDay = () => ++day;
    const book = async (o: { patient: any; start: string; len?: number; dentist?: Staff; room?: any }) => {
        const r = await t.api.post('/appointments', recep.token, {
            patientId: o.patient._id,
            dentistId: (o.dentist ?? d1).authId,
            startTime: o.start,
            endTime: new Date(new Date(o.start).getTime() + (o.len ?? 30) * 60_000).toISOString(),
            allowOutsideHours: true,
            ...(o.room ? { treatmentRoomId: o.room._id } : {}),
        });
        expect(r.status).toBe(201);
        return r.data;
    };
    const edit = (id: string, body: Record<string, unknown>, token = recep.token) =>
        t.api.patch(`/appointments/${id}`, token, { allowOutsideHours: true, ...body });
    const setStatus = (id: string, status: string, token = recep.token) =>
        t.api.patch(`/appointments/${id}/status`, token, { status });
    const ref = (x: any) => (x && typeof x === 'object' ? x._id : x);

    /**
     * A start time later today in the clinic's day (Yerevan, UTC+4), so the
     * visit can be started "early". Near midnight there is no such time left;
     * then the test uses a time that has just passed (still today).
     */
    const laterToday = () => {
        const now = Date.now();
        const yerevanMidnight = (() => {
            const local = new Date(now + 4 * 3_600_000);
            local.setUTCHours(24, 0, 0, 0);
            return local.getTime() - 4 * 3_600_000;
        })();
        const start = now + 40 * 60_000;
        const early = start + 30 * 60_000 < yerevanMidnight;
        const at = early ? start : now - 40 * 60_000;
        return { start: new Date(Math.floor(at / 60_000) * 60_000).toISOString(), early };
    };

    describe('before the visit starts everything can be edited', () => {
        it('patient, dentist, chair, time, planned treatments and notes', async () => {
            const [p1, p2] = [await t.addPatient(C.token, 'First'), await t.addPatient(C.token, 'Second')];
            const d = nextDay();
            const a = await book({ patient: p1, start: at(d, 9), room: room1 });
            const r = await edit(a._id, {
                patientId: p2._id,
                dentistId: d2.authId,
                treatmentRoomId: room2._id,
                startTime: at(d, 10),
                endTime: at(d, 10, 45),
                treatmentIds: [treatments[0]._id],
                notes: 'Pain in 36',
            });
            expect(r.status).toBe(200);
            expect(ref(r.data.patientId)).toBe(p2._id);
            expect(ref(r.data.dentistId)).toBe(d2.authId);
            expect(ref(r.data.treatmentRoomId)).toBe(room2._id);
            expect(r.data.duration).toBe(45);
            expect(r.data.treatmentIds.map(ref)).toEqual([treatments[0]._id]);
            expect(r.data.notes).toBe('Pain in 36');

            // The change is in the audit log with names, not ids.
            const log = (await t.api.get(`/audit?area=appointments&limit=50`, C.token)).data.items;
            const entry = log.find((e: any) => e.event === 'appointments.update' && e.targetId === a._id);
            expect(entry).toBeTruthy();
            const byField = Object.fromEntries(entry.changes.map((c: any) => [c.field, c]));
            expect(byField.patientId).toMatchObject({ from: `${p1.lastName} First`, to: `${p2.lastName} Second` });
            expect(byField.dentistId.to).toContain('EditTwo');
            expect(byField.treatmentRoomId).toMatchObject({ from: 'Chair 1', to: 'Chair 2' });
        });

        it('a new patient must be free at that time, and bookable', async () => {
            const [p1, p2] = [await t.addPatient(C.token, 'Busy'), await t.addPatient(C.token, 'Moved')];
            const d = nextDay();
            await book({ patient: p1, start: at(d, 11), dentist: d2 });
            const a = await book({ patient: p2, start: at(d, 11) });
            const clash = await edit(a._id, { patientId: p1._id });
            expect(clash.status).toBe(409);

            const archived = await t.addPatient(C.token, 'Archived');
            expect((await t.api.patch(`/patients/${archived._id}/status`, C.token, { status: 'archived' })).status).toBe(200);
            expect((await edit(a._id, { patientId: archived._id })).body.code).toBe('patientClosed');
            // Nothing changed.
            expect(ref((await t.api.get(`/appointments/${a._id}`, C.token)).data.patientId)).toBe(p2._id);
        });
    });

    describe('arrived and starting early', () => {
        it('arrived → waiting on the dashboard → started early → completed, with times', async () => {
            const p = await t.addPatient(C.token, 'Early');
            const { start, early } = laterToday();
            const a = await book({ patient: p, start, len: 30 });

            const arrived = await setStatus(a._id, 'arrived');
            expect(arrived.status).toBe(200);
            expect(arrived.data.status).toBe('arrived');
            expect(arrived.data.arrivedAt).toBeTruthy();

            const dash = (await t.api.get('/reports/dashboard', C.token)).data;
            expect(dash.waitingAppointments.map((x: any) => x._id)).toContain(a._id);
            expect(dash.today.waiting).toBeGreaterThanOrEqual(1);

            // An arrived patient can still be moved (the visit hasn't started).
            const moved = await edit(a._id, { notes: 'Waiting room' });
            expect(moved.status).toBe(200);

            const started = await setStatus(a._id, 'in_progress');
            expect(started.status).toBe(200);
            expect(started.data.startedAt).toBeTruthy();
            if (early) expect(new Date(started.data.startedAt).getTime()).toBeLessThan(new Date(start).getTime());

            const done = await setStatus(a._id, 'completed');
            expect(done.data.completedAt).toBeTruthy();
            expect(done.data.arrivedAt).toBeTruthy();
        });

        it('arrived by mistake can be undone (the time is cleared); an arrived patient who left can be cancelled', async () => {
            const p = await t.addPatient(C.token, 'Undo');
            const a = await book({ patient: p, start: laterToday().start, dentist: d2 });
            expect((await setStatus(a._id, 'arrived')).status).toBe(200);
            const back = await setStatus(a._id, 'confirmed');
            expect(back.status).toBe(200);
            expect(back.data.arrivedAt).toBeUndefined();

            expect((await setStatus(a._id, 'arrived')).status).toBe(200);
            expect((await setStatus(a._id, 'no_show')).body.code).toBe('invalidStatusTransition');
            const cancelled = await t.api.patch(`/appointments/${a._id}/cancel`, recep.token, { reason: 'patient_request', note: 'Left' });
            expect(cancelled.data.status).toBe('cancelled');
        });

        it('a later day: no arrival or visit yet; no-show only after the booked time', async () => {
            const p = await t.addPatient(C.token, 'Later');
            const a = await book({ patient: p, start: at(nextDay(), 9) });
            for (const status of ['arrived', 'in_progress', 'completed']) {
                expect((await setStatus(a._id, status)).body.code).toBe('appointmentNotToday');
            }
            expect((await setStatus(a._id, 'no_show')).body.code).toBe('appointmentNotStarted');
        });
    });

    describe('a started or finished visit keeps what happened', () => {
        it('only notes and planned treatments change; time, patient, dentist and chair are locked', async () => {
            const [p, other] = [await t.addPatient(C.token, 'Locked'), await t.addPatient(C.token, 'Other')];
            const a = await book({ patient: p, start: at(-1, 9), room: room1 });
            expect((await setStatus(a._id, 'completed')).status).toBe(200);

            // The edit form sends everything; unchanged values are fine.
            const ok = await edit(a._id, {
                patientId: p._id,
                dentistId: d1.authId,
                treatmentRoomId: room1._id,
                startTime: a.startTime,
                endTime: a.endTime,
                notes: 'Filled 36 OD',
                treatmentIds: [treatments[1]._id],
            });
            expect(ok.status).toBe(200);
            expect(ok.data.notes).toBe('Filled 36 OD');
            expect(ok.data.treatmentIds.map(ref)).toEqual([treatments[1]._id]);

            for (const change of [
                { patientId: other._id },
                { dentistId: d2.authId },
                { treatmentRoomId: room2._id },
                { treatmentRoomId: null },
                { startTime: at(-1, 10), endTime: at(-1, 10, 30) },
            ]) {
                const r = await edit(a._id, change);
                expect(r.status).toBe(400);
                expect(r.body.code).toBe('appointmentLocked');
            }
        });

        it('cancelled and no-show appointments are not edited', async () => {
            const p = await t.addPatient(C.token, 'Closed');
            const a = await book({ patient: p, start: at(nextDay(), 9) });
            await t.api.patch(`/appointments/${a._id}/cancel`, recep.token, { reason: 'other' });
            expect((await edit(a._id, { notes: 'x' })).body.code).toBe('appointmentNotEditable');
        });
    });

    describe('patients without a birth date (quick add)', () => {
        it('name and phone are enough; birth date and gender can be added and cleared later', async () => {
            const phone = '+37491' + String(Date.now()).slice(-6);
            const r = await t.api.post('/patients', recep.token, { firstName: 'Quick', lastName: 'Caller', phone });
            expect(r.status).toBe(201);
            expect(r.data.dateOfBirth).toBeUndefined();
            expect(r.data.gender).toBeUndefined();

            // The same phone is found as a possible duplicate (the booking form offers the existing patient).
            const dupes = (await t.api.get(`/patients/duplicates?phone=${encodeURIComponent(phone)}`, recep.token)).data;
            expect(dupes.map((x: any) => x._id)).toContain(r.data._id);

            const set = await t.api.patch(`/patients/${r.data._id}`, recep.token, { dateOfBirth: '1985-04-02', gender: 'male' });
            expect(set.status).toBe(200);
            expect(set.data.dateOfBirth.slice(0, 10)).toBe('1985-04-02');
            const cleared = await t.api.patch(`/patients/${r.data._id}`, recep.token, { dateOfBirth: null, gender: null });
            expect(cleared.status).toBe(200);
            expect(cleared.data.dateOfBirth).toBeUndefined();
            expect(cleared.data.gender).toBeUndefined();

            // Still refused: a future birth date, an unknown gender, no phone.
            expect((await t.api.patch(`/patients/${r.data._id}`, recep.token, { dateOfBirth: '2999-01-01' })).status).toBe(400);
            expect((await t.api.patch(`/patients/${r.data._id}`, recep.token, { gender: 'x' })).status).toBe(400);
            expect((await t.api.post('/patients', recep.token, { firstName: 'No', lastName: 'Phone' })).status).toBe(400);

            // And such a patient can be booked.
            await book({ patient: r.data, start: at(nextDay(), 12) });
        });
    });
});
