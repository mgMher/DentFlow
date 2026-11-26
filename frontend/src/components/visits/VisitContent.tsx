import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { toast } from 'react-toastify';
import {
    Alert,
    Box,
    Button,
    Chip,
    Dialog,
    DialogContent,
    DialogTitle,
    Divider,
    IconButton,
    Link,
    Paper,
    Stack,
    Tab,
    Tabs,
    Typography,
} from '@mui/material';
import {
    Add as AddIcon,
    Cancel as CancelIcon,
    CheckCircle as FinishIcon,
    Close as CloseIcon,
    DoNotDisturb as NoShowIcon,
    Edit as EditIcon,
    EventSeat as ArrivedIcon,
    PlayArrow as StartIcon,
    Restore as RebookIcon,
    ThumbUp as ConfirmIcon,
    Undo as UndoIcon,
    Warning as WarningIcon,
} from '@mui/icons-material';
import api from '../../api/axios';
import { RootState } from '../../store';
import { usePermission } from '../../hooks';
import { ConfirmDialog, EmptyState, LoadingSpinner, StatusChip } from '../ui';
import AppointmentFormDialog from '../appointments/AppointmentFormDialog';
import CancelAppointmentDialog from '../appointments/CancelAppointmentDialog';
import AppointmentReminders from '../reminders/AppointmentReminders';
import TreatmentEntryForm, { VisitContext } from '../dental/TreatmentEntryForm';
import { DentalChartView } from '../../pages/patients/PatientChartTab';
import VisitNoteForm from './VisitNoteForm';
import FinishVisitDialog from './FinishVisitDialog';
import { printVisitRecord } from './printVisitRecord';
import { AppointmentStatus, NoteText, Patient, Treatment, VisitSummary } from '../../types';
import {
    CANCELLABLE,
    EDITABLE,
    NEEDS_DAY,
    NEEDS_STARTED,
    NOTES_ONLY,
    STATUS_TRANSITIONS,
    appointmentLabel,
    cancelReasonLabel,
    catalogName,
    statusKey,
} from '../../utils/appointments';
import { apiErrorMessage } from '../../utils/apiError';
import { entryAmount } from '../../utils/billing';
import { chartTypeForAge } from '../../utils/dental';
import { ageOn } from '../../utils/family';
import { formatCurrency, formatDate, formatDateTime, formatTime } from '../../utils/formatters';
import { patientName, roomName, staffName } from '../../utils/references';
import { formatArmenianPhone } from '../../utils/validators';
import { toLocalDateString } from '../../utils/dates';

const STATUS_ICONS: Partial<Record<AppointmentStatus, React.ReactNode>> = {
    scheduled: <RebookIcon />,
    confirmed: <ConfirmIcon />,
    arrived: <ArrivedIcon />,
    in_progress: <StartIcon />,
    completed: <FinishIcon />,
    no_show: <NoShowIcon />,
};
const ACTION_KEYS: Partial<Record<AppointmentStatus, string>> = {
    scheduled: 'appointments.actions.rebook',
    confirmed: 'appointments.actions.confirm',
    arrived: 'appointments.actions.arrived',
    in_progress: 'appointments.actions.start',
    completed: 'visit.finish',
    no_show: 'appointments.actions.noShow',
};
const actionKey = (from: AppointmentStatus, to: AppointmentStatus) => {
    if (from === 'arrived' && to === 'confirmed') return 'appointments.actions.undoArrival';
    if (from === 'confirmed' && to === 'scheduled') return 'appointments.actions.unconfirm';
    return ACTION_KEYS[to] || statusKey(to);
};
/** Work can be recorded for a visit that is (or will be) held. */
const HELD: AppointmentStatus[] = ['scheduled', 'confirmed', 'arrived', 'in_progress', 'completed'];

type VisitTab = 'visit' | 'chart' | 'note';

interface VisitContentProps {
    appointmentId: string;
    mode: 'panel' | 'page';
    /** Panel: close it (asked first when the note has unsaved text). */
    onClose?: () => void;
    /** Something changed (status, edit, work): the calendar behind reloads. */
    onChanged?: () => void;
    /** Panel: the note has unsaved text. */
    onDirtyChange?: (dirty: boolean) => void;
}

/**
 * F15: everything about one visit in one place — the patient's alerts and
 * balance, status actions, the chart (work recorded there belongs to the
 * visit), today's work with what could be done today, the clinical note, and
 * "Finish visit" with its bill. The same content is the side panel over the
 * calendar and the appointment page.
 */
const VisitContent: React.FC<VisitContentProps> = ({ appointmentId, mode, onClose, onChanged, onDirtyChange }) => {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const can = usePermission();
    const clinic = useSelector((state: RootState) => state.clinic.clinic);
    const canManage = can('manageAppointments');
    const canChart = can('editDentalChart');
    const seesMoney = can('viewBilling');

    const [visit, setVisit] = useState<VisitSummary | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [tab, setTab] = useState<VisitTab>('visit');
    const [busy, setBusy] = useState(false);
    const [confirmNoShow, setConfirmNoShow] = useState(false);
    const [editOpen, setEditOpen] = useState(false);
    const [cancelOpen, setCancelOpen] = useState(false);
    const [finishOpen, setFinishOpen] = useState(false);
    const [bookNext, setBookNext] = useState(false);
    const [addWork, setAddWork] = useState<{ treatmentId?: string } | null>(null);

    const load = useCallback(() => {
        api.get(`/visits/${appointmentId}`)
            .then((res) => {
                setVisit(res.data?.data ?? res.data);
                setLoadError(null);
            })
            .catch((err) => setLoadError(apiErrorMessage(err)));
    }, [appointmentId]);

    useEffect(() => {
        setVisit(null);
        setTab('visit');
        load();
    }, [load]);

    const changed = useCallback(() => {
        load();
        onChanged?.();
    }, [load, onChanged]);

    if (!visit) {
        return loadError ? <EmptyState title={t('appointments.notFound')} description={loadError} /> : <LoadingSpinner />;
    }

    const { appointment, patient, account, work, suggestions, note, invoices } = visit;
    const status = appointment.status;
    const startMs = new Date(appointment.startTime).getTime();
    const dayHasCome = toLocalDateString(new Date(appointment.startTime)) <= toLocalDateString();
    const nextStatuses = STATUS_TRANSITIONS[status].filter(
        (s) =>
            (!NEEDS_DAY.includes(s) || dayHasCome) &&
            (!NEEDS_STARTED.includes(s) || startMs <= Date.now()) &&
            (s !== 'scheduled' || startMs > Date.now()) &&
            !(status === 'arrived' && s === 'scheduled') &&
            (s === 'completed' ? can('finishVisits') : canManage),
    );
    const canEdit = canManage && (EDITABLE.includes(status) || NOTES_ONLY.includes(status));
    const held = HELD.includes(status);
    const dentistId = typeof appointment.dentistId === 'object' ? (appointment.dentistId as { _id: string })._id : appointment.dentistId;
    const age = patient.dateOfBirth ? ageOn(patient.dateOfBirth) : null;
    const allergies = patient.medicalHistory?.allergies ?? [];
    const conditions = patient.medicalHistory?.conditions ?? [];
    const medications = patient.medicalHistory?.medications ?? [];
    const visitCtx: VisitContext = {
        appointmentId: appointment._id,
        dentistId,
        date: toLocalDateString(new Date(appointment.startTime)),
        onSaved: changed,
    };

    const setStatus = async (s: AppointmentStatus) => {
        if (s === 'completed') {
            setFinishOpen(true);
            return;
        }
        if (s === 'no_show' && !confirmNoShow) {
            setConfirmNoShow(true);
            return;
        }
        setConfirmNoShow(false);
        setBusy(true);
        try {
            await api.patch(`/appointments/${appointment._id}/status`, { status: s });
            changed();
        } catch (err) {
            toast.error(apiErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const markPlanItemDone = async (entryId: string) => {
        setBusy(true);
        try {
            await api.patch(`/dental-records/${patient._id}/treatment-entry/${entryId}/complete`, {
                appointmentId: appointment._id,
                dentistId,
                date: visitCtx.date,
            });
            changed();
        } catch (err) {
            toast.error(apiErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const print = (text: NoteText) => {
        if (!printVisitRecord(t, clinic ?? { name: '', address: {}, phone: '', email: '' }, visit, text)) toast.error(t('visit.popupBlocked'));
    };

    const visitTimes = (
        [
            ['arrivedAt', 'appointments.arrivedAt'],
            ['startedAt', 'appointments.startedAt'],
            ['completedAt', 'appointments.completedAt'],
        ] as const
    ).filter(([key]) => appointment[key]);
    const currency = account?.currency ?? 'AMD';

    const header = (
        <Box>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Link
                        component="button"
                        variant="h6"
                        fontWeight={700}
                        underline="hover"
                        onClick={() => navigate(`/patients/${patient._id}`)}
                        sx={{ textAlign: 'left' }}
                    >
                        {patientName(patient as Patient)}
                    </Link>
                    <Typography variant="body2" color="text.secondary">
                        {[age !== null && t('visit.age', { count: age }), patient.phone && formatArmenianPhone(patient.phone)]
                            .filter(Boolean)
                            .join(' · ')}
                    </Typography>
                </Box>
                <StatusChip status={status} label={t(statusKey(status))} />
                {mode === 'panel' && onClose && (
                    <IconButton size="small" onClick={onClose} aria-label={t('common.close')}>
                        <CloseIcon />
                    </IconButton>
                )}
            </Box>
            <Typography variant="body2" sx={{ mt: 0.5 }}>
                {formatDate(appointment.startTime, 'dd.MM.yyyy', i18n.language)} · {formatTime(appointment.startTime)}–
                {formatTime(appointment.endTime)} · {staffName(appointment.dentistId)}
                {appointment.treatmentRoomId ? ` · ${roomName(appointment.treatmentRoomId)}` : ''}
            </Typography>
            {(allergies.length > 0 || conditions.length > 0 || medications.length > 0 || (account && account.balance !== 0)) && (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 1 }}>
                    {allergies.map((a) => (
                        <Chip key={`a-${a}`} size="small" color="error" icon={<WarningIcon />} label={t('visit.allergy', { name: a })} />
                    ))}
                    {conditions.map((c) => (
                        <Chip key={`c-${c}`} size="small" color="warning" variant="outlined" label={c} />
                    ))}
                    {medications.map((m) => (
                        <Chip key={`m-${m}`} size="small" variant="outlined" label={m} />
                    ))}
                    {account && account.balance > 0 && (
                        <Chip size="small" color="error" variant="outlined" label={t('visit.owes', { amount: formatCurrency(account.balance, currency) })} />
                    )}
                    {account && account.balance < 0 && (
                        <Chip size="small" color="success" variant="outlined" label={t('visit.prepaid', { amount: formatCurrency(-account.balance, currency) })} />
                    )}
                </Box>
            )}
            {(nextStatuses.length > 0 || canEdit || (canManage && CANCELLABLE.includes(status))) && (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 2 }}>
                    {nextStatuses.map((s) => (
                        <Button
                            key={s}
                            size="small"
                            variant={s === 'in_progress' || (s === 'completed' && (status === 'in_progress' || status === 'arrived')) ? 'contained' : 'outlined'}
                            startIcon={status === 'arrived' && s === 'confirmed' ? <UndoIcon /> : STATUS_ICONS[s]}
                            disabled={busy}
                            onClick={() => setStatus(s)}
                        >
                            {t(actionKey(status, s))}
                        </Button>
                    ))}
                    {status === 'completed' && can('finishVisits') && work.some((w) => !w.invoiceId) && (
                        <Button size="small" variant="contained" startIcon={<FinishIcon />} onClick={() => setFinishOpen(true)}>
                            {t('visit.billWork')}
                        </Button>
                    )}
                    {canEdit && (
                        <Button size="small" variant="outlined" startIcon={<EditIcon />} onClick={() => setEditOpen(true)}>
                            {t('appointments.edit')}
                        </Button>
                    )}
                    {canManage && CANCELLABLE.includes(status) && (
                        <Button size="small" variant="outlined" color="error" startIcon={<CancelIcon />} onClick={() => setCancelOpen(true)}>
                            {t('appointments.cancelAppointment')}
                        </Button>
                    )}
                </Box>
            )}
        </Box>
    );

    const workList = (
        <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                <Typography variant="subtitle1" fontWeight={700} sx={{ flex: 1 }}>
                    {t('visit.workToday')}
                    {seesMoney && visit.billing !== 'none' && (
                        // F16: how far this visit's work is billed.
                        <Chip
                            size="small"
                            variant="outlined"
                            sx={{ ml: 1, verticalAlign: 'middle' }}
                            color={visit.billing === 'billed' ? 'success' : visit.billing === 'partly' ? 'warning' : 'error'}
                            label={t(`billing.visitState.${visit.billing}`)}
                        />
                    )}
                </Typography>
                {canChart && held && (
                    <Button size="small" startIcon={<AddIcon />} onClick={() => setAddWork({})}>
                        {t('visit.addWork')}
                    </Button>
                )}
            </Box>
            {work.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                    {t('visit.noWorkYet')}
                </Typography>
            ) : (
                <Stack divider={<Divider flexItem />} spacing={1}>
                    {work.map((w) => (
                        <Box key={w._id} sx={{ display: 'flex', gap: 1, alignItems: 'baseline' }}>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Typography variant="body2" fontWeight={600}>
                                    {w.treatmentName}
                                    {w.teeth?.length ? ` — ${w.teeth.join(', ')}` : ''}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                    {[staffName(w.dentistId), w.invoiceId ? t('visit.alreadyBilled') : null].filter(Boolean).join(' · ')}
                                </Typography>
                            </Box>
                            {seesMoney && w.cost != null && (
                                <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>
                                    {(w.quantity ?? 1) > 1 && `${w.quantity} × `}
                                    {formatCurrency(entryAmount(w), w.currency ?? currency)}
                                </Typography>
                            )}
                        </Box>
                    ))}
                </Stack>
            )}

            {canChart && held && (suggestions.booked.length > 0 || suggestions.planItems.length > 0) && (
                <Box sx={{ mt: 2.5 }}>
                    <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                        {t('visit.couldDoToday')}
                    </Typography>
                    <Stack spacing={1}>
                        {suggestions.booked.map((tr: Treatment) => (
                            <Paper key={`b-${tr._id}`} variant="outlined" sx={{ p: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Box sx={{ flex: 1, minWidth: 0 }}>
                                    <Typography variant="body2">{catalogName(tr)}</Typography>
                                    <Typography variant="caption" color="text.secondary">
                                        {t('visit.bookedForVisit')}
                                    </Typography>
                                </Box>
                                <Button size="small" variant="outlined" onClick={() => setAddWork({ treatmentId: tr._id })}>
                                    {t('visit.record')}
                                </Button>
                            </Paper>
                        ))}
                        {suggestions.planItems.map((item) => (
                            <Paper key={`p-${item._id}`} variant="outlined" sx={{ p: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Box sx={{ flex: 1, minWidth: 0 }}>
                                    <Typography variant="body2">
                                        {item.treatmentName}
                                        {item.teeth?.length ? ` — ${item.teeth.join(', ')}` : ''}
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary">
                                        {[
                                            item.planName ? `${t('visit.fromPlan')}: ${item.planName}` : t('visit.plannedOnChart'),
                                            item.stage && `${t('plans.stage')} ${item.stage}`,
                                            seesMoney && item.cost != null && formatCurrency(entryAmount(item), item.currency ?? currency),
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </Typography>
                                </Box>
                                <Button size="small" variant="outlined" disabled={busy} onClick={() => markPlanItemDone(item._id)}>
                                    {t('visit.markDone')}
                                </Button>
                            </Paper>
                        ))}
                    </Stack>
                </Box>
            )}
        </Box>
    );

    const details = (
        <Stack spacing={1} sx={{ mt: 3 }}>
            {(appointment.treatmentIds?.length || appointment.treatmentType) && (
                <Box>
                    <Typography variant="caption" color="text.secondary">
                        {t('appointments.plannedTreatments')}
                    </Typography>
                    <Typography variant="body2">{appointmentLabel(appointment)}</Typography>
                </Box>
            )}
            {appointment.notes && (
                <Box>
                    <Typography variant="caption" color="text.secondary">
                        {t('appointments.notes')}
                    </Typography>
                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                        {appointment.notes}
                    </Typography>
                </Box>
            )}
            {visitTimes.length > 0 && (
                <Box>
                    <Typography variant="caption" color="text.secondary">
                        {t('appointments.visitTimes')}
                    </Typography>
                    <Typography variant="body2">
                        {visitTimes.map(([key, label]) => `${t(label)} ${formatTime(appointment[key]!)}`).join(' · ')}
                    </Typography>
                </Box>
            )}
            {status === 'cancelled' && (
                <Box>
                    <Typography variant="caption" color="text.secondary">
                        {t('appointments.cancelReason')}
                    </Typography>
                    <Typography variant="body2">
                        {cancelReasonLabel(appointment.cancelReason) || '-'}
                        {appointment.cancelNote ? ` — ${appointment.cancelNote}` : ''}
                        {appointment.cancelledAt ? ` (${formatDateTime(appointment.cancelledAt)})` : ''}
                    </Typography>
                </Box>
            )}
            {seesMoney && invoices.length > 0 && (
                <Box>
                    <Typography variant="caption" color="text.secondary">
                        {t('visit.invoices')}
                    </Typography>
                    {invoices.map((inv) => (
                        <Box key={inv._id} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Link component="button" variant="body2" onClick={() => navigate(`/billing/${inv._id}`)}>
                                {inv.invoiceNumber}
                            </Link>
                            <StatusChip status={inv.status} translationPrefix="billing" />
                            <Typography variant="caption" color="text.secondary">
                                {formatCurrency(inv.paid, inv.currency)} / {formatCurrency(inv.total, inv.currency)}
                            </Typography>
                        </Box>
                    ))}
                </Box>
            )}
            <AppointmentReminders appointmentId={appointment._id} />
        </Stack>
    );

    return (
        <Box>
            {mode === 'page' ? <Paper sx={{ p: 2.5, mb: 2 }}>{header}</Paper> : <Box sx={{ mb: 1 }}>{header}</Box>}

            <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: 1, borderColor: 'divider', mb: 2 }} variant="scrollable">
                <Tab value="visit" label={t('visit.tabs.visit')} />
                <Tab value="chart" label={t('visit.tabs.chart')} />
                <Tab
                    value="note"
                    label={
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            {t('visit.tabs.note')}
                            {note && NOTE_FILLED(note) && <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'primary.main' }} />}
                        </Box>
                    }
                />
            </Tabs>

            {tab === 'visit' && (
                <Box>
                    {status === 'cancelled' || status === 'no_show' ? (
                        <Alert severity="info" sx={{ mb: 2 }}>
                            {t('visit.notHeld')}
                        </Alert>
                    ) : (
                        workList
                    )}
                    {details}
                </Box>
            )}
            {tab === 'chart' && (
                <DentalChartView
                    patientId={patient._id}
                    suggestedChartType={chartTypeForAge(age)}
                    visit={held ? visitCtx : undefined}
                />
            )}
            {tab === 'note' &&
                (status === 'cancelled' || status === 'no_show' ? (
                    <Alert severity="info">{t('visit.notHeld')}</Alert>
                ) : (
                    <VisitNoteForm
                        appointmentId={appointment._id}
                        note={note}
                        onSaved={(saved) => setVisit((prev) => prev && { ...prev, note: saved })}
                        onPrint={print}
                        onDirtyChange={onDirtyChange}
                    />
                ))}

            <ConfirmDialog
                open={confirmNoShow}
                title={t('appointments.changeStatus')}
                message={t('appointments.confirmStatusChange', { status: t(statusKey('no_show')) })}
                variant="danger"
                onConfirm={() => setStatus('no_show')}
                onCancel={() => setConfirmNoShow(false)}
            />
            <AppointmentFormDialog
                open={editOpen}
                appointment={appointment}
                onClose={() => {
                    setEditOpen(false);
                    changed();
                }}
            />
            <AppointmentFormDialog
                open={bookNext}
                defaultPatientId={patient._id}
                defaultDentistId={dentistId}
                onClose={() => {
                    setBookNext(false);
                    onChanged?.();
                }}
            />
            <CancelAppointmentDialog
                appointment={cancelOpen ? appointment : null}
                onClose={() => {
                    setCancelOpen(false);
                    changed();
                }}
            />
            <FinishVisitDialog
                open={finishOpen}
                visit={visit}
                onClose={() => setFinishOpen(false)}
                onFinished={changed}
                onBookNext={() => {
                    setFinishOpen(false);
                    setBookNext(true);
                }}
            />
            <Dialog open={!!addWork} onClose={() => setAddWork(null)} maxWidth="sm" fullWidth>
                <DialogTitle sx={{ display: 'flex', alignItems: 'center' }}>
                    <Box sx={{ flex: 1 }}>{t('visit.addWork')}</Box>
                    <IconButton size="small" onClick={() => setAddWork(null)}>
                        <CloseIcon />
                    </IconButton>
                </DialogTitle>
                <DialogContent>
                    <Box sx={{ pt: 1 }}>
                        {addWork && (
                            <TreatmentEntryForm
                                patientId={patient._id}
                                visit={{ ...visitCtx, onSaved: () => {
                                    setAddWork(null);
                                    changed();
                                } }}
                                initialTreatmentId={addWork.treatmentId}
                            />
                        )}
                    </Box>
                </DialogContent>
            </Dialog>
        </Box>
    );
};

const NOTE_FILLED = (note: NoteText) => Object.values(note).some((v) => typeof v === 'string' && v.trim());

export default VisitContent;
