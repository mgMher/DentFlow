import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'crypto';
import { Connection, Model, Types } from 'mongoose';
import { MailService } from 'src/common/mail/mail.service';
import { Currency, MINOR_DIGITS, errorBody, toClinicDateString, toMajor } from 'src/common/utils';
import { Patient, PatientDocument } from 'src/modules/patients/patient.schema';
import { Invoice, InvoiceDocument, InvoiceStatus } from './invoice.schema';
import { invoiceEmail } from './invoice-email';

/** F22: how long a patient's invoice link works; sending or copying it again extends it. */
export const SHARE_DAYS = 30;

/** Invoices a patient may be sent: issued ones, paid or not. */
const SHAREABLE = [InvoiceStatus.ISSUED, InvoiceStatus.PARTIAL, InvoiceStatus.PAID];

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** What printed documents and the patient's page show about the clinic. */
const CLINIC_LETTERHEAD = 'name legalName taxId bankName bankAccount address phone email logo language timezone';

const money = (minor: number, currency: Currency) => {
    const amount = toMajor(minor ?? 0, currency).toLocaleString('en-US', {
        minimumFractionDigits: MINOR_DIGITS[currency],
        maximumFractionDigits: MINOR_DIGITS[currency],
    });
    return currency === Currency.AMD ? `${amount} ֏` : `${amount} ${currency}`;
};

/**
 * F22: an issued invoice, sent to the patient — a private link that opens it
 * read-only without signing in, emailed or copied to send another way.
 */
@Injectable()
export class InvoiceShareService {
    private readonly logger = new Logger(InvoiceShareService.name);

    constructor(
        @InjectModel(Invoice.name) private readonly invoiceModel: Model<InvoiceDocument>,
        @InjectModel(Patient.name) private readonly patientModel: Model<PatientDocument>,
        @InjectConnection() private readonly connection: Connection,
        private readonly mail: MailService,
    ) {}

    private linkFor(token: string) {
        return `${(process.env.CLIENT_URL || 'http://localhost:3000').replace(/\/$/, '')}/i/${token}`;
    }

    /** The invoice's link, made if there is none (or it ran out), valid another SHARE_DAYS from now. */
    async share(clinicId: Types.ObjectId, invoiceId: Types.ObjectId) {
        const invoice = await this.invoiceModel
            .findOne({ _id: invoiceId, clinicId })
            .select('+shareToken invoiceNumber status shareExpiresAt')
            .lean();
        if (!invoice) throw new NotFoundException(errorBody('invoiceNotFound', 'Invoice not found'));
        if (!SHAREABLE.includes(invoice.status)) {
            throw new BadRequestException(errorBody('invoiceNotShareable', 'Only an issued invoice can be sent to the patient'));
        }
        const live = invoice.shareToken && invoice.shareExpiresAt && invoice.shareExpiresAt > new Date();
        const token = live ? invoice.shareToken! : randomBytes(32).toString('base64url');
        const expiresAt = new Date(Date.now() + SHARE_DAYS * 86_400_000);
        await this.invoiceModel.updateOne({ _id: invoice._id }, { $set: { shareToken: token, shareExpiresAt: expiresAt } });
        return { invoiceNumber: invoice.invoiceNumber, url: this.linkFor(token), expiresAt };
    }

    /** The link stops working at once. */
    async revoke(clinicId: Types.ObjectId, invoiceId: Types.ObjectId) {
        const res = await this.invoiceModel.findOneAndUpdate(
            { _id: invoiceId, clinicId },
            { $unset: { shareToken: '', shareExpiresAt: '' } },
            { projection: { invoiceNumber: 1 } },
        );
        if (!res) throw new NotFoundException(errorBody('invoiceNotFound', 'Invoice not found'));
        return { invoiceNumber: res.invoiceNumber, revoked: true };
    }

    /** Email the link to the patient (or another address reception typed). */
    async send(clinicId: Types.ObjectId, invoiceId: Types.ObjectId, email?: string) {
        const invoice = await this.invoiceModel.findOne({ _id: invoiceId, clinicId }).select('patientId status').lean();
        if (!invoice) throw new NotFoundException(errorBody('invoiceNotFound', 'Invoice not found'));
        const patient = await this.patientModel.findOne({ _id: invoice.patientId, clinicId }).select('firstName lastName email').lean();
        const to = (email || patient?.email || '').trim().toLowerCase();
        if (!to) throw new BadRequestException(errorBody('patientNoEmail', 'The patient has no email address'));

        const { url, expiresAt, invoiceNumber } = await this.share(clinicId, invoiceId);
        const [full, clinic] = await Promise.all([
            this.invoiceModel.findById(invoiceId).select('totalAmount paidAmount currency status').lean(),
            this.connection.collection('clinics').findOne({ _id: clinicId }, { projection: { name: 1, language: 1, timezone: 1 } }),
        ]);
        const currency = full!.currency;
        const due = full!.totalAmount - full!.paidAmount;
        const mail = invoiceEmail(clinic?.language, {
            patient: patient?.firstName || '',
            clinic: clinic?.name ?? 'DentFlow',
            number: invoiceNumber,
            total: money(full!.totalAmount, currency),
            balance: due > 0 && full!.paidAmount > 0 ? money(due, currency) : null,
            link: url,
            until: toClinicDateString(expiresAt, clinic?.timezone || 'Asia/Yerevan').split('-').reverse().join('.'),
        });
        try {
            await this.mail.send({ to, ...mail });
        } catch (err) {
            this.logger.error(`Invoice ${invoiceNumber} email failed: ${(err as Error).message}`);
            throw new ServiceUnavailableException(errorBody('emailFailed', 'The email could not be sent'));
        }
        await this.invoiceModel.updateOne({ _id: invoiceId }, { $set: { sentAt: new Date(), sentTo: to } });
        return { invoiceNumber, sentTo: to, url, expiresAt };
    }

    /**
     * What the patient's link shows: the clinic's letterhead and the
     * invoice, nothing else about the patient. Opening it is noted.
     */
    async publicView(token: string) {
        const invalid = () => new NotFoundException(errorBody('invoiceLinkInvalid', 'This link has expired or was withdrawn'));
        if (!TOKEN.test(token)) throw invalid();
        const invoice = await this.invoiceModel
            .findOneAndUpdate({ shareToken: token, shareExpiresAt: { $gt: new Date() } }, { $set: { shareViewedAt: new Date() } }, { new: true })
            .lean();
        if (!invoice) throw invalid();
        const [clinic, patient] = await Promise.all([
            this.connection.collection('clinics').findOne({ _id: invoice.clinicId }, { projection: Object.fromEntries(CLINIC_LETTERHEAD.split(' ').map((k) => [k, 1])) }),
            this.patientModel.findById(invoice.patientId).select('firstName lastName patronymic').lean(),
        ]);
        const currency = invoice.currency;
        const major = (v: number | undefined) => toMajor(v ?? 0, currency);
        const { _id, ...letterhead } = clinic ?? ({} as Record<string, unknown>);
        return {
            clinic: letterhead,
            patient: patient ? { firstName: patient.firstName, lastName: patient.lastName, patronymic: patient.patronymic } : null,
            invoice: {
                invoiceNumber: invoice.invoiceNumber,
                status: invoice.status,
                issuedAt: invoice.issuedAt,
                dueDate: invoice.dueDate,
                currency,
                items: invoice.items.map((i) => ({
                    description: i.description,
                    teeth: i.teeth ?? [],
                    quantity: i.quantity,
                    unitPrice: major(i.unitPrice),
                    discount: i.discount,
                    total: major(i.total),
                })),
                subtotal: major(invoice.subtotal),
                discountTotal: major(invoice.discountTotal),
                invoiceDiscount: major(invoice.invoiceDiscount),
                invoiceDiscountType: invoice.invoiceDiscountType,
                invoiceDiscountValue:
                    invoice.invoiceDiscountType === 'amount' ? major(invoice.invoiceDiscountValue) : invoice.invoiceDiscountValue,
                taxAmount: major(invoice.taxAmount),
                totalAmount: major(invoice.totalAmount),
                paidAmount: major(invoice.paidAmount),
                balance: invoice.status === InvoiceStatus.CANCELLED ? 0 : major(invoice.totalAmount - invoice.paidAmount),
                notes: invoice.notes,
            },
        };
    }
}
