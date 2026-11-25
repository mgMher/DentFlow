import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Autocomplete,
    Box,
    Button,
    Divider,
    Grid,
    IconButton,
    MenuItem,
    Paper,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TextField,
    Typography,
} from '@mui/material';
import {
    ArrowBack as BackIcon,
    Add as AddIcon,
    Delete as DeleteIcon,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import api from '../../api/axios';
import { RootState } from '../../store';
import { billingActions, InvoiceItemInput } from '../../store/billing';
import { appointmentsActions } from '../../store/appointments';
import { treatmentsActions } from '../../store/treatments';
import { LoadingSpinner, PageHeader, PatientPicker } from '../../components/ui';
import { useHttpState } from '../../hooks';
import { formatCurrency, formatDate, formatTime } from '../../utils/formatters';
import { localizedTreatmentName } from '../../utils/appointments';
import { staffName } from '../../utils/references';
import UnbilledWorkPicker, { entryPrice } from '../../components/billing/UnbilledWorkPicker';
import { teethLabel } from '../../utils/dental';
import { fitsCurrency, lineTotal, minorDigits } from '../../utils/billing';
import { stickyActionsSx } from '../../utils/tableSx';
import { Currency, Treatment, TreatmentEntry } from '../../types';

interface Line {
    key: number;
    treatmentId?: string;
    treatmentEntryId?: string;
    /** F16: the visit of the line's work (a chart line's own; chosen for a typed line). */
    appointmentId?: string;
    /** F16: "visit 22.11 · Dr X" under a chart line. */
    origin?: string;
    description: string;
    quantity: string;
    unitPrice: string;
    discount: string;
}

let nextKey = 1;
const emptyLine = (): Line => ({ key: nextKey++, description: '', quantity: '1', unitPrice: '', discount: '0' });

const num = (value: string) => (value.trim() === '' ? NaN : Number(value));

/**
 * New invoice, or edit a draft (`/billing/:id/edit`). The currency is the
 * clinic's (D3). Lines come from the catalogue, from done treatments on the
 * chart (each billed once), or are typed by hand.
 */
const InvoiceEditorPage: React.FC = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const { id } = useParams<{ id: string }>();
    const [searchParams] = useSearchParams();
    const editing = !!id;

    const clinicCurrency = (useSelector((state: RootState) => state.clinic.clinic?.currency) as Currency) || 'AMD';
    const appointments = useSelector((state: RootState) => state.appointments.byPatient);
    const { active: catalogue, activeLoaded } = useSelector((state: RootState) => state.treatments);
    const stored = useSelector((state: RootState) => state.billing.current);
    const createdId = useSelector((state: RootState) => state.billing.createdId);
    const create = useHttpState('CREATE_INVOICE');
    const update = useHttpState('UPDATE_INVOICE');
    const save = editing ? update : create;

    const draft = editing && stored?._id === id ? stored : null;
    const currency: Currency = draft?.currency ?? clinicCurrency;
    const digits = minorDigits(currency);

    const [patientId, setPatientId] = useState<string | null>(searchParams.get('patientId'));
    // F16: opened from a visit ("Bill the work"): its work starts ticked.
    const fromVisit = searchParams.get('appointmentId');
    const [dueDate, setDueDate] = useState('');
    const [notes, setNotes] = useState('');
    const [lines, setLines] = useState<Line[]>([emptyLine()]);
    const [touched, setTouched] = useState(false);
    const [unbilled, setUnbilled] = useState<TreatmentEntry[] | null>(null);
    const filled = useRef(false);

    useEffect(() => {
        create.clearError();
        update.clearError();
        if (!activeLoaded) dispatch(treatmentsActions.getActiveTreatments());
        if (editing) dispatch(billingActions.getInvoice(id));
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Editing: fill the form once from the loaded draft.
    useEffect(() => {
        if (!draft || filled.current) return;
        filled.current = true;
        setPatientId(typeof draft.patientId === 'string' ? draft.patientId : draft.patientId._id);
        setDueDate(draft.dueDate ? draft.dueDate.slice(0, 10) : '');
        setNotes(draft.notes || '');
        setLines(
            draft.items.map((item) => ({
                key: nextKey++,
                treatmentId: typeof item.treatmentId === 'string' ? item.treatmentId : item.treatmentId?._id,
                treatmentEntryId: item.treatmentEntryId,
                appointmentId: item.appointmentId ? String(item.appointmentId) : undefined,
                origin: item.treatmentEntryId ? t('billing.fromChart') : undefined,
                description: item.description,
                quantity: String(item.quantity),
                unitPrice: String(item.unitPrice),
                discount: String(item.discount),
            })),
        );
    }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps

    // The chosen patient's appointments and not-yet-billed treatments.
    useEffect(() => {
        if (!patientId) {
            setUnbilled(null);
            return;
        }
        dispatch(appointmentsActions.getPatientAppointments({ patientId, limit: 100 }));
        let cancelled = false;
        api.get(`/billing/patients/${patientId}/unbilled-treatments`)
            .then((res) => !cancelled && setUnbilled(res.data?.data ?? res.data ?? []))
            .catch(() => !cancelled && setUnbilled([]));
        return () => {
            cancelled = true;
        };
    }, [dispatch, patientId]);

    // Created: open it.
    useEffect(() => {
        if (!createdId) return;
        dispatch(billingActions.clearCreated());
        create.clearSuccess();
        navigate(`/billing/${createdId}`, { replace: true });
    }, [createdId]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!update.success) return;
        update.clearSuccess();
        navigate(`/billing/${id}`, { replace: true });
    }, [update.success]); // eslint-disable-line react-hooks/exhaustive-deps

    // Visits a typed line can belong to: the patient's held visits up to today.
    const visitOptions = useMemo(
        () =>
            (patientId && appointments.patientId === patientId ? appointments.list : [])
                .filter((appt) => !['cancelled', 'no_show'].includes(appt.status) && new Date(appt.startTime) <= new Date())
                .map((appt) => ({
                    label: `${formatDate(appt.startTime)} ${formatTime(appt.startTime)} · ${staffName(appt.dentistId)}`,
                    value: appt._id,
                })),
        [appointments, patientId],
    );

    const setLine = (key: number, patch: Partial<Line>) =>
        setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));

    const pickCatalogue = (key: number, treatment: Treatment) =>
        setLine(key, {
            treatmentId: treatment._id,
            description: localizedTreatmentName(treatment),
            // Only a price in the invoice currency can be used as is.
            unitPrice: treatment.price?.currency === currency ? String(treatment.price.amount) : '',
        });

    const billedHere = lines.map((l) => l.treatmentEntryId).filter(Boolean) as string[];
    const available = (unbilled ?? []).filter((e) => !billedHere.includes(e._id));

    const addFromTreatments = (chosen: TreatmentEntry[]) => {
        const newLines: Line[] = chosen.map((e) => {
            const fromCatalogue = typeof e.treatmentId === 'object' ? e.treatmentId : undefined;
            // A treatment-plan item carries the discount agreed on the estimate.
            const { price, discount, quantity } = entryPrice(e, currency);
            const teeth = teethLabel(e.teeth);
            const visit = e.appointmentId && typeof e.appointmentId === 'object' ? e.appointmentId : null;
            return {
                key: nextKey++,
                treatmentEntryId: e._id,
                treatmentId: fromCatalogue?._id,
                appointmentId: visit?._id,
                origin: visit
                    ? t('billing.visitOf', { date: formatDate(visit.startTime), dentist: staffName(e.dentistId) })
                    : t('billing.fromChart'),
                description: teeth ? `${e.treatmentName} — ${teeth}` : e.treatmentName,
                quantity: String(quantity),
                unitPrice: price != null ? String(price) : '',
                discount: String(discount),
            };
        });
        setLines((prev) => [...prev.filter((l) => l.description.trim() || l.unitPrice.trim()), ...newLines]);
    };

    // Same rounding as the server (whole minor units per line).
    const totals = useMemo(() => {
        let subtotal = 0;
        let discount = 0;
        lines.forEach((l) => {
            const t2 = lineTotal(num(l.quantity), num(l.unitPrice), num(l.discount) || 0, digits);
            subtotal += t2.gross;
            discount += t2.discount;
        });
        return { subtotal, discount, total: subtotal - discount };
    }, [lines, digits]);

    const lineError = (l: Line) => {
        const qty = num(l.quantity);
        const price = num(l.unitPrice);
        const disc = num(l.discount);
        return {
            description: !l.description.trim(),
            quantity: !Number.isInteger(qty) || qty < 1,
            unitPrice: !fitsCurrency(price, digits) || price < 0,
            discount: !Number.isFinite(disc) || disc < 0 || disc > 100,
        };
    };
    const valid = !!patientId && lines.length > 0 && lines.every((l) => !Object.values(lineError(l)).some(Boolean));

    const submit = (issue: boolean) => {
        setTouched(true);
        if (!valid || !patientId) return;
        const items: InvoiceItemInput[] = lines.map((l) => ({
            treatmentId: l.treatmentId,
            treatmentEntryId: l.treatmentEntryId,
            // A chart line's visit is its entry's (the server knows it); a typed line's is chosen.
            appointmentId: l.treatmentEntryId ? undefined : l.appointmentId,
            description: l.description.trim(),
            quantity: num(l.quantity),
            unitPrice: num(l.unitPrice),
            discount: num(l.discount) || 0,
        }));
        if (editing && id) {
            dispatch(
                billingActions.updateInvoice({ id, data: { items, dueDate: dueDate || '', notes: notes.trim() } }),
            );
        } else {
            dispatch(
                billingActions.createInvoice({
                    patientId,
                    items,
                    dueDate: dueDate || undefined,
                    notes: notes.trim() || undefined,
                    issue,
                }),
            );
        }
    };

    if (editing && !draft) return <LoadingSpinner fullPage />;
    if (draft && draft.status !== 'draft') {
        return <Alert severity="info">{t('billing.onlyDraftsEditable')}</Alert>;
    }

    const step = digits ? 10 ** -digits : 1;

    return (
        <Box>
            <PageHeader title={editing ? `${t('billing.editInvoice')} ${draft?.invoiceNumber ?? ''}` : t('billing.createInvoice')}>
                <Button variant="text" startIcon={<BackIcon />} onClick={() => navigate(editing ? `/billing/${id}` : '/billing')}>
                    {t('common.back')}
                </Button>
            </PageHeader>

            {save.error && (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {save.error}
                </Alert>
            )}

            <Paper sx={{ p: 3, mb: 3 }}>
                <Grid container spacing={3}>
                    <Grid item xs={12} md={6}>
                        <PatientPicker
                            value={patientId}
                            onChange={(value) => {
                                setPatientId(value);
                                // Lines billing the previous patient's treatments no longer apply.
                                setLines((prev) => prev.filter((l) => !l.treatmentEntryId));
                            }}
                            label={t('billing.patient')}
                            required
                            disabled={editing}
                            error={touched && !patientId}
                        />
                    </Grid>
                    <Grid item xs={6} md={3}>
                        <TextField
                            label={t('billing.currency')}
                            fullWidth
                            value={currency}
                            InputProps={{ readOnly: true }}
                            helperText={t('billing.currencyFromClinic')}
                        />
                    </Grid>
                    <Grid item xs={6} md={3}>
                        <TextField
                            label={t('billing.dueDate')}
                            type="date"
                            fullWidth
                            value={dueDate}
                            onChange={(e) => setDueDate(e.target.value)}
                            InputLabelProps={{ shrink: true }}
                        />
                    </Grid>
                </Grid>
            </Paper>

            {unbilled && (
                <UnbilledWorkPicker
                    key={patientId ?? ''}
                    entries={available}
                    currency={currency}
                    onAdd={addFromTreatments}
                    initialVisitId={fromVisit}
                />
            )}

            <Paper sx={{ mb: 3 }}>
                <Box sx={{ p: 2, display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography variant="h6">{t('billing.lines')}</Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                        <Button startIcon={<AddIcon />} onClick={() => setLines((prev) => [...prev, emptyLine()])}>
                            {t('billing.addLine')}
                        </Button>
                    </Box>
                </Box>
                <TableContainer sx={{ overflowX: 'auto' }}>
                    <Table size="small" sx={{ minWidth: 760 }}>
                        <TableHead>
                            <TableRow>
                                <TableCell sx={{ minWidth: 260 }}>{t('treatments.description')}</TableCell>
                                <TableCell align="center" sx={{ width: 90 }}>{t('billing.quantity')}</TableCell>
                                <TableCell align="right" sx={{ width: 140 }}>{t('billing.unitPrice')}</TableCell>
                                <TableCell align="right" sx={{ width: 100 }}>{t('billing.discountPercent')}</TableCell>
                                <TableCell align="right" sx={{ width: 130 }}>{t('billing.lineTotal')}</TableCell>
                                <TableCell sx={stickyActionsSx} />
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {lines.map((line) => {
                                const err = touched ? lineError(line) : null;
                                const total = lineTotal(num(line.quantity), num(line.unitPrice), num(line.discount) || 0, digits);
                                return (
                                    <TableRow key={line.key}>
                                        <TableCell>
                                            <Autocomplete
                                                freeSolo
                                                options={catalogue}
                                                inputValue={line.description}
                                                onInputChange={(_e, value, reason) => {
                                                    if (reason === 'input') setLine(line.key, { description: value, treatmentId: undefined });
                                                }}
                                                onChange={(_e, value) => {
                                                    if (value && typeof value === 'object') pickCatalogue(line.key, value);
                                                }}
                                                getOptionLabel={(tr) => (typeof tr === 'string' ? tr : localizedTreatmentName(tr))}
                                                renderOption={(props, tr) => (
                                                    <li {...props} key={tr._id}>
                                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 2 }}>
                                                            <span>{localizedTreatmentName(tr)}</span>
                                                            <Typography variant="caption" color="text.secondary">
                                                                {formatCurrency(tr.price.amount, tr.price.currency)}
                                                            </Typography>
                                                        </Box>
                                                    </li>
                                                )}
                                                renderInput={(params) => (
                                                    <TextField
                                                        {...params}
                                                        size="small"
                                                        placeholder={t('billing.lineDescription')}
                                                        error={err?.description}
                                                        helperText={line.treatmentEntryId ? line.origin ?? t('billing.fromChart') : undefined}
                                                        inputProps={{ ...params.inputProps, maxLength: 300 }}
                                                    />
                                                )}
                                            />
                                            {!line.treatmentEntryId && visitOptions.length > 0 && (
                                                // F16: a typed line can say which visit it is for (its dentist gets the commission).
                                                <TextField
                                                    select
                                                    size="small"
                                                    variant="standard"
                                                    fullWidth
                                                    sx={{ mt: 0.5 }}
                                                    label={t('billing.lineVisit')}
                                                    value={line.appointmentId ?? ''}
                                                    onChange={(e) => setLine(line.key, { appointmentId: e.target.value || undefined })}
                                                >
                                                    <MenuItem value="">{t('billing.noVisit')}</MenuItem>
                                                    {visitOptions.map((o) => (
                                                        <MenuItem key={o.value} value={o.value}>
                                                            {o.label}
                                                        </MenuItem>
                                                    ))}
                                                </TextField>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <TextField
                                                size="small"
                                                type="number"
                                                value={line.quantity}
                                                onChange={(e) => setLine(line.key, { quantity: e.target.value })}
                                                error={err?.quantity}
                                                inputProps={{ min: 1, step: 1, 'aria-label': t('billing.quantity') }}
                                            />
                                        </TableCell>
                                        <TableCell>
                                            <TextField
                                                size="small"
                                                type="number"
                                                value={line.unitPrice}
                                                onChange={(e) => setLine(line.key, { unitPrice: e.target.value })}
                                                error={err?.unitPrice}
                                                inputProps={{ min: 0, step, 'aria-label': t('billing.unitPrice') }}
                                            />
                                        </TableCell>
                                        <TableCell>
                                            <TextField
                                                size="small"
                                                type="number"
                                                value={line.discount}
                                                onChange={(e) => setLine(line.key, { discount: e.target.value })}
                                                error={err?.discount}
                                                inputProps={{ min: 0, max: 100, step: 1, 'aria-label': t('billing.discountPercent') }}
                                            />
                                        </TableCell>
                                        <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                                            {formatCurrency(total.total, currency)}
                                        </TableCell>
                                        <TableCell sx={stickyActionsSx}>
                                            <IconButton
                                                size="small"
                                                color="error"
                                                aria-label={t('common.delete')}
                                                onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                                                disabled={lines.length <= 1}
                                            >
                                                <DeleteIcon fontSize="small" />
                                            </IconButton>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </TableContainer>

                <Box sx={{ p: 3, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1 }}>
                    <Box sx={{ display: 'flex', gap: 4, width: { xs: '100%', sm: 300 } }}>
                        <Typography color="text.secondary">{t('billing.subtotal')}</Typography>
                        <Typography sx={{ ml: 'auto' }}>{formatCurrency(totals.subtotal, currency)}</Typography>
                    </Box>
                    {totals.discount > 0 && (
                        <Box sx={{ display: 'flex', gap: 4, width: { xs: '100%', sm: 300 } }}>
                            <Typography color="text.secondary">{t('billing.discount')}</Typography>
                            <Typography sx={{ ml: 'auto', color: 'error.main' }}>
                                −{formatCurrency(totals.discount, currency)}
                            </Typography>
                        </Box>
                    )}
                    <Divider sx={{ width: { xs: '100%', sm: 300 } }} />
                    <Box sx={{ display: 'flex', gap: 4, width: { xs: '100%', sm: 300 } }}>
                        <Typography fontWeight={700}>{t('billing.totalAmount')}</Typography>
                        <Typography sx={{ ml: 'auto' }} fontWeight={700}>
                            {formatCurrency(totals.total, currency)}
                        </Typography>
                    </Box>
                </Box>
            </Paper>

            <Paper sx={{ p: 3, mb: 3 }}>
                <TextField
                    label={t('patients.notes')}
                    fullWidth
                    multiline
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    inputProps={{ maxLength: 2000 }}
                />
            </Paper>

            <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2, flexWrap: 'wrap' }}>
                <Button variant="outlined" onClick={() => navigate(editing ? `/billing/${id}` : '/billing')}>
                    {t('common.cancel')}
                </Button>
                {editing ? (
                    <Button variant="contained" onClick={() => submit(false)} disabled={save.loading}>
                        {save.loading ? t('common.loading') : t('common.save')}
                    </Button>
                ) : (
                    <>
                        <Button variant="outlined" onClick={() => submit(false)} disabled={save.loading}>
                            {t('billing.saveDraft')}
                        </Button>
                        <Button
                            variant="contained"
                            onClick={() => submit(true)}
                            disabled={save.loading || totals.total <= 0}
                        >
                            {save.loading ? t('common.loading') : t('billing.createAndIssue')}
                        </Button>
                    </>
                )}
            </Box>

        </Box>
    );
};

export default InvoiceEditorPage;
