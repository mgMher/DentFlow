import { TFunction } from 'i18next';
import { NOTE_FIELDS, NoteText, Patient, VisitSummary } from '../../types';
import { formatDate, formatTime } from '../../utils/formatters';
import { patientName, staffName } from '../../utils/references';
import { LetterheadClinic, letterheadHtml } from '../clinic/ClinicLetterhead';

const esc = (value: unknown) =>
    String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

/**
 * F15: the visit record on paper — clinic, patient, date, dentist, the
 * clinical note and the work done (no prices), with a line to sign. Opens
 * in its own window so the app around it never ends up on the page.
 */
export function printVisitRecord(t: TFunction, clinic: LetterheadClinic, visit: VisitSummary, text: NoteText) {
    const { appointment, patient, work } = visit;
    const rows = NOTE_FIELDS.filter((f) => text[f].trim())
        .map((f) => `<h3>${esc(t(`visit.note.${f}`))}</h3><p>${esc(text[f]).replace(/\n/g, '<br>')}</p>`)
        .join('');
    const done = work.length
        ? `<h3>${esc(t('visit.workToday'))}</h3><ul>${work
              .map((w) => `<li>${esc(w.treatmentName)}${w.teeth?.length ? ` — ${esc(w.teeth.join(', '))}` : ''}</li>`)
              .join('')}</ul>`
        : '';
    const birth = patient.dateOfBirth ? ` · ${esc(t('patients.dateOfBirth'))}: ${esc(formatDate(patient.dateOfBirth))}` : '';
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(t('visit.recordTitle'))}</title>
<style>
body{font-family:Arial,sans-serif;color:#1a202c;margin:32px;font-size:13px;line-height:1.5}
h1{font-size:18px;margin:0 0 4px}h2{font-size:15px;margin:24px 0 8px}h3{font-size:13px;margin:16px 0 4px;color:#4a5568}
p{margin:0;white-space:normal}.muted{color:#718096}.sign{margin-top:48px;display:flex;justify-content:space-between}
.sign div{border-top:1px solid #a0aec0;padding-top:4px;width:40%;font-size:12px;color:#4a5568}
</style></head><body>
${letterheadHtml(clinic, t('clinicDocs.taxId'))}
<div class="muted">${esc(t('visit.recordTitle'))}</div>
<h2>${esc(patientName(patient as Patient))}</h2>
<div class="muted">${esc(formatDate(appointment.startTime))} ${esc(formatTime(appointment.startTime))} · ${esc(t('appointments.dentist'))}: ${esc(staffName(appointment.dentistId))}${birth}</div>
${rows}${done}
<div class="sign"><div>${esc(t('visit.dentistSignature'))}</div><div>${esc(t('visit.patientSignature'))}</div></div>
<script>window.onload=function(){window.print();}</script>
</body></html>`;
    const win = window.open('', '_blank', 'width=800,height=900');
    if (!win) return false;
    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
}
