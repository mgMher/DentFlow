import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Checkbox, Divider, FormControlLabel, Paper, Stack, Typography } from '@mui/material';
import { PlaylistAdd as AddIcon } from '@mui/icons-material';
import { Currency, TreatmentEntry } from '../../types';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { staffName } from '../../utils/references';
import { teethLabel } from '../../utils/dental';

type Visit = { _id: string; startTime: string; dentistId?: unknown };

/** The price a line will get: the entry's own (less the plan's discount), else the catalogue's. */
export const entryPrice = (e: TreatmentEntry, currency: Currency) => {
    const catalogue = typeof e.treatmentId === 'object' ? e.treatmentId : undefined;
    const own = e.cost != null && (e.currency ?? currency) === currency;
    const price = own ? e.cost! : catalogue?.price?.currency === currency ? catalogue.price.amount : undefined;
    // F17: one unit per tooth.
    return { price, discount: own && e.discount ? e.discount : 0, quantity: e.quantity ?? 1 };
};

const visitOf = (e: TreatmentEntry): Visit | null =>
    e.appointmentId && typeof e.appointmentId === 'object' ? (e.appointmentId as unknown as Visit) : null;

interface UnbilledWorkPickerProps {
    /** Done work of the patient not billed yet (and not already on this form). */
    entries: TreatmentEntry[];
    currency: Currency;
    onAdd: (entries: TreatmentEntry[]) => void;
    /** Tick this visit's work to start with (opened from a visit). */
    initialVisitId?: string | null;
}

/**
 * F16: the patient's unbilled work, visit by visit (date and dentist), to tick
 * line by line or a whole visit at once — so one invoice can bill several
 * visits, and a visit can be split over invoices.
 */
const UnbilledWorkPicker: React.FC<UnbilledWorkPickerProps> = ({ entries, currency, onAdd, initialVisitId }) => {
    const { t } = useTranslation();
    const [picked, setPicked] = useState<string[]>(() =>
        initialVisitId ? entries.filter((e) => visitOf(e)?._id === initialVisitId).map((e) => e._id) : [],
    );

    const groups = useMemo(() => {
        const byVisit = new Map<string, { visit: Visit | null; entries: TreatmentEntry[] }>();
        for (const e of entries) {
            const visit = visitOf(e);
            const key = visit?._id ?? 'none';
            if (!byVisit.has(key)) byVisit.set(key, { visit, entries: [] });
            byVisit.get(key)!.entries.push(e);
        }
        // Newest visit first; work without a visit last.
        return Array.from(byVisit.values()).sort((a, b) => {
            if (!a.visit) return 1;
            if (!b.visit) return -1;
            return new Date(b.visit.startTime).getTime() - new Date(a.visit.startTime).getTime();
        });
    }, [entries]);

    if (!entries.length) return null;

    const toggle = (ids: string[], on: boolean) =>
        setPicked((prev) => (on ? Array.from(new Set([...prev, ...ids])) : prev.filter((id) => !ids.includes(id))));
    const pickedTotal = entries
        .filter((e) => picked.includes(e._id))
        .reduce((s, e) => {
            const { price, discount, quantity } = entryPrice(e, currency);
            return s + (price ?? 0) * quantity * (1 - discount / 100);
        }, 0);

    return (
        <Paper sx={{ p: 2, mb: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
                <Typography variant="h6" sx={{ flex: 1 }}>
                    {t('billing.unbilledWork', { count: entries.length })}
                </Typography>
                <Button
                    variant="contained"
                    size="small"
                    startIcon={<AddIcon />}
                    disabled={!picked.length}
                    onClick={() => {
                        onAdd(entries.filter((e) => picked.includes(e._id)));
                        setPicked([]);
                    }}
                >
                    {t('billing.addSelected', { count: picked.length })}
                    {picked.length > 0 && ` · ${formatCurrency(pickedTotal, currency)}`}
                </Button>
            </Box>
            <Stack divider={<Divider flexItem />} spacing={1}>
                {groups.map(({ visit, entries: list }) => {
                    const ids = list.map((e) => e._id);
                    const all = ids.every((id) => picked.includes(id));
                    const some = !all && ids.some((id) => picked.includes(id));
                    return (
                        <Box key={visit?._id ?? 'none'}>
                            <FormControlLabel
                                control={<Checkbox checked={all} indeterminate={some} onChange={(e) => toggle(ids, e.target.checked)} />}
                                label={
                                    <Typography variant="subtitle2" fontWeight={700}>
                                        {visit
                                            ? t('billing.visitOf', {
                                                  date: formatDate(visit.startTime),
                                                  dentist: staffName(visit.dentistId as never),
                                              })
                                            : t('billing.noVisit')}
                                    </Typography>
                                }
                            />
                            <Box sx={{ pl: 4 }}>
                                {list.map((e) => {
                                    const { price, discount, quantity } = entryPrice(e, currency);
                                    return (
                                        <Box key={e._id} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                            <FormControlLabel
                                                sx={{ flex: 1, mr: 0 }}
                                                control={
                                                    <Checkbox
                                                        size="small"
                                                        checked={picked.includes(e._id)}
                                                        onChange={(ev) => toggle([e._id], ev.target.checked)}
                                                    />
                                                }
                                                label={
                                                    <Box>
                                                        <Typography variant="body2">
                                                            {e.treatmentName}
                                                            {e.teeth.length ? ` — ${teethLabel(e.teeth)}` : ''}
                                                        </Typography>
                                                        <Typography variant="caption" color="text.secondary">
                                                            {[formatDate(e.date), staffName(e.dentistId)].join(' · ')}
                                                        </Typography>
                                                    </Box>
                                                }
                                            />
                                            <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>
                                                {quantity > 1 && `${quantity} × `}
                                                {price != null ? formatCurrency(price * quantity * (1 - discount / 100), currency) : '—'}
                                            </Typography>
                                        </Box>
                                    );
                                })}
                            </Box>
                        </Box>
                    );
                })}
            </Stack>
        </Paper>
    );
};

export default UnbilledWorkPicker;
