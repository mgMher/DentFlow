import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';
import { Box, Button, Chip, IconButton, List, ListItem, TextField, Tooltip, Typography } from '@mui/material';
import { CheckCircleOutline as ResolveIcon, DeleteOutline as DeleteIcon, Replay as ReopenIcon } from '@mui/icons-material';
import { dentalRecordsActions } from '../../store/dental-records';
import { useHttpState } from '../../hooks';
import { DiagnosisCode, ToothDiagnosis } from '../../types';
import { formatDate } from '../../utils/formatters';
import { staffName } from '../../utils/references';
import DiagnosisPicker, { diagnosisName, useDiagnosisCodes } from './DiagnosisPicker';

interface Props {
    patientId: string;
    toothNumber: number;
    diagnoses: ToothDiagnosis[];
    canEdit: boolean;
}

/** F20: a tooth's ICD-10 diagnoses — current first, resolved ones kept below. */
const ToothDiagnoses: React.FC<Props> = ({ patientId, toothNumber, diagnoses, canEdit }) => {
    const { t, i18n } = useTranslation();
    const dispatch = useDispatch();
    const codes = useDiagnosisCodes();
    const add = useHttpState('ADD_DIAGNOSIS');
    const [picked, setPicked] = useState<DiagnosisCode | null>(null);
    const [notes, setNotes] = useState('');

    const byCode = new Map(codes.map((c) => [c.code, c]));
    const sorted = [...diagnoses].sort((a, b) => Number(!!a.resolvedAt) - Number(!!b.resolvedAt));

    const submit = () => {
        if (!picked) return;
        dispatch(dentalRecordsActions.addDiagnosis({ patientId, teeth: [toothNumber], code: picked.code, notes: notes.trim() || undefined }));
        setPicked(null);
        setNotes('');
    };

    return (
        <Box>
            <Typography variant="subtitle2" fontWeight={600} gutterBottom>
                {t('dental.diagnoses')}
            </Typography>
            {!sorted.length ? (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                    {t('dental.noDiagnoses')}
                </Typography>
            ) : (
                <List dense disablePadding sx={{ mb: 1 }}>
                    {sorted.map((d) => (
                        <ListItem key={d._id} disableGutters sx={{ alignItems: 'flex-start', gap: 1, opacity: d.resolvedAt ? 0.6 : 1 }}>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                                    <Box component="span" sx={{ fontWeight: 700, fontFamily: 'monospace', mr: 0.75 }}>
                                        {d.code}
                                    </Box>
                                    {diagnosisName(byCode.get(d.code), i18n.language)}
                                </Typography>
                                <Typography variant="caption" color="text.secondary" component="div">
                                    {formatDate(d.date)}
                                    {d.dentistId && typeof d.dentistId === 'object' && ` · ${staffName(d.dentistId)}`}
                                    {d.notes && ` · ${d.notes}`}
                                </Typography>
                                {d.resolvedAt && (
                                    <Chip size="small" color="success" variant="outlined" label={t('dental.resolvedOn', { date: formatDate(d.resolvedAt) })} sx={{ mt: 0.5 }} />
                                )}
                            </Box>
                            {canEdit && (
                                <Box sx={{ display: 'flex', flexShrink: 0 }}>
                                    <Tooltip title={d.resolvedAt ? t('dental.reopenDiagnosis') : t('dental.resolveDiagnosis')}>
                                        <IconButton
                                            size="small"
                                            aria-label={d.resolvedAt ? t('dental.reopenDiagnosis') : t('dental.resolveDiagnosis')}
                                            onClick={() => dispatch(dentalRecordsActions.resolveDiagnosis({ patientId, diagnosisId: d._id, resolved: !d.resolvedAt }))}
                                        >
                                            {d.resolvedAt ? <ReopenIcon fontSize="small" /> : <ResolveIcon fontSize="small" />}
                                        </IconButton>
                                    </Tooltip>
                                    <Tooltip title={t('dental.removeDiagnosis')}>
                                        <IconButton
                                            size="small"
                                            color="error"
                                            aria-label={t('dental.removeDiagnosis')}
                                            onClick={() => dispatch(dentalRecordsActions.removeDiagnosis({ patientId, diagnosisId: d._id }))}
                                        >
                                            <DeleteIcon fontSize="small" />
                                        </IconButton>
                                    </Tooltip>
                                </Box>
                            )}
                        </ListItem>
                    ))}
                </List>
            )}
            {canEdit && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <DiagnosisPicker value={picked} onChange={setPicked} label={t('dental.addDiagnosis')} />
                    {picked && (
                        <>
                            <TextField size="small" label={t('patients.notes')} value={notes} onChange={(e) => setNotes(e.target.value)} inputProps={{ maxLength: 500 }} />
                            <Button variant="outlined" onClick={submit} disabled={add.loading}>
                                {t('dental.addDiagnosis')}
                            </Button>
                        </>
                    )}
                </Box>
            )}
        </Box>
    );
};

export default ToothDiagnoses;
