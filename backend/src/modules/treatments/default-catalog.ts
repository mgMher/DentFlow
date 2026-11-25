import { ToothStatus } from 'src/modules/dental-records/dental-record.schema';
import { PriceUnit } from './treatment.schema';

/**
 * F19: the default catalogue a new clinic starts from — names in Armenian
 * (Russian and English as search translations), clinic codes numbered by
 * section (100s diagnostics … 900s children), prices in AMD as a realistic
 * Yerevan starting point the clinic is expected to adjust.
 */

export type Lang = 'hy' | 'ru' | 'en';
export type Names = Record<Lang, string>;

export interface DefaultSection {
    key: string;
    names: Names;
}

/** Sections of the default catalogue, in order. */
export const DEFAULT_SECTIONS: DefaultSection[] = [
    { key: 'diagnostic', names: { hy: 'Խորհրդատվություն և ախտորոշում', ru: 'Консультации и диагностика', en: 'Consultations and diagnostics' } },
    { key: 'general', names: { hy: 'Թերապիա', ru: 'Терапия', en: 'Fillings' } },
    { key: 'endodontic', names: { hy: 'Էնդոդոնտիա', ru: 'Эндодонтия', en: 'Root canals' } },
    { key: 'surgical', names: { hy: 'Վիրաբուժություն', ru: 'Хирургия', en: 'Surgery' } },
    { key: 'prosthodontic', names: { hy: 'Պրոթեզավորում', ru: 'Ортопедия', en: 'Prosthetics' } },
    { key: 'implant', names: { hy: 'Իմպլանտոլոգիա', ru: 'Имплантология', en: 'Implants' } },
    { key: 'orthodontic', names: { hy: 'Օրթոդոնտիա', ru: 'Ортодонтия', en: 'Orthodontics' } },
    { key: 'hygiene', names: { hy: 'Հիգիենա և սպիտակեցում', ru: 'Гигиена и отбеливание', en: 'Hygiene and whitening' } },
    { key: 'pediatric', names: { hy: 'Մանկական ստոմատոլոգիա', ru: 'Детская стоматология', en: 'Children' } },
];

/** The ten fixed categories before F19; existing clinics get these as their own list. */
export const LEGACY_SECTIONS: DefaultSection[] = [
    { key: 'diagnostic', names: { hy: 'Ախտորոշում', ru: 'Диагностика', en: 'Diagnostics' } },
    { key: 'preventive', names: { hy: 'Կանխարգելում', ru: 'Профилактика', en: 'Prevention' } },
    { key: 'general', names: { hy: 'Թերապիա', ru: 'Терапия', en: 'General' } },
    { key: 'endodontic', names: { hy: 'Էնդոդոնտիա', ru: 'Эндодонтия', en: 'Endodontics' } },
    { key: 'periodontic', names: { hy: 'Պարոդոնտոլոգիա', ru: 'Пародонтология', en: 'Periodontics' } },
    { key: 'surgical', names: { hy: 'Վիրաբուժություն', ru: 'Хирургия', en: 'Surgery' } },
    { key: 'prosthodontic', names: { hy: 'Պրոթեզավորում', ru: 'Ортопедия', en: 'Prosthetics' } },
    { key: 'orthodontic', names: { hy: 'Օրթոդոնտիա', ru: 'Ортодонтия', en: 'Orthodontics' } },
    { key: 'cosmetic', names: { hy: 'Էսթետիկ ստոմատոլոգիա', ru: 'Эстетика', en: 'Cosmetic' } },
    { key: 'pediatric', names: { hy: 'Մանկական ստոմատոլոգիա', ru: 'Детская стоматология', en: 'Children' } },
];

export interface DefaultTreatment {
    code: string;
    section: string;
    names: Names;
    unit: PriceUnit;
    duration: number;
    price: number;
    toothStatus?: ToothStatus;
}

const T = PriceUnit.TOOTH;
const J = PriceUnit.JAW;
const V = PriceUnit.VISIT;

type Row = [code: string, unit: PriceUnit, minutes: number, price: number, status: ToothStatus | null, hy: string, ru: string, en: string];

const rows: Record<string, Row[]> = {
    diagnostic: [
        ['101', V, 20, 5000, null, 'Առաջնային խորհրդատվություն', 'Первичная консультация', 'Initial consultation'],
        ['102', V, 15, 3000, null, 'Կրկնակի խորհրդատվություն', 'Повторная консультация', 'Follow-up consultation'],
        ['103', T, 10, 3000, null, 'Ներբերանային ռենտգեն նկար', 'Прицельный рентгеновский снимок', 'Periapical X-ray'],
        ['104', V, 10, 8000, null, 'Օրթոպանտոմոգրամ (ՕՊՏԳ)', 'Ортопантомограмма (ОПТГ)', 'Panoramic X-ray (OPG)'],
        ['105', J, 15, 15000, null, 'Համակարգչային տոմոգրաֆիա (3D), մեկ ծնոտ', 'Компьютерная томография (КЛКТ), одна челюсть', 'CBCT scan, one jaw'],
        ['106', V, 15, 25000, null, 'Համակարգչային տոմոգրաֆիա (3D), երկու ծնոտ', 'Компьютерная томография (КЛКТ), обе челюсти', 'CBCT scan, both jaws'],
        ['107', V, 5, 2000, null, 'Տեղային անզգայացում', 'Местная анестезия', 'Local anaesthesia'],
    ],
    general: [
        ['201', T, 45, 20000, ToothStatus.FILLED, 'Կոմպոզիտային լցավորում (առջևի ատամ)', 'Композитная пломба (передний зуб)', 'Composite filling (front tooth)'],
        ['202', T, 45, 25000, ToothStatus.FILLED, 'Կոմպոզիտային լցավորում (ծամող ատամ)', 'Композитная пломба (жевательный зуб)', 'Composite filling (back tooth)'],
        ['203', T, 60, 35000, ToothStatus.FILLED, 'Գեղարվեստական վերականգնում', 'Художественная реставрация', 'Aesthetic restoration'],
        ['204', T, 30, 12000, ToothStatus.FILLED, 'Ապակեիոնոմերային լցավորում', 'Стеклоиономерная пломба', 'Glass-ionomer filling'],
        ['205', T, 15, 3000, null, 'Ժամանակավոր լցանյութ', 'Временная пломба', 'Temporary filling'],
        ['206', T, 45, 22000, ToothStatus.FILLED, 'Լցանյութի փոխարինում', 'Замена пломбы', 'Filling replacement'],
    ],
    endodontic: [
        ['301', T, 60, 30000, ToothStatus.ROOT_CANAL, 'Արմատախողովակների բուժում (1 խողովակ)', 'Лечение каналов (1 канал)', 'Root canal treatment (1 canal)'],
        ['302', T, 75, 45000, ToothStatus.ROOT_CANAL, 'Արմատախողովակների բուժում (2 խողովակ)', 'Лечение каналов (2 канала)', 'Root canal treatment (2 canals)'],
        ['303', T, 90, 60000, ToothStatus.ROOT_CANAL, 'Արմատախողովակների բուժում (3 խողովակ)', 'Лечение каналов (3 канала)', 'Root canal treatment (3 canals)'],
        ['304', T, 90, 50000, ToothStatus.ROOT_CANAL, 'Արմատախողովակների կրկնակի բուժում', 'Перелечивание каналов', 'Root canal retreatment'],
        ['305', T, 20, 5000, null, 'Խողովակներում դեղի դրում', 'Временное пломбирование каналов', 'Temporary canal dressing'],
        ['306', T, 20, 10000, null, 'Ապակեթելային շտիֆտ', 'Стекловолоконный штифт', 'Fibre post'],
    ],
    surgical: [
        ['401', T, 30, 12000, ToothStatus.MISSING, 'Ատամի հեռացում (պարզ)', 'Удаление зуба (простое)', 'Tooth extraction (simple)'],
        ['402', T, 45, 25000, ToothStatus.MISSING, 'Ատամի հեռացում (բարդ)', 'Удаление зуба (сложное)', 'Tooth extraction (complex)'],
        ['403', T, 60, 35000, ToothStatus.MISSING, 'Իմաստության ատամի հեռացում', 'Удаление зуба мудрости', 'Wisdom tooth extraction'],
        ['404', T, 90, 60000, ToothStatus.MISSING, 'Ռետենցված իմաստության ատամի հեռացում', 'Удаление ретинированного зуба мудрости', 'Impacted wisdom tooth extraction'],
        ['405', T, 60, 50000, null, 'Արմատի գագաթի ռեզեկցիա', 'Резекция верхушки корня', 'Apicoectomy'],
        ['406', T, 30, 10000, null, 'Թարախակույտի բացում', 'Вскрытие абсцесса', 'Abscess drainage'],
    ],
    prosthodontic: [
        ['501', T, 60, 60000, ToothStatus.CROWN, 'Մետաղակերամիկական պսակ', 'Металлокерамическая коронка', 'Metal-ceramic crown'],
        ['502', T, 60, 110000, ToothStatus.CROWN, 'Ցիրկոնե պսակ', 'Циркониевая коронка', 'Zirconia crown'],
        ['503', T, 60, 130000, ToothStatus.CROWN, 'Ամբողջական կերամիկական պսակ (E.max)', 'Безметалловая коронка (E.max)', 'All-ceramic crown (E.max)'],
        ['504', T, 60, 140000, ToothStatus.VENEER, 'Կերամիկական վինիր', 'Керамический винир', 'Ceramic veneer'],
        ['505', T, 60, 80000, null, 'Ներդիր (ինլեյ / օնլեյ)', 'Вкладка (инлей / онлей)', 'Inlay / onlay'],
        ['506', T, 30, 10000, null, 'Ժամանակավոր պսակ', 'Временная коронка', 'Temporary crown'],
        ['507', T, 15, 5000, null, 'Պսակի հեռացում', 'Снятие коронки', 'Crown removal'],
        ['508', J, 60, 200000, null, 'Լրիվ շարժական պրոթեզ', 'Полный съёмный протез', 'Full removable denture'],
        ['509', J, 60, 150000, null, 'Մասնակի շարժական պրոթեզ', 'Частичный съёмный протез', 'Partial removable denture'],
        ['510', J, 60, 280000, null, 'Բյուգելային պրոթեզ', 'Бюгельный протез', 'Clasp denture'],
    ],
    implant: [
        ['601', T, 60, 220000, ToothStatus.IMPLANT, 'Իմպլանտի տեղադրում (Կորեա)', 'Установка импланта (Корея)', 'Implant placement (Korean system)'],
        ['602', T, 60, 450000, ToothStatus.IMPLANT, 'Իմպլանտի տեղադրում (պրեմիում)', 'Установка импланта (премиум)', 'Implant placement (premium system)'],
        ['603', T, 15, 15000, null, 'Լնդի ձևավորիչ', 'Формирователь десны', 'Healing abutment'],
        ['604', T, 20, 40000, null, 'Աբատմենտ', 'Абатмент', 'Abutment'],
        ['605', T, 60, 100000, ToothStatus.CROWN, 'Մետաղակերամիկական պսակ իմպլանտի վրա', 'Металлокерамическая коронка на импланте', 'Metal-ceramic crown on implant'],
        ['606', T, 60, 150000, ToothStatus.CROWN, 'Ցիրկոնե պսակ իմպլանտի վրա', 'Циркониевая коронка на импланте', 'Zirconia crown on implant'],
        ['607', T, 45, 80000, null, 'Սինուս-լիֆտինգ (փակ)', 'Синус-лифтинг (закрытый)', 'Sinus lift (closed)'],
        ['608', T, 90, 250000, null, 'Սինուս-լիֆտինգ (բաց)', 'Синус-лифтинг (открытый)', 'Sinus lift (open)'],
        ['609', T, 60, 120000, null, 'Ոսկրային պլաստիկա', 'Костная пластика', 'Bone grafting'],
    ],
    orthodontic: [
        ['701', V, 30, 8000, null, 'Օրթոդոնտի խորհրդատվություն', 'Консультация ортодонта', 'Orthodontic consultation'],
        ['702', J, 90, 350000, null, 'Մետաղական բրեկետ-համակարգ (մեկ ծնոտ)', 'Металлическая брекет-система (одна челюсть)', 'Metal braces (one jaw)'],
        ['703', J, 90, 450000, null, 'Կերամիկական բրեկետ-համակարգ (մեկ ծնոտ)', 'Керамическая брекет-система (одна челюсть)', 'Ceramic braces (one jaw)'],
        ['704', V, 30, 15000, null, 'Բրեկետ-համակարգի ակտիվացում', 'Активация брекет-системы', 'Braces adjustment'],
        ['705', V, 60, 1200000, null, 'Էլայներներ (բուժման կուրս)', 'Элайнеры (курс лечения)', 'Clear aligners (full course)'],
        ['706', J, 30, 40000, null, 'Ռետեյներ (մեկ ծնոտ)', 'Ретейнер (одна челюсть)', 'Retainer (one jaw)'],
    ],
    hygiene: [
        ['801', V, 60, 20000, null, 'Պրոֆեսիոնալ հիգիենա (ուլտրաձայն, Air Flow, փայլեցում)', 'Профессиональная гигиена (ультразвук, Air Flow, полировка)', 'Professional cleaning (ultrasonic, Air Flow, polishing)'],
        ['802', J, 30, 10000, null, 'Ատամնաքարի հեռացում (մեկ ծնոտ)', 'Снятие зубного камня (одна челюсть)', 'Scaling (one jaw)'],
        ['803', V, 15, 5000, null, 'Ֆտորապատում', 'Фторирование', 'Fluoride varnish'],
        ['804', T, 15, 5000, null, 'Լնդագրպանի փակ կյուրետաժ', 'Закрытый кюретаж', 'Closed curettage'],
        ['805', V, 90, 90000, null, 'Ատամների սպիտակեցում կաբինետում', 'Кабинетное отбеливание', 'In-office whitening'],
        ['806', V, 30, 50000, null, 'Տնային սպիտակեցման կապաներ', 'Каппы для домашнего отбеливания', 'Home whitening trays'],
        ['807', J, 30, 35000, null, 'Գիշերային պաշտպանիչ կապա', 'Ночная защитная каппа', 'Night guard'],
    ],
    pediatric: [
        ['901', V, 20, 4000, null, 'Մանկական խորհրդատվություն', 'Детская консультация', "Children's consultation"],
        ['902', T, 30, 10000, ToothStatus.FILLED, 'Կաթնատամի լցավորում', 'Пломба молочного зуба', 'Baby tooth filling'],
        ['903', T, 30, 15000, null, 'Կաթնատամի պուլպոտոմիա', 'Пульпотомия молочного зуба', 'Baby tooth pulpotomy'],
        ['904', T, 15, 5000, ToothStatus.MISSING, 'Կաթնատամի հեռացում', 'Удаление молочного зуба', 'Baby tooth extraction'],
        ['905', T, 20, 7000, null, 'Ճեղքերի հերմետիզացում', 'Герметизация фиссур', 'Fissure sealant'],
        ['906', V, 30, 10000, null, 'Մանկական պրոֆեսիոնալ հիգիենա', 'Детская профессиональная гигиена', "Children's cleaning"],
    ],
};

export const DEFAULT_CATALOG: DefaultTreatment[] = DEFAULT_SECTIONS.flatMap(({ key }) =>
    (rows[key] ?? []).map(([code, unit, duration, price, status, hy, ru, en]) => ({
        code,
        section: key,
        names: { hy, ru, en },
        unit,
        duration,
        price,
        ...(status ? { toothStatus: status } : {}),
    })),
);

/** The clinic's language picks the main name; the other two become search translations. */
export const namesFor = (names: Names, lang: string) => {
    const main: Lang = lang === 'ru' || lang === 'en' ? lang : 'hy';
    return {
        name: names[main],
        ...(main !== 'en' ? { nameEn: names.en } : {}),
        ...(main !== 'hy' ? { nameHy: names.hy } : {}),
        ...(main !== 'ru' ? { nameRu: names.ru } : {}),
    };
};

/** Old default codes (US ADA) priced once per visit or per jaw; every other item stays per tooth. */
export const LEGACY_UNITS: Record<string, PriceUnit> = {
    D0145: V,
    D0150: V,
    D0330: V,
    D1110: V,
    D1206: V,
    D8080: V,
    D9972: V,
    D4341: J,
};
