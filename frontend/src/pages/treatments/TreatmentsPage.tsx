import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { useForm, Controller } from 'react-hook-form';
import {
    Alert,
    Box,
    Button,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Grid,
    IconButton,
    InputAdornment,
    MenuItem,
    Paper,
    TextField,
    ToggleButton,
    ToggleButtonGroup,
    Tooltip,
    Typography,
} from '@mui/material';
import {
    Edit as EditIcon,
    Search as SearchIcon,
    VisibilityOff as DeactivateIcon,
    Restore as ReactivateIcon,
    LibraryAdd as SeedIcon,
    Category as CategoryIcon,
} from '@mui/icons-material';
import api from '../../api/axios';
import TreatmentCategoriesDialog from '../../components/treatments/TreatmentCategoriesDialog';
import { RootState } from '../../store';
import { treatmentsActions, TreatmentInput } from '../../store/treatments';
import {
    PageHeader,
    StatusChip,
    EmptyState,
    LoadingSpinner,
    ConfirmDialog,
    DataTable,
    DataColumn,
} from '../../components/ui';
import { useHttpState, usePermission } from '../../hooks';
import { formatCurrency } from '../../utils/formatters';
import { TOOTH_STATUSES, toothStatusKey } from '../../utils/dental';
import { Currency, PriceUnit, ToothStatus, Treatment, TreatmentCategory } from '../../types';

const CURRENCIES: Currency[] = ['AMD', 'USD', 'RUB'];
const UNITS: PriceUnit[] = ['tooth', 'jaw', 'visit'];
type Lang = 'hy' | 'ru' | 'en';
const NAME_FIELD = { en: 'nameEn', hy: 'nameHy', ru: 'nameRu' } as const;

interface TreatmentForm {
    name: string;
    nameEn: string;
    nameHy: string;
    nameRu: string;
    categoryId: string;
    unit: PriceUnit;
    code: string;
    duration: number;
    priceAmount: number;
    priceCurrency: Currency;
    toothStatus: ToothStatus | '';
    description: string;
}

/** Category chips take a colour by their place in the clinic's list. */
const CATEGORY_COLORS = ['#4A5568', '#3182CE', '#DD6B20', '#E53E3E', '#38A169', '#0B5E6E', '#D69E2E', '#2F855A', '#D53F8C', '#805AD5'];

type StatusFilter = 'all' | 'active' | 'inactive';

/**
 * The clinic's treatment catalogue. Search, filters and pages run on the
 * server — the page used to load the first 20 items and filter those, with a
 * total that always read 0. Only the clinic admin edits (D5).
 */
const TreatmentsPage: React.FC = () => {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const can = usePermission();
    const canEdit = can('editTreatments');

    const { list: treatments, total } = useSelector((state: RootState) => state.treatments);
    const clinicCurrency = (useSelector((state: RootState) => state.clinic.clinic?.currency) as Currency) || 'AMD';
    const clinicLang = ((useSelector((state: RootState) => state.clinic.clinic?.language) as Lang) || 'hy') as Lang;
    /** F19: the main name is in the clinic's language; the other two are translations for search. */
    const translationFields = (['en', 'hy', 'ru'] as Lang[]).filter((l) => l !== clinicLang).map((l) => NAME_FIELD[l]);
    const isLoading = useSelector((state: RootState) => state.http.loading.includes('GET_TREATMENTS'));
    const loadError = useSelector((state: RootState) => state.http.errors.find((e) => e.type === 'GET_TREATMENTS'));
    const create = useHttpState('CREATE_TREATMENT');
    const update = useHttpState('UPDATE_TREATMENT');
    const deactivate = useHttpState('DELETE_TREATMENT');
    const seed = useHttpState('SEED_TREATMENTS');

    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(20);
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState<string>('all');
    const [categories, setCategories] = useState<TreatmentCategory[]>([]);
    const [categoriesOpen, setCategoriesOpen] = useState(false);
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editing, setEditing] = useState<Treatment | null>(null);
    const [deactivateTarget, setDeactivateTarget] = useState<Treatment | null>(null);
    const [reloadKey, setReloadKey] = useState(0);

    const loadCategories = useCallback(() => {
        api.get('/treatments/categories')
            .then((res) => setCategories(res.data?.data ?? res.data ?? []))
            .catch(() => setCategories([]));
    }, []);

    useEffect(loadCategories, [loadCategories]);

    const categoryById = useMemo(() => new Map(categories.map((c, i) => [c._id, { ...c, color: CATEGORY_COLORS[i % CATEGORY_COLORS.length] }])), [categories]);

    const blank: TreatmentForm = {
        name: '',
        nameEn: '',
        nameHy: '',
        nameRu: '',
        categoryId: '',
        unit: 'tooth',
        code: '',
        duration: 30,
        priceAmount: 0,
        priceCurrency: clinicCurrency,
        toothStatus: '',
        description: '',
    };

    const {
        control,
        handleSubmit,
        reset,
        formState: { errors },
    } = useForm<TreatmentForm>({ defaultValues: blank });

    // Typing waits a moment before searching, so each keystroke is not a request.
    useEffect(() => {
        const timer = setTimeout(() => {
            setSearch(searchInput.trim());
            setPage(0);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchInput]);

    useEffect(() => {
        dispatch(
            treatmentsActions.getTreatments({
                page: page + 1,
                limit: rowsPerPage,
                search: search || undefined,
                categoryId: category === 'all' ? undefined : category,
                isActive: statusFilter === 'all' ? undefined : statusFilter === 'active',
            }),
        );
    }, [dispatch, page, rowsPerPage, search, category, statusFilter, reloadKey]);

    const saving = create.loading || update.loading;
    const saveFailure = editing ? update : create;

    // The dialog closes only once the server has accepted the change.
    useEffect(() => {
        if (!create.success && !update.success) return;
        create.clearSuccess();
        update.clearSuccess();
        setDialogOpen(false);
        setEditing(null);
        loadCategories();
    }, [create.success, update.success]); // eslint-disable-line react-hooks/exhaustive-deps

    // The default catalogue brings its own categories.
    useEffect(() => {
        if (!seed.success) return;
        seed.clearSuccess();
        loadCategories();
    }, [seed.success]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!deactivate.success) return;
        deactivate.clearSuccess();
        setDeactivateTarget(null);
    }, [deactivate.success]); // eslint-disable-line react-hooks/exhaustive-deps

    const openCreate = () => {
        create.clearError();
        setEditing(null);
        reset({ ...blank, categoryId: category !== 'all' ? category : '' });
        setDialogOpen(true);
    };

    const openEdit = (treatment: Treatment) => {
        update.clearError();
        setEditing(treatment);
        reset({
            name: treatment.name,
            nameEn: treatment.nameEn || '',
            nameHy: treatment.nameHy || '',
            nameRu: treatment.nameRu || '',
            categoryId: treatment.categoryId || '',
            unit: treatment.unit || 'tooth',
            code: treatment.code || '',
            duration: treatment.duration,
            priceAmount: treatment.price.amount,
            priceCurrency: treatment.price.currency,
            toothStatus: treatment.toothStatus || '',
            description: treatment.description || '',
        });
        setDialogOpen(true);
    };

    const onSubmit = (data: TreatmentForm) => {
        // Empty optional fields are sent as '' when editing, which clears them.
        const optional = (value: string) => (editing ? value.trim() : value.trim() || undefined);
        const payload: TreatmentInput = {
            name: data.name.trim(),
            ...Object.fromEntries(translationFields.map((f) => [f, optional(data[f])])),
            categoryId: optional(data.categoryId),
            unit: data.unit,
            code: optional(data.code),
            duration: Number(data.duration),
            price: { amount: Number(data.priceAmount), currency: data.priceCurrency },
            toothStatus: editing ? data.toothStatus : data.toothStatus || undefined,
            description: optional(data.description),
        };
        if (editing) dispatch(treatmentsActions.updateTreatment({ id: editing._id, data: payload }));
        else dispatch(treatmentsActions.createTreatment(payload));
    };

    const filtered = !!search || category !== 'all' || statusFilter !== 'all';
    const codeTaken = saveFailure.errorCode === 'treatmentCodeTaken';

    const columns: DataColumn<Treatment>[] = [
        {
            key: 'name',
            label: t('treatments.name'),
            card: 'title',
            cellSx: { minWidth: 200 },
            render: (tr) => (
                <Typography variant="body2" fontWeight={600}>
                    {tr.name}
                </Typography>
            ),
        },
        {
            key: 'category',
            label: t('treatments.category'),
            hideBelow: 'md',
            render: (tr) => {
                const c = tr.categoryId ? categoryById.get(tr.categoryId) : undefined;
                return c ? (
                    <Chip label={c.name} size="small" variant="outlined" sx={{ color: c.color, borderColor: c.color, fontWeight: 600, maxWidth: { xs: '100%', md: 220 } }} />
                ) : (
                    <Typography variant="body2" color="text.secondary">
                        —
                    </Typography>
                );
            },
        },
        {
            key: 'code',
            label: t('treatments.code'),
            nowrap: true,
            hideBelow: 'md',
            card: 'hidden',
            cellSx: { fontFamily: 'monospace' },
            render: (tr) => tr.code || '—',
        },
        {
            key: 'duration',
            label: t('treatments.duration'),
            nowrap: true,
            render: (tr) => t('appointments.minutes', { count: tr.duration }),
        },
        {
            key: 'price',
            label: t('treatments.price'),
            align: 'right',
            nowrap: true,
            cellSx: { fontWeight: 600 },
            render: (tr) => (
                <>
                    {formatCurrency(tr.price.amount, tr.price.currency)}
                    <Typography component="span" variant="caption" color="text.secondary" sx={{ fontWeight: 400, ml: 0.5 }}>
                        {t(`treatments.perUnit.${tr.unit || 'tooth'}`)}
                    </Typography>
                </>
            ),
        },
        {
            key: 'toothStatus',
            label: t('treatments.toothStatus'),
            hideBelow: 'lg',
            card: 'hidden',
            render: (tr) => (tr.toothStatus ? t(toothStatusKey(tr.toothStatus)) : '—'),
        },
        {
            key: 'status',
            label: t('common.status'),
            card: 'status',
            render: (tr) => <StatusChip status={tr.isActive ? 'active' : 'inactive'} translationPrefix="common" />,
        },
    ];

    if (isLoading && treatments.length === 0 && !filtered && page === 0) {
        return <LoadingSpinner fullPage />;
    }

    return (
        <Box>
            <PageHeader
                title={t('treatments.title')}
                subtitle={canEdit ? undefined : t('treatments.viewOnly')}
                actionLabel={canEdit ? t('treatments.addTreatment') : undefined}
                onAction={canEdit ? openCreate : undefined}
            />

            <Paper sx={{ p: 2, mb: 3 }}>
                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center', mb: 2 }}>
                    <TextField
                        size="small"
                        placeholder={t('treatments.searchPlaceholder')}
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        inputProps={{ maxLength: 100, 'aria-label': t('common.search') }}
                        InputProps={{
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchIcon sx={{ fontSize: 20, color: 'text.secondary' }} />
                                </InputAdornment>
                            ),
                        }}
                        sx={{ minWidth: 240, flex: { xs: 1, sm: 'none' } }}
                    />
                    <ToggleButtonGroup
                        exclusive
                        size="small"
                        value={statusFilter}
                        onChange={(_, value) => {
                            if (!value) return;
                            setStatusFilter(value);
                            setPage(0);
                        }}
                    >
                        <ToggleButton value="all">{t('common.all')}</ToggleButton>
                        <ToggleButton value="active">{t('common.active')}</ToggleButton>
                        <ToggleButton value="inactive">{t('common.inactive')}</ToggleButton>
                    </ToggleButtonGroup>
                </Box>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                    {[{ _id: 'all', name: t('common.all') }, ...categories.filter((c) => c.isActive || c.treatmentCount)].map((cat) => (
                        <Chip
                            key={cat._id}
                            label={cat.name}
                            size="small"
                            variant={category === cat._id ? 'filled' : 'outlined'}
                            color={category === cat._id ? 'primary' : 'default'}
                            onClick={() => {
                                setCategory(cat._id);
                                setPage(0);
                            }}
                        />
                    ))}
                    {canEdit && (
                        <Button size="small" startIcon={<CategoryIcon />} onClick={() => setCategoriesOpen(true)} sx={{ ml: { sm: 'auto' } }}>
                            {t('treatments.manageCategories')}
                        </Button>
                    )}
                </Box>
            </Paper>

            {loadError && !treatments.length ? (
                <EmptyState
                    title={loadError.error}
                    actionLabel={t('common.retry')}
                    onAction={() => setReloadKey((k) => k + 1)}
                />
            ) : treatments.length === 0 ? (
                filtered ? (
                    <EmptyState title={t('treatments.noTreatments')} />
                ) : (
                    <EmptyState
                        title={t('treatments.emptyCatalogue')}
                        description={canEdit ? t('treatments.seedHint') : undefined}
                        actionLabel={canEdit ? t('treatments.seedDefaults') : undefined}
                        actionIcon={<SeedIcon />}
                        onAction={canEdit && !seed.loading ? () => dispatch(treatmentsActions.seedDefaults()) : undefined}
                    />
                )
            ) : (
                <DataTable<Treatment>
                    rows={treatments}
                    rowKey={(tr) => tr._id}
                    columns={columns}
                    onRowClick={canEdit ? openEdit : undefined}
                    rowSx={(tr) => (tr.isActive ? undefined : { opacity: 0.6 })}
                    actions={
                        canEdit
                            ? (tr) => (
                                  <>
                                      <Tooltip title={t('common.edit')}>
                                          <IconButton size="small" onClick={() => openEdit(tr)} aria-label={t('common.edit')}>
                                              <EditIcon fontSize="small" />
                                          </IconButton>
                                      </Tooltip>
                                      {tr.isActive ? (
                                          <Tooltip title={t('common.deactivate')}>
                                              <IconButton
                                                  size="small"
                                                  color="error"
                                                  onClick={() => setDeactivateTarget(tr)}
                                                  aria-label={t('common.deactivate')}
                                              >
                                                  <DeactivateIcon fontSize="small" />
                                              </IconButton>
                                          </Tooltip>
                                      ) : (
                                          <Tooltip title={t('treatments.reactivate')}>
                                              <IconButton
                                                  size="small"
                                                  color="primary"
                                                  onClick={() => dispatch(treatmentsActions.reactivateTreatment(tr._id))}
                                                  aria-label={t('treatments.reactivate')}
                                              >
                                                  <ReactivateIcon fontSize="small" />
                                              </IconButton>
                                          </Tooltip>
                                      )}
                                  </>
                              )
                            : undefined
                    }
                    pagination={{
                        count: total,
                        page,
                        rowsPerPage,
                        onPageChange: setPage,
                        onRowsPerPageChange: (n) => {
                            setRowsPerPage(n);
                            setPage(0);
                        },
                        rowsPerPageOptions: [20, 50, 100],
                    }}
                />
            )}

            {/* Create / Edit Dialog */}
            <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} maxWidth="sm" fullWidth>
                <form onSubmit={handleSubmit(onSubmit)} noValidate>
                    <DialogTitle>{editing ? t('common.edit') : t('treatments.addTreatment')}</DialogTitle>
                    <DialogContent>
                        {saveFailure.error && !codeTaken && (
                            <Alert severity="error" sx={{ mb: 2 }}>
                                {saveFailure.error}
                            </Alert>
                        )}
                        <Grid container spacing={2} sx={{ mt: 0 }}>
                            <Grid item xs={12}>
                                <Controller
                                    name="name"
                                    control={control}
                                    rules={{ validate: (v) => !!v.trim() || t('validation.required') }}
                                    render={({ field: f }) => (
                                        <TextField
                                            {...f}
                                            fullWidth
                                            required
                                            label={t('treatments.nameLabel')}
                                            error={!!errors.name}
                                            helperText={errors.name?.message || t('treatments.nameHelper')}
                                            inputProps={{ maxLength: 200 }}
                                        />
                                    )}
                                />
                            </Grid>
                            {translationFields.map((field) => (
                                <Grid item xs={12} sm={6} key={field}>
                                    <Controller
                                        name={field}
                                        control={control}
                                        render={({ field: f }) => (
                                            <TextField
                                                {...f}
                                                fullWidth
                                                size="small"
                                                label={t(`treatments.${field}Label`)}
                                                helperText={t('treatments.translationHelper')}
                                                inputProps={{ maxLength: 200 }}
                                            />
                                        )}
                                    />
                                </Grid>
                            ))}
                            <Grid item xs={12} sm={6}>
                                <Controller
                                    name="categoryId"
                                    control={control}
                                    render={({ field }) => (
                                        <TextField {...field} select fullWidth label={t('treatments.category')}>
                                            <MenuItem value="">{t('treatments.noCategory')}</MenuItem>
                                            {categories
                                                .filter((c) => c.isActive || c._id === field.value)
                                                .map((c) => (
                                                    <MenuItem key={c._id} value={c._id}>
                                                        {c.name}
                                                    </MenuItem>
                                                ))}
                                        </TextField>
                                    )}
                                />
                            </Grid>
                            <Grid item xs={12} sm={6}>
                                <Controller
                                    name="code"
                                    control={control}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            fullWidth
                                            label={t('treatments.code')}
                                            error={codeTaken}
                                            helperText={codeTaken ? saveFailure.error : t('treatments.codeHelper')}
                                            inputProps={{ maxLength: 40, style: { textTransform: 'uppercase' } }}
                                        />
                                    )}
                                />
                            </Grid>
                            <Grid item xs={12} sm={4}>
                                <Controller
                                    name="duration"
                                    control={control}
                                    rules={{ min: { value: 5, message: t('treatments.durationRange') }, max: { value: 480, message: t('treatments.durationRange') } }}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            fullWidth
                                            type="number"
                                            label={t('treatments.duration')}
                                            error={!!errors.duration}
                                            helperText={errors.duration?.message}
                                            InputProps={{ endAdornment: <InputAdornment position="end">{t('common.minutes').toLowerCase()}</InputAdornment> }}
                                            inputProps={{ min: 5, max: 480, step: 5 }}
                                        />
                                    )}
                                />
                            </Grid>
                            <Grid item xs={7} sm={5}>
                                <Controller
                                    name="priceAmount"
                                    control={control}
                                    rules={{ min: { value: 0, message: t('validation.required') } }}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            fullWidth
                                            type="number"
                                            label={t('treatments.price')}
                                            error={!!errors.priceAmount}
                                            inputProps={{ min: 0, step: 'any' }}
                                        />
                                    )}
                                />
                            </Grid>
                            <Grid item xs={5} sm={3}>
                                <Controller
                                    name="priceCurrency"
                                    control={control}
                                    render={({ field }) => (
                                        <TextField {...field} select fullWidth label={t('billing.currency')}>
                                            {CURRENCIES.map((code) => (
                                                <MenuItem key={code} value={code}>
                                                    {code}
                                                </MenuItem>
                                            ))}
                                        </TextField>
                                    )}
                                />
                            </Grid>
                            <Grid item xs={12}>
                                <Controller
                                    name="unit"
                                    control={control}
                                    render={({ field }) => (
                                        <TextField {...field} select fullWidth label={t('treatments.unit')} helperText={t(`treatments.units.${field.value}`)}>
                                            {UNITS.map((u) => (
                                                <MenuItem key={u} value={u}>
                                                    {t(`treatments.unitOptions.${u}`)}
                                                </MenuItem>
                                            ))}
                                        </TextField>
                                    )}
                                />
                            </Grid>
                            <Grid item xs={12}>
                                <Controller
                                    name="toothStatus"
                                    control={control}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            select
                                            fullWidth
                                            label={t('treatments.toothStatus')}
                                            helperText={t('treatments.toothStatusHelper')}
                                        >
                                            <MenuItem value="">{t('dental.noChartChange')}</MenuItem>
                                            {TOOTH_STATUSES.map((s) => (
                                                <MenuItem key={s} value={s}>
                                                    {t(toothStatusKey(s))}
                                                </MenuItem>
                                            ))}
                                        </TextField>
                                    )}
                                />
                            </Grid>
                            <Grid item xs={12}>
                                <Controller
                                    name="description"
                                    control={control}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            fullWidth
                                            multiline
                                            rows={3}
                                            label={t('treatments.description')}
                                            inputProps={{ maxLength: 2000 }}
                                        />
                                    )}
                                />
                            </Grid>
                        </Grid>
                    </DialogContent>
                    <DialogActions sx={{ px: 3, pb: 2 }}>
                        <Button onClick={() => setDialogOpen(false)} color="inherit" disabled={saving}>
                            {t('common.cancel')}
                        </Button>
                        <Button type="submit" variant="contained" disabled={saving}>
                            {saving ? t('common.loading') : t('common.save')}
                        </Button>
                    </DialogActions>
                </form>
            </Dialog>

            <TreatmentCategoriesDialog
                open={categoriesOpen}
                categories={categories}
                onClose={() => setCategoriesOpen(false)}
                onChanged={() => {
                    loadCategories();
                    setReloadKey((k) => k + 1);
                }}
            />

            <ConfirmDialog
                open={!!deactivateTarget}
                title={t('treatments.deactivateTitle')}
                message={t('treatments.deactivateMessage', {
                    name: deactivateTarget?.name ?? '',
                })}
                variant="danger"
                confirmLabel={t('common.deactivate')}
                confirmDisabled={deactivate.loading}
                onConfirm={() => deactivateTarget && dispatch(treatmentsActions.deleteTreatment(deactivateTarget._id))}
                onCancel={() => setDeactivateTarget(null)}
            />
        </Box>
    );
};

export default TreatmentsPage;
