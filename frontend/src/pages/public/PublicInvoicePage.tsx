import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import {
    Alert,
    Box,
    Button,
    Chip,
    CircularProgress,
    Container,
    Divider,
    Paper,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Typography,
} from '@mui/material';
import { Print as PrintIcon } from '@mui/icons-material';
import api from '../../api/axios';
import ClinicLetterhead from '../../components/clinic/ClinicLetterhead';
import { PublicInvoice } from '../../types';
import { invoiceDiscountLabel } from '../../utils/billing';
import { formatCurrency, formatDate } from '../../utils/formatters';

const Row: React.FC<{ label: string; value: string; strong?: boolean; color?: string }> = ({ label, value, strong, color }) => (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 3, width: { xs: '100%', sm: 320 } }}>
        <Typography fontWeight={strong ? 700 : 400}>{label}</Typography>
        <Typography fontWeight={strong ? 700 : 400} color={color} sx={{ whiteSpace: 'nowrap' }}>
            {value}
        </Typography>
    </Box>
);

/**
 * F22: what the patient sees from the emailed or copied link — no sign-in,
 * the clinic's letterhead and the invoice, in the clinic's language, ready
 * to print.
 */
const PublicInvoicePage: React.FC = () => {
    const { token = '' } = useParams<{ token: string }>();
    const { i18n } = useTranslation();
    const [data, setData] = useState<PublicInvoice | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        api.get(`/public/invoices/${encodeURIComponent(token)}`)
            .then((res) => setData(res.data?.data ?? res.data))
            .catch(() => setFailed(true));
    }, [token]);

    // The clinic's language, whatever this browser last used DentFlow in.
    const t = useMemo(() => i18n.getFixedT(data?.clinic.language ?? i18n.language), [i18n, data?.clinic.language]);

    useEffect(() => {
        if (data) document.title = `${t('billing.invoice')} ${data.invoice.invoiceNumber} — ${data.clinic.name}`;
    }, [data, t]);

    if (failed) {
        return (
            <Container maxWidth="sm" sx={{ py: 8 }}>
                <Alert severity="warning">{t('errors.invoiceLinkInvalid')}</Alert>
            </Container>
        );
    }
    if (!data) {
        return (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
                <CircularProgress />
            </Box>
        );
    }

    const { clinic, patient, invoice } = data;
    const money = (amount: number) => formatCurrency(amount, invoice.currency);
    const hasTeeth = invoice.items.some((i) => i.teeth?.length);
    const lineDiscounts = invoice.discountTotal - (invoice.invoiceDiscount ?? 0);
    const cancelled = invoice.status === 'cancelled';
    const name = patient ? [patient.lastName, patient.firstName, patient.patronymic].filter(Boolean).join(' ') : '';

    return (
        <Box sx={{ bgcolor: 'background.default', minHeight: '100vh', py: { xs: 2, sm: 4 }, '@media print': { py: 0, bgcolor: '#fff' } }}>
            <Container maxWidth="md" sx={{ px: { xs: 2, sm: 3 } }}>
                <Paper sx={{ p: { xs: 2, sm: 4 }, '@media print': { boxShadow: 'none', p: 0 } }}>
                    <ClinicLetterhead clinic={clinic} bank t={t}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                            <Typography variant="h6">
                                {t('billing.invoice')} {invoice.invoiceNumber}
                            </Typography>
                            <Chip
                                size="small"
                                color={cancelled ? 'default' : invoice.status === 'paid' ? 'success' : 'warning'}
                                label={t(`billing.${invoice.status}`)}
                            />
                        </Box>
                    </ClinicLetterhead>

                    {cancelled && (
                        <Alert severity="warning" sx={{ mb: 2 }}>
                            {t('publicInvoice.cancelled')}
                        </Alert>
                    )}

                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' }, gap: 2, mb: 3 }}>
                        <Box>
                            <Typography variant="caption" color="text.secondary">{t('billing.patient')}</Typography>
                            <Typography sx={{ overflowWrap: 'anywhere' }}>{name || '—'}</Typography>
                        </Box>
                        <Box>
                            <Typography variant="caption" color="text.secondary">{t('billing.issuedOn')}</Typography>
                            <Typography>{invoice.issuedAt ? formatDate(invoice.issuedAt) : '—'}</Typography>
                        </Box>
                        <Box>
                            <Typography variant="caption" color="text.secondary">{t('billing.dueDate')}</Typography>
                            <Typography>{invoice.dueDate ? formatDate(invoice.dueDate) : '—'}</Typography>
                        </Box>
                    </Box>

                    <TableContainer sx={{ overflowX: 'auto' }}>
                        <Table size="small" sx={{ minWidth: 480 }}>
                            <TableHead>
                                <TableRow>
                                    <TableCell>{t('treatments.description')}</TableCell>
                                    {hasTeeth && <TableCell>{t('billing.teeth')}</TableCell>}
                                    <TableCell align="center">{t('billing.quantity')}</TableCell>
                                    <TableCell align="right">{t('billing.unitPrice')}</TableCell>
                                    <TableCell align="right">{t('billing.discountPercent')}</TableCell>
                                    <TableCell align="right">{t('billing.lineTotal')}</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {invoice.items.map((item, index) => (
                                    <TableRow key={index}>
                                        <TableCell sx={{ overflowWrap: 'anywhere' }}>{item.description}</TableCell>
                                        {hasTeeth && <TableCell>{item.teeth?.join(', ') || '—'}</TableCell>}
                                        <TableCell align="center">{item.quantity}</TableCell>
                                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{money(item.unitPrice)}</TableCell>
                                        <TableCell align="right">{item.discount > 0 ? `${item.discount}%` : '—'}</TableCell>
                                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{money(item.total)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>

                    <Box sx={{ pt: 3, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1 }}>
                        <Row label={t('billing.subtotal')} value={money(invoice.subtotal)} />
                        {lineDiscounts > 0 && <Row label={t('billing.discount')} value={`−${money(lineDiscounts)}`} />}
                        {(invoice.invoiceDiscount ?? 0) > 0 && (
                            <Row label={invoiceDiscountLabel(t, invoice)} value={`−${money(invoice.invoiceDiscount!)}`} />
                        )}
                        {invoice.taxAmount > 0 && <Row label={t('billing.tax')} value={money(invoice.taxAmount)} />}
                        <Divider sx={{ width: { xs: '100%', sm: 320 } }} />
                        <Row label={t('billing.totalAmount')} value={money(invoice.totalAmount)} strong />
                        {invoice.paidAmount > 0 && <Row label={t('billing.paidAmount')} value={money(invoice.paidAmount)} color="success.main" />}
                        {!cancelled && (
                            <Row
                                label={t('billing.balance')}
                                value={money(invoice.balance)}
                                strong
                                color={invoice.balance > 0 ? 'error.main' : 'success.main'}
                            />
                        )}
                    </Box>

                    {invoice.notes && (
                        <Box sx={{ mt: 3 }}>
                            <Typography variant="subtitle2" color="text.secondary">{t('patients.notes')}</Typography>
                            <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{invoice.notes}</Typography>
                        </Box>
                    )}

                    <Box sx={{ mt: 4, display: 'flex', justifyContent: 'center', displayPrint: 'none' }}>
                        <Button variant="contained" startIcon={<PrintIcon />} onClick={() => window.print()}>
                            {t('publicInvoice.print')}
                        </Button>
                    </Box>
                </Paper>
            </Container>
        </Box>
    );
};

export default PublicInvoicePage;
