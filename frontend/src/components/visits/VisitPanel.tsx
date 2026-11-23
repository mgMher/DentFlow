import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Drawer } from '@mui/material';
import { OpenInFull as OpenIcon } from '@mui/icons-material';
import { ConfirmDialog } from '../ui';
import VisitContent from './VisitContent';

interface VisitPanelProps {
    /** The appointment to show; `null` closes the panel. */
    appointmentId: string | null;
    onClose: () => void;
    /** Something changed in the visit: reload the calendar behind. */
    onChanged?: () => void;
}

/**
 * F15: the visit as a side panel over the calendar, so reception and the
 * dentist never lose their place in the day. Closing with an unsaved note
 * asks first.
 */
const VisitPanel: React.FC<VisitPanelProps> = ({ appointmentId, onClose, onChanged }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [dirty, setDirty] = useState(false);
    const [confirmClose, setConfirmClose] = useState(false);

    const requestClose = () => {
        if (dirty) setConfirmClose(true);
        else onClose();
    };
    const close = () => {
        setConfirmClose(false);
        setDirty(false);
        onClose();
    };

    return (
        <>
            <Drawer
                anchor="right"
                open={!!appointmentId}
                onClose={requestClose}
                PaperProps={{ sx: { width: { xs: '100%', md: 860 }, maxWidth: '100%' } }}
            >
                {appointmentId && (
                    <Box sx={{ p: { xs: 2, md: 3 } }}>
                        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1 }}>
                            <Button
                                size="small"
                                startIcon={<OpenIcon fontSize="small" />}
                                onClick={() => {
                                    if (dirty) return setConfirmClose(true);
                                    navigate(`/appointments/${appointmentId}`);
                                }}
                            >
                                {t('visit.openAsPage')}
                            </Button>
                        </Box>
                        <VisitContent
                            appointmentId={appointmentId}
                            mode="panel"
                            onClose={requestClose}
                            onChanged={onChanged}
                            onDirtyChange={setDirty}
                        />
                    </Box>
                )}
            </Drawer>
            <ConfirmDialog
                open={confirmClose}
                title={t('appointments.discardTitle')}
                message={t('visit.unsavedNote')}
                confirmLabel={t('appointments.discard')}
                cancelLabel={t('appointments.keepEditing')}
                variant="danger"
                onConfirm={close}
                onCancel={() => setConfirmClose(false)}
            />
        </>
    );
};

export default VisitPanel;
