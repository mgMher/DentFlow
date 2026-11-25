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
} from '@mui/icons-material';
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
import { formatDate, getFullName, getInitials } from '../../utils/formatters';
import { formatArmenianPhone } from '../../utils/validators';
import { DEFAULT_PAGE_SIZE } from '../../utils/constants';
import { PATIENT_STATUSES, Patient, PatientStatus } from '../../types';
import { usePermission } from '../../hooks';
import PatientStatusDialog from './PatientStatusDialog';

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
    const [statusFilter, setStatusFilter] = useState<PatientStatus | 'all'>('all');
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

    const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const fetchPatients = useCallback(
        (searchValue: string, pageNum: number, limit: number, status: PatientStatus | 'all') => {
            dispatch(
                patientsActions.getPatients({
                    search: searchValue.trim() || undefined,
                    status: status === 'all' ? undefined : status,
                    page: pageNum + 1,
                    limit,
                }),
            );
        },
        [dispatch],
    );

    useEffect(() => {
        fetchPatients(search, page, rowsPerPage, statusFilter);
    }, [page, rowsPerPage, statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        dispatch(patientsActions.getPatientStats());
    }, [dispatch]);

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
            fetchPatients(value, 0, rowsPerPage, statusFilter);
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

    const isFiltered = search.trim() !== '' || statusFilter !== 'all';

    const clearFilters = () => {
        if (debounceTimer.current) clearTimeout(debounceTimer.current);
        setSearch('');
        setStatusFilter('all');
        setPage(0);
        fetchPatients('', 0, rowsPerPage, 'all');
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
            key: 'phone',
            label: t('patients.phone'),
            nowrap: true,
            render: (p) => (p.phone ? formatArmenianPhone(p.phone) : '-'),
        },
        { key: 'email', label: t('patients.email'), hideBelow: 'lg', card: 'hidden', render: (p) => p.email || '-' },
        {
            key: 'gender',
            label: t('patients.gender'),
            hideBelow: 'md',
            card: 'hidden',
            render: (p) => (p.gender ? t(`patients.${p.gender}`) : '-'),
        },
        {
            key: 'lastVisit',
            label: t('patients.lastVisit'),
            nowrap: true,
            render: (p) => (p.lastVisit ? formatDate(p.lastVisit) : '-'),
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
            />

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
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value as PatientStatus | 'all');
                            setPage(0);
                        }}
                        sx={{ minWidth: 180 }}
                    >
                        {statusOptions.map((option) => (
                            <MenuItem key={option.value} value={option.value}>
                                {option.label}
                            </MenuItem>
                        ))}
                    </TextField>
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
