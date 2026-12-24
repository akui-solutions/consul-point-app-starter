import { CheckCircleIcon, ClockCountdownIcon, LinkBreakIcon } from '@phosphor-icons/react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { useLocale } from '@/i18n';
import { isSessionExpired } from '@/services/api';
import { MODEL_ERROR, ModelApiError } from '@/services/modelApi';
import { isLinkUnavailable, isRateLimited, isRejectedData, isTooLarge, publicRuntime } from '@/services/publicRuntime';
import { useWait } from '../hooks/useWait';
import { useTranslation } from '../i18n';
import { APPOINTMENT_MODEL, type BookingRequest } from '../types';
import { formatDay, formatTime, nextSlot, startOf } from '../utils/dates';

// Every request lasts the same: whoever confirms it can change it from the agenda.
const REQUEST_DURATION_MINUTES = 30;

// When a limit does not say how long to wait.
const DEFAULT_WAIT_SECONDS = 60;

const FIELD =
  'min-h-11 w-full rounded-lg border bg-bg px-3 text-[0.9375rem] text-ink placeholder:text-ink-faint aria-[invalid=true]:border-error';
const LABEL = 'text-sm font-medium text-ink';
const PRIMARY_BUTTON =
  'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-contrast transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60';

type Outcome = { kind: 'sent'; date: string; time: string } | { kind: 'unavailable' } | { kind: 'expired' } | null;

const optional = (value: string): string | undefined => value.trim() || undefined;

const isSchemaUnusable = (error: unknown): boolean =>
  error instanceof ModelApiError && error.code === MODEL_ERROR.SCHEMA_UNUSABLE;

// The public face of the agenda: a visitor with no account asks for an
// appointment. It is stored without a status and without a start, so it waits
// in the agenda's "Requests from the link" until someone handles it; the
// link's automatic data, if the view declares any, is added by the platform.
export function BookingView() {
  const t = useTranslation();
  const locale = useLocale();
  const fieldId = useId();
  const resultRef = useRef<HTMLHeadingElement>(null);

  const [slot] = useState(() => nextSlot(new Date()));
  const [contactName, setContactName] = useState('');
  const [date, setDate] = useState(slot.date);
  const [time, setTime] = useState(slot.time);
  const [reason, setReason] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [blockedUntil, setBlockedUntil] = useState<number | null>(null);
  const waitMinutes = useWait(blockedUntil);
  const [outcome, setOutcome] = useState<Outcome>(null);

  // The result replaces the form: focus moves to it so it is announced.
  useEffect(() => {
    if (outcome) resultRef.current?.focus();
  }, [outcome]);

  const nameMissing = !contactName.trim();
  const whenMissing = !date || !time;
  const inPast = !whenMissing && startOf({ date, time }).getTime() < Date.now();

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // Every attempt counts against the visitor's limit, even a refused one.
    if (sending || waitMinutes > 0) return;
    if (nameMissing || whenMissing || inPast) {
      setShowErrors(true);
      return;
    }
    setSending(true);
    setSendError(null);
    const request: BookingRequest = {
      contactName: contactName.trim(),
      date,
      time,
      durationMinutes: REQUEST_DURATION_MINUTES,
      reason: optional(reason),
      // How the agenda finds the requests nobody has handled yet.
      publicRequest: true,
    };
    try {
      // The answer carries only the view's return fields: fall back to what was sent.
      const saved = await publicRuntime.create<BookingRequest>(APPOINTMENT_MODEL, request);
      setOutcome({ kind: 'sent', date: saved.date ?? date, time: saved.time ?? time });
    } catch (error) {
      if (isLinkUnavailable(error)) setOutcome({ kind: 'unavailable' });
      else if (isSessionExpired(error)) setOutcome({ kind: 'expired' });
      else if (isRateLimited(error))
        setBlockedUntil(Date.now() + (error.retryAfterSeconds ?? DEFAULT_WAIT_SECONDS) * 1000);
      else if (isTooLarge(error)) setSendError(t.booking.errors.tooLarge);
      else if (isRejectedData(error)) setSendError(t.booking.errors.rejected);
      else if (isSchemaUnusable(error)) setSendError(t.booking.errors.config);
      else setSendError(t.booking.errors.send);
    } finally {
      setSending(false);
    }
  };

  const startAgain = () => {
    setContactName('');
    setReason('');
    setShowErrors(false);
    setOutcome(null);
  };

  if (outcome?.kind === 'unavailable' || outcome?.kind === 'expired') {
    const copy = outcome.kind === 'unavailable' ? t.booking.unavailable : t.booking.expired;
    const Icon = outcome.kind === 'unavailable' ? LinkBreakIcon : ClockCountdownIcon;
    return (
      <EmptyState
        icon={<Icon size={32} weight="duotone" />}
        title={copy.title}
        description={copy.description}
        headingRef={resultRef}
      />
    );
  }

  if (outcome?.kind === 'sent') {
    return (
      <EmptyState
        icon={<CheckCircleIcon size={32} weight="duotone" className="text-success" />}
        title={t.booking.sent.title}
        description={t.booking.sent.message(formatDay(outcome.date, locale), formatTime(outcome.time, locale))}
        headingRef={resultRef}
        action={
          <button type="button" onClick={startAgain} className={PRIMARY_BUTTON}>
            {t.booking.sent.another}
          </button>
        }
      />
    );
  }

  const alert = waitMinutes > 0 ? t.booking.errors.limit(waitMinutes) : sendError;
  const whenError = whenMissing ? t.form.required : inPast ? t.booking.dateInPast : null;

  return (
    <section aria-labelledby={`${fieldId}-title`} className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 id={`${fieldId}-title`} className="text-xl font-semibold text-ink">
          {t.booking.title}
        </h1>
        <p className="text-sm text-ink-soft">{t.booking.intro}</p>
      </header>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${fieldId}-name`} className={LABEL}>
            {t.booking.name}
          </label>
          <input
            id={`${fieldId}-name`}
            type="text"
            autoComplete="name"
            required
            maxLength={200}
            value={contactName}
            placeholder={t.booking.namePlaceholder}
            aria-invalid={showErrors && nameMissing}
            aria-describedby={showErrors && nameMissing ? `${fieldId}-name-error` : undefined}
            onChange={(event) => setContactName(event.target.value)}
            className={`${FIELD} border-line-strong`}
          />
          {showErrors && nameMissing ? (
            <p id={`${fieldId}-name-error`} className="text-xs font-semibold text-error">
              {t.form.required}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${fieldId}-date`} className={LABEL}>
                {t.form.date}
              </label>
              <input
                id={`${fieldId}-date`}
                type="date"
                required
                min={slot.date}
                value={date}
                aria-invalid={showErrors && Boolean(whenError)}
                aria-describedby={showErrors && whenError ? `${fieldId}-when-error` : undefined}
                onChange={(event) => setDate(event.target.value)}
                className={`${FIELD} border-line-strong`}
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
                aria-invalid={showErrors && Boolean(whenError)}
                aria-describedby={showErrors && whenError ? `${fieldId}-when-error` : undefined}
                onChange={(event) => setTime(event.target.value)}
                className={`${FIELD} border-line-strong`}
              />
            </div>
          </div>
          {showErrors && whenError ? (
            <p id={`${fieldId}-when-error`} className="text-xs font-semibold text-error">
              {whenError}
            </p>
          ) : null}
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
            placeholder={t.booking.reasonPlaceholder}
            onChange={(event) => setReason(event.target.value)}
            className={`${FIELD} border-line-strong`}
          />
        </div>

        {alert ? (
          <p role="alert" className="rounded-lg bg-error-surface px-3 py-2 text-sm font-semibold text-error">
            {alert}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={sending || waitMinutes > 0}
          className={`${PRIMARY_BUTTON} w-full sm:w-auto sm:self-start`}
        >
          {sending ? t.booking.sending : t.booking.submit}
        </button>
      </form>
    </section>
  );
}
