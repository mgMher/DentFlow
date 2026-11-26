import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Typography } from '@mui/material';
import { Delete as DeleteIcon, Image as ImageIcon } from '@mui/icons-material';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
/** Sharp on printed A4 at the 64px height the letterhead uses, on a 2x screen too. */
const MAX_WIDTH = 600;
const MAX_HEIGHT = 200;
/** The API takes up to 300,000 characters; stay well under. */
const MAX_LENGTH = 250_000;

/** Scale down (never up), keeping the shape; PNG keeps a transparent background, JPEG if PNG is too big. */
const toLogoDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('read-failed'));
        reader.onload = () => {
            const image = new Image();
            image.onerror = () => reject(new Error('decode-failed'));
            image.onload = () => {
                const scale = Math.min(1, MAX_WIDTH / image.width, MAX_HEIGHT / image.height);
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(image.width * scale));
                canvas.height = Math.max(1, Math.round(image.height * scale));
                const ctx = canvas.getContext('2d');
                if (!ctx) return reject(new Error('canvas-unavailable'));
                ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
                const png = canvas.toDataURL('image/png');
                if (png.length <= MAX_LENGTH) return resolve(png);
                // JPEG has no transparency: put the logo on white first.
                ctx.globalCompositeOperation = 'destination-over';
                ctx.fillStyle = '#fff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                const jpeg = canvas.toDataURL('image/jpeg', 0.85);
                return jpeg.length <= MAX_LENGTH ? resolve(jpeg) : reject(new Error('too-large'));
            };
            image.src = String(reader.result);
        };
        reader.readAsDataURL(file);
    });

/** F22: the clinic's logo for printed documents — picked, shrunk in the browser, shown as it will print. */
const LogoUpload: React.FC<{ value?: string; onChange: (dataUrl: string) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => {
    const { t } = useTranslation();
    const inputRef = useRef<HTMLInputElement>(null);
    const [error, setError] = useState<string | null>(null);

    const pick = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setError(null);
        if (!ACCEPTED_TYPES.includes(file.type)) return setError(t('patients.photoTypeError'));
        if (file.size > MAX_SOURCE_BYTES) return setError(t('patients.photoSizeError'));
        try {
            onChange(await toLogoDataUrl(file));
        } catch {
            setError(t('clinicDocs.logoError'));
        }
    };

    return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
            <Box
                sx={{
                    width: 200,
                    height: 72,
                    border: '1px dashed',
                    borderColor: 'divider',
                    borderRadius: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    bgcolor: '#fff',
                    flexShrink: 0,
                }}
            >
                {value ? (
                    <Box component="img" src={value} alt={t('clinicDocs.logo')} sx={{ maxHeight: 64, maxWidth: 190, objectFit: 'contain' }} />
                ) : (
                    <ImageIcon sx={{ color: 'text.disabled' }} />
                )}
            </Box>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                    <Button size="small" variant="outlined" disabled={disabled} onClick={() => inputRef.current?.click()}>
                        {value ? t('clinicDocs.changeLogo') : t('clinicDocs.uploadLogo')}
                    </Button>
                    {value && (
                        <Button size="small" color="error" startIcon={<DeleteIcon />} disabled={disabled} onClick={() => onChange('')}>
                            {t('common.delete')}
                        </Button>
                    )}
                </Box>
                <Typography variant="caption" color={error ? 'error' : 'text.secondary'}>
                    {error ?? t('clinicDocs.logoHint')}
                </Typography>
            </Box>
            <input ref={inputRef} type="file" accept={ACCEPTED_TYPES.join(',')} hidden onChange={pick} />
        </Box>
    );
};

export default LogoUpload;
