/** F22: the email that sends a patient their invoice, in the clinic's language. */
type Lang = 'hy' | 'ru' | 'en';

interface Parts {
    patient: string;
    clinic: string;
    number: string;
    total: string;
    balance: string | null;
    link: string;
    until: string;
}

const TEXT: Record<Lang, { subject: (p: Parts) => string; body: (p: Parts) => string }> = {
    hy: {
        subject: (p) => `${p.clinic} — հաշիվ ${p.number}`,
        body: (p) =>
            `Բարև ${p.patient},\n\nՈւղարկում ենք ձեր ${p.number} հաշիվը՝ ${p.total}։${p.balance ? ` Վճարման ենթակա է՝ ${p.balance}։` : ''}\n\nՀաշիվը դիտելու կամ տպելու համար բացեք հղումը.\n${p.link}\n\nՀղումը գործում է մինչև ${p.until}։\n\nՀարգանքով՝\n${p.clinic}`,
    },
    ru: {
        subject: (p) => `${p.clinic} — счёт ${p.number}`,
        body: (p) =>
            `Здравствуйте, ${p.patient}!\n\nСчёт ${p.number} от ${p.clinic} на сумму ${p.total}.${p.balance ? ` К оплате: ${p.balance}.` : ''}\n\nПосмотреть или распечатать счёт:\n${p.link}\n\nСсылка действует до ${p.until}.`,
    },
    en: {
        subject: (p) => `${p.clinic} — invoice ${p.number}`,
        body: (p) =>
            `Hello ${p.patient},\n\nInvoice ${p.number} from ${p.clinic}: ${p.total}.${p.balance ? ` Amount due: ${p.balance}.` : ''}\n\nTo view or print it, open:\n${p.link}\n\nThe link works until ${p.until}.`,
    },
};

export const invoiceEmail = (language: string | undefined, parts: Parts) => {
    const t = TEXT[(['hy', 'ru', 'en'].includes(language ?? '') ? language : 'hy') as Lang];
    return { subject: t.subject(parts), text: t.body(parts) };
};
