import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Autocomplete, TextField } from '@mui/material';
import api from '../../api/axios';
import { DiagnosisCode } from '../../types';

let cache: DiagnosisCode[] | null = null;
let loading: Promise<DiagnosisCode[]> | null = null;

/** F20: the ICD-10 K00–K08 list, loaded once per session. */
export const useDiagnosisCodes = (): DiagnosisCode[] => {
    const [codes, setCodes] = useState<DiagnosisCode[]>(cache ?? []);
    useEffect(() => {
        if (cache) return;
        loading ??= api
            .get('/dental-records/diagnosis-codes')
            .then((res) => (cache = (res.data?.data ?? res.data ?? []) as DiagnosisCode[]))
            .catch(() => {
                loading = null;
                return [];
            });
        let alive = true;
        loading.then((list) => alive && setCodes(list));
        return () => {
            alive = false;
        };
    }, []);
    return codes;
};

/** The diagnosis name in the UI language. */
export const diagnosisName = (code: DiagnosisCode | undefined, lang: string) =>
    code ? (lang === 'ru' ? code.ru : lang === 'en' ? code.en : code.hy) : '';

export const diagnosisLabel = (code: DiagnosisCode, lang: string) => `${code.code} ${diagnosisName(code, lang)}`;

interface Props {
    value: DiagnosisCode | null;
    onChange: (code: DiagnosisCode | null) => void;
    label?: string;
    size?: 'small' | 'medium';
    autoFocus?: boolean;
    /** The note's picker: each pick adds a line, then the field starts empty again. */
    clearAfterPick?: boolean;
}

/** Pick an ICD-10 dental diagnosis by code or by name, grouped by block (K02 caries…). */
const DiagnosisPicker: React.FC<Props> = ({ value, onChange, label, size = 'small', autoFocus, clearAfterPick }) => {
    const { t, i18n } = useTranslation();
    const codes = useDiagnosisCodes();
    const lang = i18n.language;
    const [input, setInput] = useState('');
    return (
        <Autocomplete
            options={codes}
            value={value}
            inputValue={input}
            onInputChange={(_, v) => setInput(v)}
            onChange={(_, v) => {
                onChange(v);
                setInput(clearAfterPick || !v ? '' : diagnosisLabel(v, lang));
            }}
            groupBy={(c) => c.group}
            getOptionLabel={(c) => diagnosisLabel(c, lang)}
            isOptionEqualToValue={(a, b) => a.code === b.code}
            // Search by the code or any of the three names.
            filterOptions={(options, { inputValue }) => {
                const q = inputValue.trim().toLowerCase();
                if (!q) return options;
                return options.filter((c) => [c.code, c.hy, c.ru, c.en].some((x) => x.toLowerCase().includes(q)));
            }}
            renderInput={(params) => <TextField {...params} size={size} autoFocus={autoFocus} label={label ?? t('dental.diagnosis')} />}
            noOptionsText={t('common.noResults')}
        />
    );
};

export default DiagnosisPicker;
