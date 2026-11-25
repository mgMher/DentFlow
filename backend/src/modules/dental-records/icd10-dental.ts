/**
 * F20: ICD-10 (WHO) dental diagnoses, chapter K00–K08, with names in Armenian,
 * Russian (МКБ-10 wording) and English. Served to the client as one list
 * (`GET /dental-records/diagnosis-codes`) and used to check codes.
 */

export interface DiagnosisCode {
    code: string;
    /** The three-character block it belongs to (`K02`). */
    group: string;
    hy: string;
    ru: string;
    en: string;
}

type Row = [code: string, hy: string, ru: string, en: string];

export const DIAGNOSIS_GROUPS: Row[] = [
    ['K00', 'Ատամների զարգացման և ծկթման խանգարումներ', 'Нарушения развития и прорезывания зубов', 'Disorders of tooth development and eruption'],
    ['K01', 'Ռետենցված և իմպակտացված ատամներ', 'Ретинированные и импактные зубы', 'Embedded and impacted teeth'],
    ['K02', 'Ատամների կարիես', 'Кариес зубов', 'Dental caries'],
    ['K03', 'Ատամների կարծր հյուսվածքների այլ հիվանդություններ', 'Другие болезни твёрдых тканей зубов', 'Other diseases of hard tissues of teeth'],
    ['K04', 'Պուլպայի և պերիապիկալ հյուսվածքների հիվանդություններ', 'Болезни пульпы и периапикальных тканей', 'Diseases of pulp and periapical tissues'],
    ['K05', 'Գինգիվիտ և պարոդոնտի հիվանդություններ', 'Гингивит и болезни пародонта', 'Gingivitis and periodontal diseases'],
    ['K06', 'Լնդի և անատամ ալվեոլային ելունի այլ խանգարումներ', 'Другие изменения десны и беззубого альвеолярного края', 'Other disorders of gingiva and edentulous alveolar ridge'],
    ['K07', 'Դիմածնոտային անոմալիաներ (ներառյալ կծվածքի)', 'Челюстно-лицевые аномалии (включая аномалии прикуса)', 'Dentofacial anomalies (including malocclusion)'],
    ['K08', 'Ատամների և հենարանային ապարատի այլ խանգարումներ', 'Другие изменения зубов и их опорного аппарата', 'Other disorders of teeth and supporting structures'],
];

const rows: Row[] = [
    ['K00.0', 'Ադենտիա', 'Адентия', 'Anodontia'],
    ['K00.1', 'Գերհամալիր ատամներ', 'Сверхкомплектные зубы', 'Supernumerary teeth'],
    ['K00.2', 'Ատամների չափի և ձևի անոմալիաներ', 'Аномалии размеров и формы зубов', 'Abnormalities of size and form of teeth'],
    ['K00.3', 'Բծավոր ատամներ (ֆլյուորոզ)', 'Крапчатые зубы', 'Mottled teeth'],
    ['K00.4', 'Ատամների ձևավորման խանգարումներ', 'Нарушения формирования зубов', 'Disturbances in tooth formation'],
    ['K00.5', 'Ատամի կառուցվածքի ժառանգական խանգարումներ', 'Наследственные нарушения структуры зуба', 'Hereditary disturbances in tooth structure'],
    ['K00.6', 'Ատամների ծկթման խանգարումներ', 'Нарушения прорезывания зубов', 'Disturbances in tooth eruption'],
    ['K00.7', 'Ատամների ծկթման համախտանիշ', 'Синдром прорезывания зубов', 'Teething syndrome'],
    ['K00.8', 'Ատամների զարգացման այլ խանգարումներ', 'Другие нарушения развития зубов', 'Other disorders of tooth development'],
    ['K00.9', 'Ատամների զարգացման չճշտված խանգարում', 'Нарушение развития зубов неуточнённое', 'Disorder of tooth development, unspecified'],
    ['K01.0', 'Ռետենցված ատամներ', 'Ретинированные зубы', 'Embedded teeth'],
    ['K01.1', 'Իմպակտացված ատամներ', 'Импактные зубы', 'Impacted teeth'],
    ['K02.0', 'Էմալի կարիես', 'Кариес эмали', 'Caries limited to enamel'],
    ['K02.1', 'Դենտինի կարիես', 'Кариес дентина', 'Caries of dentine'],
    ['K02.2', 'Ցեմենտի կարիես', 'Кариес цемента', 'Caries of cementum'],
    ['K02.3', 'Կասեցված կարիես', 'Приостановившийся кариес зубов', 'Arrested dental caries'],
    ['K02.4', 'Օդոնտոկլազիա', 'Одонтоклазия', 'Odontoclasia'],
    ['K02.5', 'Կարիես՝ պուլպայի բացմամբ', 'Кариес с обнажением пульпы', 'Caries with pulp exposure'],
    ['K02.8', 'Ատամների այլ կարիես', 'Другой кариес зубов', 'Other dental caries'],
    ['K02.9', 'Ատամների չճշտված կարիես', 'Кариес зубов неуточнённый', 'Dental caries, unspecified'],
    ['K03.0', 'Ատամների ավելցուկային մաշվածություն', 'Повышенное стирание зубов', 'Excessive attrition of teeth'],
    ['K03.1', 'Ատամների աբրազիա', 'Сошлифовывание (абразивный износ) зубов', 'Abrasion of teeth'],
    ['K03.2', 'Ատամների էրոզիա', 'Эрозия зубов', 'Erosion of teeth'],
    ['K03.3', 'Ատամների ախտաբանական ռեզորբցիա', 'Патологическая резорбция зубов', 'Pathological resorption of teeth'],
    ['K03.4', 'Հիպերցեմենտոզ', 'Гиперцементоз', 'Hypercementosis'],
    ['K03.5', 'Ատամների անկիլոզ', 'Анкилоз зубов', 'Ankylosis of teeth'],
    ['K03.6', 'Նստվածքներ ատամների վրա (փառ, ատամնաքար)', 'Отложения [наросты] на зубах', 'Deposits [accretions] on teeth'],
    ['K03.7', 'Ատամի կարծր հյուսվածքների գունափոխություն ծկթումից հետո', 'Изменения цвета твёрдых тканей зубов после прорезывания', 'Posteruptive colour changes of dental hard tissues'],
    ['K03.8', 'Ատամների կարծր հյուսվածքների այլ ճշտված հիվանդություններ', 'Другие уточнённые болезни твёрдых тканей зубов', 'Other specified diseases of hard tissues of teeth'],
    ['K03.9', 'Ատամների կարծր հյուսվածքների չճշտված հիվանդություն', 'Болезнь твёрдых тканей зубов неуточнённая', 'Disease of hard tissues of teeth, unspecified'],
    ['K04.0', 'Պուլպիտ', 'Пульпит', 'Pulpitis'],
    ['K04.1', 'Պուլպայի նեկրոզ', 'Некроз пульпы', 'Necrosis of pulp'],
    ['K04.2', 'Պուլպայի դեգեներացիա', 'Дегенерация пульпы', 'Pulp degeneration'],
    ['K04.3', 'Պուլպայում կարծր հյուսվածքի աննորմալ առաջացում', 'Неправильное формирование твёрдых тканей в пульпе', 'Abnormal hard tissue formation in pulp'],
    ['K04.4', 'Պուլպային ծագման սուր գագաթային պերիոդոնտիտ', 'Острый апикальный периодонтит пульпарного происхождения', 'Acute apical periodontitis of pulpal origin'],
    ['K04.5', 'Քրոնիկ գագաթային պերիոդոնտիտ', 'Хронический апикальный периодонтит', 'Chronic apical periodontitis'],
    ['K04.6', 'Պերիապիկալ թարախակույտ՝ խուղակով', 'Периапикальный абсцесс со свищом', 'Periapical abscess with sinus'],
    ['K04.7', 'Պերիապիկալ թարախակույտ՝ առանց խուղակի', 'Периапикальный абсцесс без свища', 'Periapical abscess without sinus'],
    ['K04.8', 'Արմատային կիստա', 'Корневая киста', 'Radicular cyst'],
    ['K04.9', 'Պուլպայի և պերիապիկալ հյուսվածքների այլ հիվանդություններ', 'Другие и неуточнённые болезни пульпы и периапикальных тканей', 'Other and unspecified diseases of pulp and periapical tissues'],
    ['K05.0', 'Սուր գինգիվիտ', 'Острый гингивит', 'Acute gingivitis'],
    ['K05.1', 'Քրոնիկ գինգիվիտ', 'Хронический гингивит', 'Chronic gingivitis'],
    ['K05.2', 'Սուր պարոդոնտիտ', 'Острый пародонтит', 'Acute periodontitis'],
    ['K05.3', 'Քրոնիկ պարոդոնտիտ', 'Хронический пародонтит', 'Chronic periodontitis'],
    ['K05.4', 'Պարոդոնտոզ', 'Пародонтоз', 'Periodontosis'],
    ['K05.5', 'Պարոդոնտի այլ հիվանդություններ', 'Другие болезни пародонта', 'Other periodontal diseases'],
    ['K05.6', 'Պարոդոնտի չճշտված հիվանդություն', 'Болезнь пародонта неуточнённая', 'Periodontal disease, unspecified'],
    ['K06.0', 'Լնդի ռեցեսիա', 'Рецессия десны', 'Gingival recession'],
    ['K06.1', 'Լնդի հիպերտրոֆիա', 'Гипертрофия десны', 'Gingival enlargement'],
    ['K06.2', 'Լնդի և անատամ ալվեոլային ելունի վնասվածքային ախտահարումներ', 'Поражения десны и беззубого альвеолярного края, обусловленные травмой', 'Gingival and edentulous alveolar ridge lesions associated with trauma'],
    ['K06.8', 'Լնդի և անատամ ալվեոլային ելունի այլ ճշտված խանգարումներ', 'Другие уточнённые изменения десны и беззубого альвеолярного края', 'Other specified disorders of gingiva and edentulous alveolar ridge'],
    ['K06.9', 'Լնդի և անատամ ալվեոլային ելունի չճշտված խանգարում', 'Изменение десны и беззубого альвеолярного края неуточнённое', 'Disorder of gingiva and edentulous alveolar ridge, unspecified'],
    ['K07.0', 'Ծնոտների չափի հիմնական անոմալիաներ', 'Основные аномалии размеров челюстей', 'Major anomalies of jaw size'],
    ['K07.1', 'Ծնոտների և գանգի հիմքի հարաբերության անոմալիաներ', 'Аномалии челюстно-черепных соотношений', 'Anomalies of jaw-cranial base relationship'],
    ['K07.2', 'Ատամնաշարերի հարաբերության անոմալիաներ', 'Аномалии соотношений зубных дуг', 'Anomalies of dental arch relationship'],
    ['K07.3', 'Ատամների դիրքի անոմալիաներ', 'Аномалии положения зубов', 'Anomalies of tooth position'],
    ['K07.4', 'Կծվածքի չճշտված անոմալիա', 'Аномалия прикуса неуточнённая', 'Malocclusion, unspecified'],
    ['K07.5', 'Դիմածնոտային ֆունկցիոնալ անոմալիաներ', 'Челюстно-лицевые аномалии функционального происхождения', 'Dentofacial functional abnormalities'],
    ['K07.6', 'Քունքա-ստործնոտային հոդի հիվանդություններ', 'Болезни височно-нижнечелюстного сустава', 'Temporomandibular joint disorders'],
    ['K07.8', 'Դիմածնոտային այլ անոմալիաներ', 'Другие челюстно-лицевые аномалии', 'Other dentofacial anomalies'],
    ['K07.9', 'Դիմածնոտային չճշտված անոմալիա', 'Челюстно-лицевая аномалия неуточнённая', 'Dentofacial anomaly, unspecified'],
    ['K08.0', 'Ատամների դուրսընկնում համակարգային պատճառներով', 'Эксфолиация зубов вследствие системных нарушений', 'Exfoliation of teeth due to systemic causes'],
    ['K08.1', 'Ատամների կորուստ վնասվածքի, հեռացման կամ պարոդոնտի տեղային հիվանդության պատճառով', 'Потеря зубов вследствие несчастного случая, удаления или локализованной пародонтальной болезни', 'Loss of teeth due to accident, extraction or local periodontal disease'],
    ['K08.2', 'Անատամ ալվեոլային ելունի ատրոֆիա', 'Атрофия беззубого альвеолярного края', 'Atrophy of edentulous alveolar ridge'],
    ['K08.3', 'Մնացած ատամնարմատ', 'Оставшийся корень зуба', 'Retained dental root'],
    ['K08.8', 'Ատամների և հենարանային ապարատի այլ ճշտված խանգարումներ', 'Другие уточнённые изменения зубов и их опорного аппарата', 'Other specified disorders of teeth and supporting structures'],
    ['K08.9', 'Ատամների և հենարանային ապարատի չճշտված խանգարում', 'Изменение зубов и их опорного аппарата неуточнённое', 'Disorder of teeth and supporting structures, unspecified'],
];

export const DIAGNOSIS_CODES: DiagnosisCode[] = rows.map(([code, hy, ru, en]) => ({ code, group: code.slice(0, 3), hy, ru, en }));

export const DIAGNOSIS_CODE_SET = new Set(DIAGNOSIS_CODES.map((d) => d.code));
