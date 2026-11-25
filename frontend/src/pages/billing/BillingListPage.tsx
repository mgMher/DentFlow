import React, { useEffect, useState } from 'react';
import { Box, Paper, Tabs, Tab, TextField, InputAdornment } from '@mui/material';
import { Search as SearchIcon } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import { billingActions, InvoiceStatusFilter } from '../../store/billing';
import { PageHeader, EmptyState, LoadingSpinner, DataTable, DataColumn } from '../../components/ui';
import BillingNav from '../../components/billing/BillingNav';
import InvoiceStatusChip from '../../components/billing/InvoiceStatusChip';
import { usePermission } from '../../hooks';
import { formatDate, formatCurrency } from '../../utils/formatters';
import { patientName } from '../../utils/references';
import { DEFAULT_PAGE_SIZE } from '../../utils/constants';
import { Invoice } from '../../types';

const STATUS_TABS: Array<InvoiceStatusFilter | 'all'> = ['all', 'draft', 'issued', 'partial', 'overdue', 'paid', 'cancelled'];

/** All invoices; status, search and pages run on the server. */
const BillingListPage: React.FC = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const can = usePermission();

    const { items: invoices, total } = useSelector((state: RootState) => state.billing.list);
    const loading = useSelector((state: RootState) => state.http.loading.includes('GET_INVOICES'));
    const loadError = useSelector((state: RootState) => state.http.errors.find((e) => e.type === 'GET_INVOICES'));

    const [statusFilter, setStatusFilter] = useState<InvoiceStatusFilter | 'all'>('all');
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(DEFAULT_PAGE_SIZE);

    // Typing waits a moment before searching, so each keystroke is not a request.
    useEffect(() => {
        const timer = setTimeout(() => {
            setSearch(searchInput.trim());
            setPage(0);
        }, 350);
        return () => clearTimeout(timer);
    }, [searchInput]);

    useEffect(() => {
        dispatch(
            billingActions.getInvoices({
                search: search || undefined,
                page: page + 1,
                limit: rowsPerPage,
                status: statusFilter === 'all' ? undefined : statusFilter,
            }),
        );
    }, [dispatch, search, page, rowsPerPage, statusFilter]);

    const canCreate = can('manageBilling');
    const filtered = !!search || statusFilter !== 'all';

    const columns: DataColumn<Invoice>[] = [
        {
            key: 'number',
            label: t('billing.invoiceNumber'),
            card: 'title',
            nowrap: true,
            cellSx: { fontWeight: 600 },
            render: (invoice) => invoice.invoiceNumber,
        },
        { key: 'patient', label: t('billing.patient'), card: 'subtitle', render: (invoice) => patientName(invoice.patientId) },
        {
            key: 'date',
            label: t('common.date'),
            nowrap: true,
            card: 'hidden',
            hideBelow: 'md',
            render: (invoice) => formatDate(invoice.createdAt),
        },
        {
            key: 'dueDate',
            label: t('billing.dueDate'),
            nowrap: true,
            render: (invoice) => (invoice.dueDate ? formatDate(invoice.dueDate) : '—'),
        },
        {
            key: 'total',
            label: t('billing.totalAmount'),
            align: 'right',
            nowrap: true,
            render: (invoice) => formatCurrency(invoice.totalAmount, invoice.currency),
        },
        {
            key: 'paid',
            label: t('billing.paidAmount'),
            align: 'right',
            nowrap: true,
            card: 'hidden',
            hideBelow: 'md',
            render: (invoice) => formatCurrency(invoice.paidAmount, invoice.currency),
        },
        {
            key: 'balance',
            label: t('billing.balance'),
            align: 'right',
            nowrap: true,
            cellSx: { fontWeight: 600 },
            render: (invoice) =>
                invoice.status === 'cancelled' ? '—' : formatCurrency(invoice.balance, invoice.currency),
        },
        { key: 'status', label: t('common.status'), card: 'status', render: (invoice) => <InvoiceStatusChip invoice={invoice} /> },
    ];

    if (loading && invoices.length === 0 && !filtered && page === 0) {
        return <LoadingSpinner fullPage />;
    }

    return (
        <Box>
            <PageHeader
                title={t('billing.title')}
                actionLabel={canCreate ? t('billing.createInvoice') : undefined}
                onAction={canCreate ? () => navigate('/billing/new') : undefined}
            />
            <BillingNav />

            <Paper sx={{ mb: 2 }}>
                <Tabs
                    value={STATUS_TABS.indexOf(statusFilter)}
                    onChange={(_, index: number) => {
                        setStatusFilter(STATUS_TABS[index]);
                        setPage(0);
                    }}
                    variant="scrollable"
                    scrollButtons="auto"
                    allowScrollButtonsMobile
                    sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}
                >
                    {STATUS_TABS.map((status) => (
                        <Tab key={status} label={status === 'all' ? t('common.all') : t(`billing.${status}`)} />
                    ))}
                </Tabs>
            </Paper>

            <Paper sx={{ mb: 2, p: 2 }}>
                <TextField
                    fullWidth
                    size="small"
                    placeholder={t('billing.searchPlaceholder')}
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    inputProps={{ maxLength: 100, 'aria-label': t('common.search') }}
                    InputProps={{
                        startAdornment: (
                            <InputAdornment position="start">
                                <SearchIcon color="action" />
                            </InputAdornment>
                        ),
                    }}
                />
            </Paper>

            {loadError && !invoices.length ? (
                <EmptyState title={loadError.error} />
            ) : invoices.length === 0 && !loading ? (
                <EmptyState
                    title={t('billing.noInvoices')}
                    actionLabel={canCreate && !filtered ? t('billing.createInvoice') : undefined}
                    onAction={canCreate && !filtered ? () => navigate('/billing/new') : undefined}
                />
            ) : (
                <DataTable<Invoice>
                    rows={invoices}
                    rowKey={(invoice) => invoice._id}
                    rowHref={(invoice) => `/billing/${invoice._id}`}
                    columns={columns}
                    pagination={{
                        count: total,
                        page,
                        rowsPerPage,
                        onPageChange: setPage,
                        onRowsPerPageChange: (n) => {
                            setRowsPerPage(n);
                            setPage(0);
                        },
                        rowsPerPageOptions: [10, 20, 50],
                    }}
                />
            )}
        </Box>
    );
};

export default BillingListPage;
