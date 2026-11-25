import { ChartType, PriceUnit, SurfaceState, ToothCondition, SurfaceStatus, ToothStatus, ToothSurface, TreatmentEntry } from '../types';

/**
 * Everything the chart screens share: FDI numbering (D1), how teeth are laid
 * out, which surface sits where, labels and colours. There used to be three
 * copies of the status/surface maps, one per page.
 *
 * FDI: two digits, quadrant then position from the midline. Quadrants 1–4
 * are permanent teeth, 5–8 primary; 1/5 upper right, 2/6 upper left,
 * 3/7 lower left, 4/8 lower right (the patient's right and left).
 */

const range = (from: number, to: number) =>
    Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => (from <= to ? from + i : from - i));

/**
 * Rows as the dentist faces the patient: the patient's right is on the
 * viewer's left, in both arches. The old chart drew the lower arch in
 * numeric order, which mirrored it, so clinicians clicked the wrong tooth.
 */
export const CHART_ROWS: Record<ChartType, { upper: number[]; lower: number[] }> = {
    adult: {
        upper: [...range(18, 11), ...range(21, 28)],
        lower: [...range(48, 41), ...range(31, 38)],
    },
    pediatric: {
        upper: [...range(55, 51), ...range(61, 65)],
        lower: [...range(85, 81), ...range(71, 75)],
    },
    // Mixed (F12): the permanent positions; each shows the permanent tooth,
    // else the primary one it replaces, else an empty place (`mixedSlot`).
    mixed: {
        upper: [...range(18, 11), ...range(21, 28)],
        lower: [...range(48, 41), ...range(31, 38)],
    },
};

/** The primary tooth a permanent one replaces (positions 1–5): 11 → 51; molars 6–8 have none. */
export const predecessorOf = (permanent: number): number | null =>
    permanent % 10 >= 1 && permanent % 10 <= 5 && Math.floor(permanent / 10) <= 4 ? permanent + 40 : null;

/** The permanent tooth that replaces a primary one: 55 → 15. */
export const successorOf = (primary: number) => primary - 40;

export const isPrimaryTooth = (tooth: number) => Math.floor(tooth / 10) >= 5;

/** What a position of a mixed chart shows: the permanent tooth, the primary one, or nothing yet. */
export const mixedSlot = (permanent: number, onChart: Set<number>): number | null => {
    if (onChart.has(permanent)) return permanent;
    const primary = predecessorOf(permanent);
    return primary && onChart.has(primary) ? primary : null;
};

/** A new chart's type by age: primary teeth only before ~6, both until ~13, then permanent. */
export const chartTypeForAge = (age: number | null): ChartType =>
    age === null ? 'adult' : age < 6 ? 'pediatric' : age < 13 ? 'mixed' : 'adult';

export const chartTypeKey = (type: ChartType) =>
    type === 'pediatric' ? 'dental.pediatricChart' : type === 'mixed' ? 'dental.mixedChart' : 'dental.adultChart';

/** Every tooth a treatment can be recorded on, permanent first (mixed dentition is allowed). */
export const ALL_TEETH: number[] = [
    ...[1, 2, 3, 4].flatMap((q) => range(q * 10 + 1, q * 10 + 8)),
    ...[5, 6, 7, 8].flatMap((q) => range(q * 10 + 1, q * 10 + 5)),
];

const quadrant = (tooth: number) => Math.floor(tooth / 10);
export const isUpperTooth = (tooth: number) => [1, 2, 5, 6].includes(quadrant(tooth));

/** F19 (same rule as the server): one per tooth, one per jaw touched, or one per visit; at least one. */
export const unitQuantity = (unit: PriceUnit | undefined, teeth: number[] = []): number => {
    if (unit === 'visit') return 1;
    if (unit === 'jaw') return Math.max(new Set(teeth.map(isUpperTooth)).size, 1);
    return Math.max(teeth.length, 1);
};
/** The patient's right — drawn on the viewer's left. */
const isPatientRight = (tooth: number) => [1, 4, 5, 8].includes(quadrant(tooth));
/** Incisors and canines have an incisal edge instead of an occlusal surface. */
export const isAnteriorTooth = (tooth: number) => tooth % 10 <= 3;

export interface SurfaceLayout {
    top: ToothSurface;
    bottom: ToothSurface;
    left: ToothSurface;
    right: ToothSurface;
    center: ToothSurface;
}

/**
 * Which surface sits on each side of the five-part tooth diagram. The outer
 * (buccal) side faces away from the other arch, mesial faces the midline.
 */
export const surfaceLayout = (tooth: number): SurfaceLayout => {
    const upper = isUpperTooth(tooth);
    const right = isPatientRight(tooth);
    return {
        top: upper ? 'buccal' : 'lingual',
        bottom: upper ? 'palatal' : 'buccal',
        left: right ? 'distal' : 'mesial',
        right: right ? 'mesial' : 'distal',
        center: isAnteriorTooth(tooth) ? 'incisal' : 'occlusal',
    };
};

/** The surfaces that exist on this tooth, in a stable order (cervical is the gum line, all teeth). */
export const surfacesOf = (tooth: number): ToothSurface[] => {
    const l = surfaceLayout(tooth);
    return [l.center, 'mesial', 'distal', 'buccal', l.bottom === 'palatal' ? 'palatal' : 'lingual', 'cervical'];
};

export const TOOTH_STATUSES: ToothStatus[] = [
    'healthy', 'decayed', 'needs_treatment', 'filled', 'root_canal',
    'crown', 'veneer', 'bridge', 'implant', 'missing', 'residual_root', 'impacted',
];

export const SURFACE_STATUSES: SurfaceStatus[] = ['decayed', 'filled', 'temporary', 'sealant'];

/** F20: marks a tooth can carry together; mobility is one grade (I–III). */
export const TOOTH_MARKS: ToothCondition[] = ['fracture', 'periapical_lesion', 'abrasion'];
export const MOBILITY_GRADES: ToothCondition[] = ['mobility_1', 'mobility_2', 'mobility_3'];
export const isMobility = (c: string) => c.startsWith('mobility_');
export const conditionKey = (c: string) => `dental.marks.${c}`;
/** Marks the app knows; older free-text conditions are ignored on the chart. */
export const knownMarks = (conditions: string[] = []) =>
    conditions.filter((c): c is ToothCondition => TOOTH_MARKS.includes(c as ToothCondition) || MOBILITY_GRADES.includes(c as ToothCondition));

/** F20: what the side drawing is shaped like. */
export type ToothType = 'incisor' | 'canine' | 'premolar' | 'molar';
export const toothType = (tooth: number): ToothType => {
    const position = tooth % 10;
    if (position <= 2) return 'incisor';
    if (position === 3) return 'canine';
    // Primary 4 and 5 are molars.
    if (isPrimaryTooth(tooth)) return 'molar';
    return position <= 5 ? 'premolar' : 'molar';
};
/** Roots seen from the side: upper molars 3, lower molars and upper first premolars 2, the rest 1. */
export const rootCount = (tooth: number): 1 | 2 | 3 => {
    const type = toothType(tooth);
    if (type === 'molar') return isUpperTooth(tooth) ? 3 : 2;
    if (type === 'premolar' && isUpperTooth(tooth) && tooth % 10 === 4) return 2;
    return 1;
};

export const toothStatusKey = (status: ToothStatus) =>
    ({
        healthy: 'dental.healthy',
        filled: 'dental.filled',
        crown: 'dental.crown',
        missing: 'dental.missing',
        implant: 'dental.implant',
        needs_treatment: 'dental.needsTreatment',
        root_canal: 'dental.rootCanal',
        decayed: 'dental.decayed',
        bridge: 'dental.bridge',
        veneer: 'dental.veneer',
        residual_root: 'dental.residualRoot',
        impacted: 'dental.impacted',
    })[status] ?? status;

/** One-or-two-letter mark drawn on the tooth, so the chart does not rely on colour alone. */
export const toothStatusShortKey = (status: ToothStatus) => `dental.short.${status}`;

export const surfaceKey = (surface: ToothSurface | string) => `dental.${surface}`;
export const surfaceStatusKey = (status: SurfaceStatus) => `dental.surface.${status}`;

/**
 * Whole-tooth colours. Healthy has none, so the eye lands on what needs
 * work. Picked to stay apart from each other (the old decayed / needs
 * treatment and filled / bridge pairs were near-identical) and readable on
 * both light and dark backgrounds.
 */
export const TOOTH_STATUS_COLORS: Record<ToothStatus, string> = {
    healthy: 'transparent',
    decayed: '#E53E3E',
    needs_treatment: '#DD6B20',
    filled: '#3182CE',
    root_canal: '#D53F8C',
    crown: '#D69E2E',
    veneer: '#38B2AC',
    bridge: '#4C51BF',
    implant: '#805AD5',
    missing: '#A0AEC0',
    residual_root: '#9C4221',
    impacted: '#718096',
};

export const SURFACE_STATUS_COLORS: Record<SurfaceStatus, string> = {
    decayed: '#E53E3E',
    filled: '#3182CE',
    temporary: '#ECC94B',
    sealant: '#48BB78',
};

/** F20: colours of the marks drawn on the tooth. */
export const MARK_COLORS = { fracture: '#C53030', periapical_lesion: '#E53E3E', abrasion: '#975A16', mobility: '#2B6CB0' };

/** `voided` wins over the stored planned/done status. */
export const entryState = (entry: Pick<TreatmentEntry, 'status' | 'voidedAt'>) =>
    entry.voidedAt ? 'voided' : entry.status;

/** "16", "14, 15, 16" or "" for whole-mouth work. */
export const teethLabel = (teeth: number[] = []) => teeth.join(', ');

/** Same findings on the same surfaces, in any order. */
export const sameSurfaces = (a: SurfaceState[] = [], b: SurfaceState[] = []) => {
    const key = (list: SurfaceState[]) => list.map((s) => `${s.surface}:${s.status}`).sort().join();
    return key(a) === key(b);
};
