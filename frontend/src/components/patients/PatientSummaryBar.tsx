import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Box, Button, Divider, Link, MenuItem, Paper, TextField, Typography } from '@mui/material';
import {
    EventAvailable as BookIcon,
    Payments as PayIcon,
    Phone as CallIcon,
    ReceiptLong as BillIcon,
} from '@mui/icons-material';
import api from '../../api/axios';
import { RootState } from '../../store';
import { patientsActions } from '../../store/patients';
import { staffActions } from '../../store/staff';
import { usePermission } from '../../hooks';
import { Currency, Patient, PatientAccount } from '../../types';
import { apiErrorMessage } from '../../utils/apiError';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters';
import { staffName } from '../../utils/references';
import { staffRefId } from '../../utils/staff';
import AppointmentFormDialog from '../appointments/AppointmentFormDialog';
import TakePaymentDialog from '../billing/TakePaymentDialog';

interface Summary {
    nextVisit: { appointmentId: string; startTime: string; dentist?: { firstName: string; lastName: string } | null } | null;
    balance?: number;
    currency?: Currency;
}

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
    <Box sx={{ minWidth: 0 }}>
        <Typography variant="caption" color="text.secondary" component="div">
            {label}
        </Typography>
        <Box sx={{ typography: 'body2', fontWeight: 600, overflowWrap: 'anywhere' }}>{children}</Box>
    </Box>
);

/**
 * F21: the patient's card at a glance — balance, next and last visit, the
 * treating dentist — and the things reception does most: book, bill, take a
 * payment, call.
 */
const PatientSummaryBar: React.FC<{ patient: Patient }> = ({ patient }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const can = usePermission();
    const dentists = useSelector((state: RootState) => state.staff.dentists);
    const [summary, setSummary] = useState<Summary | null>(null);
    const [booking, setBooking] = useState(false);
    const [account, setAccount] = useState<PatientAccount | null>(null);
    const [savingDentist, setSavingDentist] = useState(false);

    const load = useCallback(() => {
        api.get(`/patients/${patient._id}/summary`)
            .then((res) => setSummary(res.data?.data ?? res.data))
            .catch(() => setSummary({ nextVisit: null }));
    }, [patient._id]);

    useEffect(load, [load]);
    useEffect(() => {
        if (!dentists.length) dispatch(staffActions.getDentists());
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const dentistId = patient.dentistId && typeof patient.dentistId === 'object' ? patient.dentistId._id : patient.dentistId || '';
    const dentistLabel = patient.dentistId && typeof patient.dentistId === 'object' ? staffName(patient.dentistId) : '';

    const changeDentist = async (value: string) => {
        setSavingDentist(true);
        try {
            await api.patch(`/patients/${patient._id}`, { dentistId: value || null });
            dispatch(patientsActions.getPatient(patient._id));
        } catch (err) {
            toast.error(apiErrorMessage(err));
        } finally {
            setSavingDentist(false);
        }
    };

    const openPayment = async () => {
        try {
            const res = await api.get(`/billing/patients/${patient._id}/account`);
            setAccount(res.data?.data ?? res.data);
        } catch (err) {
            toast.error(apiErrorMessage(err));
        }
    };

    const balance = summary?.balance;
    const money = can('viewBilling') && balance !== undefined;

    return (
        <Paper variant="outlined" sx={{ p: 2, mb: 3, displayPrint: 'none' }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, minmax(0, 1fr))' }, gap: 2 }}>
                {money && (
                    <Fact label={t('patients.balance')}>
                        <Link
                            component={RouterLink}
                            to={`/patients/${patient._id}?tab=billing`}
                            underline="hover"
                            color={balance! > 0 ? 'error.main' : balance! < 0 ? 'success.main' : 'text.primary'}
                        >
                            {balance! > 0
                                ? t('patients.owes', { amount: formatCurrency(balance!, summary?.currency) })
                                : balance! < 0
                                  ? t('patients.inCredit', { amount: formatCurrency(-balance!, summary?.currency) })
                                  : t('patients.settled')}
                        </Link>
                    </Fact>
                )}
                <Fact label={t('patients.nextVisit')}>
                    {summary?.nextVisit ? (
                        <Link component={RouterLink} to={`/appointments/${summary.nextVisit.appointmentId}`} underline="hover">
                            {formatDateTime(summary.nextVisit.startTime)}
                            {summary.nextVisit.dentist && ` · ${staffName(summary.nextVisit.dentist)}`}
                        </Link>
                    ) : (
                        <Typography component="span" variant="body2" color="text.secondary">
                            {summary ? t('patients.notBooked') : '…'}
                        </Typography>
                    )}
                </Fact>
                <Fact label={t('patients.lastVisit')}>
                    {patient.lastVisit ? formatDate(patient.lastVisit) : <Typography component="span" variant="body2" color="text.secondary">—</Typography>}
                </Fact>
                <Fact label={t('patients.treatingDentist')}>
                    {can('editPatients') ? (
                        <TextField
                            select
                            variant="standard"
                            size="small"
                            value={dentistId}
                            disabled={savingDentist}
                            onChange={(e) => changeDentist(e.target.value)}
                            inputProps={{ 'aria-label': t('patients.treatingDentist') }}
                            sx={{ minWidth: 140, maxWidth: '100%' }}
                        >
                            <MenuItem value="">{t('patients.noDentist')}</MenuItem>
                            {dentists.map((d) => (
                                <MenuItem key={d._id} value={staffRefId(d)}>
                                    {d.lastName} {d.firstName}
                                </MenuItem>
                            ))}
                        </TextField>
                    ) : (
                        dentistLabel || '—'
                    )}
                </Fact>
            </Box>

            <Divider sx={{ my: 1.5 }} />
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                {can('manageAppointments') && (
                    <Button size="small" variant="contained" startIcon={<BookIcon />} onClick={() => setBooking(true)}>
                        {t('patients.bookVisit')}
                    </Button>
                )}
                {can('manageBilling') && (
                    <Button size="small" variant="outlined" startIcon={<BillIcon />} onClick={() => navigate(`/billing/new?patientId=${patient._id}`)}>
                        {t('patients.bill')}
                    </Button>
                )}
                {can('manageBilling') && (
                    <Button size="small" variant="outlined" startIcon={<PayIcon />} onClick={openPayment}>
                        {t('patients.takePayment')}
                    </Button>
                )}
                {patient.phone && (
                    <Button size="small" variant="outlined" startIcon={<CallIcon />} href={`tel:${patient.phone}`}>
                        {t('patients.call')}
                    </Button>
                )}
            </Box>

            {booking && (
                <AppointmentFormDialog
                    open={booking}
                    onClose={() => {
                        setBooking(false);
                        load();
                    }}
                    defaultPatientId={patient._id}
                    defaultDentistId={dentistId || undefined}
                />
            )}
            {account && (
                <TakePaymentDialog
                    open
                    patientId={patient._id}
                    account={account}
                    onClose={() => setAccount(null)}
                    onDone={() => {
                        setAccount(null);
                        toast.success(t('toast.saveSuccess'));
                        load();
                    }}
                />
            )}
        </Paper>
    );
};

export default PatientSummaryBar;
