import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material';
import { ContentCopy as CopyIcon, LinkOff as RevokeIcon, Send as SendIcon } from '@mui/icons-material';
import api from '../../api/axios';
import { Invoice } from '../../types';
import { apiErrorMessage } from '../../utils/apiError';
import { formatDate, formatDateTime } from '../../utils/formatters';
import { patientEmail } from '../../utils/references';

interface Props {
    invoice: Invoice;
    onClose: () => void;
    /** Something changed (sent, link made or withdrawn): reload the invoice. */
    onChanged: () => void;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * F22: the invoice to the patient — by email, or a link reception copies
 * into Viber / WhatsApp / Telegram. Both open the same read-only page,
 * valid 30 days, which can be withdrawn.
 */
const SendInvoiceDialog: React.FC<Props> = ({ invoice, onClose, onChanged }) => {
    const { t } = useTranslation();
    const onFile = patientEmail(invoice.patientId);
    const [email, setEmail] = useState(onFile && onFile !== '—' ? onFile : '');
    const [busy, setBusy] = useState<'send' | 'copy' | 'revoke' | null>(null);
    const [link, setLink] = useState<string | null>(null);

    const run = async (kind: 'send' | 'copy' | 'revoke', fn: () => Promise<void>) => {
        setBusy(kind);
        try {
            await fn();
            onChanged();
        } catch (err) {
            toast.error(apiErrorMessage(err));
        } finally {
            setBusy(null);
        }
    };

    const send = () =>
        run('send', async () => {
            const res = await api.post(`/billing/invoices/${invoice._id}/send`, { email: email.trim() });
            const data = res.data?.data ?? res.data;
            toast.success(t('invoiceSend.sent', { email: data.sentTo }));
            onClose();
        });

    const copy = () =>
        run('copy', async () => {
            const res = await api.post(`/billing/invoices/${invoice._id}/share`, {});
            const url = (res.data?.data ?? res.data).url as string;
            setLink(url);
            try {
                await navigator.clipboard.writeText(url);
                toast.success(t('invoiceSend.copied'));
            } catch {
                // The clipboard may be blocked; the link is shown to copy by hand.
            }
        });

    const revoke = () =>
        run('revoke', async () => {
            await api.delete(`/billing/invoices/${invoice._id}/share`);
            setLink(null);
            toast.success(t('invoiceSend.revoked'));
        });

    const validEmail = EMAIL.test(email.trim());

    return (
        <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
            <DialogTitle>{t('invoiceSend.title', { number: invoice.invoiceNumber })}</DialogTitle>
            <DialogContent>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                    {t('invoiceSend.hint')}
                </Typography>
                <TextField
                    fullWidth
                    type="email"
                    label={t('patients.email')}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    helperText={!onFile || onFile === '—' ? t('invoiceSend.noEmailOnFile') : ' '}
                    sx={{ mb: 1 }}
                />
                {(invoice.sentAt || invoice.shareViewedAt || invoice.shareActive) && (
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mb: 1 }}>
                        {invoice.sentAt && (
                            <Typography variant="body2">{t('invoiceSend.lastSent', { email: invoice.sentTo, date: formatDateTime(invoice.sentAt) })}</Typography>
                        )}
                        {invoice.shareViewedAt && (
                            <Typography variant="body2">{t('invoiceSend.viewed', { date: formatDateTime(invoice.shareViewedAt) })}</Typography>
                        )}
                        {invoice.shareActive && invoice.shareExpiresAt && (
                            <Typography variant="body2" color="text.secondary">
                                {t('invoiceSend.activeUntil', { date: formatDate(invoice.shareExpiresAt) })}
                            </Typography>
                        )}
                    </Box>
                )}
                {link && (
                    <Alert severity="success" sx={{ mt: 1, overflowWrap: 'anywhere' }}>
                        {link}
                    </Alert>
                )}
            </DialogContent>
            <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
                {invoice.shareActive && (
                    <Button color="error" startIcon={<RevokeIcon />} disabled={!!busy} onClick={revoke} sx={{ mr: 'auto' }}>
                        {t('invoiceSend.revoke')}
                    </Button>
                )}
                <Button onClick={onClose} color="inherit">
                    {t('common.close')}
                </Button>
                <Button variant="outlined" startIcon={<CopyIcon />} disabled={!!busy} onClick={copy}>
                    {t('invoiceSend.copyLink')}
                </Button>
                <Button variant="contained" startIcon={<SendIcon />} disabled={!!busy || !validEmail} onClick={send}>
                    {t('invoiceSend.sendEmail')}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default SendInvoiceDialog;
