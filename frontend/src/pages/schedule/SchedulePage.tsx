import React, { useEffect, useState } from 'react';
import {
    Box,
    Card,
    CardContent,
    Typography,
    Grid,
    Button,
    IconButton,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    TextField,
    Chip,
    MenuItem,
    Alert,
} from '@mui/material';
import {
    Add as AddIcon,
    Delete as DeleteIcon,
    MeetingRoom as RoomIcon,
    Block as BlockIcon,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import { scheduleActions } from '../../store/schedule';
import { staffActions } from '../../store/staff';
import { httpActions } from '../../store/http';
import { PageHeader, EmptyState, LoadingSpinner, ConfirmDialog, DataTable, DataColumn } from '../../components/ui';
import { formatDate, getFullName } from '../../utils/formatters';
import { staffRefId } from '../../utils/staff';
import { BLOCKED_TIME_REASONS, BlockedTime, BlockedTimeReason, TreatmentRoom, UserProfile } from '../../types';
import { usePermission } from '../../hooks';

/** `BlockedTime.dentistId` comes back populated, so resolve it before rendering. */
const blockedDentistName = (dentist: string | UserProfile): string => {
    if (!dentist || typeof dentist === 'string') return '-';
    return getFullName(dentist.firstName || '', dentist.lastName || '') || '-';
};

const SchedulePage: React.FC = () => {
    const { t } = useTranslation();
    const dispatch = useDispatch();

    const rooms = useSelector((state: RootState) => state.schedule.rooms);
    const dentists = useSelector((state: RootState) => state.staff.dentists);
    const blockedTimes = useSelector((state: RootState) => state.schedule.blockedTimes);
    const loading = useSelector((state: RootState) =>
        state.http.loading.includes('GET_ROOMS') || state.http.loading.includes('GET_BLOCKED'),
    );
    const roomCreateSuccess = useSelector((state: RootState) =>
        state.http.successes.includes('CREATE_ROOM'),
    );
    const blockedCreateSuccess = useSelector((state: RootState) =>
        state.http.successes.includes('CREATE_BLOCKED'),
    );

    const [roomDialogOpen, setRoomDialogOpen] = useState(false);
    const [blockedDialogOpen, setBlockedDialogOpen] = useState(false);
    const [newRoom, setNewRoom] = useState({ name: '', description: '' });
    const [newBlocked, setNewBlocked] = useState<{
        dentistId: string;
        startTime: string;
        endTime: string;
        reason: BlockedTimeReason;
        title: string;
    }>({
        dentistId: '',
        startTime: '',
        endTime: '',
        reason: 'break',
        title: '',
    });
    const [blockedError, setBlockedError] = useState<string | null>(null);
    const [pendingDelete, setPendingDelete] = useState<string | null>(null);
    const can = usePermission();
    const currentUser = useSelector((state: RootState) => state.auth.user);
    const canManageRooms = can('manageRooms');
    // Dentists block only their own time (the API enforces it); assistants only view.
    const isDentist = currentUser?.role === 'dentist';
    const canBlock = can('manageAppointments');
    const savingRoom = useSelector((state: RootState) => state.http.loading.includes('CREATE_ROOM'));
    const savingBlocked = useSelector((state: RootState) => state.http.loading.includes('CREATE_BLOCKED'));
    const blockableDentists = isDentist ? dentists.filter((d) => staffRefId(d) === currentUser?._id) : dentists;

    useEffect(() => {
        dispatch(scheduleActions.getRooms());
        dispatch(scheduleActions.getBlocked());
        dispatch(staffActions.getDentists());
    }, [dispatch]);

    // Preselect the first dentist (a dentist: themselves) once the list arrives.
    useEffect(() => {
        if (!newBlocked.dentistId && blockableDentists.length > 0) {
            setNewBlocked((prev) => ({ ...prev, dentistId: staffRefId(blockableDentists[0]) }));
        }
    }, [blockableDentists.length]); // eslint-disable-line react-hooks/exhaustive-deps

    // Close room dialog on success
    useEffect(() => {
        if (roomCreateSuccess) {
            setRoomDialogOpen(false);
            setNewRoom({ name: '', description: '' });
            dispatch(httpActions.removeSuccess('CREATE_ROOM'));
        }
    }, [roomCreateSuccess, dispatch]);

    // Close blocked time dialog on success
    useEffect(() => {
        if (blockedCreateSuccess) {
            setBlockedDialogOpen(false);
            setBlockedError(null);
            // Keep the dentist selected so several blocks can be added in a row.
            setNewBlocked((prev) => ({
                ...prev,
                startTime: '',
                endTime: '',
                reason: 'break',
                title: '',
            }));
            dispatch(httpActions.removeSuccess('CREATE_BLOCKED'));
        }
    }, [blockedCreateSuccess, dispatch]);

    const handleCreateRoom = () => {
        if (newRoom.name.trim()) {
            dispatch(scheduleActions.createRoom(newRoom));
        }
    };

    const handleCreateBlocked = () => {
        if (!newBlocked.dentistId) {
            setBlockedError(t('schedule.selectDentist'));
            return;
        }
        if (!newBlocked.startTime || !newBlocked.endTime) {
            setBlockedError(t('validation.required'));
            return;
        }
        if (new Date(newBlocked.endTime) <= new Date(newBlocked.startTime)) {
            setBlockedError(t('schedule.endAfterStart'));
            return;
        }

        setBlockedError(null);
        dispatch(
            scheduleActions.createBlocked({
                dentistId: newBlocked.dentistId,
                // datetime-local has no timezone; send an absolute instant.
                startTime: new Date(newBlocked.startTime).toISOString(),
                endTime: new Date(newBlocked.endTime).toISOString(),
                reason: newBlocked.reason,
                title: newBlocked.title.trim() || undefined,
            }),
        );
    };

    const confirmDeleteBlocked = () => {
        if (pendingDelete) dispatch(scheduleActions.deleteBlocked(pendingDelete));
        setPendingDelete(null);
    };

    // Dentists delete only their own blocks.
    const canDeleteBlocked = (bt: BlockedTime) =>
        canBlock &&
        (!isDentist ||
            (typeof bt.dentistId === 'object' ? bt.dentistId?._id : bt.dentistId) === currentUser?._id);

    const roomColumns: DataColumn<TreatmentRoom>[] = [
        { key: 'name', label: t('treatments.name'), card: 'title', render: (room) => room.name },
        {
            key: 'status',
            label: t('common.status'),
            card: 'status',
            render: (room) => (
                <Chip
                    label={room.isActive ? t('common.active') : t('common.inactive')}
                    color={room.isActive ? 'success' : 'default'}
                    size="small"
                />
            ),
        },
    ];

    const blockedColumns: DataColumn<BlockedTime>[] = [
        {
            key: 'dentist',
            label: t('appointments.dentist'),
            card: 'title',
            render: (bt) => blockedDentistName(bt.dentistId),
        },
        {
            key: 'start',
            label: t('appointments.startTime'),
            nowrap: true,
            render: (bt) => formatDate(bt.startTime, 'dd.MM.yyyy HH:mm'),
        },
        {
            key: 'end',
            label: t('appointments.endTime'),
            nowrap: true,
            render: (bt) => formatDate(bt.endTime, 'dd.MM.yyyy HH:mm'),
        },
        {
            key: 'reason',
            label: t('schedule.reason'),
            render: (bt) => (
                <>
                    {bt.reason ? t(`schedule.${bt.reason}`) : '-'}
                    {bt.title && (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                            {bt.title}
                        </Typography>
                    )}
                </>
            ),
        },
    ];

    if (loading && rooms.length === 0) {
        return <LoadingSpinner fullPage />;
    }

    return (
        <Box>
            <PageHeader title={t('nav.schedule')} />

            <Grid container spacing={3}>
                {/* Treatment Rooms */}
                <Grid item xs={12} md={6}>
                    <Card>
                        <CardContent>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                    <RoomIcon color="primary" />
                                    <Typography variant="h6" fontWeight={600}>
                                        {t('settings.rooms')}
                                    </Typography>
                                </Box>
                                {canManageRooms && (
                                    <Button
                                        variant="contained"
                                        size="small"
                                        startIcon={<AddIcon />}
                                        onClick={() => setRoomDialogOpen(true)}
                                    >
                                        {t('common.add')}
                                    </Button>
                                )}
                            </Box>

                            {rooms.length === 0 ? (
                                <EmptyState title={t('common.noData')} />
                            ) : (
                                <DataTable<TreatmentRoom>
                                    rows={rooms}
                                    rowKey={(room) => room._id}
                                    columns={roomColumns}
                                    size="small"
                                    paper={false}
                                />
                            )}
                        </CardContent>
                    </Card>
                </Grid>

                {/* Blocked Times */}
                <Grid item xs={12} md={6}>
                    <Card>
                        <CardContent>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                    <BlockIcon color="error" />
                                    <Typography variant="h6" fontWeight={600}>
                                        {t('schedule.blockedTimes')}
                                    </Typography>
                                </Box>
                                {canBlock && (
                                    <Button
                                        variant="contained"
                                        size="small"
                                        startIcon={<AddIcon />}
                                        onClick={() => setBlockedDialogOpen(true)}
                                    >
                                        {t('common.add')}
                                    </Button>
                                )}
                            </Box>

                            {blockedTimes.length === 0 ? (
                                <EmptyState title={t('schedule.noBlockedTimes')} />
                            ) : (
                                <DataTable<BlockedTime>
                                    rows={blockedTimes}
                                    rowKey={(bt) => bt._id}
                                    columns={blockedColumns}
                                    size="small"
                                    paper={false}
                                    actions={
                                        canBlock
                                            ? (bt) =>
                                                  canDeleteBlocked(bt) && (
                                                      <IconButton
                                                          size="small"
                                                          color="error"
                                                          aria-label={t('common.delete')}
                                                          onClick={() => setPendingDelete(bt._id)}
                                                      >
                                                          <DeleteIcon fontSize="small" />
                                                      </IconButton>
                                                  )
                                            : undefined
                                    }
                                />
                            )}
                        </CardContent>
                    </Card>
                </Grid>
            </Grid>

            {/* Add Room Dialog */}
            <Dialog open={roomDialogOpen} onClose={() => setRoomDialogOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle>{t('common.add')} - {t('settings.rooms')}</DialogTitle>
                <DialogContent>
                    <TextField
                        autoFocus
                        fullWidth
                        label={t('treatments.name')}
                        value={newRoom.name}
                        onChange={(e) => setNewRoom({ ...newRoom, name: e.target.value })}
                        sx={{ mt: 1, mb: 2 }}
                    />
                    <TextField
                        fullWidth
                        label={t('treatments.description')}
                        value={newRoom.description}
                        onChange={(e) => setNewRoom({ ...newRoom, description: e.target.value })}
                        multiline
                        rows={2}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setRoomDialogOpen(false)}>{t('common.cancel')}</Button>
                    <Button variant="contained" onClick={handleCreateRoom} disabled={!newRoom.name.trim() || savingRoom}>
                        {savingRoom ? t('common.loading') : t('common.save')}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Add Blocked Time Dialog */}
            <Dialog open={blockedDialogOpen} onClose={() => setBlockedDialogOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle>{t('schedule.addBlockedTime')}</DialogTitle>
                <DialogContent>
                    {blockedError && (
                        <Alert severity="error" sx={{ mt: 1, mb: 2 }}>
                            {blockedError}
                        </Alert>
                    )}
                    {blockableDentists.length === 0 ? (
                        <Alert severity="info" sx={{ mt: 1 }}>
                            {t('schedule.noDentists')}
                        </Alert>
                    ) : (
                        <TextField
                            select
                            required
                            fullWidth
                            label={t('appointments.dentist')}
                            value={newBlocked.dentistId}
                            onChange={(e) =>
                                setNewBlocked({ ...newBlocked, dentistId: e.target.value })
                            }
                            sx={{ mt: 1, mb: 2 }}
                        >
                            {blockableDentists.map((d: any) => (
                                <MenuItem key={d._id} value={staffRefId(d)}>
                                    {d.lastName} {d.firstName}
                                </MenuItem>
                            ))}
                        </TextField>
                    )}
                    <TextField
                        required
                        fullWidth
                        type="datetime-local"
                        label={t('appointments.startTime')}
                        value={newBlocked.startTime}
                        onChange={(e) => setNewBlocked({ ...newBlocked, startTime: e.target.value })}
                        InputLabelProps={{ shrink: true }}
                        sx={{ mt: 1, mb: 2 }}
                    />
                    <TextField
                        required
                        fullWidth
                        type="datetime-local"
                        label={t('appointments.endTime')}
                        value={newBlocked.endTime}
                        onChange={(e) => setNewBlocked({ ...newBlocked, endTime: e.target.value })}
                        InputLabelProps={{ shrink: true }}
                        sx={{ mb: 2 }}
                    />
                    <TextField
                        select
                        required
                        fullWidth
                        label={t('schedule.reason')}
                        value={newBlocked.reason}
                        onChange={(e) =>
                            setNewBlocked({
                                ...newBlocked,
                                reason: e.target.value as BlockedTimeReason,
                            })
                        }
                        sx={{ mb: 2 }}
                    >
                        {BLOCKED_TIME_REASONS.map((reason) => (
                            <MenuItem key={reason} value={reason}>
                                {t(`schedule.${reason}`)}
                            </MenuItem>
                        ))}
                    </TextField>
                    <TextField
                        fullWidth
                        label={t('schedule.note')}
                        value={newBlocked.title}
                        onChange={(e) => setNewBlocked({ ...newBlocked, title: e.target.value })}
                        multiline
                        rows={2}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setBlockedDialogOpen(false)}>{t('common.cancel')}</Button>
                    <Button
                        variant="contained"
                        onClick={handleCreateBlocked}
                        disabled={blockableDentists.length === 0 || savingBlocked}
                    >
                        {savingBlocked ? t('common.loading') : t('common.save')}
                    </Button>
                </DialogActions>
            </Dialog>

            <ConfirmDialog
                open={!!pendingDelete}
                title={t('schedule.deleteBlockedTime')}
                message={t('schedule.deleteBlockedTimeConfirm')}
                variant="danger"
                onConfirm={confirmDeleteBlocked}
                onCancel={() => setPendingDelete(null)}
            />
        </Box>
    );
};

export default SchedulePage;
