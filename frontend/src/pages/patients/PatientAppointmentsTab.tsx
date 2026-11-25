import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { Box, Button, Chip } from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { RootState } from '../../store';
import api from '../../api/axios';
import { appointmentsActions } from '../../store/appointments';
import { DataColumn, DataTable, EmptyState, LoadingSpinner, StatusChip } from '../../components/ui';
import AppointmentFormDialog from '../../components/appointments/AppointmentFormDialog';
import { usePermission } from '../../hooks';
import { formatDate, formatTime } from '../../utils/formatters';
import { staffName } from '../../utils/references';
import { appointmentLabel, statusKey } from '../../utils/appointments';
import { Appointment } from '../../types';

const PAGE_SIZE = 20;

type VisitBillingState = 'billed' | 'partly' | 'unbilled';
const BILLING_COLORS: Record<VisitBillingState, 'success' | 'warning' | 'error'> = {
    billed: 'success',
    partly: 'warning',
    unbilled: 'error',
};

/**
 * A patient's appointments, newest first, paginated on the server. Has its
 * own slice of the store: it used to write into the main appointments list,
 * so the Appointments page briefly showed this patient's visits.
 */
const PatientAppointmentsTab: React.FC<{ patientId: string; bookable: boolean }> = ({ patientId, bookable }) => {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const can = usePermission();
    const { byPatient } = useSelector((state: RootState) => state.appointments);
    const loading = useSelector((state: RootState) => state.http.loading.includes('GET_PATIENT_APPOINTMENTS'));
    const [page, setPage] = useState(0);
    const [booking, setBooking] = useState(false);

    useEffect(() => {
        dispatch(appointmentsActions.getPatientAppointments({ patientId, page: page + 1, limit: PAGE_SIZE }));
    }, [dispatch, patientId, page]);

    const rows = byPatient.patientId === patientId ? byPatient.list : [];

    // F16: how far each visit's work is billed (for roles that see billing).
    const seesBilling = can('viewBilling');
    const [billing, setBilling] = useState<Record<string, VisitBillingState>>({});
    useEffect(() => {
        if (!seesBilling) return;
        let cancelled = false;
        api.get(`/billing/patients/${patientId}/visit-billing`)
            .then((res) => {
                const list: { appointmentId: string; state: VisitBillingState }[] = res.data?.data ?? res.data ?? [];
                if (!cancelled) setBilling(Object.fromEntries(list.map((v) => [String(v.appointmentId), v.state])));
            })
            .catch(() => !cancelled && setBilling({}));
        return () => {
            cancelled = true;
        };
    }, [patientId, seesBilling]);

    const columns: DataColumn<Appointment>[] = [
        {
            key: 'dateTime',
            label: t('appointments.dateTime'),
            card: 'title',
            nowrap: true,
            render: (appt) => `${formatDate(appt.startTime)} ${formatTime(appt.startTime)}`,
        },
        { key: 'dentist', label: t('appointments.dentist'), card: 'subtitle', render: (appt) => staffName(appt.dentistId) },
        {
            key: 'visitFor',
            label: t('appointments.visitFor'),
            cellSx: { overflowWrap: 'anywhere' },
            render: (appt) => appointmentLabel(appt),
        },
        {
            key: 'status',
            label: t('common.status'),
            card: 'status',
            render: (appt) => <StatusChip status={appt.status} label={t(statusKey(appt.status))} />,
        },
        ...(seesBilling
            ? [
                  {
                      key: 'billing',
                      label: t('billing.visitBilling'),
                      render: (appt: Appointment) =>
                          billing[appt._id] ? (
                              <Chip
                                  size="small"
                                  variant="outlined"
                                  color={BILLING_COLORS[billing[appt._id]]}
                                  label={t(`billing.visitState.${billing[appt._id]}`)}
                              />
                          ) : null,
                  },
              ]
            : []),
    ];

    return (
        <Box>
            {can('manageAppointments') && bookable && (
                <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2 }}>
                    <Button variant="contained" startIcon={<AddIcon />} onClick={() => setBooking(true)}>
                        {t('appointments.bookAppointment')}
                    </Button>
                </Box>
            )}

            {loading && !rows.length ? (
                <LoadingSpinner />
            ) : !rows.length ? (
                <EmptyState title={t('appointments.noAppointments')} />
            ) : (
                <DataTable<Appointment>
                    rows={rows}
                    rowKey={(appt) => appt._id}
                    rowHref={(appt) => `/appointments/${appt._id}`}
                    columns={columns}
                    pagination={
                        byPatient.total > PAGE_SIZE
                            ? { count: byPatient.total, page, rowsPerPage: PAGE_SIZE, onPageChange: setPage }
                            : undefined
                    }
                />
            )}

            <AppointmentFormDialog open={booking} defaultPatientId={patientId} onClose={() => setBooking(false)} />
        </Box>
    );
};

export default PatientAppointmentsTab;
