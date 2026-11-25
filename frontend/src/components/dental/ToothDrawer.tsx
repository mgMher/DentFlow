import React, { useEffect, useState } from 'react';
import {
    Accordion,
    AccordionDetails,
    AccordionSummary,
    Alert,
    Box,
    Button,
    Chip,
    Divider,
    Drawer,
    IconButton,
    List,
    ListItem,
    ListItemText,
    MenuItem,
    TextField,
    ToggleButton,
    ToggleButtonGroup,
    Typography,
} from '@mui/material';
import {
    AddCircleOutline as AddCircleIcon,
    Close as CloseIcon,
    ExpandMore as ExpandMoreIcon,
    History as HistoryIcon,
    Save as SaveIcon,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import { dentalRecordsActions } from '../../store/dental-records';
import { useHttpState } from '../../hooks';
import { Link as RouterLink } from 'react-router-dom';
import { SurfaceState, SurfaceStatus, ToothCondition, ToothRecord, ToothStatus, ToothSurface } from '../../types';
import { formatDate, formatDateTime, formatCurrency } from '../../utils/formatters';
import { staffName } from '../../utils/references';
import {
    SURFACE_STATUSES,
    SURFACE_STATUS_COLORS,
    TOOTH_STATUSES,
    TOOTH_STATUS_COLORS,
    MOBILITY_GRADES,
    TOOTH_MARKS,
    conditionKey,
    entryState,
    isMobility,
    knownMarks,
    isPrimaryTooth,
    predecessorOf,
    sameSurfaces,
    successorOf,
    surfaceKey,
    surfaceStatusKey,
    toothStatusKey,
} from '../../utils/dental';
import { StatusChip } from '../ui';
import ToothGlyph from './ToothGlyph';
import ToothSideView, { SIDE_VIEW_RATIO } from './ToothSideView';
import ToothDiagnoses from './ToothDiagnoses';
import ToothStatusChip from './ToothStatusChip';
import TreatmentEntryForm, { VisitContext } from './TreatmentEntryForm';
import ToothDocuments from '../documents/ToothDocuments';

const EDITOR_SIZE = 120;
const SIDE_WIDTH = 64;

/** F20: the tooth's marks — fracture, periapical lesion, abrasion as toggles; mobility as one grade. */
const MarksEditor: React.FC<{ marks: ToothCondition[]; onChange: (marks: ToothCondition[]) => void; disabled?: boolean }> = ({
    marks,
    onChange,
    disabled,
}) => {
    const { t } = useTranslation();
    const mobility = marks.find(isMobility) ?? '';
    const toggle = (m: ToothCondition) => onChange(marks.includes(m) ? marks.filter((x) => x !== m) : [...marks, m]);
    return (
        <Box sx={{ mb: 2 }}>
            <Typography variant="subtitle2" fontWeight={600} gutterBottom>
                {t('dental.marksTitle')}
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mb: 1 }}>
                {TOOTH_MARKS.map((m) => (
                    <Chip
                        key={m}
                        size="small"
                        label={t(conditionKey(m))}
                        color={marks.includes(m) ? 'primary' : 'default'}
                        variant={marks.includes(m) ? 'filled' : 'outlined'}
                        onClick={disabled ? undefined : () => toggle(m)}
                        aria-pressed={marks.includes(m)}
                    />
                ))}
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="body2" color="text.secondary">
                    {t('dental.mobility')}
                </Typography>
                <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={mobility}
                    disabled={disabled}
                    onChange={(_, v: ToothCondition | '' | null) =>
                        onChange([...marks.filter((x) => !isMobility(x)), ...(v ? [v] : [])])
                    }
                    aria-label={t('dental.mobility')}
                >
                    <ToggleButton value="">{t('dental.mobilityNone')}</ToggleButton>
                    {MOBILITY_GRADES.map((g, i) => (
                        <ToggleButton key={g} value={g} aria-label={t(conditionKey(g))}>
                            {['I', 'II', 'III'][i]}
                        </ToggleButton>
                    ))}
                </ToggleButtonGroup>
            </Box>
        </Box>
    );
};

type Brush = SurfaceStatus | 'sound';

const SurfaceChips: React.FC<{ surfaces: SurfaceState[] }> = ({ surfaces }) => {
    const { t } = useTranslation();
    if (!surfaces.length) return null;
    return (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
            {surfaces.map((s) => (
                <Chip
                    key={s.surface}
                    size="small"
                    variant="outlined"
                    label={`${t(surfaceKey(s.surface))}: ${t(surfaceStatusKey(s.status))}`}
                    sx={{ borderColor: SURFACE_STATUS_COLORS[s.status] }}
                />
            ))}
        </Box>
    );
};

/**
 * Mixed chart (F12): a primary tooth gives way to its permanent successor;
 * an empty place gets its permanent tooth; an eruption entered by mistake is undone.
 */
const EruptionActions: React.FC<{
    toothNumber: number;
    onChart: Set<number>;
    canEdit: boolean;
    busy: boolean;
    onErupt: (permanent: number, undo: boolean) => void;
}> = ({ toothNumber, onChart, canEdit, busy, onErupt }) => {
    const { t } = useTranslation();
    const present = onChart.has(toothNumber);
    if (isPrimaryTooth(toothNumber)) {
        const successor = successorOf(toothNumber);
        return (
            <Box sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Chip size="small" color="secondary" variant="outlined" label={t('dental.primaryTooth')} />
                {canEdit && (
                    <Button size="small" variant="outlined" disabled={busy} onClick={() => onErupt(successor, false)}>
                        {t('dental.successorErupted', { tooth: successor })}
                    </Button>
                )}
            </Box>
        );
    }
    if (!present) {
        return (
            <Alert
                severity="info"
                sx={{ mb: 2 }}
                action={
                    canEdit ? (
                        <Button color="inherit" size="small" disabled={busy} onClick={() => onErupt(toothNumber, false)}>
                            {t('dental.markErupted')}
                        </Button>
                    ) : undefined
                }
            >
                {t('dental.notErupted')}
            </Alert>
        );
    }
    if (!canEdit) return null;
    const primary = predecessorOf(toothNumber);
    return (
        <Box sx={{ mb: 2, textAlign: 'right' }}>
            <Button size="small" color="inherit" disabled={busy} onClick={() => onErupt(toothNumber, true)}>
                {primary ? t('dental.undoEruptionBack', { tooth: primary }) : t('dental.undoEruption')}
            </Button>
        </Box>
    );
};

interface ToothDrawerProps {
    patientId: string;
    toothNumber: number | null;
    /** The tooth on the current chart; missing when it is not on it. */
    tooth?: ToothRecord;
    canEdit: boolean;
    onClose: () => void;
    /** F12: on a mixed chart, record that a permanent tooth erupted (or undo it). */
    mixed?: { onChart: Set<number>; busy: boolean; error?: string | null; onErupt: (permanent: number, undo: boolean) => void };
    /** F15: opened from a visit — treatments recorded here belong to it. */
    visit?: VisitContext;
}

/**
 * One tooth: its status and surface findings (editable by clinicians), a form
 * to record a treatment on it, and its timeline — every change with who made
 * it, and the treatments done or planned on it.
 */
const ToothDrawer: React.FC<ToothDrawerProps> = ({ patientId, toothNumber, tooth, canEdit, onClose, mixed, visit }) => {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const storedHistory = useSelector((state: RootState) => state.dentalRecords.toothHistory);
    const save = useHttpState('UPDATE_TOOTH');
    const complete = useHttpState('COMPLETE_ENTRY');

    const [status, setStatus] = useState<ToothStatus>('healthy');
    const [surfaces, setSurfaces] = useState<SurfaceState[]>([]);
    const [notes, setNotes] = useState('');
    const [marks, setMarks] = useState<ToothCondition[]>([]);
    const [brush, setBrush] = useState<Brush>('decayed');
    const [formOpen, setFormOpen] = useState(false);

    // Reset the editor whenever another tooth opens or the saved tooth changes.
    useEffect(() => {
        setStatus(tooth?.status ?? 'healthy');
        setSurfaces(tooth?.surfaces ?? []);
        setNotes(tooth?.notes ?? '');
        setMarks(knownMarks(tooth?.conditions));
    }, [toothNumber, tooth]);

    useEffect(() => setFormOpen(false), [toothNumber]);

    // A stale response must never show under another tooth or patient.
    const history =
        storedHistory && storedHistory.toothNumber === toothNumber && storedHistory.patientId === patientId
            ? storedHistory
            : null;

    const paint = (surface: ToothSurface) => {
        setSurfaces((prev) => {
            const rest = prev.filter((s) => s.surface !== surface);
            const current = prev.find((s) => s.surface === surface)?.status;
            if (brush === 'sound' || current === brush) return rest;
            return [...rest, { surface, status: brush }];
        });
    };

    const surfaceLabel = (surface: ToothSurface, state?: SurfaceStatus) =>
        `${t(surfaceKey(surface))}: ${state ? t(surfaceStatusKey(state)) : t('dental.surface.sound')}`;

    const dirty =
        !!tooth &&
        (status !== tooth.status ||
            notes !== (tooth.notes ?? '') ||
            !sameSurfaces(surfaces, tooth.surfaces) ||
            [...marks].sort().join() !== knownMarks(tooth.conditions).sort().join());

    const handleSave = () => {
        if (toothNumber === null) return;
        dispatch(dentalRecordsActions.updateTooth({ patientId, data: { toothNumber, status, surfaces, notes, conditions: marks } }));
    };

    return (
        <Drawer
            anchor="right"
            open={toothNumber !== null}
            onClose={onClose}
            PaperProps={{ sx: { width: { xs: '100%', sm: 420 }, maxWidth: '100%', p: 3 } }}
        >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6" fontWeight={600}>
                    {t('dental.tooth')} {toothNumber}
                </Typography>
                <IconButton onClick={onClose} size="small" aria-label={t('common.close')}>
                    <CloseIcon />
                </IconButton>
            </Box>
            <Divider sx={{ mb: 2 }} />

            {mixed?.error && (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {mixed.error}
                </Alert>
            )}
            {mixed && toothNumber !== null && (
                <EruptionActions toothNumber={toothNumber} onChart={mixed.onChart} canEdit={canEdit} busy={mixed.busy} onErupt={mixed.onErupt} />
            )}

            {!tooth ? (
                !mixed && (
                    <Alert severity="info" sx={{ mb: 2 }}>
                        {t('dental.notOnChart')}
                    </Alert>
                )
            ) : canEdit ? (
                <>
                    <TextField
                        select
                        fullWidth
                        size="small"
                        label={t('dental.wholeTooth')}
                        value={status}
                        onChange={(e) => setStatus(e.target.value as ToothStatus)}
                        sx={{ mb: 2 }}
                    >
                        {TOOTH_STATUSES.map((s) => (
                            <MenuItem key={s} value={s}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                    <Box
                                        sx={{
                                            width: 12,
                                            height: 12,
                                            borderRadius: '2px',
                                            border: '2px solid',
                                            borderColor: s === 'healthy' ? 'divider' : TOOTH_STATUS_COLORS[s],
                                        }}
                                    />
                                    {t(toothStatusKey(s))}
                                </Box>
                            </MenuItem>
                        ))}
                    </TextField>

                    <Typography variant="subtitle2" fontWeight={600}>
                        {t('dental.surfaces')}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1 }}>
                        {t('dental.surfaceHint')}
                    </Typography>
                    <ToggleButtonGroup
                        exclusive
                        size="small"
                        value={brush}
                        onChange={(_, value) => value && setBrush(value)}
                        sx={{ mb: 1.5, flexWrap: 'wrap' }}
                        aria-label={t('dental.surfaceHint')}
                    >
                        {SURFACE_STATUSES.map((s) => (
                            <ToggleButton key={s} value={s} sx={{ gap: 0.75 }}>
                                <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: SURFACE_STATUS_COLORS[s] }} />
                                {t(surfaceStatusKey(s))}
                            </ToggleButton>
                        ))}
                        <ToggleButton value="sound">{t('dental.surface.sound')}</ToggleButton>
                    </ToggleButtonGroup>
                    <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 1, mb: 1 }}>
                        <svg
                            width={SIDE_WIDTH}
                            height={SIDE_WIDTH * SIDE_VIEW_RATIO}
                            viewBox={`0 0 ${SIDE_WIDTH} ${SIDE_WIDTH * SIDE_VIEW_RATIO}`}
                            aria-hidden="true"
                        >
                            <ToothSideView toothNumber={toothNumber ?? 11} status={status} conditions={marks} width={SIDE_WIDTH} />
                        </svg>
                        <svg
                            width={EDITOR_SIZE + 40}
                            height={EDITOR_SIZE + 50}
                            viewBox={`-20 -25 ${EDITOR_SIZE + 40} ${EDITOR_SIZE + 50}`}
                            role="group"
                            aria-label={t('dental.surfaces')}
                        >
                            <ToothGlyph
                                toothNumber={toothNumber ?? 11}
                                status={status}
                                surfaces={surfaces}
                                size={EDITOR_SIZE}
                                onSurfaceClick={paint}
                                surfaceLabel={surfaceLabel}
                            />
                        </svg>
                    </Box>
                    <SurfaceChips surfaces={surfaces} />

                    <Box sx={{ mt: 2 }}>
                        <MarksEditor marks={marks} onChange={setMarks} />
                    </Box>

                    <TextField
                        fullWidth
                        size="small"
                        label={t('patients.notes')}
                        multiline
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        inputProps={{ maxLength: 2000 }}
                        sx={{ mt: 2, mb: 2 }}
                    />
                    <Button
                        fullWidth
                        variant="contained"
                        startIcon={<SaveIcon />}
                        onClick={handleSave}
                        disabled={save.loading || !dirty}
                    >
                        {save.loading ? t('common.loading') : t('common.save')}
                    </Button>
                </>
            ) : (
                <Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
                        <svg width={40} height={40 * SIDE_VIEW_RATIO} viewBox={`0 0 40 ${40 * SIDE_VIEW_RATIO}`} aria-hidden="true">
                            <ToothSideView toothNumber={tooth.toothNumber} status={tooth.status} conditions={tooth.conditions} width={40} />
                        </svg>
                        <ToothStatusChip status={tooth.status} />
                    </Box>
                    <SurfaceChips surfaces={tooth.surfaces ?? []} />
                    {knownMarks(tooth.conditions).length > 0 && (
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
                            {knownMarks(tooth.conditions).map((m) => (
                                <Chip key={m} size="small" label={t(conditionKey(m))} />
                            ))}
                        </Box>
                    )}
                    {tooth.notes && (
                        <Typography variant="body2" sx={{ mt: 1, overflowWrap: 'anywhere' }}>
                            {tooth.notes}
                        </Typography>
                    )}
                </Box>
            )}

            {canEdit && toothNumber !== null && (
                <Accordion
                    expanded={formOpen}
                    onChange={() => setFormOpen(!formOpen)}
                    // Mount on open, so the form starts from the tooth as saved now.
                    TransitionProps={{ unmountOnExit: true }}
                    disableGutters
                    sx={{ mt: 3, boxShadow: 'none', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}
                >
                    <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <AddCircleIcon fontSize="small" color="primary" />
                            <Typography variant="subtitle2" fontWeight={600}>
                                {t('dental.recordTreatment')}
                            </Typography>
                        </Box>
                    </AccordionSummary>
                    <AccordionDetails>
                        <TreatmentEntryForm
                            patientId={patientId}
                            initialTeeth={[toothNumber]}
                            defaultSurfaces={(tooth?.surfaces ?? [])
                                .filter((s) => s.status === 'decayed')
                                .map((s) => s.surface)}
                            onSaved={() => setFormOpen(false)}
                            visit={visit}
                        />
                    </AccordionDetails>
                </Accordion>
            )}

            {tooth && toothNumber !== null && (
                <>
                    <Divider sx={{ my: 3 }} />
                    <ToothDiagnoses
                        patientId={patientId}
                        toothNumber={toothNumber}
                        diagnoses={history?.current?.diagnoses ?? tooth.diagnoses ?? []}
                        canEdit={canEdit}
                    />
                </>
            )}

            <Divider sx={{ my: 3 }} />
            {toothNumber !== null && <ToothDocuments patientId={patientId} toothNumber={toothNumber} />}

            <Divider sx={{ my: 3 }} />
            <Typography variant="subtitle2" fontWeight={600} gutterBottom>
                {t('dental.treatmentHistory')}
            </Typography>
            {!history?.treatments?.length ? (
                <Typography variant="body2" color="text.secondary">
                    {t('dental.noTreatmentsYet')}
                </Typography>
            ) : (
                <List dense disablePadding>
                    {history.treatments.map((entry) => (
                        <ListItem key={entry._id} sx={{ px: 0, borderBottom: '1px solid', borderColor: 'divider' }}>
                            <ListItemText
                                disableTypography
                                primary={
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                                        <Typography variant="body2" fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>
                                            {entry.treatmentName}
                                        </Typography>
                                        <StatusChip status={entryState(entry)} label={t(`dental.${entryState(entry)}`)} />
                                    </Box>
                                }
                                secondary={
                                    <Box>
                                        <Typography variant="caption" color="text.secondary" component="div">
                                            {formatDate(entry.date)} · {staffName(entry.dentistId)}
                                            {entry.teeth.length > 1 && ` · ${t('dental.teeth')} ${entry.teeth.join(', ')}`}
                                            {entry.cost != null && ` · ${formatCurrency(entry.cost, entry.currency)}`}
                                        </Typography>
                                        {entry.planId && typeof entry.planId === 'object' && (
                                            <Typography variant="caption" component="div">
                                                {t('dental.inPlan')}{' '}
                                                <RouterLink to={`/patients/${patientId}/plans/${entry.planId._id}`}>{entry.planId.title}</RouterLink>
                                            </Typography>
                                        )}
                                        {entry.notes && (
                                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere' }}>
                                                {entry.notes}
                                            </Typography>
                                        )}
                                        {canEdit && entry.status === 'planned' && !entry.voidedAt && (
                                            <Button
                                                size="small"
                                                sx={{ mt: 0.5, px: 0 }}
                                                disabled={complete.loading}
                                                onClick={() => dispatch(dentalRecordsActions.completeEntry({ patientId, entryId: entry._id }))}
                                            >
                                                {t('dental.markDone')}
                                            </Button>
                                        )}
                                    </Box>
                                }
                            />
                        </ListItem>
                    ))}
                </List>
            )}

            <Divider sx={{ my: 3 }} />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                <HistoryIcon fontSize="small" color="action" />
                <Typography variant="subtitle2" fontWeight={600}>
                    {t('dental.statusHistory')}
                </Typography>
            </Box>
            {!history?.statusHistory?.length ? (
                <Typography variant="body2" color="text.secondary">
                    {t('dental.noHistory')}
                </Typography>
            ) : (
                <List dense disablePadding>
                    {history.statusHistory.map((change, index) => (
                        <ListItem
                            key={change._id || `${change.changedAt}-${index}`}
                            sx={{ px: 0, borderBottom: '1px solid', borderColor: 'divider' }}
                        >
                            <ListItemText
                                disableTypography
                                primary={
                                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}>
                                            {change.previousStatus && change.previousStatus !== change.status && (
                                                <>
                                                    <Typography variant="caption" color="text.secondary" sx={{ textDecoration: 'line-through' }}>
                                                        {t(toothStatusKey(change.previousStatus))}
                                                    </Typography>
                                                    <Typography variant="caption" color="text.secondary">→</Typography>
                                                </>
                                            )}
                                            <Typography variant="body2" fontWeight={600}>
                                                {t(toothStatusKey(change.status))}
                                            </Typography>
                                        </Box>
                                        <Typography variant="caption" color="text.secondary" noWrap>
                                            {formatDateTime(change.changedAt)}
                                        </Typography>
                                    </Box>
                                }
                                secondary={
                                    <Box>
                                        <Typography variant="caption" color="text.secondary" component="div">
                                            {t('dental.changedBy')}: {staffName(change.changedBy)}
                                            {change.treatmentEntryId && ` · ${t('dental.viaTreatment')}`}
                                        </Typography>
                                        <SurfaceChips surfaces={change.surfaces ?? []} />
                                        {change.notes && (
                                            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block', overflowWrap: 'anywhere' }}>
                                                {change.notes}
                                            </Typography>
                                        )}
                                    </Box>
                                }
                            />
                        </ListItem>
                    ))}
                </List>
            )}
        </Drawer>
    );
};

export default ToothDrawer;
