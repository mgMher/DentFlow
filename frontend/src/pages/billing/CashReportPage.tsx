import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
    Alert,
    Box,
    Button,
    Chip,
    Grid,
    IconButton,
    InputAdornment,
    Paper,
    TextField,
    Typography,
} from '@mui/material';
import {
    AccountBalanceWallet as CashIcon,
    ChevronLeft as PrevIcon,
    ChevronRight as NextIcon,
    Lock as CloseIcon,
    Payments as ReceivedIcon,
    Print as PrintIcon,
    Replay as RefundIcon,
    Savings as NetIcon,
    Today as TodayIcon,
} from '@mui/icons-material';
import { addDays, format, parseISO } from 'date-fns';
import { toast } from 'react-toastify';
import api from '../../api/axios';
import { DataColumn, DataTable, LoadingSpinner, PageHeader, StatCard } from '../../components/ui';
import BillingNav from '../../components/billing/BillingNav';
import { usePermission } from '../../hooks';
import { CashReport, CashReportLine } from '../../types';
import { apiErrorMessage } from '../../utils/apiError';
import { fitsCurrency, minorDigits, paymentMethodKey } from '../../utils/billing';
import { formatCurrency, formatDate, formatDateTime, formatTime } from '../../utils/formatters';
import { patientName, staffName } from '../../utils/references';
import { toLocalDateString } from '../../utils/dates';

const unwrap = (res: { data: any }) => res.data?.data ?? res.data;
type MethodRow = CashReport['byMethod'][number];
type CashierRow = CashReport['byCashier'][number];

/**
 * The day's money (F5 "Z-report"): received and refunded by method and by
 * cashier, the cash that should be in the drawer, and closing the day with
 * the cash actually counted.
 */
const CashReportPage: React.FC = () => {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const can = usePermission();
    const today = toLocalDateString();
    const [date, setDate] = useState(today);
    const [report, setReport] = useState<CashReport | null>(null);
    const [counted, setCounted] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        setError(null);
        try {
            setReport(unwrap(await api.get('/billing/cash-report', { params: { date } })));
        } catch (err) {
            setError(apiErrorMessage(err));
        }
    }, [date]);

    useEffect(() => {
        setReport(null);
        setCounted('');
        setNote('');
        load();
    }, [load]);

    const shift = (days: number) => setDate(format(addDays(parseISO(date), days), 'yyyy-MM-dd'));
    const money = (n: number) => formatCurrency(n, report?.currency);
    const digits = minorDigits(report?.currency ?? 'AMD');
    const countedValue = counted.trim() === '' ? NaN : Number(counted);
    const countedOk = Number.isFinite(countedValue) && countedValue >= 0 && fitsCurrency(countedValue, digits);

    const close = async () => {
        if (!countedOk) return;
        setBusy(true);
        try {
            setReport(
                unwrap(
                    await api.post('/billing/cash-report/close', {
                        date,
                        countedCash: countedValue,
                        note: note.trim() || undefined,
                    }),
                ),
            );
            toast.success(t('cash.closed'));
        } catch (err) {
            setError(apiErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };
    const reopen = async () => {
        setBusy(true);
        try {
            setReport(unwrap(await api.delete(`/billing/cash-report/${date}/close`)));
            toast.success(t('cash.reopened'));
        } catch (err) {
            setError(apiErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const lineColumns = (refunds: boolean): DataColumn<CashReportLine>[] => [
        { key: 'time', label: t('cash.time'), nowrap: true, card: 'subtitle', render: (l) => formatTime(l.at) },
        { key: 'patient', label: t('cash.patient'), card: 'title', render: (l) => patientName(l.patient as any) },
        {
            key: 'invoice',
            label: t('billing.invoice'),
            nowrap: true,
            render: (l) =>
                l.invoiceId ? (
                    <Button size="small" sx={{ p: 0, minWidth: 0 }} onClick={() => navigate(`/billing/${l.invoiceId}`)}>
                        {l.invoiceNumber}
                    </Button>
                ) : (
                    <Typography variant="body2" color="text.secondary">
                        {t('cash.onAccount')}
                    </Typography>
                ),
        },
        { key: 'method', label: t('billing.paymentMethod'), render: (l) => t(paymentMethodKey(l.method)) },
        {
            key: 'amount',
            label: t('billing.amount'),
            align: 'right',
            // One line in the table; the "refunded later" chip may wrap on a phone card.
            cellSx: { whiteSpace: 'nowrap' },
            render: (l) => (
                <>
                    <Box component="span" sx={{ whiteSpace: 'nowrap' }}>{money(l.amount)}</Box>
                    {!refunds && l.refunded && <Chip size="small" label={t('cash.refundedLater')} sx={{ ml: 1 }} />}
                </>
            ),
        },
        ...(refunds
            ? []
            : [{ key: 'fiscal', label: t('fiscal.column'), nowrap: true, render: (l: CashReportLine) => l.fiscalNumber ?? '—' }]),
        {
            key: 'by',
            label: refunds ? t('cash.refundedBy') : t('cash.cashier'),
            card: refunds ? 'field' : 'hidden',
            render: (l) => l.by,
        },
    ];

    // Lines with an invoice open it; payments on account have no page to open.
    const lineTable = (lines: CashReportLine[], refunds = false) => (
        <DataTable<CashReportLine>
            paper={false}
            size="small"
            rows={lines}
            rowKey={(l) => `${l._id}-${refunds ? 'r' : 'p'}`}
            rowHref={(l) => (l.invoiceId ? `/billing/${l.invoiceId}` : undefined)}
            rowSx={(l) => (l.invoiceId ? undefined : { cursor: 'default' })}
            columns={lineColumns(refunds)}
        />
    );

    const methodColumns: DataColumn<MethodRow>[] = [
        {
            key: 'method',
            label: t('billing.paymentMethod'),
            card: 'title',
            render: (m) => `${t(paymentMethodKey(m.method))} (${m.count})`,
        },
        { key: 'received', label: t('cash.received'), align: 'right', nowrap: true, render: (m) => money(m.received) },
        {
            key: 'refunded',
            label: t('cash.refunded'),
            align: 'right',
            nowrap: true,
            render: (m) => (m.refunded ? money(m.refunded) : '—'),
        },
        {
            key: 'net',
            label: t('cash.net'),
            align: 'right',
            nowrap: true,
            cellSx: { fontWeight: 600 },
            render: (m) => money(m.net),
        },
    ];

    const cashierColumns: DataColumn<CashierRow>[] = [
        { key: 'name', label: t('cash.cashier'), card: 'title', render: (c) => c.name || '—' },
        { key: 'received', label: t('cash.received'), align: 'right', nowrap: true, render: (c) => money(c.received) },
        {
            key: 'refunded',
            label: t('cash.refunded'),
            align: 'right',
            nowrap: true,
            render: (c) => (c.refunded ? money(c.refunded) : '—'),
        },
        {
            key: 'cash',
            label: t('cash.cashNet'),
            align: 'right',
            nowrap: true,
            cellSx: { fontWeight: 600 },
            render: (c) => money(c.cash),
        },
    ];

    return (
        <Box>
            <Box sx={{ displayPrint: 'none' }}>
                <PageHeader title={t('billing.title')} />
                <BillingNav />
            </Box>

            <Paper
                sx={{
                    p: 2,
                    mb: 2,
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 1,
                    alignItems: 'center',
                    displayPrint: 'none',
                }}
            >
                <IconButton onClick={() => shift(-1)} aria-label={t('common.previous')}>
                    <PrevIcon />
                </IconButton>
                <TextField
                    type="date"
                    size="small"
                    value={date}
                    onChange={(e) => e.target.value && setDate(e.target.value)}
                    inputProps={{ max: today, 'aria-label': t('common.date') }}
                />
                <IconButton onClick={() => shift(1)} disabled={date >= today} aria-label={t('common.next')}>
                    <NextIcon />
                </IconButton>
                <Button startIcon={<TodayIcon />} onClick={() => setDate(today)} disabled={date === today}>
                    {t('appointments.today')}
                </Button>
                <Box sx={{ flex: 1 }} />
                <Button variant="outlined" startIcon={<PrintIcon />} onClick={() => window.print()} disabled={!report}>
                    {t('cash.print')}
                </Button>
            </Paper>

            <Typography variant="h5" sx={{ display: 'none', displayPrint: 'block', mb: 2 }}>
                {t('cash.title')} — {formatDate(date, 'dd.MM.yyyy', i18n.language)}
            </Typography>

            {error && (
                <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
                    {error}
                </Alert>
            )}
            {!report ? (
                <LoadingSpinner />
            ) : (
                <>
                    {report.totals.fiscalMissing > 0 && (
                        <Alert
                            severity="warning"
                            sx={{ mb: 2, displayPrint: 'none' }}
                            action={
                                <Button color="inherit" size="small" onClick={() => navigate(`/billing/fiscal?from=${date}&to=${date}`)}>
                                    {t('fiscal.fillIn')}
                                </Button>
                            }
                        >
                            {t('fiscal.missingOnDay', { count: report.totals.fiscalMissing })}
                        </Alert>
                    )}
                    <Grid container spacing={2} sx={{ mb: 2 }}>
                        <Grid item xs={12} sm={6} lg={3}>
                            <StatCard
                                title={t('cash.received')}
                                value={money(report.totals.received)}
                                icon={<ReceivedIcon />}
                                color="#38A169"
                                caption={{
                                    text: [
                                        t('reports.paymentsCount', { count: report.totals.count }),
                                        report.totals.onAccount
                                            ? t('reports.onAccount', {
                                                  amount: money(report.totals.onAccount),
                                              })
                                            : '',
                                    ]
                                        .filter(Boolean)
                                        .join(' · '),
                                }}
                            />
                        </Grid>
                        <Grid item xs={12} sm={6} lg={3}>
                            <StatCard
                                title={t('cash.refunded')}
                                value={money(report.totals.refunded)}
                                icon={<RefundIcon />}
                                color="#E53E3E"
                            />
                        </Grid>
                        <Grid item xs={12} sm={6} lg={3}>
                            <StatCard title={t('cash.net')} value={money(report.totals.net)} icon={<NetIcon />} color="#3182CE" />
                        </Grid>
                        <Grid item xs={12} sm={6} lg={3}>
                            <StatCard
                                title={t('cash.expectedCash')}
                                value={money(report.expectedCash)}
                                icon={<CashIcon />}
                                color="#0B5E6E"
                            />
                        </Grid>
                    </Grid>

                    <Grid container spacing={2} sx={{ mb: 2 }}>
                        <Grid item xs={12} lg={6}>
                            <Paper sx={{ p: 2, height: '100%' }}>
                                <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                                    {t('cash.byMethod')}
                                </Typography>
                                <DataTable<MethodRow>
                                    paper={false}
                                    size="small"
                                    rows={report.byMethod}
                                    rowKey={(m) => m.method}
                                    columns={methodColumns}
                                />
                            </Paper>
                        </Grid>
                        <Grid item xs={12} lg={6}>
                            <Paper sx={{ p: 2, height: '100%' }}>
                                <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                                    {t('cash.byCashier')}
                                </Typography>
                                {!report.byCashier.length ? (
                                    <Typography variant="body2" color="text.secondary">
                                        {t('cash.nothing')}
                                    </Typography>
                                ) : (
                                    <DataTable<CashierRow>
                                        paper={false}
                                        size="small"
                                        rows={report.byCashier}
                                        rowKey={(c) => c.name}
                                        columns={cashierColumns}
                                    />
                                )}
                            </Paper>
                        </Grid>
                    </Grid>

                    <Paper sx={{ p: 2, mb: 2 }}>
                        <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                            {t('cash.closeTitle')}
                        </Typography>
                        {report.closure ? (
                            <Box>
                                {report.closure.changed && (
                                    <Alert severity="warning" sx={{ mb: 2 }}>
                                        {t('cash.changedSinceClosing')}
                                    </Alert>
                                )}
                                <Box sx={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                    <Box>
                                        <Typography variant="caption" color="text.secondary">
                                            {t('cash.counted')}
                                        </Typography>
                                        <Typography fontWeight={600}>{money(report.closure.countedCash)}</Typography>
                                    </Box>
                                    <Box>
                                        <Typography variant="caption" color="text.secondary">
                                            {t('cash.expectedAtClosing')}
                                        </Typography>
                                        <Typography fontWeight={600}>{money(report.closure.expectedCash)}</Typography>
                                    </Box>
                                    <Box>
                                        <Typography variant="caption" color="text.secondary">
                                            {t('cash.difference')}
                                        </Typography>
                                        <Typography
                                            fontWeight={700}
                                            color={
                                                report.closure.difference < 0
                                                    ? 'error.main'
                                                    : report.closure.difference > 0
                                                      ? 'warning.main'
                                                      : 'success.main'
                                            }
                                        >
                                            {money(report.closure.difference)}
                                        </Typography>
                                    </Box>
                                </Box>
                                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                                    {t('cash.closedBy', {
                                        name: staffName(report.closure.closedBy),
                                        date: formatDateTime(report.closure.closedAt, i18n.language),
                                    })}
                                    {report.closure.note && ` — ${report.closure.note}`}
                                </Typography>
                                {can('billingAdmin') && (
                                    <Button size="small" sx={{ mt: 1, displayPrint: 'none' }} disabled={busy} onClick={reopen}>
                                        {t('cash.reopen')}
                                    </Button>
                                )}
                            </Box>
                        ) : (
                            <Box
                                sx={{
                                    display: 'flex',
                                    gap: 2,
                                    flexWrap: 'wrap',
                                    alignItems: 'flex-start',
                                    displayPrint: 'none',
                                }}
                            >
                                <TextField
                                    size="small"
                                    type="number"
                                    label={t('cash.counted')}
                                    value={counted}
                                    onChange={(e) => setCounted(e.target.value)}
                                    error={counted !== '' && !countedOk}
                                    helperText={
                                        countedOk
                                            ? `${t('cash.difference')}: ${money(Math.round((countedValue - report.expectedCash) * 10 ** digits) / 10 ** digits)}`
                                            : t('cash.countHint')
                                    }
                                    InputProps={{
                                        endAdornment: <InputAdornment position="end">{report.currency}</InputAdornment>,
                                    }}
                                    inputProps={{ min: 0 }}
                                />
                                <TextField
                                    size="small"
                                    label={t('cash.note')}
                                    value={note}
                                    onChange={(e) => setNote(e.target.value)}
                                    sx={{ minWidth: 240, flex: 1 }}
                                    inputProps={{ maxLength: 1000 }}
                                />
                                <Button
                                    variant="contained"
                                    startIcon={<CloseIcon />}
                                    disabled={!countedOk || busy}
                                    onClick={close}
                                >
                                    {t('cash.closeDay')}
                                </Button>
                            </Box>
                        )}
                    </Paper>

                    <Paper sx={{ p: 2, mb: 2 }}>
                        <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                            {t('cash.payments')}
                        </Typography>
                        {report.payments.length ? (
                            lineTable(report.payments)
                        ) : (
                            <Typography variant="body2" color="text.secondary">
                                {t('cash.nothing')}
                            </Typography>
                        )}
                    </Paper>
                    {report.refunds.length > 0 && (
                        <Paper sx={{ p: 2 }}>
                            <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                                {t('cash.refunds')}
                            </Typography>
                            {lineTable(report.refunds, true)}
                        </Paper>
                    )}
                </>
            )}
        </Box>
    );
};

export default CashReportPage;
