import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Alert,
    Box,
    Button,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    List,
    ListItem,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import {
    ArrowDownward as DownIcon,
    ArrowUpward as UpIcon,
    Check as SaveIcon,
    Close as CancelIcon,
    DeleteOutline as DeleteIcon,
    Edit as EditIcon,
    Visibility as ShowIcon,
    VisibilityOff as HideIcon,
} from '@mui/icons-material';
import api from '../../api/axios';
import { apiErrorMessage } from '../../utils/apiError';
import { TreatmentCategory } from '../../types';

interface Props {
    open: boolean;
    categories: TreatmentCategory[];
    onClose: () => void;
    /** Called after every saved change, so the page reloads its categories and list. */
    onChanged: () => void;
}

/**
 * F19: the clinic's own treatment categories — add, rename, move up / down,
 * hide (not offered for new treatments) and delete (only when empty).
 */
const TreatmentCategoriesDialog: React.FC<Props> = ({ open, categories, onClose, onChanged }) => {
    const { t } = useTranslation();
    const [newName, setNewName] = useState('');
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editName, setEditName] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!open) return;
        setNewName('');
        setEditingId(null);
        setError('');
    }, [open]);

    const run = async (request: () => Promise<unknown>, after?: () => void) => {
        setBusy(true);
        setError('');
        try {
            await request();
            after?.();
            onChanged();
        } catch (err) {
            setError(apiErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const add = () => {
        const name = newName.trim();
        if (!name) return;
        run(() => api.post('/treatments/categories', { name }), () => setNewName(''));
    };

    const rename = (id: string) => {
        const name = editName.trim();
        if (!name) return;
        run(() => api.patch(`/treatments/categories/${id}`, { name }), () => setEditingId(null));
    };

    const move = (index: number, by: -1 | 1) => {
        const ids = categories.map((c) => c._id);
        [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
        run(() => api.put('/treatments/categories/order', { ids }));
    };

    return (
        <Dialog open={open} onClose={() => !busy && onClose()} maxWidth="sm" fullWidth>
            <DialogTitle>{t('treatments.categories.title')}</DialogTitle>
            <DialogContent dividers>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                    {t('treatments.categories.hint')}
                </Typography>
                {error && (
                    <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
                        {error}
                    </Alert>
                )}
                <List dense disablePadding>
                    {categories.map((c, i) => {
                        const count = c.treatmentCount ?? 0;
                        const editing = editingId === c._id;
                        return (
                            <ListItem
                                key={c._id}
                                divider
                                disableGutters
                                sx={{ gap: 1, flexWrap: { xs: 'wrap', sm: 'nowrap' }, opacity: c.isActive ? 1 : 0.6 }}
                            >
                                <Box sx={{ flex: 1, minWidth: 0 }}>
                                    {editing ? (
                                        <TextField
                                            size="small"
                                            fullWidth
                                            autoFocus
                                            value={editName}
                                            onChange={(e) => setEditName(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') rename(c._id);
                                                if (e.key === 'Escape') setEditingId(null);
                                            }}
                                            inputProps={{ maxLength: 80, 'aria-label': t('treatments.categories.name') }}
                                        />
                                    ) : (
                                        <>
                                            <Typography variant="body2" fontWeight={600} noWrap>
                                                {c.name}
                                            </Typography>
                                            <Box sx={{ display: 'flex', gap: 0.5, mt: 0.25 }}>
                                                <Typography variant="caption" color="text.secondary">
                                                    {t('treatments.categories.count', { count })}
                                                </Typography>
                                                {!c.isActive && <Chip size="small" label={t('treatments.categories.hidden')} sx={{ height: 18 }} />}
                                            </Box>
                                        </>
                                    )}
                                </Box>
                                <Box sx={{ display: 'flex', flexShrink: 0 }}>
                                    {editing ? (
                                        <>
                                            <IconButton size="small" color="primary" disabled={busy} onClick={() => rename(c._id)} aria-label={t('common.save')}>
                                                <SaveIcon fontSize="small" />
                                            </IconButton>
                                            <IconButton size="small" onClick={() => setEditingId(null)} aria-label={t('common.cancel')}>
                                                <CancelIcon fontSize="small" />
                                            </IconButton>
                                        </>
                                    ) : (
                                        <>
                                            <Tooltip title={t('treatments.categories.moveUp')}>
                                                <span>
                                                    <IconButton size="small" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={t('treatments.categories.moveUp')}>
                                                        <UpIcon fontSize="small" />
                                                    </IconButton>
                                                </span>
                                            </Tooltip>
                                            <Tooltip title={t('treatments.categories.moveDown')}>
                                                <span>
                                                    <IconButton
                                                        size="small"
                                                        disabled={busy || i === categories.length - 1}
                                                        onClick={() => move(i, 1)}
                                                        aria-label={t('treatments.categories.moveDown')}
                                                    >
                                                        <DownIcon fontSize="small" />
                                                    </IconButton>
                                                </span>
                                            </Tooltip>
                                            <Tooltip title={t('common.edit')}>
                                                <IconButton
                                                    size="small"
                                                    disabled={busy}
                                                    onClick={() => {
                                                        setEditingId(c._id);
                                                        setEditName(c.name);
                                                    }}
                                                    aria-label={t('common.edit')}
                                                >
                                                    <EditIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                            <Tooltip title={c.isActive ? t('treatments.categories.hide') : t('treatments.categories.show')}>
                                                <IconButton
                                                    size="small"
                                                    disabled={busy}
                                                    onClick={() => run(() => api.patch(`/treatments/categories/${c._id}`, { isActive: !c.isActive }))}
                                                    aria-label={c.isActive ? t('treatments.categories.hide') : t('treatments.categories.show')}
                                                >
                                                    {c.isActive ? <HideIcon fontSize="small" /> : <ShowIcon fontSize="small" />}
                                                </IconButton>
                                            </Tooltip>
                                            <Tooltip title={count ? t('treatments.categories.inUse', { count }) : t('common.delete')}>
                                                <span>
                                                    <IconButton
                                                        size="small"
                                                        color="error"
                                                        disabled={busy || count > 0}
                                                        onClick={() => run(() => api.delete(`/treatments/categories/${c._id}`))}
                                                        aria-label={t('common.delete')}
                                                    >
                                                        <DeleteIcon fontSize="small" />
                                                    </IconButton>
                                                </span>
                                            </Tooltip>
                                        </>
                                    )}
                                </Box>
                            </ListItem>
                        );
                    })}
                </List>
                <Box sx={{ display: 'flex', gap: 1, mt: 2 }}>
                    <TextField
                        size="small"
                        fullWidth
                        label={t('treatments.categories.new')}
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') add();
                        }}
                        inputProps={{ maxLength: 80 }}
                    />
                    <Button variant="outlined" onClick={add} disabled={busy || !newName.trim()} sx={{ flexShrink: 0 }}>
                        {t('common.add')}
                    </Button>
                </Box>
            </DialogContent>
            <DialogActions sx={{ px: 3, py: 1.5 }}>
                <Button onClick={onClose} disabled={busy}>
                    {t('common.close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default TreatmentCategoriesDialog;
