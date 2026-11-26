import React from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material';
import { ContentCopy as CopyIcon } from '@mui/icons-material';
import { StaffInvite } from '../../types';
import { formatDateTime } from '../../utils/formatters';

export interface InviteShown extends StaffInvite {
    email: string;
    name: string;
}

/**
 * F22: after adding a member without a password (or sending the invite
 * again) — where it went, and the same link to pass on another way.
 */
const StaffInviteDialog: React.FC<{ invite: InviteShown | null; onClose: () => void }> = ({ invite, onClose }) => {
    const { t } = useTranslation();
    if (!invite) return null;

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(invite.url);
            toast.success(t('staffInvite.copied'));
        } catch {
            toast.info(t('staffInvite.copyByHand'));
        }
    };

    return (
        <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
            <DialogTitle>{t('staffInvite.title', { name: invite.name })}</DialogTitle>
            <DialogContent>
                {invite.sent ? (
                    <Alert severity="success" sx={{ mb: 2 }}>
                        {t('staffInvite.sent', { email: invite.email })}
                    </Alert>
                ) : (
                    <Alert severity="warning" sx={{ mb: 2 }}>
                        {t('staffInvite.notSent', { email: invite.email })}
                    </Alert>
                )}
                <Typography variant="body2" sx={{ mb: 1 }}>
                    {t('staffInvite.linkHint', { date: formatDateTime(invite.expiresAt) })}
                </Typography>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                    <TextField fullWidth size="small" value={invite.url} InputProps={{ readOnly: true }} onFocus={(e) => e.target.select()} />
                    <Button variant="outlined" startIcon={<CopyIcon />} onClick={copy} sx={{ flexShrink: 0 }}>
                        {t('staffInvite.copy')}
                    </Button>
                </Box>
            </DialogContent>
            <DialogActions>
                <Button variant="contained" onClick={onClose}>
                    {t('common.close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default StaffInviteDialog;
