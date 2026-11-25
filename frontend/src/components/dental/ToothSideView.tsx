import React from 'react';
import { alpha, useTheme } from '@mui/material';
import { ToothStatus } from '../../types';
import { MARK_COLORS, TOOTH_STATUS_COLORS, isUpperTooth, knownMarks, rootCount, toothType } from '../../utils/dental';

/** Drawing space: 30 wide, 56 tall; the crown is the bottom 22 (an upper tooth), roots above. */
const W = 30;
const H = 56;
const NECK = 34;

const CROWNS = {
    incisor: { path: 'M9,34 C7,42 6,50 6,55 Q15,57 24,55 C24,50 23,42 21,34 Z', neck: [9, 21] },
    canine: { path: 'M8,34 C5,40 5,46 6,49 L15,56 L24,49 C25,46 25,40 22,34 Z', neck: [8, 22] },
    premolar: { path: 'M8,34 C5,40 5,47 6,52 L10,56 L15,53 L20,56 L24,52 C25,47 25,40 22,34 Z', neck: [8, 22] },
    molar: { path: 'M5,34 C2,40 2,47 3,52 L8,56 L12,53 L15,56 L18,53 L22,56 L27,52 C28,47 28,40 25,34 Z', neck: [5, 25] },
} as const;

/** The root outline for the neck width and number of roots, and where each apex is. */
const roots = (l: number, r: number, count: 1 | 2 | 3) => {
    const mid = (l + r) / 2;
    if (count === 1) {
        return { path: `M${l},${NECK} C${l},22 ${mid - 3},8 ${mid},2 C${mid + 3},8 ${r},22 ${r},${NECK} Z`, apices: [[mid, 2]] };
    }
    if (count === 2) {
        return {
            path: `M${l},${NECK} C${l},20 ${l + 1},8 ${l + 2},4 C${l + 4},8 ${mid - 3},18 ${mid},24 C${mid + 3},18 ${r - 4},8 ${r - 2},4 C${r - 1},8 ${r},20 ${r},${NECK} Z`,
            apices: [
                [l + 2, 4],
                [r - 2, 4],
            ],
        };
    }
    return {
        path: `M${l},${NECK} C${l},20 ${l},8 ${l + 1},4 C${l + 3},10 ${l + 5},20 ${l + 6},24 C${l + 7},14 ${mid - 1},6 ${mid},3 C${mid + 1},6 ${r - 7},14 ${r - 6},24 C${r - 5},20 ${r - 3},10 ${r - 1},4 C${r},8 ${r},20 ${r},${NECK} Z`,
        apices: [
            [l + 1, 4],
            [mid, 3],
            [r - 1, 4],
        ],
    };
};

interface Props {
    toothNumber: number;
    status: ToothStatus;
    conditions?: string[];
    /** Rendered width; the height keeps the 30 × 56 proportion. */
    width: number;
}

/**
 * F20: the tooth seen from the side, shaped by its type (incisor, canine,
 * premolar, molar with its roots), root up for an upper tooth and down for a
 * lower one. The state shows on the drawing: a crown, an implant's screw, a
 * root canal, a residual root, an impacted tooth, a missing one; the marks
 * (fracture, periapical lesion, abrasion, mobility grade) are drawn on it.
 * Drawn at (0, 0); the parent positions it.
 */
const ToothSideView: React.FC<Props> = ({ toothNumber, status, conditions = [], width }) => {
    const theme = useTheme();
    const type = toothType(toothNumber);
    const crown = CROWNS[type];
    const [l, r] = crown.neck;
    const root = roots(l, r, rootCount(toothNumber));
    const upper = isUpperTooth(toothNumber);
    const scale = width / W;
    const height = H * scale;
    const marks = knownMarks(conditions);
    const mobility = marks.find((m) => m.startsWith('mobility_'));

    const line = theme.palette.mode === 'dark' ? theme.palette.grey[400] : theme.palette.grey[600];
    const paper = theme.palette.background.paper;
    const enamel = theme.palette.mode === 'dark' ? theme.palette.grey[800] : '#FFFFFF';
    const color = TOOTH_STATUS_COLORS[status];

    const missing = status === 'missing';
    const implant = status === 'implant';
    const residual = status === 'residual_root';
    const impacted = status === 'impacted';
    const dashed = missing || impacted;

    // A whole crown restoration is filled; other findings tint it.
    const crownFill =
        status === 'crown' || status === 'bridge'
            ? alpha(color, 0.75)
            : status === 'veneer'
              ? alpha(color, 0.45)
              : ['decayed', 'needs_treatment', 'filled', 'root_canal'].includes(status)
                ? alpha(color, 0.3)
                : enamel;

    // Upper teeth as drawn; lower ones flipped so the roots point down. Impacted: lower in the bone and tilted.
    const flip = upper ? '' : `translate(0 ${H}) scale(1 -1)`;
    const tilt = impacted ? `translate(0 -10) rotate(18 15 ${NECK})` : '';

    return (
        <g transform={`scale(${scale})`} style={{ pointerEvents: 'none' }} opacity={missing ? 0.35 : 1}>
            <g transform={flip}>
                <g transform={tilt}>
                    {/* Root: an implant's screw instead. */}
                    {implant ? (
                        <g>
                            <path d={`M${l + 3},${NECK} L${l + 4},6 Q15,1 ${r - 4},6 L${r - 3},${NECK} Z`} fill={alpha(color, 0.35)} stroke={color} strokeWidth={1} />
                            {[10, 15, 20, 25, 30].map((y) => (
                                <line key={y} x1={l + 3} y1={y} x2={r - 3} y2={y - 2} stroke={color} strokeWidth={0.8} />
                            ))}
                        </g>
                    ) : (
                        <path d={root.path} fill={paper} stroke={line} strokeWidth={1} strokeDasharray={dashed ? '2 2' : undefined} />
                    )}
                    {/* Root canal filling: a line down each root. */}
                    {status === 'root_canal' &&
                        root.apices.map(([x, y], i) => (
                            <line key={i} x1={(l + r) / 2} y1={NECK + 2} x2={x} y2={y + 3} stroke={TOOTH_STATUS_COLORS.root_canal} strokeWidth={1.6} strokeLinecap="round" />
                        ))}
                    {/* Crown: only an outline when the crown is gone. */}
                    <path
                        d={crown.path}
                        fill={residual ? 'none' : crownFill}
                        stroke={residual ? alpha(line, 0.6) : line}
                        strokeWidth={1}
                        strokeDasharray={residual || dashed ? '2 2' : undefined}
                    />
                    {status === 'veneer' && <path d={`M${l + 1},${NECK + 3} L${l - 1},${H - 3}`} stroke={color} strokeWidth={2} />}
                    {/* Marks */}
                    {marks.includes('abrasion') && <line x1={l - 1} y1={H - 4} x2={r + 1} y2={H - 4} stroke={MARK_COLORS.abrasion} strokeWidth={2} />}
                    {marks.includes('fracture') && (
                        <polyline points={`${l + 2},${NECK + 6} ${l + 8},${NECK + 10} ${l + 5},${NECK + 13} ${r - 3},${H - 3}`} fill="none" stroke={MARK_COLORS.fracture} strokeWidth={1.4} />
                    )}
                    {marks.includes('periapical_lesion') &&
                        root.apices.map(([x, y], i) => (
                            <circle key={i} cx={x} cy={y} r={3.2} fill={alpha(MARK_COLORS.periapical_lesion, 0.35)} stroke={MARK_COLORS.periapical_lesion} strokeWidth={1} />
                        ))}
                    {missing && <path d={`M6,${NECK + 4} L24,${H - 2} M24,${NECK + 4} L6,${H - 2}`} stroke={line} strokeWidth={1.2} />}
                </g>
            </g>
            {/* Mobility grade, upright, beside the root. */}
            {mobility && (
                <text
                    x={W - 1}
                    y={upper ? 10 : height / scale - 3}
                    textAnchor="end"
                    fontSize={9}
                    fontWeight={700}
                    fill={MARK_COLORS.mobility}
                >
                    {['I', 'II', 'III'][Number(mobility.slice(-1)) - 1]}
                </text>
            )}
        </g>
    );
};

export const SIDE_VIEW_RATIO = H / W;

export default ToothSideView;
