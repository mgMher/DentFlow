import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Alert,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Grid,
    TextField,
    Typography,
} from '@mui/material';
import api from '../../api/axios';
import { Patient } from '../../types';
import { apiErrorMessage } from '../../utils/apiError';
import { patientName } from '../../utils/references';
import { formatArmenianPhone, isArmenianPhone, normalizeArmenianPhone } from '../../utils/validators';
import { toLocalDateString } from '../../utils/dates';

interface QuickPatientDialogProps {
    open: boolean;
    /** What was typed in the patient search: a phone fills the phone, words fill the names. */
    initialText?: string;
    onClose: () => void;
    /** The new patient, or the existing one picked from the duplicate warning. */
    onDone: (patient: Patient) => void;
}

const CHECK_DELAY_MS = 400;

/** "Petrosyan Ani" → last name, first name (how names are shown and searched); digits → phone. */
const fromSearch = (text = '') => {
    const value = text.trim();
    if (/^[+\d\s()-]{6,}$/.test(value)) return { firstName: '', lastName: '', phone: value };
    const [lastName = '', firstName = ''] = value.split(/\s+/);
    return { firstName, lastName, phone: '' };
};

/**
 * F14: a new patient from the booking form, without leaving it — first name,
 * last name and phone (the rest is filled in later on the patient card). A
 * phone that is already a patient's is shown with "Use this patient".
 */
const QuickPatientDialog: React.FC<QuickPatientDialogProps> = ({ open, initialText, onClose, onDone }) => {
    const { t } = useTranslation();
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [phone, setPhone] = useState('');
    const [dateOfBirth, setDateOfBirth] = useState('');
    const [touched, setTouched] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [matches, setMatches] = useState<Patient[]>([]);

    useEffect(() => {
        if (!open) return;
        const start = fromSearch(initialText);
        setFirstName(start.firstName);
        setLastName(start.lastName);
        setPhone(start.phone);
        setDateOfBirth('');
        setTouched(false);
        setError(null);
        setMatches([]);
    }, [open, initialText]);

    const phoneOk = isArmenianPhone(phone);
    const normalized = phoneOk ? normalizeArmenianPhone(phone) : '';

    useEffect(() => {
        if (!open || !normalized) {
            setMatches([]);
            return;
        }
        let cancelled = false;
        const timer = setTimeout(() => {
            api.get('/patients/duplicates', { params: { phone: normalized } })
                .then((res) => !cancelled && setMatches(res.data?.data ?? []))
                .catch(() => !cancelled && setMatches([]));
        }, CHECK_DELAY_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [open, normalized]);

    const today = toLocalDateString();
    const valid = !!firstName.trim() && !!lastName.trim() && phoneOk && (!dateOfBirth || dateOfBirth <= today);

    const save = async () => {
        setTouched(true);
        if (!valid) return;
        setSaving(true);
        setError(null);
        try {
            const res = await api.post('/patients', {
                firstName: firstName.trim(),
                lastName: lastName.trim(),
                phone: normalized,
                ...(dateOfBirth ? { dateOfBirth } : {}),
            });
            onDone(res.data?.data ?? res.data);
        } catch (err) {
            setError(apiErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="xs" fullWidth>
            <Box component="form" onSubmit={(e) => {
                    e.preventDefault();
                    save();
                }} noValidate>
                <DialogTitle>{t('patients.quickAdd.title')}</DialogTitle>
                <DialogContent>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        {t('patients.quickAdd.hint')}
                    </Typography>
                    {error && (
                        <Alert severity="error" sx={{ mb: 2 }}>
                            {error}
                        </Alert>
                    )}
                    <Grid container spacing={2}>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                autoFocus={!lastName}
                                fullWidth
                                required
                                size="small"
                                label={t('patients.lastName')}
                                value={lastName}
                                onChange={(e) => setLastName(e.target.value)}
                                error={touched && !lastName.trim()}
                                helperText={touched && !lastName.trim() ? t('validation.required') : undefined}
                            />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                autoFocus={!!lastName && !firstName}
                                fullWidth
                                required
                                size="small"
                                label={t('patients.firstName')}
                                value={firstName}
                                onChange={(e) => setFirstName(e.target.value)}
                                error={touched && !firstName.trim()}
                                helperText={touched && !firstName.trim() ? t('validation.required') : undefined}
                            />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                autoFocus={!!lastName && !!firstName}
                                fullWidth
                                required
                                size="small"
                                label={t('patients.phone')}
                                placeholder="+374 93 123456"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                error={touched && !phoneOk}
                                helperText={touched && !phoneOk ? t('validation.invalidArmenianPhone') : undefined}
                            />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                size="small"
                                type="date"
                                label={t('patients.dateOfBirth')}
                                value={dateOfBirth}
                                onChange={(e) => setDateOfBirth(e.target.value)}
                                InputLabelProps={{ shrink: true }}
                                inputProps={{ max: today }}
                                error={!!dateOfBirth && dateOfBirth > today}
                                helperText={t('common.optional')}
                            />
                        </Grid>
                    </Grid>

                    {matches.length > 0 && (
                        <Alert severity="warning" sx={{ mt: 2 }}>
                            <Typography variant="body2" sx={{ mb: 1 }}>
                                {t('patients.quickAdd.phoneTaken')}
                            </Typography>
                            {matches.map((p) => (
                                <Box key={p._id} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 0.5 }}>
                                    <Typography variant="body2" fontWeight={600}>
                                        {patientName(p)}
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary">
                                        {formatArmenianPhone(p.phone)}
                                    </Typography>
                                    <Button size="small" variant="outlined" onClick={() => onDone(p)}>
                                        {t('patients.quickAdd.useThis')}
                                    </Button>
                                </Box>
                            ))}
                        </Alert>
                    )}
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={onClose} color="inherit" disabled={saving}>
                        {t('common.cancel')}
                    </Button>
                    <Button type="submit" variant="contained" disabled={saving}>
                        {saving ? t('common.loading') : t('patients.quickAdd.create')}
                    </Button>
                </DialogActions>
            </Box>
        </Dialog>
    );
};

export default QuickPatientDialog;
