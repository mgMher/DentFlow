import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Alert, Box, Button } from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { RootState } from '../../store';
import { billingActions } from '../../store/billing';
import { DataColumn, DataTable, EmptyState, LoadingSpinner } from '../../components/ui';
import InvoiceStatusChip from '../../components/billing/InvoiceStatusChip';
import PatientAccountPanel from '../../components/billing/PatientAccountPanel';
import { usePermission } from '../../hooks';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { Invoice } from '../../types';

const PAGE_SIZE = 20;

/**
 * The patient's invoices and what they owe. Drafts and cancelled invoices
 * are not debt (the old tab added cancelled invoices to the balance).
 */
const PatientBillingTab: React.FC<{ patientId: string; billable: boolean }> = ({ patientId, billable }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const can = usePermission();
    const { byPatient } = useSelector((state: RootState) => state.billing);
    const loading = useSelector((state: RootState) => state.http.loading.includes('GET_PATIENT_INVOICES'));
    const [page, setPage] = useState(0);

    useEffect(() => {
        dispatch(billingActions.getPatientInvoices({ patientId, page: page + 1, limit: PAGE_SIZE }));
    }, [dispatch, patientId, page]);

    useEffect(() => {
        dispatch(billingActions.getPatientSummary(patientId));
    }, [dispatch, patientId]);

    const mine = byPatient.query?.patientId === patientId;
    const rows = mine ? byPatient.items : [];
    const summary = byPatient.summary?.patientId === patientId ? byPatient.summary : null;
    const canCreate = can('manageBilling') && billable;

    const columns: DataColumn<Invoice>[] = [
        { key: 'number', label: t('billing.invoiceNumber'), card: 'title', nowrap: true, render: (inv) => inv.invoiceNumber },
        { key: 'date', label: t('common.date'), card: 'subtitle', nowrap: true, render: (inv) => formatDate(inv.createdAt) },
        {
            key: 'total',
            label: t('billing.totalAmount'),
            align: 'right',
            nowrap: true,
            render: (inv) => formatCurrency(inv.totalAmount, inv.currency),
        },
        {
            key: 'paid',
            label: t('billing.paidAmount'),
            align: 'right',
            nowrap: true,
            render: (inv) => formatCurrency(inv.paidAmount, inv.currency),
        },
        {
            key: 'balance',
            label: t('billing.balance'),
            align: 'right',
            nowrap: true,
            render: (inv) => (['cancelled', 'draft'].includes(inv.status) ? '—' : formatCurrency(inv.balance, inv.currency)),
        },
        { key: 'status', label: t('common.status'), card: 'status', render: (inv) => <InvoiceStatusChip invoice={inv} /> },
    ];

    return (
        <Box>
            <PatientAccountPanel
                patientId={patientId}
                onChange={() => {
                    dispatch(billingActions.getPatientInvoices({ patientId, page: page + 1, limit: PAGE_SIZE }));
                    dispatch(billingActions.getPatientSummary(patientId));
                }}
            />

            {(canCreate || (summary?.unbilledTreatments ?? 0) > 0) && (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', mb: 2 }}>
                    {(summary?.unbilledTreatments ?? 0) > 0 && (
                        <Alert severity="info" sx={{ flex: 1, py: 0 }}>
                            {t('billing.unbilledCount', { count: summary!.unbilledTreatments })}
                        </Alert>
                    )}
                    {canCreate && (
                        <Button
                            variant="contained"
                            startIcon={<AddIcon />}
                            sx={{ ml: 'auto' }}
                            onClick={() => navigate(`/billing/new?patientId=${patientId}`)}
                        >
                            {t('billing.createInvoice')}
                        </Button>
                    )}
                </Box>
            )}

            {loading && !rows.length ? (
                <LoadingSpinner />
            ) : !rows.length ? (
                <EmptyState title={t('billing.noInvoices')} />
            ) : (
                <DataTable<Invoice>
                    rows={rows}
                    rowKey={(inv) => inv._id}
                    rowHref={(inv) => `/billing/${inv._id}`}
                    columns={columns}
                    pagination={
                        byPatient.total > PAGE_SIZE
                            ? { count: byPatient.total, page, rowsPerPage: PAGE_SIZE, onPageChange: setPage }
                            : undefined
                    }
                />
            )}
        </Box>
    );
};

export default PatientBillingTab;
