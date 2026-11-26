/** The password-reset email (F9), in the clinic's language. */
type Lang = 'hy' | 'ru' | 'en';

const TEXT: Record<Lang, { subject: string; body: (name: string, clinic: string, link: string, minutes: number) => string }> = {
    hy: {
        subject: 'DentFlow — գաղտնաբառի վերականգնում',
        body: (name, clinic, link, minutes) =>
            `Բարև ${name},\n\nԳաղտնաբառը վերականգնելու հայտ է ստացվել ձեր DentFlow հաշվի համար (${clinic})։ Նոր գաղտնաբառ սահմանելու համար բացեք հղումը.\n\n${link}\n\nՀղումը գործում է ${minutes} րոպե և միայն մեկ անգամ։ Եթե հայտը դուք չեք ուղարկել, պարզապես անտեսեք այս նամակը։ Ձեր գաղտնաբառը չի փոխվի։`,
    },
    ru: {
        subject: 'DentFlow — восстановление пароля',
        body: (name, clinic, link, minutes) =>
            `Здравствуйте, ${name}!\n\nМы получили запрос на восстановление пароля к вашей учётной записи DentFlow (${clinic}). Чтобы задать новый пароль, откройте ссылку:\n\n${link}\n\nСсылка действует ${minutes} минут и только один раз. Если вы не запрашивали восстановление, просто проигнорируйте это письмо — пароль не изменится.`,
    },
    en: {
        subject: 'DentFlow — reset your password',
        body: (name, clinic, link, minutes) =>
            `Hello ${name},\n\nWe received a request to reset the password of your DentFlow account (${clinic}). To choose a new password, open this link:\n\n${link}\n\nThe link works for ${minutes} minutes and only once. If you didn't ask for this, ignore this email — your password stays the same.`,
    },
};

export const resetEmail = (language: string | undefined, name: string, clinic: string, link: string, minutes: number) => {
    const t = TEXT[(['hy', 'ru', 'en'].includes(language ?? '') ? language : 'hy') as Lang];
    return { subject: t.subject, text: t.body(name, clinic, link, minutes) };
};

/** F13: a new platform admin's first password, in English unless a language is known. */
const INVITE: Record<Lang, { subject: string; body: (name: string, link: string, hours: number) => string }> = {
    hy: {
        subject: 'DentFlow — հրավեր որպես հարթակի ադմինիստրատոր',
        body: (name, link, hours) =>
            `Բարև ${name},\n\nՁեզ համար ստեղծվել է DentFlow հարթակի ադմինիստրատորի հաշիվ։ Գաղտնաբառ ընտրելու համար բացեք հղումը.\n\n${link}\n\nՀղումը գործում է ${hours} ժամ և միայն մեկ անգամ։`,
    },
    ru: {
        subject: 'DentFlow — приглашение администратора платформы',
        body: (name, link, hours) =>
            `Здравствуйте, ${name}!\n\nДля вас создана учётная запись администратора платформы DentFlow. Чтобы задать пароль, откройте ссылку:\n\n${link}\n\nСсылка действует ${hours} часа и только один раз.`,
    },
    en: {
        subject: 'DentFlow — you are invited as a platform admin',
        body: (name, link, hours) =>
            `Hello ${name},\n\nA DentFlow platform admin account was created for you. To choose your password, open this link:\n\n${link}\n\nThe link works for ${hours} hours and only once.`,
    },
};

export const inviteEmail = (language: string | undefined, name: string, link: string, hours: number) => {
    const t = INVITE[(['hy', 'ru', 'en'].includes(language ?? '') ? language : 'en') as Lang];
    return { subject: t.subject, text: t.body(name, link, hours) };
};

/** F22: a new staff member's invitation, in the clinic's language. */
const STAFF_INVITE: Record<Lang, { subject: (clinic: string) => string; body: (name: string, clinic: string, link: string, hours: number) => string }> = {
    hy: {
        subject: (clinic) => `${clinic} — հրավեր DentFlow`,
        body: (name, clinic, link, hours) =>
            `Բարև ${name},\n\nՁեզ հրավիրում են աշխատելու DentFlow-ում (${clinic})։ Գաղտնաբառ ընտրելու և մուտք գործելու համար բացեք հղումը.\n\n${link}\n\nՀղումը գործում է ${hours} ժամ և միայն մեկ անգամ։ Եթե հղումը ժամկետանց է, խնդրեք կլինիկայի ադմինիստրատորին նորից ուղարկել։`,
    },
    ru: {
        subject: (clinic) => `${clinic} — приглашение в DentFlow`,
        body: (name, clinic, link, hours) =>
            `Здравствуйте, ${name}!\n\n${clinic} приглашает вас работать в DentFlow. Чтобы задать пароль и войти, откройте ссылку:\n\n${link}\n\nСсылка действует ${hours} часа и только один раз. Если срок истёк, попросите администратора клиники отправить её снова.`,
    },
    en: {
        subject: (clinic) => `${clinic} — you are invited to DentFlow`,
        body: (name, clinic, link, hours) =>
            `Hello ${name},\n\n${clinic} invites you to work in DentFlow. To choose your password and sign in, open this link:\n\n${link}\n\nThe link works for ${hours} hours and only once. If it has expired, ask the clinic's admin to send it again.`,
    },
};

export const staffInviteEmail = (language: string | undefined, name: string, clinic: string, link: string, hours: number) => {
    const t = STAFF_INVITE[(['hy', 'ru', 'en'].includes(language ?? '') ? language : 'hy') as Lang];
    return { subject: t.subject(clinic), text: t.body(name, clinic, link, hours) };
};
