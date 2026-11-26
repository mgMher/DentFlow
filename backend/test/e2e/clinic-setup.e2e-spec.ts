import { MailService } from 'src/common/mail/mail.service';
import { Clinic, Staff, startApp, TestApp } from './app';

/** F22: legal and bank details, the logo, the invoice prefix, staff invited by link, the clinic break, closed days, the setup checklist. */
describe('Clinic setup (e2e)', () => {
    let t: TestApp;
    let C: Clinic;
    let recep: Staff;
    let mail: MailService;

    /** A Yerevan calendar day `days` from today (UTC+4, no DST). */
    const day = (days: number) => new Date(Date.now() + 4 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);
    /** The instant Yerevan's clock shows `date` `time`. */
    const yerevan = (date: string, time: string) => new Date(Date.parse(`${date}T${time}:00Z`) - 4 * 3600_000).toISOString();
    const lastMail = (to: string) => [...mail.outbox].reverse().find((m) => m.to === to);
    const tokenIn = (text: string) => /token=([\w-]+)/.exec(text)?.[1];
    const allWeek = (extra: Record<string, string> = {}) =>
        [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, startTime: '09:00', endTime: '18:00', isOpen: true, ...extra }));

    beforeAll(async () => {
        t = await startApp();
        mail = t.app.get(MailService);
        C = await t.registerClinic('Setup');
        recep = await t.addStaff(C, 'receptionist');
    });
    afterAll(() => t.close());

    it('legal name, ՀՎՀՀ, bank, logo and invoice prefix: saved, checked, admins only', async () => {
        const logo = 'data:image/png;base64,iVBORw0KGgo=';
        const ok = await t.api.patch('/clinics/current', C.token, {
            legalName: '«Սեթափ» ՍՊԸ',
            taxId: '02512345',
            bankName: 'Ameriabank',
            bankAccount: '1570 0123 4567 0100',
            logo,
            invoicePrefix: 'ԴՖ',
        });
        expect(ok.status).toBe(200);
        expect(ok.data).toMatchObject({ legalName: '«Սեթափ» ՍՊԸ', taxId: '02512345', bankAccount: '1570012345670100', logo, invoicePrefix: 'ԴՖ' });

        expect((await t.api.patch('/clinics/current', C.token, { taxId: '1234' })).status).toBe(400);
        expect((await t.api.patch('/clinics/current', C.token, { invoicePrefix: 'IN-V' })).status).toBe(400);
        expect((await t.api.patch('/clinics/current', C.token, { logo: 'data:text/html;base64,PGI+' })).status).toBe(400);
        expect((await t.api.patch('/clinics/current', recep.token, { taxId: '02512345' })).status).toBe(403);
        // Every member reads them (printed documents).
        expect((await t.api.get('/clinics/current', recep.token)).data.taxId).toBe('02512345');
        // An empty value clears.
        expect((await t.api.patch('/clinics/current', C.token, { logo: '' })).data.logo).toBe('');
    });

    describe('staff invited by link', () => {
        it('added without a password: an email with a 72-hour link, the admin can copy it; choosing a password joins them', async () => {
            const email = `invited-${Date.now()}@e2e.test`;
            const created = await t.api.post('/users', C.token, { firstName: 'Nare', lastName: 'Invited', email, role: 'dentist' });
            expect(created.status).toBe(201);
            expect(created.data.invitedAt).toBeTruthy();
            expect(created.data.invite).toMatchObject({ sent: true });
            const hours = (Date.parse(created.data.invite.expiresAt) - Date.now()) / 3600_000;
            expect(hours).toBeGreaterThan(71);
            expect(hours).toBeLessThanOrEqual(72);

            const sent = lastMail(email)!;
            expect(sent.subject).toContain('Setup');
            expect(sent.text).toContain('&invite=1');
            expect(created.data.invite.url).toBe(/(http\S+)/.exec(sent.text)![1]);

            // Nobody can sign in before the password is chosen.
            expect((await t.login(email, '')).status).toBeGreaterThanOrEqual(400);

            // A resend replaces the link: the first one stops working.
            const first = tokenIn(sent.text)!;
            const again = await t.api.post(`/users/${created.data._id}/invite`, C.token);
            expect(again.status).toBe(200);
            expect(again.data).toMatchObject({ email, sent: true });
            expect((await t.api.post('/auth/reset-password', undefined, { token: first, newPassword: 'joinedpass1' })).status).toBe(400);
            expect((await t.api.post(`/users/${created.data._id}/invite`, recep.token)).status).toBe(403);

            const token = tokenIn(lastMail(email)!.text)!;
            expect((await t.api.post('/auth/reset-password', undefined, { token, newPassword: 'joinedpass1' })).status).toBe(200);
            expect((await t.login(email, 'joinedpass1')).status).toBe(200);

            const row = (await t.api.get(`/users/${created.data._id}`, C.token)).data;
            expect(row.invitedAt).toBeUndefined();
            const joined = await t.api.post(`/users/${created.data._id}/invite`, C.token);
            expect(joined.status).toBe(400);
            expect(joined.body.code).toBe('alreadyJoined');

            const log = (await t.api.get('/audit?area=auth&limit=50', C.token)).data;
            const entries = log.data ?? log.items ?? log;
            expect(entries.some((e: any) => e.event === 'auth.inviteAccepted' && e.details?.email === email)).toBe(true);
        });

        it('a password set by the admin still works, and cancels a pending invite', async () => {
            const email = `direct-${Date.now()}@e2e.test`;
            const created = await t.api.post('/users', C.token, { firstName: 'Lilit', lastName: 'Direct', email, role: 'assistant', password: 'directpass1' });
            expect(created.data.invite).toBeUndefined();
            expect(created.data.invitedAt).toBeUndefined();
            expect((await t.login(email, 'directpass1')).status).toBe(200);

            const invitedEmail = `later-${Date.now()}@e2e.test`;
            const invited = await t.api.post('/users', C.token, { firstName: 'Gor', lastName: 'Later', email: invitedEmail, role: 'assistant' });
            const token = tokenIn(lastMail(invitedEmail)!.text)!;
            expect((await t.api.post(`/users/${invited.data._id}/reset-password`, C.token, { newPassword: 'adminset123' })).status).toBe(200);
            expect((await t.api.get(`/users/${invited.data._id}`, C.token)).data.invitedAt).toBeUndefined();
            expect((await t.api.post('/auth/reset-password', undefined, { token, newPassword: 'other12345' })).status).toBe(400);
            expect((await t.login(invitedEmail, 'adminset123')).status).toBe(200);
        });
    });

    describe('the clinic break and closed days', () => {
        let dentist: Staff;
        let patientId: string;
        const book = (startTime: string, endTime: string, extra: Record<string, unknown> = {}) =>
            t.api.post('/appointments', recep.token, { patientId, dentistId: dentist.authId, startTime, endTime, ...extra });

        beforeAll(async () => {
            expect((await t.api.patch('/clinics/current/working-hours', C.token, { workingHours: allWeek({ breakStart: '13:00', breakEnd: '14:00' }) })).status).toBe(200);
            dentist = await t.addStaff(C, 'dentist', 'BreakDoc');
            patientId = (await t.addPatient(C.token, 'Breaky'))._id;
        });

        it('a break must lie inside the opening hours', async () => {
            const bad = await t.api.patch('/clinics/current/working-hours', C.token, { workingHours: allWeek({ breakStart: '08:00', breakEnd: '09:30' }) });
            expect(bad.status).toBe(400);
            expect(bad.body.code).toBe('breakOutsideHours');
            expect((await t.api.patch('/clinics/current/working-hours', C.token, { workingHours: allWeek({ breakStart: '13:00', breakEnd: '' }) })).status).toBe(400);
        });

        it('nobody is booked in the break unless "outside hours" is ticked; free slots skip it', async () => {
            const d = day(3);
            const clash = await book(yerevan(d, '12:30'), yerevan(d, '13:30'));
            expect(clash.status).toBe(409);
            expect(clash.body.code).toBe('appointmentInClinicBreak');
            expect((await book(yerevan(d, '12:00'), yerevan(d, '13:00'))).status).toBe(201);
            expect((await book(yerevan(d, '13:15'), yerevan(d, '13:45'), { allowOutsideHours: true })).status).toBe(201);

            const slots = (await t.api.get(`/schedule/slots?dentistId=${dentist.authId}&date=${day(4)}&duration=30`, recep.token)).data;
            expect(slots.break).toEqual({ start: yerevan(day(4), '13:00'), end: yerevan(day(4), '14:00') });
            expect(slots.slots).toContain(yerevan(day(4), '12:30'));
            expect(slots.slots).not.toContain(yerevan(day(4), '13:00'));
            expect(slots.slots).not.toContain(yerevan(day(4), '13:30'));
            expect(slots.slots).toContain(yerevan(day(4), '14:00'));
        });

        it('closed days: kept in order, booked visits on them reported, booking refused, slots empty', async () => {
            const closed = day(6);
            expect((await book(yerevan(closed, '10:00'), yerevan(closed, '10:30'))).status).toBe(201);

            const put = await t.api.put('/clinics/current/closed-dates', C.token, {
                closedDates: [
                    { date: day(9), title: 'Team day' },
                    { date: closed, title: 'Holiday' },
                    { date: closed, title: 'Holiday (twice)' },
                ],
            });
            expect(put.status).toBe(200);
            expect(put.data.clinic.closedDates.map((d: any) => d.date)).toEqual([closed, day(9)]);
            expect(put.data.bookedOnClosedDays).toEqual([{ date: closed, count: 1 }]);
            expect((await t.api.put('/clinics/current/closed-dates', recep.token, { closedDates: [] })).status).toBe(403);
            expect((await t.api.put('/clinics/current/closed-dates', C.token, { closedDates: [{ date: '2027-02-30' }] })).status).toBe(400);

            const refused = await book(yerevan(closed, '11:00'), yerevan(closed, '11:30'));
            expect(refused.status).toBe(409);
            expect(refused.body.code).toBe('clinicClosedDay');
            expect((await book(yerevan(closed, '11:00'), yerevan(closed, '11:30'), { allowOutsideHours: true })).status).toBe(201);

            const slots = (await t.api.get(`/schedule/slots?dentistId=${dentist.authId}&date=${closed}&duration=30`, recep.token)).data;
            expect(slots).toMatchObject({ off: true, closed: { date: closed, title: 'Holiday' }, slots: [] });
        });

        it("Armenia's public holidays for a year, in the clinic's language", async () => {
            const res = await t.api.get('/clinics/current/holidays?year=2027', C.token);
            expect(res.status).toBe(200);
            expect(res.data).toHaveLength(12);
            expect(res.data).toContainEqual({ date: '2027-01-06', title: 'Սուրբ Ծնունդ' });
            expect(res.data).toContainEqual({ date: '2027-09-21', title: 'Անկախության օր' });
            expect((await t.api.get('/clinics/current/holidays?year=1990', C.token)).status).toBe(400);
        });
    });

    it('the setup checklist: what a new clinic still has to do; hidden on request', async () => {
        const fresh = await t.registerClinic('Fresh');
        const first = (await t.api.get('/clinics/current/setup', fresh.token)).data;
        expect(first.steps.map((s: any) => s.key)).toEqual(['details', 'legal', 'logo', 'hours', 'prices', 'staff', 'patient', 'appointment']);
        const done = (r: any) => Object.fromEntries(r.steps.map((s: any) => [s.key, s.done]));
        expect(done(first)).toMatchObject({ legal: false, logo: false, staff: false, patient: false, appointment: false, prices: false });
        expect(first).toMatchObject({ complete: false, dismissed: false });

        await t.api.patch('/clinics/current', fresh.token, {
            phone: '+37410123456',
            address: { street: 'Tumanyan 1', city: 'Yerevan' },
            legalName: '«Ֆրեշ» ՍՊԸ',
            taxId: '01234567',
            logo: 'data:image/png;base64,iVBORw0KGgo=',
        });
        await t.addStaff(fresh, 'dentist', 'FreshDoc');
        await t.addPatient(fresh.token, 'FreshPatient');
        const treatment = (await t.api.get('/treatments?limit=1', fresh.token)).data;
        const first1 = (treatment.data ?? treatment)[0];
        await t.api.patch(`/treatments/${first1._id}`, fresh.token, { price: { amount: 12345, currency: 'AMD' } });

        const later = (await t.api.get('/clinics/current/setup', fresh.token)).data;
        expect(done(later)).toMatchObject({ details: true, legal: true, logo: true, staff: true, patient: true, prices: true, appointment: false });

        const hidden = await t.api.patch('/clinics/current/setup', fresh.token, { dismissed: true });
        expect(hidden.data.dismissed).toBe(true);
        expect((await t.api.patch('/clinics/current/setup', fresh.token, { dismissed: false })).data.dismissed).toBe(false);
        expect((await t.api.get('/clinics/current/setup', recep.token)).status).toBe(403);
    });
});
