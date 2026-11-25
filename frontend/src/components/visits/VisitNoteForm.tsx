import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import {
    Alert,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    List,
    ListItem,
    ListItemText,
    Menu,
    MenuItem,
    Stack,
    TextField,
    ToggleButton,
    ToggleButtonGroup,
    Tooltip,
    Typography,
} from '@mui/material';
import {
    Delete as DeleteIcon,
    NoteAdd as TemplateIcon,
    Print as PrintIcon,
    Save as SaveIcon,
    BookmarkAdd as SaveTemplateIcon,
} from '@mui/icons-material';
import api from '../../api/axios';
import { usePermission } from '../../hooks';
import { NOTE_FIELDS, NoteField, NoteTemplate, NoteText, VisitNote } from '../../types';
import DiagnosisPicker, { diagnosisLabel } from '../dental/DiagnosisPicker';
import { apiErrorMessage } from '../../utils/apiError';
import { formatDateTime } from '../../utils/formatters';
import { staffName } from '../../utils/references';

const EMPTY: NoteText = { complaint: '', findings: '', diagnosis: '', treatment: '', recommendations: '' };
const ROWS: Record<NoteField, number> = { complaint: 2, findings: 3, diagnosis: 2, treatment: 3, recommendations: 2 };

const textOf = (note?: Partial<NoteText> | null): NoteText =>
    Object.fromEntries(NOTE_FIELDS.map((f) => [f, note?.[f] ?? ''])) as NoteText;

interface VisitNoteFormProps {
    appointmentId: string;
    note: VisitNote | null;
    /** Called with the saved note, so the panel shows it. */
    onSaved: (note: VisitNote) => void;
    onPrint: (text: NoteText) => void;
    /** Reports unsaved text, so closing the panel can warn. */
    onDirtyChange?: (dirty: boolean) => void;
}

/**
 * F15: the clinical note — complaint, findings, diagnosis, work done,
 * recommendations. Templates fill empty parts and add to filled ones, so a
 * template never wipes what was written.
 */
const VisitNoteForm: React.FC<VisitNoteFormProps> = ({ appointmentId, note, onSaved, onPrint, onDirtyChange }) => {
    const { t, i18n } = useTranslation();
    const can = usePermission();
    const canWrite = can('writeVisitNotes');
    const isAdmin = can('manageNoteTemplates');

    const saved = useMemo(() => textOf(note), [note]);
    const [text, setText] = useState<NoteText>(saved);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [templates, setTemplates] = useState<NoteTemplate[]>([]);
    const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
    const [saveAs, setSaveAs] = useState<{ name: string; scope: 'personal' | 'clinic' } | null>(null);
    const [manage, setManage] = useState(false);

    useEffect(() => setText(saved), [saved]);
    const dirty = NOTE_FIELDS.some((f) => text[f] !== saved[f]);
    useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
    const empty = NOTE_FIELDS.every((f) => !text[f].trim());

    const loadTemplates = () =>
        api.get('/note-templates')
            .then((res) => setTemplates(res.data?.data ?? res.data ?? []))
            .catch(() => setTemplates([]));
    useEffect(() => {
        if (canWrite) loadTemplates();
    }, [canWrite]);

    const apply = (tpl: NoteTemplate) => {
        setMenuAnchor(null);
        setText((prev) =>
            Object.fromEntries(
                NOTE_FIELDS.map((f) => {
                    const add = tpl[f]?.trim();
                    if (!add) return [f, prev[f]];
                    return [f, prev[f].trim() ? `${prev[f].trim()}\n${add}` : add];
                }),
            ) as NoteText,
        );
    };

    const save = async () => {
        setSaving(true);
        setError(null);
        try {
            const res = await api.put(`/visits/${appointmentId}/note`, text);
            onSaved(res.data?.data ?? res.data);
            toast.success(t('visit.noteSaved'));
        } catch (err) {
            setError(apiErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const saveTemplate = async () => {
        if (!saveAs?.name.trim()) return;
        try {
            await api.post('/note-templates', { name: saveAs.name.trim(), personal: saveAs.scope === 'personal', ...text });
            toast.success(t('visit.templateSaved'));
            setSaveAs(null);
            loadTemplates();
        } catch (err) {
            toast.error(apiErrorMessage(err));
        }
    };

    const removeTemplate = async (tpl: NoteTemplate) => {
        try {
            await api.delete(`/note-templates/${tpl._id}`);
            loadTemplates();
        } catch (err) {
            toast.error(apiErrorMessage(err));
        }
    };

    const own = templates.filter((tpl) => tpl.ownerId);
    const clinic = templates.filter((tpl) => !tpl.ownerId);

    return (
        <Box>
            {canWrite && (
                <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
                    <Button size="small" variant="outlined" startIcon={<TemplateIcon />} onClick={(e) => setMenuAnchor(e.currentTarget)}>
                        {t('visit.fromTemplate')}
                    </Button>
                    <Button
                        size="small"
                        variant="outlined"
                        startIcon={<SaveTemplateIcon />}
                        disabled={empty}
                        onClick={() => setSaveAs({ name: '', scope: 'personal' })}
                    >
                        {t('visit.saveAsTemplate')}
                    </Button>
                    <Box sx={{ flex: 1 }} />
                    <Button size="small" startIcon={<PrintIcon />} disabled={empty} onClick={() => onPrint(text)}>
                        {t('visit.printRecord')}
                    </Button>
                </Stack>
            )}
            <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={() => setMenuAnchor(null)}>
                {templates.length === 0 && <MenuItem disabled>{t('visit.noTemplates')}</MenuItem>}
                {own.length > 0 && <MenuItem disabled dense>{t('visit.myTemplates')}</MenuItem>}
                {own.map((tpl) => (
                    <MenuItem key={tpl._id} onClick={() => apply(tpl)}>
                        {tpl.name}
                    </MenuItem>
                ))}
                {clinic.length > 0 && <MenuItem disabled dense>{t('visit.clinicTemplates')}</MenuItem>}
                {clinic.map((tpl) => (
                    <MenuItem key={tpl._id} onClick={() => apply(tpl)}>
                        {tpl.name}
                    </MenuItem>
                ))}
                {templates.length > 0 && (
                    <MenuItem
                        divider={false}
                        onClick={() => {
                            setMenuAnchor(null);
                            setManage(true);
                        }}
                        sx={{ color: 'text.secondary', fontSize: 13 }}
                    >
                        {t('visit.manageTemplates')}
                    </MenuItem>
                )}
            </Menu>

            {error && (
                <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
                    {error}
                </Alert>
            )}
            <Stack spacing={2}>
                {NOTE_FIELDS.map((f) => (
                    <Box key={f}>
                        <TextField
                            label={t(`visit.note.${f}`)}
                            value={text[f]}
                            onChange={(e) => setText((prev) => ({ ...prev, [f]: e.target.value }))}
                            multiline
                            minRows={ROWS[f]}
                            fullWidth
                            size="small"
                            disabled={!canWrite}
                            inputProps={{ maxLength: 5000 }}
                        />
                        {/* F20: an ICD-10 code adds "K02.1 Caries of dentine" on its own line; the text stays free. */}
                        {f === 'diagnosis' && canWrite && (
                            <Box sx={{ mt: 1 }}>
                                <DiagnosisPicker
                                    value={null}
                                    clearAfterPick
                                    label={t('visit.addIcd')}
                                    onChange={(code) =>
                                        code &&
                                        setText((prev) => {
                                            const line = diagnosisLabel(code, i18n.language);
                                            return { ...prev, diagnosis: prev.diagnosis.trim() ? `${prev.diagnosis.trim()}\n${line}` : line };
                                        })
                                    }
                                />
                            </Box>
                        )}
                    </Box>
                ))}
            </Stack>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mt: 2, flexWrap: 'wrap' }}>
                {note?.updatedAt && (
                    <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
                        {t('visit.lastSaved', {
                            time: formatDateTime(note.updatedAt),
                            name: note.updatedBy ? staffName(note.updatedBy) : '',
                        })}
                    </Typography>
                )}
                {canWrite && (
                    <Button variant="contained" startIcon={<SaveIcon />} disabled={!dirty || saving} onClick={save} sx={{ ml: 'auto' }}>
                        {saving ? t('common.loading') : t('visit.saveNote')}
                    </Button>
                )}
            </Box>

            <Dialog open={!!saveAs} onClose={() => setSaveAs(null)} maxWidth="xs" fullWidth>
                <DialogTitle>{t('visit.saveAsTemplate')}</DialogTitle>
                <DialogContent>
                    <TextField
                        autoFocus
                        fullWidth
                        size="small"
                        label={t('visit.templateName')}
                        value={saveAs?.name ?? ''}
                        onChange={(e) => setSaveAs((prev) => prev && { ...prev, name: e.target.value })}
                        sx={{ mt: 1 }}
                        inputProps={{ maxLength: 100 }}
                    />
                    {isAdmin && (
                        <ToggleButtonGroup
                            exclusive
                            fullWidth
                            size="small"
                            value={saveAs?.scope ?? 'personal'}
                            onChange={(_, v) => v && setSaveAs((prev) => prev && { ...prev, scope: v })}
                            sx={{ mt: 2 }}
                        >
                            <ToggleButton value="personal">{t('visit.forMe')}</ToggleButton>
                            <ToggleButton value="clinic">{t('visit.forClinic')}</ToggleButton>
                        </ToggleButtonGroup>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button color="inherit" onClick={() => setSaveAs(null)}>
                        {t('common.cancel')}
                    </Button>
                    <Button variant="contained" disabled={!saveAs?.name.trim()} onClick={saveTemplate}>
                        {t('common.save')}
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog open={manage} onClose={() => setManage(false)} maxWidth="xs" fullWidth>
                <DialogTitle>{t('visit.manageTemplates')}</DialogTitle>
                <DialogContent>
                    <List dense>
                        {templates.map((tpl) => {
                            const mayRemove = !!tpl.ownerId || isAdmin;
                            return (
                                <ListItem
                                    key={tpl._id}
                                    secondaryAction={
                                        mayRemove && (
                                            <Tooltip title={t('common.delete')}>
                                                <IconButton edge="end" size="small" onClick={() => removeTemplate(tpl)}>
                                                    <DeleteIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                        )
                                    }
                                >
                                    <ListItemText
                                        primary={tpl.name}
                                        secondary={tpl.ownerId ? t('visit.myTemplates') : t('visit.clinicTemplates')}
                                    />
                                </ListItem>
                            );
                        })}
                    </List>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setManage(false)}>{t('common.close')}</Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export { EMPTY as EMPTY_NOTE };
export default VisitNoteForm;
