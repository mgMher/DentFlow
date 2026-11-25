import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';
import {
    Alert,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Divider,
    ListSubheader,
    Menu,
    MenuItem,
    Paper,
    Typography,
} from '@mui/material';
import {
    Close as ClearIcon,
    EventNote as PlanIcon,
    LocalHospital as DiagnosisIcon,
    Flag as MarkIcon,
    Palette as StateIcon,
} from '@mui/icons-material';
import { dentalRecordsActions } from '../../store/dental-records';
import { useHttpState } from '../../hooks';
import { DiagnosisCode, ToothCondition, ToothRecord, ToothStatus } from '../../types';
import { MOBILITY_GRADES, TOOTH_MARKS, TOOTH_STATUSES, TOOTH_STATUS_COLORS, conditionKey, isMobility, knownMarks, toothStatusKey } from '../../utils/dental';
import DiagnosisPicker from './DiagnosisPicker';
import TreatmentEntryForm, { VisitContext } from './TreatmentEntryForm';

interface Props {
    patientId: string;
    selected: number[];
    teeth: ToothRecord[];
    visit?: VisitContext;
    onClear: () => void;
}

/**
 * F20: what can be done to several teeth at once — a state, a mark, a
 * diagnosis, or one treatment planned on all of them.
 */
const SeveralTeethBar: React.FC<Props> = ({ patientId, selected, teeth, visit, onClear }) => {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const bulk = useHttpState('UPDATE_TEETH');
    const diagnosis = useHttpState('ADD_DIAGNOSIS');
    const [stateMenu, setStateMenu] = useState<HTMLElement | null>(null);
    const [markMenu, setMarkMenu] = useState<HTMLElement | null>(null);
    const [dxOpen, setDxOpen] = useState(false);
    const [dx, setDx] = useState<DiagnosisCode | null>(null);
    const [planOpen, setPlanOpen] = useState(false);

    // Only teeth on the chart can change.
    const onChart = selected.filter((n) => teeth.some((x) => x.toothNumber === n));
    const sorted = [...onChart].sort((a, b) => a - b);

    useEffect(() => {
        if (!diagnosis.success) return;
        diagnosis.clearSuccess();
        setDxOpen(false);
        setDx(null);
    }, [diagnosis.success]); // eslint-disable-line react-hooks/exhaustive-deps

    const setState = (status: ToothStatus) => {
        setStateMenu(null);
        dispatch(dentalRecordsActions.updateTeeth({ patientId, teeth: sorted.map((toothNumber) => ({ toothNumber, status })) }));
    };

    const addMark = (mark: ToothCondition) => {
        setMarkMenu(null);
        dispatch(
            dentalRecordsActions.updateTeeth({
                patientId,
                teeth: sorted.map((toothNumber) => {
                    const current = knownMarks(teeth.find((x) => x.toothNumber === toothNumber)?.conditions);
                    // A new mobility grade replaces the old one.
                    const kept = isMobility(mark) ? current.filter((c) => !isMobility(c)) : current.filter((c) => c !== mark);
                    return { toothNumber, conditions: [...kept, mark] };
                }),
            }),
        );
    };

    if (!sorted.length) return null;

    return (
        <Paper variant="outlined" sx={{ p: 1.5, mt: 2, borderColor: 'primary.main', displayPrint: 'none' }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
                <Typography variant="body2" fontWeight={600} sx={{ mr: 1 }}>
                    {t('dental.teethSelected', { count: sorted.length, teeth: sorted.join(', ') })}
                </Typography>
                <Button size="small" variant="outlined" startIcon={<StateIcon />} onClick={(e) => setStateMenu(e.currentTarget)} disabled={bulk.loading}>
                    {t('dental.setState')}
                </Button>
                <Button size="small" variant="outlined" startIcon={<MarkIcon />} onClick={(e) => setMarkMenu(e.currentTarget)} disabled={bulk.loading}>
                    {t('dental.addMark')}
                </Button>
                <Button size="small" variant="outlined" startIcon={<DiagnosisIcon />} onClick={() => setDxOpen(true)}>
                    {t('dental.addDiagnosis')}
                </Button>
                <Button size="small" variant="contained" startIcon={<PlanIcon />} onClick={() => setPlanOpen(true)}>
                    {t('dental.planTreatment')}
                </Button>
                <Button size="small" color="inherit" startIcon={<ClearIcon />} onClick={onClear} sx={{ ml: 'auto' }}>
                    {t('dental.clearSelection')}
                </Button>
            </Box>
            {bulk.error && (
                <Alert severity="error" sx={{ mt: 1 }}>
                    {bulk.error}
                </Alert>
            )}

            <Menu anchorEl={stateMenu} open={!!stateMenu} onClose={() => setStateMenu(null)}>
                {TOOTH_STATUSES.map((s) => (
                    <MenuItem key={s} onClick={() => setState(s)} sx={{ gap: 1 }}>
                        <Box sx={{ width: 12, height: 12, borderRadius: '2px', border: '2px solid', borderColor: s === 'healthy' ? 'divider' : TOOTH_STATUS_COLORS[s] }} />
                        {t(toothStatusKey(s))}
                    </MenuItem>
                ))}
            </Menu>
            <Menu anchorEl={markMenu} open={!!markMenu} onClose={() => setMarkMenu(null)}>
                {TOOTH_MARKS.map((m) => (
                    <MenuItem key={m} onClick={() => addMark(m)}>
                        {t(conditionKey(m))}
                    </MenuItem>
                ))}
                <Divider />
                <ListSubheader>{t('dental.mobility')}</ListSubheader>
                {MOBILITY_GRADES.map((g) => (
                    <MenuItem key={g} onClick={() => addMark(g)}>
                        {t(conditionKey(g))}
                    </MenuItem>
                ))}
            </Menu>

            <Dialog open={dxOpen} onClose={() => setDxOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle>{t('dental.addDiagnosisTo', { teeth: sorted.join(', ') })}</DialogTitle>
                <DialogContent>
                    {diagnosis.error && (
                        <Alert severity="error" sx={{ mb: 2 }}>
                            {diagnosis.error}
                        </Alert>
                    )}
                    <Box sx={{ pt: 1 }}>
                        <DiagnosisPicker value={dx} onChange={setDx} autoFocus />
                    </Box>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDxOpen(false)} color="inherit">
                        {t('common.cancel')}
                    </Button>
                    <Button
                        variant="contained"
                        disabled={!dx || diagnosis.loading}
                        onClick={() => dx && dispatch(dentalRecordsActions.addDiagnosis({ patientId, teeth: sorted, code: dx.code }))}
                    >
                        {t('dental.addDiagnosis')}
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog open={planOpen} onClose={() => setPlanOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle>{t('dental.planTreatmentOn', { teeth: sorted.join(', ') })}</DialogTitle>
                <DialogContent>
                    <Box sx={{ pt: 1 }}>
                        {planOpen && (
                            <TreatmentEntryForm
                                patientId={patientId}
                                initialTeeth={sorted}
                                defaultStatus="planned"
                                visit={visit}
                                onSaved={() => setPlanOpen(false)}
                            />
                        )}
                    </Box>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setPlanOpen(false)} color="inherit">
                        {t('common.close')}
                    </Button>
                </DialogActions>
            </Dialog>

        </Paper>
    );
};

export default SeveralTeethBar;
