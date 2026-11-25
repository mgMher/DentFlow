import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
    Alert,
    Box,
    Button,
    Checkbox,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Divider,
    FormControlLabel,
    List,
    ListItem,
    ListItemText,
    Typography,
} from '@mui/material';
import { CheckCircle as DoneIcon, EventRepeat as NextIcon, ReceiptLong as InvoiceIcon } from '@mui/icons-material';
import api from '../../api/axios';
import { usePermission } from '../../hooks';
import { VisitSummary } from '../../types';
import { apiErrorMessage } from '../../utils/apiError';
import { formatCurrency } from '../../utils/formatters';
import { entryAmount } from '../../utils/billing';

interface FinishResult {
    invoice: { _id: string; invoiceNumber: string; status: string; totalAmount: number; currency: string } | null;
    draft?: boolean;
    nothingToBill?: boolean;
}

interface FinishVisitDialogProps {
    open: boolean;
    visit: VisitSummary;
    onClose: () => void;
    /** The visit was finished (reload the panel and the calendar). */
    onFinished: () => void;
    /** "Book next visit": the booking form for the same patient and dentist. */
    onBookNext: () => void;
}

/**
 * F15: ending a visit — today's work with prices, and "Create invoice now"
 * (ticked when there is unbilled work). A dentist's invoice is a draft that
 * reception issues; afterwards "Book next visit".
 */
const FinishVisitDialog: React.FC<FinishVisitDialogProps> = ({ open, visit, onClose, onFinished, onBookNext }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const can = usePermission();
    const seesMoney = can('viewBilling');
    const issues = can('manageBilling');

    const unbilled = visit.work.filter((w) => !w.invoiceId);
    const [createInvoice, setCreateInvoice] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<FinishResult | null>(null);

    useEffect(() => {
        if (!open) return;
        setCreateInvoice(unbilled.length > 0);
        setError(null);
        setResult(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const currency = visit.account?.currency ?? 'AMD';
    const total = unbilled.reduce((s, w) => s + entryAmount(w), 0);

    const finish = async () => {
        setSaving(true);
        setError(null);
        try {
            const res = await api.post(`/visits/${visit.appointment._id}/finish`, { createInvoice: createInvoice && unbilled.length > 0 });
            setResult(res.data?.data ?? res.data);
            onFinished();
        } catch (err) {
            setError(apiErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
            <DialogTitle>{result ? t('visit.finished') : t('visit.finishTitle')}</DialogTitle>
            <DialogContent>
                {error && (
                    <Alert severity="error" sx={{ mb: 2 }}>
                        {error}
                    </Alert>
                )}
                {result ? (
                    <Box sx={{ textAlign: 'center', py: 1 }}>
                        <DoneIcon color="success" sx={{ fontSize: 48, mb: 1 }} />
                        <Typography variant="body1" fontWeight={600}>
                            {t('visit.finished')}
                        </Typography>
                        {result.invoice && (
                            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                                {result.draft
                                    ? t('visit.draftCreated', { number: result.invoice.invoiceNumber })
                                    : t('visit.invoiceCreated', { number: result.invoice.invoiceNumber })}
                            </Typography>
                        )}
                        {result.invoice && seesMoney && (
                            <Button
                                sx={{ mt: 2 }}
                                variant="outlined"
                                startIcon={<InvoiceIcon />}
                                onClick={() => navigate(`/billing/${result.invoice!._id}`)}
                            >
                                {issues && !result.draft ? t('visit.openInvoicePay') : t('visit.openInvoice')}
                            </Button>
                        )}
                    </Box>
                ) : (
                    <>
                        {visit.work.length === 0 ? (
                            <Alert severity="info">{t('visit.noWorkYet')}</Alert>
                        ) : (
                            <>
                                <Typography variant="subtitle2" gutterBottom>
                                    {t('visit.workToday')}
                                </Typography>
                                <List dense disablePadding>
                                    {visit.work.map((w) => (
                                        <ListItem key={w._id} disableGutters>
                                            <ListItemText
                                                primary={`${w.treatmentName}${w.teeth?.length ? ` — ${w.teeth.join(', ')}` : ''}`}
                                                secondary={w.invoiceId ? t('visit.alreadyBilled') : undefined}
                                            />
                                            {seesMoney && w.cost != null && (
                                                <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>
                                                    {(w.quantity ?? 1) > 1 && `${w.quantity} × `}
                                                    {formatCurrency(entryAmount(w), w.currency ?? currency)}
                                                </Typography>
                                            )}
                                        </ListItem>
                                    ))}
                                </List>
                                {seesMoney && unbilled.length > 0 && (
                                    <>
                                        <Divider sx={{ my: 1 }} />
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                            <Typography variant="body2" fontWeight={700}>
                                                {t('visit.toBill')}
                                            </Typography>
                                            <Typography variant="body2" fontWeight={700}>
                                                {formatCurrency(total, currency)}
                                            </Typography>
                                        </Box>
                                    </>
                                )}
                            </>
                        )}
                        {unbilled.length > 0 && (
                            <FormControlLabel
                                sx={{ mt: 2, display: 'flex' }}
                                control={<Checkbox checked={createInvoice} onChange={(e) => setCreateInvoice(e.target.checked)} />}
                                label={
                                    <Box>
                                        <Typography variant="body2" fontWeight={600}>
                                            {issues ? t('visit.createInvoice') : t('visit.createDraft')}
                                        </Typography>
                                        <Typography variant="caption" color="text.secondary">
                                            {issues ? t('visit.createInvoiceHint') : t('visit.createDraftHint')}
                                        </Typography>
                                    </Box>
                                }
                            />
                        )}
                    </>
                )}
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2, flexWrap: 'wrap', gap: 1 }}>
                {result ? (
                    <>
                        <Button startIcon={<NextIcon />} onClick={onBookNext}>
                            {t('visit.bookNext')}
                        </Button>
                        <Button variant="contained" onClick={onClose}>
                            {t('common.close')}
                        </Button>
                    </>
                ) : (
                    <>
                        <Button color="inherit" onClick={onClose} disabled={saving}>
                            {t('common.cancel')}
                        </Button>
                        <Button variant="contained" startIcon={<DoneIcon />} onClick={finish} disabled={saving}>
                            {saving ? t('common.loading') : t('visit.finish')}
                        </Button>
                    </>
                )}
            </DialogActions>
        </Dialog>
    );
};

export default FinishVisitDialog;
