import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';
import { toast } from 'react-toastify';
import { Box, Button, Divider, Grid, Paper, TextField, Typography } from '@mui/material';
import { Save as SaveIcon } from '@mui/icons-material';
import api from '../../api/axios';
import { clinicActions } from '../../store/clinic';
import { Clinic } from '../../types';
import { apiErrorMessage } from '../../utils/apiError';
import ClinicLetterhead from './ClinicLetterhead';
import LogoUpload from './LogoUpload';

const TAX_ID = /^\d{8}$/;
const ACCOUNT = /^[A-Z0-9]{8,34}$/;
const PREFIX = new RegExp('^[\\p{L}\\p{N}]{1,10}$', 'u');

/**
 * F22: what printed invoices, estimates and visit records carry — logo,
 * registered name, ՀՎՀՀ, bank details — and how invoices are numbered.
 * A preview shows the top of a printed invoice as it will look.
 */
const ClinicDocumentsCard: React.FC<{ clinic: Clinic }> = ({ clinic }) => {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const [form, setForm] = useState({ logo: '', legalName: '', taxId: '', bankName: '', bankAccount: '', invoicePrefix: 'INV' });
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        setForm({
            logo: clinic.logo || '',
            legalName: clinic.legalName || '',
            taxId: clinic.taxId || '',
            bankName: clinic.bankName || '',
            bankAccount: clinic.bankAccount || '',
            invoicePrefix: clinic.invoicePrefix || 'INV',
        });
    }, [clinic]);

    const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [field]: e.target.value }));
    const account = form.bankAccount.replace(/\s+/g, '').toUpperCase();
    const taxBad = !!form.taxId.trim() && !TAX_ID.test(form.taxId.trim());
    const accountBad = !!account && !ACCOUNT.test(account);
    const prefixBad = !PREFIX.test(form.invoicePrefix.trim());
    const year = new Date().getFullYear();

    const save = async () => {
        setSaving(true);
        try {
            const res = await api.patch('/clinics/current', {
                logo: form.logo,
                legalName: form.legalName.trim(),
                taxId: form.taxId.trim(),
                bankName: form.bankName.trim(),
                bankAccount: account,
                invoicePrefix: form.invoicePrefix.trim(),
            });
            dispatch(clinicActions.getClinicSuccess(res.data?.data ?? res.data));
            toast.success(t('toast.saveSuccess'));
        } catch (err) {
            toast.error(apiErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Paper sx={{ p: 3, mt: 3 }}>
            <Typography variant="h6">{t('clinicDocs.title')}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {t('clinicDocs.hint')}
            </Typography>
            <Grid container spacing={2}>
                <Grid item xs={12}>
                    <LogoUpload value={form.logo} onChange={(logo) => setForm((f) => ({ ...f, logo }))} disabled={saving} />
                </Grid>
                <Grid item xs={12} md={6}>
                    <TextField fullWidth label={t('clinicDocs.legalName')} placeholder="«Սմայլ» ՍՊԸ" value={form.legalName} onChange={set('legalName')} inputProps={{ maxLength: 200 }} />
                </Grid>
                <Grid item xs={12} md={6}>
                    <TextField
                        fullWidth
                        label={t('clinicDocs.taxId')}
                        value={form.taxId}
                        onChange={set('taxId')}
                        error={taxBad}
                        helperText={taxBad ? t('clinicDocs.taxIdInvalid') : ' '}
                        inputProps={{ inputMode: 'numeric', maxLength: 8 }}
                    />
                </Grid>
                <Grid item xs={12} md={6}>
                    <TextField fullWidth label={t('clinicDocs.bankName')} value={form.bankName} onChange={set('bankName')} inputProps={{ maxLength: 120 }} />
                </Grid>
                <Grid item xs={12} md={6}>
                    <TextField
                        fullWidth
                        label={t('clinicDocs.bankAccount')}
                        value={form.bankAccount}
                        onChange={set('bankAccount')}
                        error={accountBad}
                        helperText={accountBad ? t('clinicDocs.bankAccountInvalid') : ' '}
                        inputProps={{ maxLength: 42 }}
                    />
                </Grid>
                <Grid item xs={12} md={6}>
                    <TextField
                        fullWidth
                        label={t('clinicDocs.invoicePrefix')}
                        value={form.invoicePrefix}
                        onChange={set('invoicePrefix')}
                        error={prefixBad}
                        helperText={
                            prefixBad
                                ? t('clinicDocs.invoicePrefixInvalid')
                                : t('clinicDocs.invoicePrefixHint', { example: `${form.invoicePrefix.trim()}-${year}-00001` })
                        }
                        inputProps={{ maxLength: 10 }}
                    />
                </Grid>
            </Grid>

            <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 2, mb: 1 }}>
                {t('clinicDocs.preview')}
            </Typography>
            <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 2, bgcolor: 'background.default' }}>
                <ClinicLetterhead
                    clinic={{ ...clinic, logo: form.logo, legalName: form.legalName.trim(), taxId: form.taxId.trim(), bankName: form.bankName.trim(), bankAccount: account }}
                    bank
                >
                    <Typography variant="h6">
                        {t('billing.invoice')} {form.invoicePrefix.trim()}-{year}-00001
                    </Typography>
                </ClinicLetterhead>
            </Box>
            <Divider sx={{ my: 2 }} />
            <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="contained" startIcon={<SaveIcon />} onClick={save} disabled={saving || taxBad || accountBad || prefixBad}>
                    {saving ? t('common.loading') : t('common.save')}
                </Button>
            </Box>
        </Paper>
    );
};

export default ClinicDocumentsCard;
