import React, { useEffect, useMemo, useState } from 'react';
import {
    Autocomplete,
    Box,
    Button,
    Checkbox,
    FormControlLabel,
    FormGroup,
    Grid,
    MenuItem,
    TextField,
    ToggleButton,
    ToggleButtonGroup,
    Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import { dentalRecordsActions } from '../../store/dental-records';
import { treatmentsActions } from '../../store/treatments';
import { staffActions } from '../../store/staff';
import { useHttpState } from '../../hooks';
import api from '../../api/axios';
import { Currency, ToothStatus, ToothSurface, Treatment, TreatmentEntryStatus, TreatmentPlan } from '../../types';
import { staffRefId } from '../../utils/staff';
import { toLocalDateString } from '../../utils/dates';
import { catalogName } from '../../utils/appointments';
import { ALL_TEETH, TOOTH_STATUSES, surfaceKey, surfacesOf, toothStatusKey, unitQuantity } from '../../utils/dental';

const CURRENCIES: Currency[] = ['AMD', 'USD', 'RUB'];

interface TreatmentEntryFormProps {
    patientId: string;
    /** Teeth the form starts with (the tooth whose drawer is open); more can be added for a bridge. */
    initialTeeth?: number[];
    /** Prefills the surfaces when the form is opened from a tooth. */
    defaultSurfaces?: ToothSurface[];
    onSaved?: () => void;
    /** F15: recording during a visit — the work is linked to it, by its dentist, on its day. */
    visit?: VisitContext;
    /** F15: start with this catalogue treatment picked (a treatment booked for the visit). */
    initialTreatmentId?: string;
    /** F20: start as planned (adding to a plan from several selected teeth). */
    defaultStatus?: TreatmentEntryStatus;
}

export interface VisitContext {
    appointmentId: string;
    dentistId: string;
    /** `YYYY-MM-DD`, the visit's day. */
    date: string;
    /** Called after work was recorded, so the visit panel refreshes. */
    onSaved?: () => void;
}

/**
 * Records a treatment — done (updates the chart) or planned (a treatment plan
 * item). Works on no tooth (exam, X-ray, cleaning), one, or several (bridge).
 * Picking a catalogue item fills the name, price and what the tooth becomes.
 */
const TreatmentEntryForm: React.FC<TreatmentEntryFormProps> = ({
    patientId,
    initialTeeth = [],
    defaultSurfaces = [],
    onSaved,
    visit,
    initialTreatmentId,
    defaultStatus = 'done',
}) => {
    const { t } = useTranslation();
    const dispatch = useDispatch();

    const { active: catalogue, activeLoaded } = useSelector((state: RootState) => state.treatments);
    const dentists = useSelector((state: RootState) => state.staff.dentists);
    const clinic = useSelector((state: RootState) => state.clinic.clinic);
    const currentUser = useSelector((state: RootState) => state.auth.user);
    const { loading, success, clearSuccess } = useHttpState('ADD_ENTRY');

    const clinicCurrency = (clinic?.currency as Currency) || 'AMD';
    const today = useMemo(() => toLocalDateString(), []);

    const [picked, setPicked] = useState<Treatment | null>(null);
    const [treatmentName, setTreatmentName] = useState('');
    const [status, setStatus] = useState<TreatmentEntryStatus>(defaultStatus);
    /** F20: the draft plan planned work joins; none means the server makes a new "Current plan". */
    const [planId, setPlanId] = useState('');
    const [drafts, setDrafts] = useState<TreatmentPlan[]>([]);
    const [teeth, setTeeth] = useState<number[]>(initialTeeth);
    const [surfaces, setSurfaces] = useState<ToothSurface[]>(defaultSurfaces);
    const [resultStatus, setResultStatus] = useState<ToothStatus | ''>('');
    const [dentistId, setDentistId] = useState(visit?.dentistId ?? '');
    const startDate = visit?.date ?? today;
    const [date, setDate] = useState(startDate);
    const [cost, setCost] = useState('');
    /** F17: units — one per tooth unless typed by hand. */
    const [quantity, setQuantity] = useState(String(Math.max(initialTeeth.length, 1)));
    const [quantityTouched, setQuantityTouched] = useState(false);
    const [currency, setCurrency] = useState<Currency>(clinicCurrency);
    const [notes, setNotes] = useState('');
    const [nameError, setNameError] = useState(false);

    useEffect(() => {
        if (!activeLoaded) dispatch(treatmentsActions.getActiveTreatments());
        if (dentists.length === 0) dispatch(staffActions.getDentists());
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Default to the logged-in dentist when they are one of the clinic's dentists.
    useEffect(() => {
        if (dentistId || dentists.length === 0) return;
        const self = dentists.find((d: any) => staffRefId(d) === currentUser?._id || d._id === currentUser?._id);
        setDentistId(staffRefId(self) || staffRefId(dentists[0]));
    }, [dentists, currentUser?._id]); // eslint-disable-line react-hooks/exhaustive-deps

    const reset = () => {
        setPicked(null);
        setTreatmentName('');
        setStatus(defaultStatus);
        setTeeth(initialTeeth);
        setSurfaces(defaultSurfaces);
        setResultStatus('');
        setDate(startDate);
        setCost('');
        setQuantity(String(Math.max(initialTeeth.length, 1)));
        setQuantityTouched(false);
        setCurrency(clinicCurrency);
        setNotes('');
        setNameError(false);
    };

    // F20: the patient's draft plans, newest first, when planning.
    useEffect(() => {
        if (status !== 'planned') return;
        let alive = true;
        api.get('/treatment-plans', { params: { patientId, status: 'draft' } })
            .then((res) => {
                const body = res.data?.data ?? res.data;
                const list: TreatmentPlan[] = Array.isArray(body) ? body : body?.data ?? [];
                if (!alive) return;
                setDrafts(list);
                setPlanId((current) => (list.some((p) => p._id === current) ? current : list[0]?._id ?? ''));
            })
            .catch(() => alive && setDrafts([]));
        return () => {
            alive = false;
        };
    }, [status, patientId, success]);

    // The form follows the tooth the drawer is showing.
    useEffect(reset, [initialTeeth.join()]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!success) return;
        clearSuccess();
        reset();
        onSaved?.();
        visit?.onSaved?.();
    }, [success]); // eslint-disable-line react-hooks/exhaustive-deps

    const pick = (treatment: Treatment | null) => {
        setPicked(treatment);
        if (!treatment) return;
        setTreatmentName(catalogName(treatment));
        setCost(String(treatment.price?.amount ?? ''));
        if (!quantityTouched) setQuantity(String(unitQuantity(treatment.unit, teeth)));
        setCurrency(treatment.price?.currency || clinicCurrency);
        setResultStatus(treatment.toothStatus || '');
        setNameError(false);
    };

    // A treatment booked for the visit starts picked.
    useEffect(() => {
        if (!initialTreatmentId || picked) return;
        const booked = catalogue.find((tr) => tr._id === initialTreatmentId);
        if (booked) pick(booked);
    }, [initialTreatmentId, catalogue]); // eslint-disable-line react-hooks/exhaustive-deps

    // Surfaces only make sense on a single tooth.
    const surfaceOptions = teeth.length === 1 ? surfacesOf(teeth[0]) : [];

    const submit = () => {
        const name = treatmentName.trim();
        if (!name) {
            setNameError(true);
            return;
        }
        const parsedCost = cost.trim() === '' ? undefined : Number(cost);
        dispatch(
            dentalRecordsActions.addEntry({
                patientId,
                data: {
                    teeth,
                    treatmentName: name,
                    treatmentId: picked?._id,
                    status,
                    resultStatus: teeth.length && resultStatus ? resultStatus : undefined,
                    dentistId: dentistId || undefined,
                    date: date || undefined,
                    surfaces: surfaceOptions.length ? surfaces.filter((s) => surfaceOptions.includes(s)) : [],
                    notes: notes.trim() || undefined,
                    // Done in the visit: it belongs to it (and is billed with it).
                    appointmentId: visit && status === 'done' ? visit.appointmentId : undefined,
                    planId: status === 'planned' && planId ? planId : undefined,
                    cost: Number.isFinite(parsedCost) ? parsedCost : undefined,
                    quantity: Number.isInteger(Number(quantity)) && Number(quantity) >= 1 ? Number(quantity) : undefined,
                    currency: parsedCost !== undefined ? currency : undefined,
                },
            }),
        );
    };

    return (
        <Grid container spacing={2}>
            <Grid item xs={12}>
                <ToggleButtonGroup
                    exclusive
                    fullWidth
                    size="small"
                    value={status}
                    onChange={(_, value) => value && setStatus(value)}
                >
                    <ToggleButton value="done">{t('dental.done')}</ToggleButton>
                    <ToggleButton value="planned">{t('dental.planned')}</ToggleButton>
                </ToggleButtonGroup>
            </Grid>

            {status === 'planned' && (
                <Grid item xs={12}>
                    {drafts.length ? (
                        <TextField
                            select
                            fullWidth
                            size="small"
                            label={t('dental.plan')}
                            value={planId}
                            onChange={(e) => setPlanId(e.target.value)}
                            helperText={t('dental.planDraftsOnly')}
                        >
                            {drafts.map((p) => (
                                <MenuItem key={p._id} value={p._id}>
                                    {p.title}
                                </MenuItem>
                            ))}
                        </TextField>
                    ) : (
                        <Typography variant="body2" color="text.secondary">
                            {t('dental.newCurrentPlan')}
                        </Typography>
                    )}
                </Grid>
            )}

            <Grid item xs={12}>
                <Autocomplete
                    options={catalogue}
                    value={picked}
                    onChange={(_, value) => pick(value)}
                    getOptionLabel={(tr) => catalogName(tr)}
                    isOptionEqualToValue={(a, b) => a._id === b._id}
                    renderOption={(props, tr) => (
                        <li {...props} key={tr._id}>
                            <Box>
                                <Typography variant="body2">{catalogName(tr)}</Typography>
                                {tr.code && (
                                    <Typography variant="caption" color="text.secondary">
                                        {tr.code}
                                    </Typography>
                                )}
                            </Box>
                        </li>
                    )}
                    renderInput={(params) => (
                        <TextField {...params} size="small" label={t('dental.selectTreatment')} />
                    )}
                />
            </Grid>

            <Grid item xs={12}>
                <TextField
                    required
                    fullWidth
                    size="small"
                    label={t('dental.treatmentName')}
                    value={treatmentName}
                    onChange={(e) => {
                        setTreatmentName(e.target.value);
                        setNameError(false);
                    }}
                    error={nameError}
                    helperText={nameError ? t('validation.required') : undefined}
                    inputProps={{ maxLength: 200 }}
                />
            </Grid>

            <Grid item xs={12}>
                <Autocomplete
                    multiple
                    options={ALL_TEETH}
                    value={teeth}
                    onChange={(_, value) => {
                        const sorted = [...value].sort((a, b) => a - b);
                        setTeeth(sorted);
                        if (!quantityTouched) setQuantity(String(unitQuantity(picked?.unit, sorted)));
                    }}
                    getOptionLabel={(n) => String(n)}
                    filterSelectedOptions
                    renderInput={(params) => (
                        <TextField
                            {...params}
                            size="small"
                            label={t('dental.teeth')}
                            helperText={teeth.length ? undefined : t('dental.teethHelper')}
                        />
                    )}
                />
            </Grid>

            {surfaceOptions.length > 0 && (
                <Grid item xs={12}>
                    <Typography variant="caption" color="text.secondary">
                        {t('dental.surfaces')}
                    </Typography>
                    <FormGroup row>
                        {surfaceOptions.map((surface) => (
                            <FormControlLabel
                                key={surface}
                                sx={{ minWidth: '45%' }}
                                control={
                                    <Checkbox
                                        size="small"
                                        checked={surfaces.includes(surface)}
                                        onChange={() =>
                                            setSurfaces((prev) =>
                                                prev.includes(surface)
                                                    ? prev.filter((s) => s !== surface)
                                                    : [...prev, surface],
                                            )
                                        }
                                    />
                                }
                                label={<Typography variant="body2">{t(surfaceKey(surface))}</Typography>}
                            />
                        ))}
                    </FormGroup>
                </Grid>
            )}

            {teeth.length > 0 && (
                <Grid item xs={12}>
                    <TextField
                        select
                        fullWidth
                        size="small"
                        label={t('dental.resultStatus')}
                        value={resultStatus}
                        onChange={(e) => setResultStatus(e.target.value as ToothStatus | '')}
                        helperText={status === 'planned' ? t('dental.resultStatusPlannedHint') : undefined}
                    >
                        <MenuItem value="">{t('dental.noChartChange')}</MenuItem>
                        {TOOTH_STATUSES.map((s) => (
                            <MenuItem key={s} value={s}>
                                {t(toothStatusKey(s))}
                            </MenuItem>
                        ))}
                    </TextField>
                </Grid>
            )}

            <Grid item xs={12} sm={6}>
                <TextField
                    select
                    fullWidth
                    size="small"
                    label={t('appointments.dentist')}
                    value={dentistId}
                    onChange={(e) => setDentistId(e.target.value)}
                >
                    {dentists.map((d: any) => (
                        <MenuItem key={d._id} value={staffRefId(d)}>
                            {d.lastName} {d.firstName}
                        </MenuItem>
                    ))}
                </TextField>
            </Grid>

            <Grid item xs={12} sm={6}>
                <TextField
                    fullWidth
                    size="small"
                    type="date"
                    label={status === 'planned' ? t('dental.plannedDate') : t('dental.treatmentDate')}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    inputProps={status === 'done' ? { max: today } : undefined}
                    InputLabelProps={{ shrink: true }}
                />
            </Grid>

            <Grid item xs={12} sm={5}>
                <TextField
                    fullWidth
                    size="small"
                    type="number"
                    label={t('dental.cost')}
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    inputProps={{ min: 0, step: 'any' }}
                />
            </Grid>
            <Grid item xs={6} sm={3}>
                <TextField
                    fullWidth
                    size="small"
                    type="number"
                    label={t('billing.quantity')}
                    value={quantity}
                    onChange={(e) => {
                        setQuantityTouched(true);
                        setQuantity(e.target.value);
                    }}
                    helperText={picked ? t(`treatments.units.${picked.unit || 'tooth'}`) : undefined}
                    inputProps={{ min: 1, max: 100, step: 1 }}
                />
            </Grid>
            <Grid item xs={6} sm={4}>
                <TextField
                    select
                    fullWidth
                    size="small"
                    label={t('billing.currency')}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as Currency)}
                >
                    {CURRENCIES.map((code) => (
                        <MenuItem key={code} value={code}>
                            {code}
                        </MenuItem>
                    ))}
                </TextField>
            </Grid>

            <Grid item xs={12}>
                <TextField
                    fullWidth
                    size="small"
                    label={t('patients.notes')}
                    multiline
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    inputProps={{ maxLength: 2000 }}
                />
            </Grid>

            <Grid item xs={12}>
                <Button fullWidth variant="contained" onClick={submit} disabled={loading}>
                    {loading ? t('common.loading') : status === 'planned' ? t('dental.addToPlan') : t('dental.recordTreatment')}
                </Button>
            </Grid>
        </Grid>
    );
};

export default TreatmentEntryForm;
