import React from 'react';
import { Chip, ChipProps } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { statusKey } from '../../utils/appointments';


export interface StatusChipProps extends Omit<ChipProps, 'label'> {
    status: string;
    translationPrefix?: string;
    label?: string;
}

const statusColorMap: Record<string, { bg: string; color: string }> = {
    scheduled: { bg: '#EBF4FF', color: '#3182CE' },
    confirmed: { bg: '#F0FFF4', color: '#38A169' },
    arrived: { bg: '#FAF5FF', color: '#805AD5' },
    in_progress: { bg: '#FFFAF0', color: '#ED8936' },
    completed: { bg: '#E6FFFA', color: '#0B5E6E' },
    cancelled: { bg: '#FFF5F5', color: '#E53E3E' },
    no_show: { bg: '#F7FAFC', color: '#A0AEC0' },
    draft: { bg: '#F7FAFC', color: '#A0AEC0' },
    issued: { bg: '#FFFAF0', color: '#ED8936' },
    partial: { bg: '#EBF4FF', color: '#3182CE' },
    paid: { bg: '#F0FFF4', color: '#38A169' },
    overdue: { bg: '#FFF5F5', color: '#E53E3E' },
    active: { bg: '#F0FFF4', color: '#38A169' },
    inactive: { bg: '#F7FAFC', color: '#A0AEC0' },
    archived: { bg: '#FAF5FF', color: '#805AD5' },
    deceased: { bg: '#EDF2F7', color: '#4A5568' },
    // Treatment entries (the dental chart's tooth statuses use ToothStatusChip)
    planned: { bg: '#EBF4FF', color: '#3182CE' },
    done: { bg: '#E6FFFA', color: '#0B5E6E' },
    voided: { bg: '#F7FAFC', color: '#718096' },
    // Treatment plans (draft, completed and cancelled share the colours above)
    presented: { bg: '#FFFAF0', color: '#ED8936' },
    accepted: { bg: '#F0FFF4', color: '#38A169' },
    declined: { bg: '#FFF5F5', color: '#E53E3E' },
};

const StatusChip: React.FC<StatusChipProps> = ({ status, translationPrefix = 'appointments', label: customLabel, sx, ...props }) => {
    const { t } = useTranslation();
    const colors = statusColorMap[status] || { bg: '#F7FAFC', color: '#A0AEC0' };
    // Appointment statuses are snake_case in the API but camelCase in the locale files.
    const key = translationPrefix === 'appointments' ? statusKey(status) : `${translationPrefix}.${status}`;
    const label = customLabel || t(key, { defaultValue: status });

    return (
        <Chip
            label={label}
            size="small"
            sx={{
                backgroundColor: colors.bg,
                color: colors.color,
                fontWeight: 600,
                fontSize: 12,
                // Merged last; spreading `props` after `sx` used to replace the status colours entirely.
                ...(sx as object),
            }}
            {...props}
        />
    );
};

export default StatusChip;
