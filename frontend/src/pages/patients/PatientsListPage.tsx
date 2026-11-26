import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
    Box,
    TextField,
    Paper,
    IconButton,
    Tooltip,
    InputAdornment,
    Avatar,
    MenuItem,
    Typography,
    Menu,
    ListItemIcon,
    ListItemText,
    Grid,
} from '@mui/material';
import {
    Search as SearchIcon,
    Visibility as ViewIcon,
    Edit as EditIcon,
    MoreVert as MoreIcon,
    ToggleOn as ActivateIcon,
    ToggleOff as DeactivateIcon,
    People as PeopleIcon,
    CheckCircle as CheckIcon,
    PersonAdd as PersonAddIcon,
    RestartAlt as ResetIcon,
    Cake as CakeIcon,
} from '@mui/icons-material';
import { Chip } from '@mui/material';
import api from '../../api/axios';
import ExportMenu from '../../components/reports/ExportMenu';
import { staffActions } from '../../store/staff';
import { ExportSheet, exportDateTime } from '../../utils/exportTable';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import { patientsActions } from '../../store/patients';
import {
    PageHeader,
    StatusChip,
    EmptyState,
    LoadingSpinner,
    StatCard,
    DataTable,
    DataColumn,
} from '../../components/ui';
import { ageOn, formatCurrency, formatDate, formatDateTime, getFullName, getInitials } from '../../utils/formatters';
import { formatArmenianPhone } from '../../utils/validators';
import { DEFAULT_PAGE_SIZE } from '../../utils/constants';
import { PATIENT_STATUSES, Patient, PatientStatus } from '../../types';
import { PatientsQuery } from '../../store/patients';
import { staffName } from '../../utils/references';
import { staffRefId } from '../../utils/staff';
import { usePermission } from '../../hooks';
import PatientStatusDialog from './PatientStatusDialog';

type Birthday = '' | 'today' | 'week' | 'month';

/** F21: the list filters besides the search box. */
interface Filters {
    status: PatientStatus | 'all';
    dentistId: string;
    debt: boolean;
    recall: boolean;
    birthday: Birthday;
}

const NO_FILTERS: Filters = { status: 'all', dentistId: '', debt: false, recall: false, birthday: '' };

const toQuery = (search: string, f: Filters): PatientsQuery => ({
    search: search.trim() || undefined,
    status: f.status === 'all' ? undefined : f.status,
    dentistId: f.dentistId || undefined,
    debt: f.debt || undefined,
    recall: f.recall || undefined,
    birthday: f.birthday || undefined,
});

/** The treating dentist's name, when the row has it populated. */
const dentistName = (p: Patient) => (p.dentistId && typeof p.dentistId === 'object' ? staffName(p.dentistId) : '');

/** The age reached on the next birthday (today's counts). */
const turnsAge = (dateOfBirth: string) => {
    const now = new Date();
    const birth = new Date(dateOfBirth);
    const thisYear = new Date(now.getFullYear(), birth.getUTCMonth(), birth.getUTCDate());
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return now.getFullYear() - birth.getUTCFullYear() + (thisYear < today ? 1 : 0);
};

const PatientsListPage: React.FC = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const dispatch = useDispatch();

    const { list: patients, total, stats } = useSelector((state: RootState) => state.patients);
    const loading = useSelector((state: RootState) => state.http.loading.includes('GET_PATIENTS'));
    // True once the first request has finished (or data is already in the store).
    const startedLoading = useRef(false);
    if (loading) startedLoading.current = true;

    const [search, setSearch] = useState('');
    const [filters, setFilters] = useState<Filters>(NO_FILTERS);
    const dentists = useSelector((state: RootState) => state.staff.dentists);
    const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => {
        setFilters((f) => ({ ...f, [key]: value }));
        setPage(0);
    };
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(DEFAULT_PAGE_SIZE);
    const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
    const [menuPatient, setMenuPatient] = useState<Patient | null>(null);
    const [pendingStatus, setPendingStatus] = useState<{
        patient: Patient;
        status: PatientStatus;
    } | null>(null);
    const can = usePermission();
    const canEdit = can('editPatients');
    const canChangeStatus = can('editClinicalRecords');
    const seesMoney = can('viewBilling');
    const canExport = can('exportPatients');

    const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const fetchPatients = useCallback(
        (searchValue: string, pageNum: number, limit: number, f: Filters) => {
            dispatch(patientsActions.getPatients({ ...toQuery(searchValue, f), page: pageNum + 1, limit }));
        },
        [dispatch],
    );

    useEffect(() => {
        fetchPatients(search, page, rowsPerPage, filters);
    }, [page, rowsPerPage, filters]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        dispatch(patientsActions.getPatientStats());
        if (!dentists.length) dispatch(staffActions.getDentists());
    }, [dispatch]); // eslint-disable-line react-hooks/exhaustive-deps

    // Clear the pending debounce when leaving the page.
    useEffect(() => () => {
        if (debounceTimer.current) clearTimeout(debounceTimer.current);
    }, []);

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setSearch(value);

        if (debounceTimer.current) {
            clearTimeout(debounceTimer.current);
        }

        debounceTimer.current = setTimeout(() => {
            setPage(0);
            fetchPatients(value, 0, rowsPerPage, filters);
        }, 400);
    };

    const openMenu = (event: React.MouseEvent<HTMLElement>, patient: Patient) => {
        event.stopPropagation();
        setMenuAnchor(event.currentTarget);
        setMenuPatient(patient);
    };

    const closeMenu = () => {
        setMenuAnchor(null);
        setMenuPatient(null);
    };

    const requestStatusChange = (patient: Patient, status: PatientStatus) => {
        closeMenu();
        setPendingStatus({ patient, status });
    };

    const isFiltered = search.trim() !== '' || JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

    const clearFilters = () => {
        if (debounceTimer.current) clearTimeout(debounceTimer.current);
        setSearch('');
        setFilters(NO_FILTERS);
        setPage(0);
    };

    /** F21: the whole filtered list (admins; the server logs it), with the columns the page shows. */
    const exportSheets = async (): Promise<ExportSheet[]> => {
        const res = await api.get('/patients/export', { params: toQuery(search, filters) });
        const rows: Patient[] = (res.data?.data ?? res.data)?.data ?? [];
        return [
            {
                name: t('patients.title'),
                columns: [
                    { header: t('patients.fullName'), type: 'text', width: 30 },
                    { header: t('patients.age'), type: 'number', width: 8 },
                    { header: t('patients.dateOfBirth'), type: 'date', width: 12 },
                    { header: t('patients.phone'), type: 'text', width: 16 },
                    { header: t('patients.email'), type: 'text', width: 24 },
                    { header: t('patients.balance'), type: 'money', width: 12 },
                    { header: t('patients.nextVisit'), type: 'datetime', width: 17 },
                    { header: t('patients.lastVisit'), type: 'date', width: 12 },
                    { header: t('patients.treatingDentist'), type: 'text', width: 22 },
                    { header: t('common.status'), type: 'text', width: 12 },
                ],
                rows: rows.map((p) => [
                    getFullName(p.firstName, p.lastName, p.patronymic),
                    p.dateOfBirth ? ageOn(p.dateOfBirth) : null,
                    p.dateOfBirth ? p.dateOfBirth.slice(0, 10) : null,
                    p.phone ? formatArmenianPhone(p.phone) : null,
                    p.email || null,
                    p.balance ?? null,
                    p.nextVisit ? exportDateTime(p.nextVisit.startTime) : null,
                    p.lastVisit ? p.lastVisit.slice(0, 10) : null,
                    dentistName(p) || null,
                    t(`patients.${p.status || (p.isActive ? 'active' : 'inactive')}`),
                ]),
            },
        ];
    };

    const statusOptions = useMemo(
        () => [
            { value: 'all' as const, label: t('patients.allStatuses') },
            ...PATIENT_STATUSES.map((status) => ({
                value: status,
                label: t(`patients.${status}`),
            })),
        ],
        [t],
    );

    const columns: DataColumn<Patient>[] = [
        {
            key: 'name',
            label: t('patients.fullName'),
            card: 'title',
            render: (patient) => (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Avatar
                        src={patient.photo || undefined}
                        sx={{ width: 36, height: 36, fontSize: 14, bgcolor: 'primary.main' }}
                    >
                        {getInitials(patient.firstName, patient.lastName)}
                    </Avatar>
                    <Typography variant="body2" sx={{ fontWeight: 'inherit' }}>
                        {getFullName(patient.firstName, patient.lastName, patient.patronymic)}
                    </Typography>
                </Box>
            ),
        },
        {
            key: 'age',
            label: t('patients.age'),
            nowrap: true,
            render: (p) => {
                if (!p.dateOfBirth) return '-';
                // On a birthday filter: the age they turn.
                return filters.birthday ? (
                    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                        <CakeIcon fontSize="inherit" color="secondary" />
                        {t('patients.turns', { age: turnsAge(p.dateOfBirth) })}
                    </Box>
                ) : (
                    ageOn(p.dateOfBirth)
                );
            },
        },
        {
            key: 'phone',
            label: t('patients.phone'),
            nowrap: true,
            render: (p) => (p.phone ? formatArmenianPhone(p.phone) : '-'),
        },
        ...(seesMoney
            ? [
                  {
                      key: 'balance',
                      label: t('patients.balance'),
                      align: 'right' as const,
                      nowrap: true,
                      render: (p: Patient) =>
                          !p.balance ? (
                              <Typography variant="body2" color="text.secondary" component="span">
                                  0
                              </Typography>
                          ) : (
                              <Typography
                                  variant="body2"
                                  component="span"
                                  fontWeight={600}
                                  color={p.balance > 0 ? 'error.main' : 'success.main'}
                              >
                                  {p.balance > 0 ? formatCurrency(p.balance, p.currency) : `+${formatCurrency(-p.balance, p.currency)}`}
                              </Typography>
                          ),
                  } satisfies DataColumn<Patient>,
              ]
            : []),
        {
            key: 'nextVisit',
            label: t('patients.nextVisit'),
            nowrap: true,
            hideBelow: 'md',
            render: (p) => (p.nextVisit ? formatDateTime(p.nextVisit.startTime) : '-'),
        },
        {
            key: 'lastVisit',
            label: t('patients.lastVisit'),
            nowrap: true,
            render: (p) => (p.lastVisit ? formatDate(p.lastVisit) : '-'),
        },
        {
            key: 'dentist',
            label: t('patients.treatingDentist'),
            hideBelow: 'lg',
            card: 'hidden',
            render: (p) => dentistName(p) || '-',
        },
        {
            key: 'status',
            label: t('common.status'),
            card: 'status',
            render: (p) => (
                <StatusChip status={p.status || (p.isActive ? 'active' : 'inactive')} translationPrefix="patients" />
            ),
        },
    ];

    // Full-page spinner only before the first response. Showing it whenever the
    // list was empty unmounted the search box mid-typing and lost its focus.
    const hasLoaded = patients.length > 0 || (startedLoading.current && !loading);
    if (loading && !hasLoaded) {
        return <LoadingSpinner fullPage />;
    }

    return (
        <Box>
            <PageHeader
                title={t('patients.title')}
                subtitle={`${t('patients.totalPatients')}: ${total}`}
                actionLabel={canEdit ? t('patients.addPatient') : undefined}
                onAction={canEdit ? () => navigate('/patients/new') : undefined}
            >
                {canExport && <ExportMenu filename={t('patients.title')} sheets={exportSheets} disabled={!total} />}
            </PageHeader>

            <Grid container spacing={2} sx={{ mb: 3 }}>
                <Grid item xs={12} sm={4}>
                    <StatCard
                        title={t('patients.totalPatients')}
                        value={stats?.totalPatients ?? total}
                        icon={<PeopleIcon />}
                    />
                </Grid>
                <Grid item xs={12} sm={4}>
                    <StatCard
                        title={t('patients.active')}
                        value={stats?.activePatients ?? 0}
                        icon={<CheckIcon />}
                        color="#38A169"
                    />
                </Grid>
                <Grid item xs={12} sm={4}>
                    <StatCard
                        title={t('patients.newThisMonth')}
                        value={stats?.newPatientsThisMonth ?? 0}
                        icon={<PersonAddIcon />}
                        color="#3182CE"
                    />
                </Grid>
            </Grid>

            <Paper sx={{ mb: 2, p: 2 }}>
                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                    <TextField
                        sx={{ flex: '1 1 260px' }}
                        size="small"
                        placeholder={`${t('common.search')}...`}
                        value={search}
                        onChange={handleSearchChange}
                        InputProps={{
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchIcon color="action" />
                                </InputAdornment>
                            ),
                        }}
                    />
                    <TextField
                        select
                        size="small"
                        label={t('patients.status')}
                        value={filters.status}
                        onChange={(e) => setFilter('status', e.target.value as PatientStatus | 'all')}
                        sx={{ minWidth: 180 }}
                    >
                        {statusOptions.map((option) => (
                            <MenuItem key={option.value} value={option.value}>
                                {option.label}
                            </MenuItem>
                        ))}
                    </TextField>
                    <TextField
                        select
                        size="small"
                        label={t('patients.treatingDentist')}
                        value={filters.dentistId}
                        onChange={(e) => setFilter('dentistId', e.target.value)}
                        sx={{ minWidth: 200 }}
                    >
                        <MenuItem value="">{t('patients.anyDentist')}</MenuItem>
                        {dentists.map((d) => (
                            <MenuItem key={d._id} value={staffRefId(d)}>
                                {d.lastName} {d.firstName}
                            </MenuItem>
                        ))}
                    </TextField>
                    <TextField
                        select
                        size="small"
                        label={t('patients.birthday')}
                        value={filters.birthday}
                        onChange={(e) => setFilter('birthday', e.target.value as Birthday)}
                        sx={{ minWidth: 160 }}
                    >
                        <MenuItem value="">{t('patients.birthdayAny')}</MenuItem>
                        <MenuItem value="today">{t('patients.birthdayToday')}</MenuItem>
                        <MenuItem value="week">{t('patients.birthdayWeek')}</MenuItem>
                        <MenuItem value="month">{t('patients.birthdayMonth')}</MenuItem>
                    </TextField>
                </Box>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1.5, alignItems: 'center' }}>
                    {seesMoney && (
                        <Chip
                            label={t('patients.filterDebt')}
                            color={filters.debt ? 'error' : 'default'}
                            variant={filters.debt ? 'filled' : 'outlined'}
                            onClick={() => setFilter('debt', !filters.debt)}
                            aria-pressed={filters.debt}
                        />
                    )}
                    <Chip
                        label={t('patients.filterRecall')}
                        color={filters.recall ? 'primary' : 'default'}
                        variant={filters.recall ? 'filled' : 'outlined'}
                        onClick={() => setFilter('recall', !filters.recall)}
                        aria-pressed={filters.recall}
                    />
                    {isFiltered && (
                        <Chip label={t('common.reset')} icon={<ResetIcon />} variant="outlined" onClick={clearFilters} />
                    )}
                </Box>
            </Paper>

            {patients.length === 0 && !loading ? (
                isFiltered ? (
                    <EmptyState
                        title={t('patients.noMatches')}
                        description={t('patients.tryDifferentFilters')}
                        actionLabel={t('common.reset')}
                        onAction={clearFilters}
                        actionIcon={<ResetIcon />}
                    />
                ) : (
                    <EmptyState
                        title={t('patients.noPatients')}
                        description={canEdit ? t('patients.addPatient') : undefined}
                        actionLabel={canEdit ? t('patients.addPatient') : undefined}
                        onAction={canEdit ? () => navigate('/patients/new') : undefined}
                    />
                )
            ) : (
                <DataTable<Patient>
                    rows={patients}
                    rowKey={(p) => p._id}
                    rowHref={(p) => `/patients/${p._id}`}
                    columns={columns}
                    actions={(patient) => (
                        <>
                            <Tooltip title={t('common.view')}>
                                <IconButton size="small" onClick={() => navigate(`/patients/${patient._id}`)}>
                                    <ViewIcon fontSize="small" />
                                </IconButton>
                            </Tooltip>
                            {canEdit && (
                                <Tooltip title={t('common.edit')}>
                                    <IconButton size="small" onClick={() => navigate(`/patients/${patient._id}/edit`)}>
                                        <EditIcon fontSize="small" />
                                    </IconButton>
                                </Tooltip>
                            )}
                            {canChangeStatus && (
                                <Tooltip title={t('patients.changeStatus')}>
                                    <IconButton size="small" onClick={(e) => openMenu(e, patient)}>
                                        <MoreIcon fontSize="small" />
                                    </IconButton>
                                </Tooltip>
                            )}
                        </>
                    )}
                    pagination={{
                        count: total,
                        page,
                        rowsPerPage,
                        onPageChange: setPage,
                        onRowsPerPageChange: (n) => {
                            setRowsPerPage(n);
                            setPage(0);
                        },
                    }}
                />
            )}

            <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={closeMenu}>
                {PATIENT_STATUSES.filter((status) => status !== menuPatient?.status).map((status) => (
                    <MenuItem
                        key={status}
                        onClick={() => menuPatient && requestStatusChange(menuPatient, status)}
                    >
                        <ListItemIcon>
                            {status === 'active' ? (
                                <ActivateIcon fontSize="small" color="success" />
                            ) : (
                                <DeactivateIcon fontSize="small" color="action" />
                            )}
                        </ListItemIcon>
                        <ListItemText>{t(`patients.${status}`)}</ListItemText>
                    </MenuItem>
                ))}
            </Menu>

            <PatientStatusDialog
                patientId={pendingStatus?.patient._id ?? null}
                patientName={
                    pendingStatus
                        ? getFullName(pendingStatus.patient.firstName, pendingStatus.patient.lastName, pendingStatus.patient.patronymic)
                        : ''
                }
                status={pendingStatus?.status ?? null}
                onClose={() => setPendingStatus(null)}
            />
        </Box>
    );
};

export default PatientsListPage;
