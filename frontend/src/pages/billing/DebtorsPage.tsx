import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
    Alert,
    Box,
    Button,
    Chip,
    FormControlLabel,
    Grid,
    MenuItem,
    Paper,
    Switch,
    TextField,
    Typography,
} from '@mui/material';
import api from '../../api/axios';
import { DataColumn, DataTable, EmptyState, LoadingSpinner, PageHeader } from '../../components/ui';
import BillingNav from '../../components/billing/BillingNav';
import { DebtAgeBucket, Debtor, DebtorsReport, UnbilledWorkReport } from '../../types';
import { apiErrorMessage } from '../../utils/apiError';
import { formatArmenianPhone } from '../../utils/validators';
import { formatCurrency, formatDate, getFullName } from '../../utils/formatters';

const BUCKETS: DebtAgeBucket[] = ['0_30', '31_60', '61_90', '90_plus'];
const BUCKET_COLORS: Record<DebtAgeBucket, string> = { '0_30': '#3182CE', '31_60': '#ED8936', '61_90': '#DD6B20', '90_plus': '#E53E3E' };
type UnbilledRow = UnbilledWorkReport['patients'][number];
// One line in the table; on a phone card the value may wrap instead of overflowing.
const NOWRAP_CELL = { whiteSpace: 'nowrap' } as const;

/** Who owes money (F5): open invoices minus credit, by age of debt. */
const DebtorsPage: React.FC = () => {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const [overdueOnly, setOverdueOnly] = useState(false);
    const [minAmount, setMinAmount] = useState('');
    const [sort, setSort] = useState<'amount' | 'age'>('amount');
    const [report, setReport] = useState<DebtorsReport | null>(null);
    const [error, setError] = useState<string | null>(null);
    // F16: work done but not invoiced yet — reception's to-do list.
    const [unbilled, setUnbilled] = useState<UnbilledWorkReport | null>(null);
    useEffect(() => {
        api.get('/billing/unbilled-work')
            .then((res) => setUnbilled(res.data?.data ?? res.data))
            .catch(() => setUnbilled(null));
    }, []);

    useEffect(() => {
        let cancelled = false;
        const min = Number(minAmount);
        const timer = setTimeout(() => {
            api.get('/billing/debtors', {
                params: { sort, ...(overdueOnly ? { overdueOnly: true } : {}), ...(minAmount && min > 0 ? { minAmount: min } : {}) },
            })
                .then((res) => !cancelled && setReport(res.data?.data ?? res.data))
                .catch((err) => !cancelled && setError(apiErrorMessage(err)));
        }, 250);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [overdueOnly, minAmount, sort]);

    const money = (n: number) => formatCurrency(n, report?.currency);
    const unbilledHref = (u: UnbilledRow) => `/billing/new?patientId=${u.patient._id}`;

    const unbilledColumns: DataColumn<UnbilledRow>[] = [
        {
            key: 'patient',
            label: t('cash.patient'),
            card: 'title',
            width: '100%',
            render: (u) => (
                <>
                    <Typography variant="body2" fontWeight={600}>
                        {getFullName(u.patient.firstName, u.patient.lastName, u.patient.patronymic)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                        {t('debtors.unbilledItems', { count: u.count })} ·{' '}
                        {t('debtors.since', { date: formatDate(u.oldestDate, 'dd.MM.yyyy', i18n.language) })}
                    </Typography>
                </>
            ),
        },
        {
            key: 'amount',
            label: t('billing.amount'),
            align: 'right',
            nowrap: true,
            cellSx: { fontWeight: 600 },
            render: (u) => formatCurrency(u.amount, unbilled?.currency),
        },
    ];

    const debtorColumns: DataColumn<Debtor>[] = [
        {
            key: 'patient',
            label: t('cash.patient'),
            card: 'title',
            render: (d) => (
                <>
                    <Typography variant="body2" fontWeight={600}>
                        {getFullName(d.patient.firstName, d.patient.lastName, d.patient.patronymic)}
                    </Typography>
                    {d.patient.status !== 'active' && (
                        <Typography variant="caption" color="text.secondary">{t(`patients.${d.patient.status}`)}</Typography>
                    )}
                </>
            ),
        },
        { key: 'phone', label: t('patients.phone'), nowrap: true, render: (d) => (d.patient.phone ? formatArmenianPhone(d.patient.phone) : '-') },
        {
            key: 'owes',
            label: t('debtors.owes'),
            align: 'right',
            cellSx: NOWRAP_CELL,
            render: (d) => (
                <>
                    <Typography variant="body2" fontWeight={700} sx={{ whiteSpace: 'nowrap' }}>{money(d.net)}</Typography>
                    {d.credit > 0 && (
                        <Typography variant="caption" color="text.secondary">{t('debtors.ofWhichCredit', { owed: money(d.owed), credit: money(d.credit) })}</Typography>
                    )}
                </>
            ),
        },
        { key: 'invoices', label: t('billing.invoices'), align: 'right', card: 'hidden', hideBelow: 'md', render: (d) => d.invoices },
        {
            key: 'unbilled',
            label: t('debtors.unbilledColumn'),
            align: 'right',
            nowrap: true,
            card: 'hidden',
            hideBelow: 'lg',
            render: (d) => (
                <Box component="span" sx={{ color: d.unbilled ? 'warning.main' : 'text.secondary' }}>
                    {d.unbilled ? money(d.unbilled) : '—'}
                </Box>
            ),
        },
        {
            key: 'oldest',
            label: t('debtors.oldest'),
            cellSx: NOWRAP_CELL,
            render: (d) => (
                <>
                    <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
                        {formatDate(d.oldestDate, 'dd.MM.yyyy', i18n.language)} · {t('debtors.days', { count: d.daysOld })}
                    </Box>
                    {d.overdue && <Chip size="small" color="error" variant="outlined" label={t('billing.overdue')} sx={{ ml: 1 }} />}
                </>
            ),
        },
        {
            key: 'lastPayment',
            label: t('debtors.lastPayment'),
            nowrap: true,
            card: 'hidden',
            hideBelow: 'md',
            render: (d) => (d.lastPayment ? formatDate(d.lastPayment, 'dd.MM.yyyy', i18n.language) : '—'),
        },
    ];

    return (
        <Box>
            <PageHeader title={t('billing.title')} />
            <BillingNav />

            <Paper sx={{ p: 2, mb: 2, display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
                <FormControlLabel control={<Switch checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} />} label={t('debtors.overdueOnly')} />
                <TextField size="small" type="number" label={t('debtors.minAmount')} value={minAmount} onChange={(e) => setMinAmount(e.target.value)} sx={{ width: 160 }} inputProps={{ min: 0 }} />
                <TextField select size="small" label={t('debtors.sort')} value={sort} onChange={(e) => setSort(e.target.value as 'amount' | 'age')} sx={{ minWidth: 180 }}>
                    <MenuItem value="amount">{t('debtors.sortAmount')}</MenuItem>
                    <MenuItem value="age">{t('debtors.sortAge')}</MenuItem>
                </TextField>
            </Paper>

            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {!report ? (
                <LoadingSpinner />
            ) : (
                <>
                    <Grid container spacing={2} sx={{ mb: 2 }}>
                        <Grid item xs={12} md={4}>
                            <Paper sx={{ p: 2, height: '100%' }}>
                                <Typography variant="caption" color="text.secondary">{t('debtors.totalOwed')}</Typography>
                                <Typography variant="h5" fontWeight={700} color="error.main">{money(report.totals.net)}</Typography>
                                <Typography variant="body2" color="text.secondary">
                                    {t('debtors.patients', { count: report.totals.patients })}
                                    {report.totals.credit > 0 && ` · ${t('debtors.afterCredit', { amount: money(report.totals.credit) })}`}
                                </Typography>
                            </Paper>
                        </Grid>
                        <Grid item xs={12} md={8}>
                            <Paper sx={{ p: 2, height: '100%' }}>
                                <Typography variant="caption" color="text.secondary">{t('debtors.byAge')}</Typography>
                                <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap', mt: 0.5 }}>
                                    {BUCKETS.map((b) => (
                                        <Box key={b}>
                                            <Typography variant="body2" color="text.secondary">{t(`debtors.age.${b}`)}</Typography>
                                            <Typography fontWeight={700} sx={{ color: BUCKET_COLORS[b] }}>{money(report.totals.byAge[b])}</Typography>
                                        </Box>
                                    ))}
                                </Box>
                                <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>{t('debtors.ageHint')}</Typography>
                            </Paper>
                        </Grid>
                    </Grid>

                    {unbilled && unbilled.patients.length > 0 && (
                        <Paper sx={{ mb: 2 }}>
                            <Box sx={{ p: 2, display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
                                <Typography variant="subtitle1" fontWeight={700} sx={{ flex: 1 }}>
                                    {t('debtors.unbilledTitle')}
                                </Typography>
                                <Typography variant="body2" color="text.secondary">
                                    {t('debtors.patients', { count: unbilled.totals.patients })} ·{' '}
                                    <Box component="span" sx={{ color: 'warning.main', fontWeight: 700 }}>
                                        {formatCurrency(unbilled.totals.amount, unbilled.currency)}
                                    </Box>
                                </Typography>
                            </Box>
                            {/* Phones: the cards need a margin inside this card. */}
                            <Box sx={{ px: { xs: 2, sm: 0 }, pb: { xs: 2, sm: 0 } }}>
                                <DataTable<UnbilledRow>
                                    paper={false}
                                    size="small"
                                    rows={unbilled.patients.slice(0, 20)}
                                    rowKey={(u) => u.patient._id}
                                    rowHref={unbilledHref}
                                    columns={unbilledColumns}
                                    actions={(u) => (
                                        <Button size="small" sx={{ whiteSpace: 'nowrap' }} onClick={() => navigate(unbilledHref(u))}>
                                            {t('billing.createInvoice')}
                                        </Button>
                                    )}
                                />
                            </Box>
                        </Paper>
                    )}

                    {!report.debtors.length ? (
                        <EmptyState title={t('debtors.none')} />
                    ) : (
                        <DataTable<Debtor>
                            size="small"
                            rows={report.debtors}
                            rowKey={(d) => d.patient._id}
                            rowHref={(d) => `/patients/${d.patient._id}?tab=billing`}
                            columns={debtorColumns}
                        />
                    )}
                </>
            )}
        </Box>
    );
};

export default DebtorsPage;
