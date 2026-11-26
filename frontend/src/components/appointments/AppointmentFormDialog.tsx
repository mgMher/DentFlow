import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OVERRIDABLE_BOOKING } from '../../utils/apiError';
import { useDispatch, useSelector } from 'react-redux';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'react-toastify';
import {
    Alert,
    Autocomplete,
    Box,
    Button,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Grid,
    MenuItem,
    TextField,
    Typography,
} from '@mui/material';
import { format } from 'date-fns';
import api from '../../api/axios';
import { RootState } from '../../store';
import { appointmentsActions } from '../../store/appointments';
import { staffActions } from '../../store/staff';
import { scheduleActions } from '../../store/schedule';
import { useHttpState } from '../../hooks';
import { ConfirmDialog, PatientPicker } from '../ui';
import QuickPatientDialog from '../patients/QuickPatientDialog';
import { Appointment, Treatment } from '../../types';
import { staffRefId } from '../../utils/staff';
import { NOTES_ONLY, catalogName } from '../../utils/appointments';
import { formatTime } from '../../utils/formatters';
import { toLocalDateString } from '../../utils/dates';

type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';

interface FormValues {
    patientId: string;
    dentistId: string;
    treatmentRoomId: string;
    date: string;
    startTime: string;
    duration: number;
    treatmentIds: string[];
    notes: string;
    repeat: Repeat;
    repeatUntil: string;
}

interface AppointmentFormDialogProps {
    open: boolean;
    onClose: () => void;
    /** Edit this appointment instead of booking a new one (F14: the patient too, before the visit starts). */
    appointment?: Appointment | null;
    /** Prefill for a new booking (e.g. the day clicked in the calendar, or the patient page). */
    defaultDate?: string;
    defaultPatientId?: string;
    /** From a slot picked on the day / week calendar. */
    defaultStartTime?: string;
    defaultDuration?: number;
    defaultDentistId?: string;
    defaultRoomId?: string;
}

const DURATIONS = [15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240];

interface SlotsResponse {
    off: boolean;
    hoursConfigured: boolean;
    slots: string[];
}
const ref = (value: unknown) => (value && typeof value === 'object' ? (value as { _id: string })._id : (value as string) || '');

/**
 * Book or edit an appointment.
 *
 * Shows the dentist's free time for the chosen day (from the availability
 * API), takes treatments from the catalogue (so the appointment is linked to
 * them and the duration follows), and can repeat the booking. When the time
 * is outside the dentist's working hours the API refuses it; the dialog then
 * asks whether to book anyway.
 */
const AppointmentFormDialog: React.FC<AppointmentFormDialogProps> = ({
    open,
    onClose,
    appointment,
    defaultDate,
    defaultPatientId,
    defaultStartTime,
    defaultDuration,
    defaultDentistId,
    defaultRoomId,
}) => {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const isReschedule = !!appointment;
    /** F14: a started or finished visit keeps its time, patient, dentist and chair. */
    const notesOnly = !!appointment && NOTES_ONLY.includes(appointment.status);
    const actionType = isReschedule ? 'UPDATE_APPOINTMENT' : 'CREATE_APPOINTMENT';

    const dentists = useSelector((state: RootState) => state.staff.dentists);
    const rooms = useSelector((state: RootState) => state.schedule.rooms);
    const lastRecurring = useSelector((state: RootState) => state.appointments.lastRecurring);
    const single = useHttpState(actionType);
    const recurring = useHttpState('CREATE_RECURRING');
    const saving = single.loading || recurring.loading;
    const error = single.error || recurring.error;
    const errorCode = single.errorCode || recurring.errorCode;

    const [treatments, setTreatments] = useState<Treatment[]>([]);
    const [slots, setSlots] = useState<SlotsResponse | null>(null);
    const [durationTouched, setDurationTouched] = useState(false);
    /** Only treatments the user picks change the length — not the ones loaded with an appointment. */
    const [treatmentsPicked, setTreatmentsPicked] = useState(false);
    const [quickPatient, setQuickPatient] = useState<string | null>(null);
    const [confirmDiscard, setConfirmDiscard] = useState(false);

    const defaults = useMemo<FormValues>(() => {
        if (appointment) {
            const start = new Date(appointment.startTime);
            return {
                patientId: ref(appointment.patientId),
                dentistId: ref(appointment.dentistId),
                treatmentRoomId: ref(appointment.treatmentRoomId),
                date: toLocalDateString(start),
                startTime: format(start, 'HH:mm'),
                duration: Math.round((new Date(appointment.endTime).getTime() - start.getTime()) / 60000),
                treatmentIds: (appointment.treatmentIds || []).map(ref),
                notes: appointment.notes || '',
                repeat: 'none',
                repeatUntil: '',
            };
        }
        return {
            patientId: defaultPatientId || '',
            dentistId: defaultDentistId || '',
            treatmentRoomId: defaultRoomId || '',
            date: defaultDate || toLocalDateString(),
            startTime: defaultStartTime || '09:00',
            duration: defaultDuration || 30,
            treatmentIds: [],
            notes: '',
            repeat: 'none',
            repeatUntil: '',
        };
    }, [appointment, defaultDate, defaultPatientId, defaultStartTime, defaultDuration, defaultDentistId, defaultRoomId]);

    const {
        control,
        handleSubmit,
        reset,
        watch,
        setValue,
        getValues,
        formState: { errors, isDirty },
    } = useForm<FormValues>({ defaultValues: defaults });

    useEffect(() => {
        if (!open) return;
        reset(defaults);
        // F14: the planned treatments set the length (a calendar slot only suggests one), until it is picked by hand.
        setDurationTouched(false);
        setTreatmentsPicked(false);
        setQuickPatient(null);
        setConfirmDiscard(false);
        single.clearError();
        recurring.clearError();
        dispatch(staffActions.getDentists());
        dispatch(scheduleActions.getRooms());
        api.get('/treatments', { params: { limit: 100 } })
            .then((res) => {
                const payload = res.data?.data ?? res.data;
                setTreatments((payload?.data ?? payload ?? []).filter((x: Treatment) => x.isActive !== false));
            })
            .catch(() => setTreatments([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, defaults]);

    const dentistId = watch('dentistId');
    const date = watch('date');
    const repeat = watch('repeat');
    const selectedTreatments = watch('treatmentIds');
    const duration = watch('duration');
    const roomId = watch('treatmentRoomId');
    const patientId = watch('patientId');
    const startTime = watch('startTime');

    // Start times where this visit fits: the dentist's hours and blocked time,
    // and the dentist's, chair's and patient's other bookings.
    useEffect(() => {
        if (!open || notesOnly || !dentistId || !date || !duration) {
            setSlots(null);
            return;
        }
        let cancelled = false;
        api.get('/schedule/slots', {
            params: {
                dentistId,
                date,
                duration,
                ...(roomId ? { treatmentRoomId: roomId } : {}),
                ...(patientId ? { patientId } : {}),
                ...(appointment ? { excludeAppointmentId: appointment._id } : {}),
            },
        })
            .then((res) => !cancelled && setSlots(res.data?.data ?? null))
            .catch(() => !cancelled && setSlots(null));
        return () => {
            cancelled = true;
        };
    }, [open, notesOnly, dentistId, date, duration, roomId, patientId, appointment]);

    // The planned treatments set the length, until the user picks one by hand.
    useEffect(() => {
        if (notesOnly || durationTouched || !treatmentsPicked || !selectedTreatments.length) return;
        const total = treatments
            .filter((tr) => selectedTreatments.includes(tr._id))
            .reduce((sum, tr) => sum + (tr.duration || 0), 0);
        if (total > 0) setValue('duration', DURATIONS.find((d) => d >= total) ?? DURATIONS[DURATIONS.length - 1]);
    }, [selectedTreatments, treatments, durationTouched, treatmentsPicked, notesOnly, setValue]);

    // Close once the save went through.
    useEffect(() => {
        if (!single.success && !recurring.success) return;
        if (recurring.success && lastRecurring?.skipped.length) {
            toast.warning(
                t('appointments.seriesSkipped', { count: lastRecurring.skipped.length, created: lastRecurring.created.length }),
            );
        }
        single.clearSuccess();
        recurring.clearSuccess();
        onClose();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [single.success, recurring.success]);

    const activeRooms = rooms.filter((r) => r.isActive !== false || r._id === ref(appointment?.treatmentRoomId));

    /** Esc or a click outside: ask before throwing away what was typed. */
    const requestClose = () => {
        if (saving) return;
        if (isDirty) setConfirmDiscard(true);
        else onClose();
    };

    const submit = (values: FormValues, allowOutsideHours = false) => {
        if (notesOnly && appointment) {
            dispatch(
                appointmentsActions.updateAppointment({
                    id: appointment._id,
                    data: { treatmentIds: values.treatmentIds, notes: values.notes.trim() },
                }),
            );
            return;
        }
        const start = new Date(`${values.date}T${values.startTime}:00`);
        const end = new Date(start.getTime() + values.duration * 60000);
        const base = {
            dentistId: values.dentistId,
            // Rescheduling to "no chair" has to say so; a new booking just leaves it out.
            treatmentRoomId: values.treatmentRoomId || (isReschedule ? null : undefined),
            startTime: start.toISOString(),
            endTime: end.toISOString(),
            treatmentIds: values.treatmentIds,
            // Editing: an emptied note is cleared; a new booking just leaves it out.
            notes: values.notes.trim() || (isReschedule ? '' : undefined),
            ...(allowOutsideHours ? { allowOutsideHours: true } : {}),
        };

        if (isReschedule && appointment) {
            const patientChanged = values.patientId !== ref(appointment.patientId);
            dispatch(
                appointmentsActions.updateAppointment({
                    id: appointment._id,
                    data: { ...base, ...(patientChanged ? { patientId: values.patientId } : {}) },
                }),
            );
        } else if (values.repeat !== 'none') {
            dispatch(
                appointmentsActions.createRecurring({
                    ...base,
                    patientId: values.patientId,
                    recurringPattern: { frequency: values.repeat, interval: 1, endDate: values.repeatUntil },
                }),
            );
        } else {
            dispatch(appointmentsActions.createAppointment({ ...base, patientId: values.patientId }));
        }
    };

    const today = toLocalDateString();

    return (
        <>
        <Dialog open={open} onClose={requestClose} maxWidth="sm" fullWidth>
            <Box component="form" onSubmit={handleSubmit((v) => submit(v))} noValidate>
                <DialogTitle>{isReschedule ? t('appointments.editAppointment') : t('appointments.newAppointment')}</DialogTitle>
                <DialogContent>
                    {notesOnly && (
                        <Alert severity="info" sx={{ mb: 2 }}>
                            {t('appointments.editLocked')}
                        </Alert>
                    )}
                    {error && (
                        <Alert
                            severity={OVERRIDABLE_BOOKING.includes(errorCode ?? '') ? 'warning' : 'error'}
                            sx={{ mb: 2 }}
                            action={
                                OVERRIDABLE_BOOKING.includes(errorCode ?? '') ? (
                                    <Button color="inherit" size="small" onClick={() => submit(getValues(), true)}>
                                        {t('appointments.bookAnyway')}
                                    </Button>
                                ) : undefined
                            }
                        >
                            {error}
                        </Alert>
                    )}

                    <Grid container spacing={2} sx={{ mt: 0 }}>
                        <Grid item xs={12}>
                            <Controller
                                name="patientId"
                                control={control}
                                rules={{ required: t('validation.required') }}
                                render={({ field }) => (
                                    <PatientPicker
                                        value={field.value || null}
                                        onChange={(id) => field.onChange(id || '')}
                                        onCreateNew={notesOnly ? undefined : (typed) => setQuickPatient(typed)}
                                        disabled={notesOnly}
                                        required
                                        error={!!errors.patientId}
                                        helperText={errors.patientId?.message}
                                    />
                                )}
                            />
                        </Grid>

                        <Grid item xs={12} sm={6}>
                            <Controller
                                name="dentistId"
                                control={control}
                                rules={{ required: t('validation.required') }}
                                render={({ field }) => (
                                    <TextField
                                        {...field}
                                        select
                                        fullWidth
                                        required
                                        disabled={notesOnly}
                                        label={t('appointments.dentist')}
                                        error={!!errors.dentistId}
                                        helperText={errors.dentistId?.message}
                                    >
                                        {dentists.map((d) => (
                                            <MenuItem key={d._id} value={staffRefId(d)}>
                                                {d.lastName} {d.firstName}
                                            </MenuItem>
                                        ))}
                                    </TextField>
                                )}
                            />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <Controller
                                name="treatmentRoomId"
                                control={control}
                                render={({ field }) => (
                                    <TextField {...field} select fullWidth disabled={notesOnly} label={t('appointments.room')}>
                                        <MenuItem value="">{t('common.none')}</MenuItem>
                                        {activeRooms.map((r) => (
                                            <MenuItem key={r._id} value={r._id}>
                                                {r.name}
                                            </MenuItem>
                                        ))}
                                    </TextField>
                                )}
                            />
                        </Grid>

                        <Grid item xs={12}>
                            <Controller
                                name="treatmentIds"
                                control={control}
                                render={({ field }) => (
                                    <Autocomplete
                                        multiple
                                        options={treatments}
                                        value={treatments.filter((tr) => field.value.includes(tr._id))}
                                        onChange={(_, value) => {
                                            setTreatmentsPicked(true);
                                            field.onChange(value.map((tr) => tr._id));
                                        }}
                                        getOptionLabel={(tr) => catalogName(tr)}
                                        isOptionEqualToValue={(a, b) => a._id === b._id}
                                        renderOption={(props, tr) => (
                                            <li {...props} key={tr._id}>
                                                <Box>
                                                    <Typography variant="body2">{catalogName(tr)}</Typography>
                                                    {!!tr.duration && (
                                                        <Typography variant="caption" color="text.secondary">
                                                            {t('appointments.minutes', { count: tr.duration })}
                                                        </Typography>
                                                    )}
                                                </Box>
                                            </li>
                                        )}
                                        renderInput={(params) => <TextField {...params} label={t('appointments.plannedTreatments')} />}
                                    />
                                )}
                            />
                        </Grid>

                        <Grid item xs={12} sm={5}>
                            <Controller
                                name="date"
                                control={control}
                                rules={{ required: t('validation.required') }}
                                render={({ field }) => (
                                    <TextField
                                        {...field}
                                        type="date"
                                        fullWidth
                                        required
                                        disabled={notesOnly}
                                        label={t('appointments.date')}
                                        InputLabelProps={{ shrink: true }}
                                        error={!!errors.date}
                                        helperText={errors.date?.message}
                                    />
                                )}
                            />
                        </Grid>
                        <Grid item xs={6} sm={3}>
                            <Controller
                                name="startTime"
                                control={control}
                                rules={{ required: t('validation.required') }}
                                render={({ field }) => (
                                    <TextField
                                        {...field}
                                        type="time"
                                        fullWidth
                                        required
                                        disabled={notesOnly}
                                        label={t('appointments.startTime')}
                                        InputLabelProps={{ shrink: true }}
                                        inputProps={{ step: 300 }}
                                    />
                                )}
                            />
                        </Grid>
                        <Grid item xs={6} sm={4}>
                            <Controller
                                name="duration"
                                control={control}
                                render={({ field }) => (
                                    <TextField
                                        {...field}
                                        select
                                        fullWidth
                                        disabled={notesOnly}
                                        label={t('appointments.duration')}
                                        onChange={(e) => {
                                            setDurationTouched(true);
                                            field.onChange(Number(e.target.value));
                                        }}
                                    >
                                        {(DURATIONS.includes(field.value) ? DURATIONS : [...DURATIONS, field.value].sort((a, b) => a - b)).map((d) => (
                                            <MenuItem key={d} value={d}>
                                                {t('appointments.minutes', { count: d })}
                                            </MenuItem>
                                        ))}
                                    </TextField>
                                )}
                            />
                        </Grid>

                        {slots && !notesOnly && (
                            <Grid item xs={12}>
                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                                    {slots.off
                                        ? t('appointments.dayOff')
                                        : slots.slots.length
                                          ? t('appointments.freeStarts', { count: duration })
                                          : t('appointments.noFreeTime')}
                                </Typography>
                                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, maxHeight: 132, overflowY: 'auto' }}>
                                    {slots.slots.map((slot) => {
                                        const time = formatTime(slot);
                                        return (
                                            <Chip
                                                key={slot}
                                                size="small"
                                                label={time}
                                                color={time === startTime ? 'primary' : 'default'}
                                                variant={time === startTime ? 'filled' : 'outlined'}
                                                onClick={() => setValue('startTime', format(new Date(slot), 'HH:mm'))}
                                            />
                                        );
                                    })}
                                </Box>
                            </Grid>
                        )}

                        {!isReschedule && (
                            <>
                                <Grid item xs={12} sm={6}>
                                    <Controller
                                        name="repeat"
                                        control={control}
                                        render={({ field }) => (
                                            <TextField {...field} select fullWidth label={t('appointments.repeat')}>
                                                {(['none', 'daily', 'weekly', 'monthly'] as Repeat[]).map((r) => (
                                                    <MenuItem key={r} value={r}>
                                                        {t(`appointments.repeatOptions.${r}`)}
                                                    </MenuItem>
                                                ))}
                                            </TextField>
                                        )}
                                    />
                                </Grid>
                                {repeat !== 'none' && (
                                    <Grid item xs={12} sm={6}>
                                        <Controller
                                            name="repeatUntil"
                                            control={control}
                                            rules={{
                                                validate: (value) =>
                                                    !!value && value >= getValues('date')
                                                        ? true
                                                        : t('appointments.repeatUntilAfterStart'),
                                            }}
                                            render={({ field }) => (
                                                <TextField
                                                    {...field}
                                                    type="date"
                                                    fullWidth
                                                    required
                                                    label={t('appointments.repeatUntil')}
                                                    InputLabelProps={{ shrink: true }}
                                                    inputProps={{ min: date || today }}
                                                    error={!!errors.repeatUntil}
                                                    helperText={errors.repeatUntil?.message || t('appointments.repeatLimit')}
                                                />
                                            )}
                                        />
                                    </Grid>
                                )}
                            </>
                        )}

                        <Grid item xs={12}>
                            <Controller
                                name="notes"
                                control={control}
                                render={({ field }) => (
                                    <TextField {...field} fullWidth multiline rows={2} label={t('appointments.notes')} />
                                )}
                            />
                        </Grid>
                    </Grid>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={onClose} color="inherit" disabled={saving}>
                        {t('common.cancel')}
                    </Button>
                    <Button type="submit" variant="contained" disabled={saving}>
                        {saving ? t('common.loading') : t('common.save')}
                    </Button>
                </DialogActions>
            </Box>
        </Dialog>
        <QuickPatientDialog
            open={quickPatient !== null}
            initialText={quickPatient ?? ''}
            onClose={() => setQuickPatient(null)}
            onDone={(patient) => {
                setValue('patientId', patient._id, { shouldDirty: true, shouldValidate: true });
                setQuickPatient(null);
            }}
        />
        <ConfirmDialog
            open={confirmDiscard}
            title={t('appointments.discardTitle')}
            message={t('appointments.discardMessage')}
            confirmLabel={t('appointments.discard')}
            cancelLabel={t('appointments.keepEditing')}
            variant="danger"
            onConfirm={() => {
                setConfirmDiscard(false);
                onClose();
            }}
            onCancel={() => setConfirmDiscard(false)}
        />
        </>
    );
};

export default AppointmentFormDialog;
