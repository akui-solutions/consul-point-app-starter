import { XIcon } from '@phosphor-icons/react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { Contact } from '@/services/contactsService';
import { useTranslation } from '../i18n';
import { DURATION_OPTIONS, type AppointmentDraft, type AppointmentRecord, type ContactsState } from '../types';
import { assistantMarks } from '../utils/assistant';
import { nextSlot } from '../utils/dates';
import { classifySaveError, invalidFields } from '../utils/saveErrors';
import { AssistantMark } from './AssistantMark';
import { ContactPicker } from './ContactPicker';

interface AppointmentFormProps {
  // The appointment being edited, or null to book a new one. One the agent
  // created may lack any field: the form asks for what is missing.
  appointment: AppointmentRecord | null;
  // Booking what the agent detected: whoever reviews it books it.
  reviewing?: boolean;
  contacts: ContactsState;
  onContactCreated: (contact: Contact) => void;
  // Fields the form does not show but a new appointment carries.
  defaults: Pick<AppointmentDraft, 'createdById' | 'createdByName' | 'chatId'>;
  onSubmit: (draft: AppointmentDraft) => Promise<void>;
  onClose: () => void;
}

const FIELD =
  'min-h-11 rounded-lg border border-line-strong bg-bg px-3 text-[0.9375rem] text-ink placeholder:text-ink-faint aria-[invalid=true]:border-error';
const LABEL = 'text-sm font-medium text-ink';

// The fields of the form the server can name in a 422.
const FORM_FIELDS = ['contactName', 'date', 'time', 'durationMinutes', 'reason', 'notes'] as const;
type FormField = (typeof FORM_FIELDS)[number];

type SaveProblem = { kind: 'invalid'; fields: FormField[] } | { kind: 'accessDenied' } | { kind: 'other' };

function toSaveProblem(error: unknown): SaveProblem {
  switch (classifySaveError(error)) {
    case 'invalid':
      return {
        kind: 'invalid',
        fields: invalidFields(error).filter((field): field is FormField => FORM_FIELDS.includes(field as FormField)),
      };
    case 'accessDenied':
      return { kind: 'accessDenied' };
    default:
      return { kind: 'other' };
  }
}

export function AppointmentForm({
  appointment,
  reviewing = false,
  contacts,
  onContactCreated,
  defaults,
  onSubmit,
  onClose,
}: AppointmentFormProps) {
  const t = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const fieldId = useId();

  const [contactName, setContactName] = useState(appointment?.contactName ?? '');
  const [contactId, setContactId] = useState(appointment?.contactId ?? undefined);
  const [slot] = useState(() => nextSlot(new Date()));
  const [date, setDate] = useState(appointment?.date ?? slot.date);
  const [time, setTime] = useState(appointment?.time ?? slot.time);
  const [durationMinutes, setDurationMinutes] = useState(appointment?.durationMinutes ?? 30);
  // Values the agent filled in, marked until the user changes them.
  const marks = appointment ? assistantMarks(appointment) : {};
  const mark = (field: keyof typeof marks, unchanged: boolean) =>
    marks[field] && unchanged ? <AssistantMark at={marks[field]} /> : null;
  const [reason, setReason] = useState(appointment?.reason ?? '');
  const [notes, setNotes] = useState(appointment?.notes ?? '');
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<SaveProblem | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // The agent may have written a length that is not one of the usual ones.
  const durationChoices = [...new Set<number>([...DURATION_OPTIONS, durationMinutes])].sort((a, b) => a - b);

  const nameMissing = !contactName.trim();
  const invalid = nameMissing || !date || !time;
  const rejected = (field: FormField) => problem?.kind === 'invalid' && problem.fields.includes(field);

  // A blank optional field is left out of a new appointment. On an edit it is
  // sent as null, which clears it: a field left out keeps its stored value.
  const optional = (value: string): string | null | undefined => value.trim() || (appointment ? null : undefined);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (invalid) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      // Empty optional fields are left out: the data model rejects blank extras.
      await onSubmit({
        ...(appointment && !reviewing
          ? {
              createdById: appointment.createdById,
              createdByName: appointment.createdByName,
              chatId: appointment.chatId,
            }
          : defaults),
        contactName: contactName.trim(),
        contactId: contactId ?? (appointment ? null : undefined),
        date,
        time,
        durationMinutes,
        status: appointment?.status ?? 'pending',
        reason: optional(reason),
        notes: optional(notes),
      });
      onClose();
    } catch (error) {
      setProblem(toSaveProblem(error));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[min(calc(100%-2rem),30rem)] rounded-xl border border-line bg-bg p-0 text-ink shadow-lg backdrop:bg-black/50"
    >
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-lg font-semibold text-ink">
            {reviewing ? t.form.reviewTitle : appointment ? t.form.editTitle : t.form.createTitle}
          </h2>
          <button
            type="button"
            aria-label={t.actions.close}
            onClick={onClose}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-surface hover:text-ink"
          >
            <XIcon size={20} aria-hidden />
          </button>
        </div>

        <ContactPicker
          name={contactName}
          contactId={contactId}
          contacts={contacts}
          onContactCreated={onContactCreated}
          error={showErrors && nameMissing ? t.form.required : rejected('contactName') ? t.form.rejected : null}
          onChange={(value) => {
            setContactName(value.name);
            setContactId(value.contactId);
          }}
        />
        {mark('contactName', contactName === appointment?.contactName)}

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${fieldId}-date`} className={LABEL}>
              {t.form.date}
            </label>
            <input
              id={`${fieldId}-date`}
              type="date"
              required
              value={date}
              aria-invalid={(showErrors && !date) || rejected('date')}
              onChange={(event) => setDate(event.target.value)}
              className={FIELD}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${fieldId}-time`} className={LABEL}>
              {t.form.time}
            </label>
            <input
              id={`${fieldId}-time`}
              type="time"
              required
              value={time}
              aria-invalid={(showErrors && !time) || rejected('time')}
              onChange={(event) => setTime(event.target.value)}
              className={FIELD}
            />
          </div>
        </div>
        {mark('date', date === appointment?.date) ?? mark('time', time === appointment?.time)}
        {showErrors && (!date || !time) ? (
          <p className="-mt-2 text-xs font-semibold text-error">{t.form.required}</p>
        ) : rejected('date') || rejected('time') ? (
          <p className="-mt-2 text-xs font-semibold text-error">{t.form.rejected}</p>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${fieldId}-duration`} className={LABEL}>
            {t.form.duration}
          </label>
          <select
            id={`${fieldId}-duration`}
            value={durationMinutes}
            aria-invalid={rejected('durationMinutes')}
            onChange={(event) => setDurationMinutes(Number(event.target.value))}
            className={`${FIELD} cursor-pointer`}
          >
            {durationChoices.map((minutes) => (
              <option key={minutes} value={minutes}>
                {t.duration(minutes)}
              </option>
            ))}
          </select>
          {mark('durationMinutes', durationMinutes === appointment?.durationMinutes)}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${fieldId}-reason`} className={LABEL}>
            {t.form.reason} <span className="font-normal text-ink-soft">({t.form.optional})</span>
          </label>
          <input
            id={`${fieldId}-reason`}
            type="text"
            maxLength={120}
            value={reason}
            aria-invalid={rejected('reason')}
            placeholder={t.form.reasonPlaceholder}
            onChange={(event) => setReason(event.target.value)}
            className={FIELD}
          />
          {mark('reason', reason === (appointment?.reason ?? ''))}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${fieldId}-notes`} className={LABEL}>
            {t.form.notes} <span className="font-normal text-ink-soft">({t.form.optional})</span>
          </label>
          <textarea
            id={`${fieldId}-notes`}
            rows={3}
            maxLength={500}
            value={notes}
            aria-invalid={rejected('notes')}
            placeholder={t.form.notesPlaceholder}
            onChange={(event) => setNotes(event.target.value)}
            className={`${FIELD} py-2`}
          />
        </div>

        {problem ? (
          <p role="alert" className="rounded-lg bg-error-surface px-3 py-2 text-sm font-semibold text-error">
            {problem.kind === 'accessDenied'
              ? t.form.accessDenied
              : problem.kind === 'invalid'
                ? problem.fields.length > 0
                  ? t.form.invalidFields
                  : t.form.invalid
                : t.form.saveError}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-4 text-sm font-medium text-ink-soft transition-colors duration-150 hover:bg-surface hover:text-ink"
          >
            {t.actions.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-contrast transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? t.form.saving : appointment && !reviewing ? t.actions.save : t.form.create}
          </button>
        </div>
      </form>
    </dialog>
  );
}
