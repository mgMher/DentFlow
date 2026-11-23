import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { Box, Button } from '@mui/material';
import { ArrowBack as BackIcon } from '@mui/icons-material';
import { PageHeader } from '../../components/ui';
import VisitContent from '../../components/visits/VisitContent';

/**
 * One appointment as a page (links from the patient's visits, notifications,
 * the dashboard). F15: the same content as the visit panel on the calendar.
 */
const AppointmentDetailPage: React.FC = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { id } = useParams<{ id: string }>();

    return (
        <Box>
            <PageHeader title={t('visit.title')}>
                <Button variant="outlined" startIcon={<BackIcon />} onClick={() => navigate(-1)}>
                    {t('common.back')}
                </Button>
            </PageHeader>
            {id && <VisitContent appointmentId={id} mode="page" />}
        </Box>
    );
};

export default AppointmentDetailPage;
