import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, IconButton, LinearProgress, List, ListItemButton, ListItemIcon, ListItemText, Paper, Tooltip, Typography } from '@mui/material';
import { CheckCircle as DoneIcon, Close as HideIcon, RadioButtonUnchecked as TodoIcon } from '@mui/icons-material';
import api from '../../api/axios';
import { SetupChecklist as Checklist, SetupStepKey } from '../../types';

/** Where each step is done. */
const STEP_LINKS: Record<SetupStepKey, string> = {
    details: '/settings?tab=profile',
    legal: '/settings?tab=profile',
    logo: '/settings?tab=profile',
    hours: '/settings?tab=hours',
    prices: '/treatments',
    staff: '/staff',
    patient: '/patients/new',
    appointment: '/appointments',
};

/**
 * F22: what a new clinic still has to do, on the admin's dashboard until
 * everything is done or they hide it.
 */
const SetupChecklist: React.FC = () => {
    const { t } = useTranslation();
    const [list, setList] = useState<Checklist | null>(null);

    useEffect(() => {
        api.get('/clinics/current/setup')
            .then((res) => setList(res.data?.data ?? res.data))
            .catch(() => setList(null));
    }, []);

    const hide = async () => {
        try {
            const res = await api.patch('/clinics/current/setup', { dismissed: true });
            setList(res.data?.data ?? res.data);
        } catch {
            setList(null);
        }
    };

    if (!list || list.complete || list.dismissed) return null;
    const total = list.steps.length;

    return (
        <Paper sx={{ p: 2, mb: 3, borderLeft: 4, borderColor: 'primary.main' }}>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="h6">{t('setup.title')}</Typography>
                    <Typography variant="body2" color="text.secondary">
                        {t('setup.progress', { done: list.doneCount, total })}
                    </Typography>
                </Box>
                <Tooltip title={t('setup.hide')}>
                    <IconButton size="small" onClick={hide} aria-label={t('setup.hide')}>
                        <HideIcon fontSize="small" />
                    </IconButton>
                </Tooltip>
            </Box>
            <LinearProgress variant="determinate" value={(list.doneCount / total) * 100} sx={{ my: 1.5, height: 6, borderRadius: 3 }} />
            <List dense disablePadding sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, columnGap: 2 }}>
                {list.steps.map((step) => (
                    <ListItemButton
                        key={step.key}
                        component={RouterLink}
                        to={STEP_LINKS[step.key]}
                        sx={{ borderRadius: 1, opacity: step.done ? 0.65 : 1 }}
                    >
                        <ListItemIcon sx={{ minWidth: 34 }}>
                            {step.done ? <DoneIcon color="success" fontSize="small" /> : <TodoIcon color="action" fontSize="small" />}
                        </ListItemIcon>
                        <ListItemText
                            primary={t(`setup.steps.${step.key}.title`)}
                            secondary={step.done ? undefined : t(`setup.steps.${step.key}.hint`)}
                            primaryTypographyProps={{ sx: { textDecoration: step.done ? 'line-through' : 'none' } }}
                        />
                    </ListItemButton>
                ))}
            </List>
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
                <Button size="small" color="inherit" onClick={hide}>
                    {t('setup.hideForGood')}
                </Button>
            </Box>
        </Paper>
    );
};

export default SetupChecklist;
