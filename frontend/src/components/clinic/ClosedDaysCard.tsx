import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';
import { toast } from 'react-toastify';
import { Alert, Box, Button, IconButton, List, ListItem, ListItemText, Paper, TextField, Tooltip, Typography } from '@mui/material';
import { Add as AddIcon, Delete as DeleteIcon, Flag as HolidayIcon } from '@mui/icons-material';
import api from '../../api/axios';
import { clinicActions } from '../../store/clinic';
import { Clinic, ClosedDate } from '../../types';
import { apiErrorMessage } from '../../utils/apiError';
import { formatDate } from '../../utils/formatters';
import { toLocalDateString } from '../../utils/dates';

/**
 * F22: days the whole clinic is closed. Nobody is booked on them (unless
 * "outside hours" is ticked); visits already booked are listed so reception
 * can move them. Armenia's public holidays are one click away.
 */
const ClosedDaysCard: React.FC<{ clinic: Clinic }> = ({ clinic }) => {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const today = toLocalDateString(new Date());
    const [date, setDate] = useState('');
    const [title, setTitle] = useState('');
    const [busy, setBusy] = useState(false);
    const [booked, setBooked] = useState<{ date: string; count: number }[]>([]);
    const [showPast, setShowPast] = useState(false);

    const all = clinic.closedDates ?? [];
    const shown = showPast ? all : all.filter((d) => d.date >= today);
    const pastCount = all.length - all.filter((d) => d.date >= today).length;
    const year = new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0);

    const save = async (closedDates: ClosedDate[]) => {
        setBusy(true);
        try {
            const res = await api.put('/clinics/current/closed-dates', { closedDates });
            const data = res.data?.data ?? res.data;
            dispatch(clinicActions.getClinicSuccess(data.clinic));
            setBooked(data.bookedOnClosedDays ?? []);
            return true;
        } catch (err) {
            toast.error(apiErrorMessage(err));
            return false;
        } finally {
            setBusy(false);
        }
    };

    const add = async () => {
        if (!date) return;
        if (await save([...all, { date, title: title.trim() }])) {
            setDate('');
            setTitle('');
        }
    };

    const addHolidays = async () => {
        try {
            const res = await api.get(`/clinics/current/holidays?year=${year}`);
            const holidays: ClosedDate[] = res.data?.data ?? res.data;
            const known = new Set(all.map((d) => d.date));
            const added = holidays.filter((h) => !known.has(h.date));
            if (!added.length) {
                toast.info(t('closedDays.holidaysAlready', { year }));
                return;
            }
            if (await save([...all, ...added])) toast.success(t('closedDays.holidaysAdded', { count: added.length, year }));
        } catch (err) {
            toast.error(apiErrorMessage(err));
        }
    };

    return (
        <Paper sx={{ p: 3, mt: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', mb: 1 }}>
                <Typography variant="h6">{t('closedDays.title')}</Typography>
                <Button size="small" variant="outlined" startIcon={<HolidayIcon />} onClick={addHolidays} disabled={busy}>
                    {t('closedDays.addHolidays', { year })}
                </Button>
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {t('closedDays.hint')}
            </Typography>

            {booked.length > 0 && (
                <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setBooked([])}>
                    {t('closedDays.bookedWarning')}{' '}
                    {booked.map((b) => t('closedDays.bookedOn', { date: formatDate(b.date), count: b.count })).join(', ')}
                </Alert>
            )}

            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'flex-start', mb: 2 }}>
                <TextField
                    type="date"
                    size="small"
                    label={t('common.date')}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={{ width: 180 }}
                />
                <TextField
                    size="small"
                    label={t('closedDays.reason')}
                    placeholder={t('closedDays.reasonPlaceholder')}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    inputProps={{ maxLength: 100 }}
                    sx={{ flex: 1, minWidth: 180 }}
                />
                <Button variant="contained" startIcon={<AddIcon />} onClick={add} disabled={busy || !date}>
                    {t('common.add')}
                </Button>
            </Box>

            {shown.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                    {t('closedDays.none')}
                </Typography>
            ) : (
                <List dense disablePadding>
                    {shown.map((d) => (
                        <ListItem
                            key={d.date}
                            divider
                            sx={{ opacity: d.date < today ? 0.6 : 1 }}
                            secondaryAction={
                                <Tooltip title={t('common.delete')}>
                                    <IconButton edge="end" size="small" disabled={busy} onClick={() => save(all.filter((x) => x.date !== d.date))} aria-label={t('common.delete')}>
                                        <DeleteIcon fontSize="small" />
                                    </IconButton>
                                </Tooltip>
                            }
                        >
                            <ListItemText primary={formatDate(d.date)} secondary={d.title || undefined} />
                        </ListItem>
                    ))}
                </List>
            )}
            {pastCount > 0 && (
                <Button size="small" sx={{ mt: 1 }} onClick={() => setShowPast((v) => !v)}>
                    {showPast ? t('closedDays.hidePast') : t('closedDays.showPast', { count: pastCount })}
                </Button>
            )}
        </Paper>
    );
};

export default ClosedDaysCard;
