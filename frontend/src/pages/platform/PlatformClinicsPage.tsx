import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import {
    Alert,
    Box,
    Chip,
    InputAdornment,
    Link,
    Paper,
    TextField,
    ToggleButton,
    ToggleButtonGroup,
    Tooltip,
    Typography,
} from '@mui/material';
import { Search as SearchIcon } from '@mui/icons-material';
import api from '../../api/axios';
import { DataColumn, DataTable, EmptyState, LoadingSpinner, PageHeader } from '../../components/ui';
import { ClinicState, PlatformClinic } from '../../types';
import { apiErrorMessage } from '../../utils/apiError';
import { formatDate, formatDateTime } from '../../utils/formatters';
import { CLINIC_STATES, CLINIC_STATE_COLORS, clinicStateKey, lastDayOf, planLabel } from '../../utils/platform';

/** F13: every clinic on the platform, with its state, plan, end date and how much it is used. */
const PlatformClinicsPage: React.FC = () => {
    const { t, i18n } = useTranslation();
    const [params, setParams] = useSearchParams();
    const [search, setSearch] = useState('');
    const [query, setQuery] = useState('');
    const [state, setState] = useState<ClinicState | 'all'>('all');
    const [clinics, setClinics] = useState<PlatformClinic[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    // The API client sends a platform admin here when a support view ends.
    const [supportEnded] = useState(params.get('supportEnded') === '1');

    useEffect(() => {
        if (params.get('supportEnded')) setParams({}, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => setQuery(search.trim()), 300);
        return () => clearTimeout(timer);
    }, [search]);

    useEffect(() => {
        let live = true;
        api.get('/platform/clinics', { params: query ? { search: query } : {} })
            .then((res) => live && (setClinics(res.data?.data ?? res.data), setError(null)))
            .catch((err) => live && setError(apiErrorMessage(err)));
        return () => {
            live = false;
        };
    }, [query]);

    const counts = useMemo(() => {
        const c: Partial<Record<ClinicState, number>> = {};
        clinics?.forEach((x) => (c[x.state] = (c[x.state] ?? 0) + 1));
        return c;
    }, [clinics]);
    const shown = clinics?.filter((c) => state === 'all' || c.state === state) ?? [];

    const columns: DataColumn<PlatformClinic>[] = [
        {
            key: 'name',
            label: t('platform.clinic'),
            card: 'title',
            cellSx: { minWidth: 180 },
            render: (c) => (
                <>
                    <Link component={RouterLink} to={`/platform/clinics/${c._id}`} fontWeight={600}>{c.name}</Link>
                    <Typography variant="caption" color="text.secondary" component="div" sx={{ overflowWrap: 'anywhere', fontWeight: 400 }}>{c.email}</Typography>
                </>
            ),
        },
        {
            key: 'state',
            label: t('platform.stateLabel'),
            card: 'status',
            render: (c) => (
                <Tooltip title={c.suspendReason ?? ''}>
                    <Chip size="small" color={CLINIC_STATE_COLORS[c.state]} label={t(clinicStateKey(c.state))} />
                </Tooltip>
            ),
        },
        { key: 'plan', label: t('subscription.plan'), render: (c) => planLabel(t, c.subscription?.plan) },
        {
            key: 'lastDay',
            label: t('platform.lastDay'),
            nowrap: true,
            render: (c) =>
                c.subscription?.expiresAt ? formatDate(lastDayOf(c.subscription.expiresAt), 'dd.MM.yyyy', i18n.language) : t('platform.noEnd'),
        },
        { key: 'staff', label: t('platform.usage.staff'), align: 'right', hideBelow: 'md', card: 'hidden', render: (c) => c.usage.staff },
        { key: 'patients', label: t('platform.usage.patients'), align: 'right', render: (c) => c.usage.patients },
        {
            key: 'appointments30',
            label: t('platform.usage.appointments30'),
            align: 'right',
            hideBelow: 'lg',
            card: 'hidden',
            render: (c) => c.usage.appointments30,
        },
        {
            key: 'invoices30',
            label: t('platform.usage.invoices30'),
            align: 'right',
            hideBelow: 'lg',
            card: 'hidden',
            render: (c) => c.usage.invoices30,
        },
        {
            key: 'lastSignIn',
            label: t('platform.usage.lastSignIn'),
            nowrap: true,
            render: (c) => (c.usage.lastSignIn ? formatDateTime(c.usage.lastSignIn, i18n.language) : '—'),
        },
        {
            key: 'created',
            label: t('platform.created'),
            nowrap: true,
            hideBelow: 'md',
            card: 'hidden',
            render: (c) => formatDate(c.createdAt, 'dd.MM.yyyy', i18n.language),
        },
    ];

    return (
        <Box>
            <PageHeader title={t('platform.clinics')} subtitle={t('platform.clinicsSubtitle')} />
            {supportEnded && <Alert severity="info" sx={{ mb: 2 }}>{t('support.ended')}</Alert>}

            <Paper sx={{ p: 2, mb: 2, display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center' }}>
                <TextField
                    size="small"
                    placeholder={t('platform.searchClinics')}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    sx={{ minWidth: 240, flex: '1 1 240px', maxWidth: 360 }}
                    InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
                />
                <ToggleButtonGroup exclusive size="small" value={state} onChange={(_, v) => v && setState(v)} sx={{ flexWrap: 'wrap' }}>
                    <ToggleButton value="all">{t('common.all')} {clinics ? `(${clinics.length})` : ''}</ToggleButton>
                    {CLINIC_STATES.map((s) => (
                        <ToggleButton key={s} value={s}>
                            {t(clinicStateKey(s))} {counts[s] ? `(${counts[s]})` : ''}
                        </ToggleButton>
                    ))}
                </ToggleButtonGroup>
            </Paper>

            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {!clinics ? (
                !error && <LoadingSpinner />
            ) : !shown.length ? (
                <EmptyState title={t('platform.noClinics')} />
            ) : (
                <DataTable<PlatformClinic>
                    size="small"
                    rows={shown}
                    rowKey={(c) => c._id}
                    rowHref={(c) => `/platform/clinics/${c._id}`}
                    columns={columns}
                />
            )}
        </Box>
    );
};

export default PlatformClinicsPage;
