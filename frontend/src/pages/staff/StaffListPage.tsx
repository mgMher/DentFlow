import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Avatar,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    Grid,
    IconButton,
    InputAdornment,
    ListItemIcon,
    ListItemText,
    Menu,
    MenuItem,
    Paper,
    Switch,
    Tab,
    Tabs,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import {
    Edit as EditIcon,
    MoreVert as MoreIcon,
    Search as SearchIcon,
    ToggleOff as DeactivateIcon,
    ToggleOn as ActivateIcon,
    RestartAlt as ResetIcon,
    ForwardToInbox as InviteIcon,
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import api from '../../api/axios';
import { apiErrorMessage } from '../../utils/apiError';
import StaffInviteDialog from '../../components/staff/StaffInviteDialog';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Controller, useForm } from 'react-hook-form';
import { RootState } from '../../store';
import { staffActions } from '../../store/staff';
import {
    EmptyState,
    LoadingSpinner,
    PageHeader,
    StatusChip,
    DataTable,
    DataColumn,
} from '../../components/ui';
import { useHttpState, usePermission } from '../../hooks';
import StaffStatusDialog from './StaffStatusDialog';
import { getFullName, getInitials } from '../../utils/formatters';
import { DEFAULT_PAGE_SIZE } from '../../utils/constants';
import { EMAIL_PATTERN, formatArmenianPhone, isArmenianPhone } from '../../utils/validators';
import {
    DENTIST_SPECIALIZATIONS,
    STAFF_ROLES,
    StaffMember,
    StaffRole,
} from '../../types';
import {
    MIN_PASSWORD_LENGTH,
    StaffCreateFormData,
    emptyStaffCreateForm,
    roleTranslationKey,
    toStaffCreatePayload,
} from './staffForm';

type RoleFilter = StaffRole | 'all';
type StatusFilter = 'active' | 'inactive' | 'all';

const ROLE_TABS: RoleFilter[] = ['all', ...STAFF_ROLES];
const STATUS_FILTERS: StatusFilter[] = ['active', 'inactive', 'all'];

const StaffListPage: React.FC = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const dispatch = useDispatch();

    const { list: staffList, total } = useSelector((state: RootState) => state.staff);
    const loading = useSelector((state: RootState) => state.http.loading.includes('GET_STAFF'));
    const startedLoading = useRef(false);
    if (loading) startedLoading.current = true;
    const can = usePermission();
    const canManageStaff = can('manageStaff');
    const listError = useSelector(
        (state: RootState) => state.http.errors.find((e) => e.type === 'GET_STAFF')?.error,
    );
    const {
        loading: creating,
        error: createError,
        success: createSuccess,
        clearError: clearCreateError,
        clearSuccess: clearCreateSuccess,
    } = useHttpState('CREATE_STAFF');
    const {
        error: statusError,
        success: statusSuccess,
        clearError: clearStatusError,
        clearSuccess: clearStatusSuccess,
    } = useHttpState('UPDATE_STAFF_STATUS');

    const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(DEFAULT_PAGE_SIZE);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
    const [menuMember, setMenuMember] = useState<StaffMember | null>(null);
    const [pendingStatus, setPendingStatus] = useState<{
        member: StaffMember;
        isActive: boolean;
    } | null>(null);

    const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const {
        control,
        handleSubmit,
        watch,
        reset,
        formState: { errors },
    } = useForm<StaffCreateFormData>({ defaultValues: emptyStaffCreateForm, mode: 'onBlur' });

    const selectedRole = watch('role');
    const password = watch('password');
    const inviting = watch('invite');
    const invite = useSelector((state: RootState) => state.staff.invite);

    /** F22: a new link for someone who hasn't joined yet (the old one stops working). */
    const resendInvite = async (member: StaffMember) => {
        closeMenu();
        try {
            const res = await api.post(`/users/${member._id}/invite`);
            const data = res.data?.data ?? res.data;
            dispatch(staffActions.setInvite({ ...data, name: getFullName(member.firstName, member.lastName) }));
        } catch (err) {
            toast.error(apiErrorMessage(err));
        }
    };

    const fetchStaff = useCallback(
        (
            searchValue: string,
            pageNum: number,
            limit: number,
            role: RoleFilter,
            status: StatusFilter,
        ) => {
            dispatch(
                staffActions.getStaff({
                    search: searchValue.trim() || undefined,
                    role: role === 'all' ? undefined : role,
                    status,
                    page: pageNum + 1,
                    limit,
                }),
            );
        },
        [dispatch],
    );

    useEffect(() => {
        fetchStaff(search, page, rowsPerPage, roleFilter, statusFilter);
    }, [page, rowsPerPage, roleFilter, statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

    // Clear the pending debounce when leaving the page.
    useEffect(() => () => {
        if (debounceTimer.current) clearTimeout(debounceTimer.current);
    }, []);

    // The refreshed list is the visible feedback; drop the flag so it does not
    // pile up across changes.
    useEffect(() => {
        if (statusSuccess) clearStatusSuccess();
    }, [statusSuccess, clearStatusSuccess]);

    useEffect(() => {
        if (createSuccess) {
            clearCreateSuccess();
            setDialogOpen(false);
            reset(emptyStaffCreateForm);
        }
    }, [createSuccess, clearCreateSuccess, reset]);

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setSearch(value);

        if (debounceTimer.current) {
            clearTimeout(debounceTimer.current);
        }

        debounceTimer.current = setTimeout(() => {
            setPage(0);
            fetchStaff(value, 0, rowsPerPage, roleFilter, statusFilter);
        }, 400);
    };

    const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
        setRoleFilter(ROLE_TABS[newValue]);
        setPage(0);
    };

    const openDialog = () => {
        clearCreateError();
        reset(emptyStaffCreateForm);
        setDialogOpen(true);
    };

    const closeDialog = () => {
        clearCreateError();
        setDialogOpen(false);
    };

    const onCreate = (data: StaffCreateFormData) => {
        dispatch(staffActions.createStaff(toStaffCreatePayload(data)));
    };

    const openMenu = (event: React.MouseEvent<HTMLElement>, member: StaffMember) => {
        event.stopPropagation();
        setMenuAnchor(event.currentTarget);
        setMenuMember(member);
    };

    const closeMenu = () => {
        setMenuAnchor(null);
        setMenuMember(null);
    };

    const requestStatusChange = (member: StaffMember, isActive: boolean) => {
        closeMenu();
        clearStatusError();
        setPendingStatus({ member, isActive });
    };


    const isFiltered = search.trim() !== '' || roleFilter !== 'all' || statusFilter !== 'active';

    const clearFilters = () => {
        if (debounceTimer.current) clearTimeout(debounceTimer.current);
        setSearch('');
        setRoleFilter('all');
        setStatusFilter('active');
        setPage(0);
        fetchStaff('', 0, rowsPerPage, 'all', 'active');
    };

    const statusOptions = useMemo(
        () =>
            STATUS_FILTERS.map((value) => ({
                value,
                label: value === 'all' ? t('common.all') : t(`common.${value}`),
            })),
        [t],
    );

    const columns: DataColumn<StaffMember>[] = [
        {
            key: 'name',
            label: t('patients.fullName'),
            card: 'title',
            render: (member) => (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Avatar
                        src={member.avatar || undefined}
                        sx={{ width: 36, height: 36, fontSize: 14, bgcolor: 'primary.main' }}
                    >
                        {getInitials(member.firstName, member.lastName)}
                    </Avatar>
                    <Typography variant="body2" sx={{ fontWeight: 'inherit' }}>
                        {getFullName(member.firstName, member.lastName, member.patronymic)}
                    </Typography>
                </Box>
            ),
        },
        {
            key: 'role',
            label: t('staff.role'),
            card: 'subtitle',
            render: (member) => (
                <StatusChip
                    status={member.role === 'dentist' ? 'confirmed' : 'scheduled'}
                    translationPrefix="staff"
                    label={t(`staff.${roleTranslationKey(member.role)}`)}
                />
            ),
        },
        { key: 'email', label: t('patients.email'), hideBelow: 'lg', render: (m) => m.email || '-' },
        {
            key: 'phone',
            label: t('patients.phone'),
            nowrap: true,
            render: (m) => (m.phone ? formatArmenianPhone(m.phone) : '-'),
        },
        {
            key: 'specialization',
            label: t('staff.specialization'),
            hideBelow: 'md',
            render: (m) =>
                m.specialization ? t(`staff.specializations.${m.specialization}`, m.specialization) : '-',
        },
        {
            key: 'status',
            label: t('common.status'),
            card: 'status',
            render: (m) =>
                m.isActive !== false && m.invitedAt ? (
                    <StatusChip status="scheduled" label={t('staffInvite.pending')} />
                ) : (
                    <StatusChip status={m.isActive === false ? 'inactive' : 'active'} translationPrefix="common" />
                ),
        },
    ];

    // Full-page spinner only before the first response, so an empty search
    // result does not unmount the search box while the user is typing.
    const hasLoaded = staffList.length > 0 || (startedLoading.current && !loading);
    if (loading && !hasLoaded) {
        return <LoadingSpinner fullPage />;
    }

    return (
        <Box>
            <PageHeader
                title={t('staff.title')}
                subtitle={`${t('staff.totalStaff')}: ${total}`}
                actionLabel={canManageStaff ? t('staff.addStaff') : undefined}
                onAction={canManageStaff ? openDialog : undefined}
            />

            <Paper sx={{ mb: 2 }}>
                <Tabs
                    value={ROLE_TABS.indexOf(roleFilter)}
                    onChange={handleTabChange}
                    variant="scrollable"
                    scrollButtons="auto"
                    sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}
                >
                    {ROLE_TABS.map((role) => (
                        <Tab
                            key={role}
                            label={
                                role === 'all'
                                    ? t('common.all')
                                    : t(`staff.${roleTranslationKey(role)}`)
                            }
                        />
                    ))}
                </Tabs>
            </Paper>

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
                        label={t('common.status')}
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value as StatusFilter);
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

            {listError && (
                <Typography color="error" sx={{ mb: 2 }}>
                    {listError}
                </Typography>
            )}
            {statusError && (
                <Typography color="error" sx={{ mb: 2 }}>
                    {statusError}
                </Typography>
            )}

            {staffList.length === 0 && !loading ? (
                isFiltered ? (
                    <EmptyState
                        title={t('staff.noMatches')}
                        description={t('staff.tryDifferentFilters')}
                        actionLabel={t('common.reset')}
                        onAction={clearFilters}
                        actionIcon={<ResetIcon />}
                    />
                ) : (
                    <EmptyState
                        title={t('staff.noStaff')}
                        actionLabel={canManageStaff ? t('staff.addStaff') : undefined}
                        onAction={canManageStaff ? openDialog : undefined}
                    />
                )
            ) : (
                <DataTable<StaffMember>
                    rows={staffList}
                    rowKey={(m) => m._id}
                    rowHref={(m) => `/staff/${m._id}`}
                    columns={columns}
                    actions={(member) => (
                        <>
                            <Tooltip title={canManageStaff ? t('common.edit') : t('common.view')}>
                                <IconButton size="small" onClick={() => navigate(`/staff/${member._id}`)}>
                                    <EditIcon fontSize="small" />
                                </IconButton>
                            </Tooltip>
                            {canManageStaff && (
                                <Tooltip title={t('staff.changeStatus')}>
                                    <IconButton size="small" onClick={(e) => openMenu(e, member)}>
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
                        rowsPerPageOptions: [10, 20, 50, 100],
                    }}
                />
            )}

            <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={closeMenu}>
                {menuMember?.invitedAt && menuMember.isActive !== false && (
                    <MenuItem onClick={() => resendInvite(menuMember)}>
                        <ListItemIcon>
                            <InviteIcon fontSize="small" color="primary" />
                        </ListItemIcon>
                        <ListItemText>{t('staffInvite.resend')}</ListItemText>
                    </MenuItem>
                )}
                <MenuItem
                    disabled={menuMember?.isActive !== false}
                    onClick={() => menuMember && requestStatusChange(menuMember, true)}
                >
                    <ListItemIcon>
                        <ActivateIcon fontSize="small" color="success" />
                    </ListItemIcon>
                    <ListItemText>{t('common.activate')}</ListItemText>
                </MenuItem>
                <MenuItem
                    disabled={menuMember?.isActive === false}
                    onClick={() => menuMember && requestStatusChange(menuMember, false)}
                >
                    <ListItemIcon>
                        <DeactivateIcon fontSize="small" color="action" />
                    </ListItemIcon>
                    <ListItemText>{t('common.deactivate')}</ListItemText>
                </MenuItem>
            </Menu>

            <StaffInviteDialog invite={invite} onClose={() => dispatch(staffActions.setInvite(null))} />

            <StaffStatusDialog
                member={pendingStatus?.member ?? null}
                isActive={pendingStatus?.isActive ?? false}
                onClose={() => setPendingStatus(null)}
            />

            {/* Add Staff Dialog */}
            <Dialog open={dialogOpen} onClose={closeDialog} maxWidth="sm" fullWidth>
                <Box component="form" onSubmit={handleSubmit(onCreate)} noValidate>
                    <DialogTitle>{t('staff.addStaff')}</DialogTitle>
                    <DialogContent>
                        {createError && (
                            <Typography color="error" variant="body2" sx={{ mb: 1 }}>
                                {createError}
                            </Typography>
                        )}
                        <Typography variant="caption" color="text.secondary">
                            {t('common.requiredFieldsHint')}
                        </Typography>
                        <Grid container spacing={2} sx={{ mt: 0.5 }}>
                            <Grid item xs={12} md={4}>
                                <Controller
                                    name="firstName"
                                    control={control}
                                    rules={{ required: t('validation.required') }}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            required
                                            fullWidth
                                            size="small"
                                            label={t('patients.firstName')}
                                            error={!!errors.firstName}
                                            helperText={errors.firstName?.message}
                                        />
                                    )}
                                />
                            </Grid>
                            <Grid item xs={12} md={4}>
                                <Controller
                                    name="lastName"
                                    control={control}
                                    rules={{ required: t('validation.required') }}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            required
                                            fullWidth
                                            size="small"
                                            label={t('patients.lastName')}
                                            error={!!errors.lastName}
                                            helperText={errors.lastName?.message}
                                        />
                                    )}
                                />
                            </Grid>
                            <Grid item xs={12} md={4}>
                                <Controller
                                    name="patronymic"
                                    control={control}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            fullWidth
                                            size="small"
                                            label={t('patients.patronymic')}
                                        />
                                    )}
                                />
                            </Grid>
                            <Grid item xs={12} md={6}>
                                <Controller
                                    name="email"
                                    control={control}
                                    rules={{
                                        required: t('validation.required'),
                                        pattern: {
                                            value: EMAIL_PATTERN,
                                            message: t('validation.invalidEmail'),
                                        },
                                    }}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            required
                                            fullWidth
                                            size="small"
                                            type="email"
                                            label={t('patients.email')}
                                            error={!!errors.email}
                                            helperText={
                                                errors.email?.message || t('staff.emailIsLogin')
                                            }
                                        />
                                    )}
                                />
                            </Grid>
                            <Grid item xs={12} md={6}>
                                <Controller
                                    name="phone"
                                    control={control}
                                    rules={{
                                        validate: (value) =>
                                            !value.trim() ||
                                            isArmenianPhone(value) ||
                                            t('validation.invalidArmenianPhone'),
                                    }}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            fullWidth
                                            size="small"
                                            label={t('patients.phone')}
                                            placeholder="+374 93 123456"
                                            error={!!errors.phone}
                                            helperText={
                                                errors.phone?.message ||
                                                t('validation.invalidArmenianPhone')
                                            }
                                        />
                                    )}
                                />
                            </Grid>
                            {/* F22: by default they get a link and choose their own password. */}
                            <Grid item xs={12}>
                                <Controller
                                    name="invite"
                                    control={control}
                                    render={({ field }) => (
                                        <FormControlLabel
                                            control={<Switch checked={field.value} onChange={(e) => field.onChange(e.target.checked)} />}
                                            label={t('staffInvite.byLink')}
                                        />
                                    )}
                                />
                                <Typography variant="caption" color="text.secondary" component="div">
                                    {inviting ? t('staffInvite.byLinkHint') : t('staffInvite.setPasswordHint')}
                                </Typography>
                            </Grid>
                            {!inviting && (
                                <>
                            <Grid item xs={12} md={6}>
                                <Controller
                                    name="password"
                                    control={control}
                                    rules={{
                                        required: !inviting && t('validation.required'),
                                        minLength: {
                                            value: MIN_PASSWORD_LENGTH,
                                            message: t('validation.passwordMin'),
                                        },
                                    }}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            required
                                            fullWidth
                                            size="small"
                                            type="password"
                                            autoComplete="new-password"
                                            label={t('auth.password')}
                                            error={!!errors.password}
                                            helperText={
                                                errors.password?.message ||
                                                t('validation.passwordMin')
                                            }
                                        />
                                    )}
                                />
                            </Grid>
                            <Grid item xs={12} md={6}>
                                <Controller
                                    name="confirmPassword"
                                    control={control}
                                    rules={{
                                        required: !inviting && t('validation.required'),
                                        validate: (value) =>
                                            inviting || value === password || t('validation.passwordMatch'),
                                    }}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            required
                                            fullWidth
                                            size="small"
                                            type="password"
                                            autoComplete="new-password"
                                            label={t('auth.confirmPassword')}
                                            error={!!errors.confirmPassword}
                                            helperText={errors.confirmPassword?.message}
                                        />
                                    )}
                                />
                            </Grid>
                                </>
                            )}
                            <Grid item xs={12} md={6}>
                                <Controller
                                    name="role"
                                    control={control}
                                    rules={{ required: t('validation.required') }}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            select
                                            required
                                            fullWidth
                                            size="small"
                                            label={t('staff.role')}
                                            error={!!errors.role}
                                            helperText={errors.role?.message}
                                        >
                                            {STAFF_ROLES.map((role) => (
                                                <MenuItem key={role} value={role}>
                                                    {t(`staff.${roleTranslationKey(role)}`)}
                                                </MenuItem>
                                            ))}
                                        </TextField>
                                    )}
                                />
                            </Grid>
                            {selectedRole === 'dentist' && (
                                <Grid item xs={12} md={6}>
                                    <Controller
                                        name="specialization"
                                        control={control}
                                        rules={{ required: t('validation.required') }}
                                        render={({ field }) => (
                                            <TextField
                                                {...field}
                                                select
                                                required
                                                fullWidth
                                                size="small"
                                                label={t('staff.specialization')}
                                                error={!!errors.specialization}
                                                helperText={errors.specialization?.message}
                                            >
                                                {DENTIST_SPECIALIZATIONS.map((spec) => (
                                                    <MenuItem key={spec} value={spec}>
                                                        {t(`staff.specializations.${spec}`)}
                                                    </MenuItem>
                                                ))}
                                            </TextField>
                                        )}
                                    />
                                </Grid>
                            )}
                            <Grid item xs={12} md={selectedRole === 'dentist' ? 12 : 6}>
                                <Controller
                                    name="licenseNumber"
                                    control={control}
                                    render={({ field }) => (
                                        <TextField
                                            {...field}
                                            fullWidth
                                            size="small"
                                            label={t('staff.licenseNumber')}
                                        />
                                    )}
                                />
                            </Grid>
                        </Grid>
                    </DialogContent>
                    <DialogActions sx={{ px: 3, pb: 2 }}>
                        <Button onClick={closeDialog} color="inherit">
                            {t('common.cancel')}
                        </Button>
                        <Button type="submit" variant="contained" disabled={creating}>
                            {creating ? t('common.loading') : t('common.save')}
                        </Button>
                    </DialogActions>
                </Box>
            </Dialog>
        </Box>
    );
};

export default StaffListPage;
