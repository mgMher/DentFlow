/**
 * F22: Armenia's non-working public holidays (Labour Code, art. 182, as
 * amended in 2022), offered to a clinic as closed dates in one click. The
 * dates are fixed; the clinic removes any it works on.
 */
type Names = { hy: string; ru: string; en: string };

const HOLIDAYS: { mmdd: string; names: Names }[] = [
    { mmdd: '01-01', names: { hy: 'Նոր տարի', ru: 'Новый год', en: "New Year's Day" } },
    { mmdd: '01-02', names: { hy: 'Նոր տարի', ru: 'Новый год', en: 'New Year holiday' } },
    { mmdd: '01-06', names: { hy: 'Սուրբ Ծնունդ', ru: 'Рождество', en: 'Christmas' } },
    { mmdd: '01-28', names: { hy: 'Բանակի օր', ru: 'День армии', en: 'Army Day' } },
    { mmdd: '03-08', names: { hy: 'Կանանց տոն', ru: 'Женский день', en: "Women's Day" } },
    { mmdd: '04-24', names: { hy: 'Ցեղասպանության զոհերի հիշատակի օր', ru: 'День памяти жертв Геноцида', en: 'Genocide Remembrance Day' } },
    { mmdd: '05-01', names: { hy: 'Աշխատանքի օր', ru: 'День труда', en: 'Labour Day' } },
    { mmdd: '05-09', names: { hy: 'Հաղթանակի և խաղաղության տոն', ru: 'День Победы и мира', en: 'Victory and Peace Day' } },
    { mmdd: '05-28', names: { hy: 'Հանրապետության օր', ru: 'День Республики', en: 'Republic Day' } },
    { mmdd: '07-05', names: { hy: 'Սահմանադրության օր', ru: 'День Конституции', en: 'Constitution Day' } },
    { mmdd: '09-21', names: { hy: 'Անկախության օր', ru: 'День независимости', en: 'Independence Day' } },
    { mmdd: '12-31', names: { hy: 'Ամանորի նախօրե', ru: 'Канун Нового года', en: "New Year's Eve" } },
];

export const armenianHolidays = (year: number, language: string | undefined) => {
    const lang = (['hy', 'ru', 'en'].includes(language ?? '') ? language : 'hy') as keyof Names;
    return HOLIDAYS.map((h) => ({ date: `${year}-${h.mmdd}`, title: h.names[lang] }));
};
