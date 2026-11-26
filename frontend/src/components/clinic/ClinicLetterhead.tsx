import React from 'react';
import { useTranslation } from 'react-i18next';
import { TFunction } from 'i18next';
import { Box, Divider, Typography } from '@mui/material';
import { Clinic } from '../../types';

export type LetterheadClinic = Pick<Clinic, 'name' | 'legalName' | 'taxId' | 'bankName' | 'bankAccount' | 'address' | 'phone' | 'email' | 'logo'>;

export const clinicAddress = (clinic: Pick<Clinic, 'address'>) =>
    [clinic.address?.street, clinic.address?.city, clinic.address?.country].filter(Boolean).join(', ');

/** `1570 0123 4567 0100`: an account number in groups of four, as banks print it. */
export const groupedAccount = (account?: string) => (account ? account.replace(/(.{4})(?=.)/g, '$1 ') : '');

/**
 * F22: the top of every printed document — logo, the clinic's name (and its
 * registered name when that differs), ՀՎՀՀ, address and contacts; with
 * `bank`, the bank and account the patient can pay to.
 */
const ClinicLetterhead: React.FC<{
    clinic: LetterheadClinic;
    bank?: boolean;
    children?: React.ReactNode;
    /** The patient's page prints in the clinic's language, not the browser's. */
    t?: TFunction;
}> = ({ clinic, bank, children, t: fixedT }) => {
    const { t: uiT } = useTranslation();
    const t = fixedT ?? uiT;
    const address = clinicAddress(clinic);
    const legal = clinic.legalName && clinic.legalName !== clinic.name ? clinic.legalName : '';
    return (
        <Box sx={{ mb: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
                {clinic.logo && (
                    <Box component="img" src={clinic.logo} alt="" sx={{ maxHeight: 64, maxWidth: 200, objectFit: 'contain' }} />
                )}
                <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="h5" fontWeight={700} sx={{ overflowWrap: 'anywhere' }}>
                        {clinic.name}
                    </Typography>
                    {legal && <Typography variant="body2">{legal}</Typography>}
                    {clinic.taxId && (
                        <Typography variant="body2">
                            {t('clinicDocs.taxId')}: {clinic.taxId}
                        </Typography>
                    )}
                    {address && <Typography variant="body2">{address}</Typography>}
                    {(clinic.phone || clinic.email) && (
                        <Typography variant="body2">{[clinic.phone, clinic.email].filter(Boolean).join(' · ')}</Typography>
                    )}
                    {bank && clinic.bankAccount && (
                        <Typography variant="body2">
                            {t('clinicDocs.bankLine', { bank: clinic.bankName || '—', account: groupedAccount(clinic.bankAccount) })}
                        </Typography>
                    )}
                </Box>
            </Box>
            <Divider sx={{ my: 2 }} />
            {children}
        </Box>
    );
};

export default ClinicLetterhead;

const esc = (value: unknown) =>
    String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

/** The same letterhead as HTML, for documents printed from their own window (the visit record). */
export const letterheadHtml = (clinic: LetterheadClinic, taxIdLabel: string) => {
    const legal = clinic.legalName && clinic.legalName !== clinic.name ? clinic.legalName : '';
    const lines = [
        legal,
        clinic.taxId ? `${taxIdLabel}: ${clinic.taxId}` : '',
        clinicAddress(clinic),
        [clinic.phone, clinic.email].filter(Boolean).join(' · '),
    ].filter(Boolean);
    const logo = clinic.logo && /^(data:image\/(png|jpeg|webp);base64,|https:\/\/)/.test(clinic.logo) ? `<img src="${esc(clinic.logo)}" alt="" style="max-height:56px;max-width:180px;object-fit:contain;margin-right:16px">` : '';
    return `<div style="display:flex;align-items:flex-start;margin-bottom:8px">${logo}<div><h1>${esc(clinic.name)}</h1>${lines
        .map((l) => `<div class="muted">${esc(l)}</div>`)
        .join('')}</div></div>`;
};
