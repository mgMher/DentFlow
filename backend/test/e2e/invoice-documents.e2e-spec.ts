import { MailService } from 'src/common/mail/mail.service';
import { Clinic, Staff, startApp, TestApp } from './app';

/** F22: the whole-invoice discount, the teeth column, the number prefix, sending the invoice (email, link), the patient's page. */
describe('Invoice documents (e2e)', () => {
    let t: TestApp;
    let C: Clinic;
    let dentist: Staff, recep: Staff, assistant: Staff;
    let patient: any;
    let mail: MailService;

    const lastMail = (to: string) => [...mail.outbox].reverse().find((m) => m.to === to);
    const tokenOf = (url: string) => url.split('/i/')[1];
    const invoice = (body: Record<string, unknown>) => t.api.post('/billing/invoices', recep.token, { patientId: patient._id, ...body });

    beforeAll(async () => {
        t = await startApp();
        mail = t.app.get(MailService);
        C = await t.registerClinic('Docs');
        dentist = await t.addStaff(C, 'dentist', 'DocDoc');
        recep = await t.addStaff(C, 'receptionist');
        assistant = await t.addStaff(C, 'assistant');
        patient = await t.addPatient(C.token, 'Mariam');
        await t.api.patch(`/patients/${patient._id}`, C.token, { email: 'mariam@e2e.test' });
    });
    afterAll(() => t.close());

    describe('the whole-invoice discount', () => {
        it('a percent of what is left after line discounts', async () => {
            const res = await invoice({
                items: [
                    { description: 'Filling', unitPrice: 20000, quantity: 2, discount: 10 },
                    { description: 'X-ray', unitPrice: 4000 },
                ],
                invoiceDiscountType: 'percent',
                invoiceDiscountValue: 10,
            });
            expect(res.status).toBe(201);
            // 40,000 − 4,000 + 4,000 = 40,000; 10% of that = 4,000.
            expect(res.data).toMatchObject({
                subtotal: 44000,
                invoiceDiscount: 4000,
                discountTotal: 8000,
                totalAmount: 36000,
                invoiceDiscountType: 'percent',
                invoiceDiscountValue: 10,
            });
        });

        it('a fixed sum; changed on a draft; never more than the invoice', async () => {
            const res = await invoice({ items: [{ description: 'Crown', unitPrice: 50000 }], invoiceDiscountType: 'amount', invoiceDiscountValue: 5000 });
            expect(res.data).toMatchObject({ invoiceDiscount: 5000, invoiceDiscountValue: 5000, totalAmount: 45000 });

            // New lines: the sum stays.
            const lines = await t.api.patch(`/billing/invoices/${res.data._id}`, recep.token, { items: [{ description: 'Crown', unitPrice: 60000 }] });
            expect(lines.data).toMatchObject({ invoiceDiscount: 5000, totalAmount: 55000 });
            // Switched to a percent.
            const pct = await t.api.patch(`/billing/invoices/${res.data._id}`, recep.token, { invoiceDiscountType: 'percent', invoiceDiscountValue: 50 });
            expect(pct.data).toMatchObject({ invoiceDiscount: 30000, totalAmount: 30000, invoiceDiscountType: 'percent' });
            // Removed.
            const none = await t.api.patch(`/billing/invoices/${res.data._id}`, recep.token, { invoiceDiscountValue: 0 });
            expect(none.data.invoiceDiscount).toBe(0);
            expect(none.data.totalAmount).toBe(60000);
            expect(none.data.invoiceDiscountType).toBeUndefined();

            const tooMuch = await t.api.patch(`/billing/invoices/${res.data._id}`, recep.token, { invoiceDiscountType: 'amount', invoiceDiscountValue: 60001 });
            expect(tooMuch.status).toBe(400);
            expect(tooMuch.body.code).toBe('invoiceDiscountTooLarge');
            expect((await invoice({ items: [{ description: 'X', unitPrice: 100 }], invoiceDiscountType: 'percent', invoiceDiscountValue: 101 })).body.code).toBe(
                'invoiceDiscountTooLarge',
            );
        });
    });

    it("the teeth column: a chart entry's teeth, or chosen; FDI only", async () => {
        const entry = (
            await t.api.post(`/dental-records/${patient._id}/treatment-entry`, dentist.token, { teeth: [46, 36], treatmentName: 'Implant', cost: 300000, currency: 'AMD' })
        ).data;
        const res = await invoice({
            items: [
                { description: 'Implant', unitPrice: 300000, quantity: 2, treatmentEntryId: entry._id },
                { description: 'Cleaning', unitPrice: 15000, teeth: [21, 11, 11] },
                { description: 'Consultation', unitPrice: 5000 },
            ],
        });
        expect(res.status).toBe(201);
        expect(res.data.items.map((i: any) => i.teeth)).toEqual([[36, 46], [11, 21], undefined]);
        expect((await invoice({ items: [{ description: 'X', unitPrice: 1, teeth: [19] }] })).status).toBe(400);
    });

    it("numbers carry the clinic's prefix; a new prefix applies to new invoices, the counter runs on", async () => {
        const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Yerevan', year: 'numeric' }).format(new Date());
        const before = (await invoice({ items: [{ description: 'A', unitPrice: 1000 }] })).data.invoiceNumber as string;
        expect(before).toMatch(new RegExp(`^INV-${year}-\\d{5}$`));
        await t.api.patch('/clinics/current', C.token, { invoicePrefix: 'ԴՖ' });
        const after = (await invoice({ items: [{ description: 'B', unitPrice: 1000 }] })).data.invoiceNumber as string;
        expect(after).toBe(`ԴՖ-${year}-${String(Number(before.slice(-5)) + 1).padStart(5, '0')}`);
        expect((await t.api.get(`/billing/invoices?search=${encodeURIComponent('ԴՖ')}`, recep.token)).data.data.some((i: any) => i.invoiceNumber === after)).toBe(true);
    });

    describe('sending the invoice', () => {
        let issued: any;

        beforeAll(async () => {
            await t.api.patch('/clinics/current', C.token, { legalName: '«Դոքս» ՍՊԸ', taxId: '02599999', bankName: 'Ameriabank', bankAccount: '1570000000000001' });
            issued = (
                await invoice({
                    items: [{ description: 'Root canal', unitPrice: 40000, teeth: [26] }],
                    invoiceDiscountType: 'amount',
                    invoiceDiscountValue: 5000,
                    issue: true,
                })
            ).data;
        });

        it('only an issued invoice; a draft is refused', async () => {
            const draft = (await invoice({ items: [{ description: 'Draft', unitPrice: 1000 }] })).data;
            const res = await t.api.post(`/billing/invoices/${draft._id}/share`, recep.token);
            expect(res.status).toBe(400);
            expect(res.body.code).toBe('invoiceNotShareable');
            expect((await t.api.post(`/billing/invoices/${issued._id}/share`, dentist.token)).status).toBe(403);
        });

        it("email to the patient: the clinic's language, the total, the link; copying gives the same link", async () => {
            const sent = await t.api.post(`/billing/invoices/${issued._id}/send`, recep.token, {});
            expect(sent.status).toBe(200);
            expect(sent.data).toMatchObject({ invoiceNumber: issued.invoiceNumber, sentTo: 'mariam@e2e.test' });
            const days = (Date.parse(sent.data.expiresAt) - Date.now()) / 86_400_000;
            expect(Math.round(days)).toBe(30);

            const email = lastMail('mariam@e2e.test')!;
            expect(email.subject).toMatch(new RegExp(`^Docs .* — հաշիվ ${issued.invoiceNumber}$`));
            expect(email.text).toContain('35,000 ֏');
            expect(email.text).toContain(sent.data.url);

            const copy = await t.api.post(`/billing/invoices/${issued._id}/share`, recep.token);
            expect(copy.data.url).toBe(sent.data.url);
            const row = (await t.api.get(`/billing/invoices/${issued._id}`, recep.token)).data;
            expect(row).toMatchObject({ shareActive: true, sentTo: 'mariam@e2e.test' });
            expect(row.shareToken).toBeUndefined();

            // Another address, typed by reception.
            expect((await t.api.post(`/billing/invoices/${issued._id}/send`, recep.token, { email: 'Parent@E2E.test' })).data.sentTo).toBe('parent@e2e.test');
            expect((await t.api.post(`/billing/invoices/${issued._id}/send`, recep.token, { email: 'nope' })).status).toBe(400);

            const log = (await t.api.get('/audit?area=billing&limit=50', C.token)).data;
            const entries = log.data ?? log.items ?? log;
            const entry = entries.find((e: any) => e.event === 'billing.sendInvoice');
            expect(entry.details).toMatchObject({ invoiceNumber: issued.invoiceNumber });
            expect(JSON.stringify(entries)).not.toContain(tokenOf(sent.data.url));
        });

        it('no email on file and none typed: refused', async () => {
            const other = await t.addPatient(C.token, 'NoMail');
            const inv = (await t.api.post('/billing/invoices', recep.token, { patientId: other._id, items: [{ description: 'X', unitPrice: 1000 }], issue: true })).data;
            const res = await t.api.post(`/billing/invoices/${inv._id}/send`, recep.token, {});
            expect(res.status).toBe(400);
            expect(res.body.code).toBe('patientNoEmail');
        });

        it("the patient's page: no sign-in, letterhead and invoice only; withdrawn at once", async () => {
            const { url } = (await t.api.post(`/billing/invoices/${issued._id}/share`, recep.token)).data;
            const page = await t.api.get(`/public/invoices/${tokenOf(url)}`);
            expect(page.status).toBe(200);
            expect(page.data.clinic).toMatchObject({ name: expect.stringMatching(/^Docs/), legalName: '«Դոքս» ՍՊԸ', taxId: '02599999', bankName: 'Ameriabank', bankAccount: '1570000000000001' });
            expect(page.data.patient).toMatchObject({ firstName: 'Mariam', lastName: expect.any(String) });
            expect(Object.keys(page.data.patient).sort()).toEqual(expect.arrayContaining(['firstName', 'lastName']));
            expect(page.data.invoice).toMatchObject({
                invoiceNumber: issued.invoiceNumber,
                totalAmount: 35000,
                invoiceDiscount: 5000,
                balance: 35000,
                items: [{ description: 'Root canal', teeth: [26], total: 40000 }],
            });
            // Nothing else about the patient (their contacts), and no internal ids.
            expect(JSON.stringify(page.data)).not.toMatch(/mariam@e2e\.test|clinicId|patientId|createdBy/);
            expect((await t.api.get(`/billing/invoices/${issued._id}`, recep.token)).data.shareViewedAt).toBeTruthy();

            // A payment shows on the same link.
            await t.api.post(`/billing/invoices/${issued._id}/payments`, recep.token, { method: 'cash', amount: 10000 });
            expect((await t.api.get(`/public/invoices/${tokenOf(url)}`)).data.invoice).toMatchObject({ paidAmount: 10000, balance: 25000, status: 'partial' });

            expect((await t.api.del(`/billing/invoices/${issued._id}/share`, recep.token)).status).toBe(200);
            const gone = await t.api.get(`/public/invoices/${tokenOf(url)}`);
            expect(gone.status).toBe(404);
            expect(gone.body.code).toBe('invoiceLinkInvalid');
            expect((await t.api.get(`/billing/invoices/${issued._id}`, recep.token)).data.shareActive).toBe(false);

            // A new link after withdrawal is a different one.
            const fresh = (await t.api.post(`/billing/invoices/${issued._id}/share`, recep.token)).data.url;
            expect(fresh).not.toBe(url);
            expect((await t.api.get('/public/invoices/not-a-token')).status).toBe(404);
        });

        it('a link that ran out no longer opens', async () => {
            const { url } = (await t.api.post(`/billing/invoices/${issued._id}/share`, recep.token)).data;
            await t.db().collection('invoices').updateOne({ invoiceNumber: issued.invoiceNumber }, { $set: { shareExpiresAt: new Date(Date.now() - 1000) } });
            expect((await t.api.get(`/public/invoices/${tokenOf(url)}`)).status).toBe(404);
            // Sharing again makes a new one.
            const again = (await t.api.post(`/billing/invoices/${issued._id}/share`, recep.token)).data.url;
            expect(again).not.toBe(url);
            expect((await t.api.get(`/public/invoices/${tokenOf(again)}`)).status).toBe(200);
            // Assistants don't bill.
            expect((await t.api.post(`/billing/invoices/${issued._id}/send`, assistant.token, {})).status).toBe(403);
        });
    });
});
