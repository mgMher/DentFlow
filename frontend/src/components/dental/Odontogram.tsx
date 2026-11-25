import React, { useMemo, useState } from 'react';
import { Box, useTheme } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ChartType, ToothRecord } from '../../types';
import { CHART_ROWS, conditionKey, isPrimaryTooth, knownMarks, mixedSlot, surfaceKey, surfaceStatusKey, toothStatusKey, toothStatusShortKey } from '../../utils/dental';
import ToothGlyph from './ToothGlyph';
import ToothSideView, { SIDE_VIEW_RATIO } from './ToothSideView';

const GLYPH = 30;
const CELL = 40;
const MIDLINE_GAP = 16;
const PAD_X = 12;
const NUMBER_SPACE = 30;
/** F20: the side drawing above (upper) or below (lower) the surface view. */
const SIDE_H = Math.round(GLYPH * SIDE_VIEW_RATIO * 0.9);

interface OdontogramProps {
    chartType: ChartType;
    teeth: ToothRecord[];
    selectedTooth: number | null;
    /** F20: teeth picked to change together. */
    selectedTeeth?: number[];
    /** F20: teeth with planned work still open; marked with a dot. */
    plannedTeeth?: number[];
    /** `multi` when Shift, Ctrl or ⌘ was held: add or remove it from the selection. */
    onToothClick: (toothNumber: number, multi: boolean) => void;
}

/**
 * FDI chart as the dentist faces the patient: upper arch on top, the
 * patient's right on the viewer's left in both arches. Every tooth is a
 * keyboard-reachable button whose label reads out its status and surfaces.
 */
const Odontogram: React.FC<OdontogramProps> = ({ chartType, teeth, selectedTooth, selectedTeeth = [], plannedTeeth = [], onToothClick }) => {
    const { t } = useTranslation();
    const theme = useTheme();
    const [focused, setFocused] = useState<number | null>(null);

    const byNumber = useMemo(() => new Map(teeth.map((tooth) => [tooth.toothNumber, tooth])), [teeth]);
    const rows = CHART_ROWS[chartType];
    const perRow = rows.upper.length;
    const half = perRow / 2;

    const width = PAD_X * 2 + perRow * CELL + MIDLINE_GAP;
    // Upper: number, side drawing, surface view; lower mirrored.
    const upperSideY = NUMBER_SPACE + 4;
    const upperY = upperSideY + SIDE_H + 4;
    const lowerY = upperY + GLYPH + 44;
    const lowerSideY = lowerY + GLYPH + 4;
    const height = lowerSideY + SIDE_H + NUMBER_SPACE;
    const planned = useMemo(() => new Set(plannedTeeth), [plannedTeeth]);
    const picked = useMemo(() => new Set(selectedTeeth), [selectedTeeth]);
    const xOf = (index: number) => PAD_X + index * CELL + (index >= half ? MIDLINE_GAP : 0) + (CELL - GLYPH) / 2;

    const mixed = chartType === 'mixed';
    const onChart = useMemo(() => new Set(teeth.map((tooth) => tooth.toothNumber)), [teeth]);

    const describe = (tooth: ToothRecord) => {
        const parts = [`${t('dental.tooth')} ${tooth.toothNumber}`, t(toothStatusKey(tooth.status))];
        if (mixed && isPrimaryTooth(tooth.toothNumber)) parts.splice(1, 0, t('dental.primaryTooth'));
        tooth.surfaces?.forEach((s) => parts.push(`${t(surfaceKey(s.surface))}: ${t(surfaceStatusKey(s.status))}`));
        knownMarks(tooth.conditions).forEach((c) => parts.push(t(conditionKey(c))));
        if (planned.has(tooth.toothNumber)) parts.push(t('dental.hasPlanned'));
        return parts.join(', ');
    };

    const renderTooth = (position: number, index: number, upper: boolean) => {
        // A mixed chart's position shows the permanent tooth, the primary one, or an empty place.
        const toothNumber = mixed ? mixedSlot(position, onChart) ?? position : position;
        const tooth = byNumber.get(toothNumber);
        if (!tooth && !mixed) return null;
        const x = xOf(index);
        const y = upper ? upperY : lowerY;
        const selected = selectedTooth === toothNumber || picked.has(toothNumber);
        const label = tooth ? describe(tooth) : `${t('dental.tooth')} ${toothNumber}, ${t('dental.notErupted')}`;
        const short = !tooth || tooth.status === 'healthy' ? '' : t(toothStatusShortKey(tooth.status));
        const primary = mixed && isPrimaryTooth(toothNumber);
        // Number on the outside of the arch, status mark towards the middle.
        const sideY = upper ? upperSideY : lowerSideY;
        const numberY = upper ? sideY - 10 : sideY + SIDE_H + 18;
        const shortY = upper ? y + GLYPH + 18 : y - 10;
        const hitTop = upper ? numberY - 14 : y - 22;
        const hitBottom = upper ? y + GLYPH + 24 : numberY + 6;

        return (
            <g
                key={toothNumber}
                className="tooth"
                role="button"
                tabIndex={0}
                aria-label={label}
                aria-pressed={selected}
                style={{ cursor: 'pointer', outline: 'none' }}
                onClick={(e) => onToothClick(toothNumber, e.shiftKey || e.ctrlKey || e.metaKey)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onToothClick(toothNumber, e.shiftKey || e.ctrlKey || e.metaKey);
                    }
                }}
                onFocus={() => setFocused(toothNumber)}
                onBlur={() => setFocused((f) => (f === toothNumber ? null : f))}
            >
                <title>{label}</title>
                {/* Large hit area and the selection / keyboard-focus ring. */}
                <rect
                    className="tooth-hit"
                    x={x - 5}
                    y={hitTop}
                    width={GLYPH + 10}
                    height={hitBottom - hitTop}
                    rx={6}
                    fill={selected ? theme.palette.action.selected : 'transparent'}
                    stroke={selected || focused === toothNumber ? theme.palette.primary.main : 'none'}
                    strokeWidth={2}
                />
                {tooth && (
                    <g
                        transform={
                            primary
                                ? `translate(${x + GLYPH * 0.1}, ${sideY + (upper ? SIDE_H * 0.2 : 0)}) scale(0.8)`
                                : `translate(${x}, ${sideY})`
                        }
                    >
                        <ToothSideView toothNumber={toothNumber} status={tooth.status} conditions={tooth.conditions} width={GLYPH} />
                    </g>
                )}
                {planned.has(toothNumber) && (
                    <circle cx={x + GLYPH + 1} cy={numberY - 4} r={3} fill={theme.palette.primary.main}>
                        <title>{t('dental.hasPlanned')}</title>
                    </circle>
                )}
                {tooth ? (
                    <g transform={primary ? `translate(${x + GLYPH * 0.1}, ${y + GLYPH * 0.1}) scale(0.8)` : `translate(${x}, ${y})`}>
                        <ToothGlyph toothNumber={toothNumber} status={tooth.status} surfaces={tooth.surfaces ?? []} size={GLYPH} />
                    </g>
                ) : (
                    // Not erupted yet: an empty place the permanent tooth will take.
                    <rect
                        x={x + 3}
                        y={y + 3}
                        width={GLYPH - 6}
                        height={GLYPH - 6}
                        rx={4}
                        fill="none"
                        stroke={theme.palette.text.disabled}
                        strokeDasharray="3 3"
                    />
                )}
                <text
                    x={x + GLYPH / 2}
                    y={numberY}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={selected ? 700 : 600}
                    fill={!tooth ? theme.palette.text.disabled : primary ? theme.palette.secondary.main : theme.palette.text.primary}
                    style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                    {toothNumber}
                </text>
                {short && (
                    <text
                        x={x + GLYPH / 2}
                        y={shortY}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={700}
                        fill={theme.palette.text.secondary}
                        style={{ pointerEvents: 'none', userSelect: 'none' }}
                    >
                        {short}
                    </text>
                )}
            </g>
        );
    };

    const midX = PAD_X + half * CELL + MIDLINE_GAP / 2;
    const divider = theme.palette.divider;
    const caption = { fontSize: 11, fill: theme.palette.text.secondary, style: { userSelect: 'none' as const } };

    return (
        <Box
            component="svg"
            viewBox={`0 0 ${width} ${height}`}
            role="group"
            aria-label={t('dental.odontogram')}
            sx={{
                width: '100%',
                maxWidth: width * 1.4,
                display: 'block',
                mx: 'auto',
                '& .tooth:hover .tooth-hit': { fill: theme.palette.action.hover },
            }}
        >
            <line x1={midX} y1={4} x2={midX} y2={height - 4} stroke={divider} strokeDasharray="4 4" />
            <line x1={PAD_X} y1={(upperY + GLYPH + lowerY) / 2} x2={width - PAD_X} y2={(upperY + GLYPH + lowerY) / 2} stroke={divider} />
            <text x={PAD_X} y={12} {...caption}>{t('dental.patientRight')}</text>
            <text x={width - PAD_X} y={12} textAnchor="end" {...caption}>{t('dental.patientLeft')}</text>
            {rows.upper.map((n, i) => renderTooth(n, i, true))}
            {rows.lower.map((n, i) => renderTooth(n, i, false))}
        </Box>
    );
};

export default Odontogram;
