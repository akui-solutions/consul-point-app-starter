import { SparkleIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useLocale } from '@/i18n';
import { useTranslation } from '../i18n';
import type { AppointmentRecord } from '../types';
import { assistantMarks, type AssistantField } from '../utils/assistant';
import { formatDay, formatTime } from '../utils/dates';
import { AssistantMark } from './AssistantMark';

interface AssistantRequestProps {
  request: AppointmentRecord;
  busy: boolean;
  onReview: (request: AppointmentRecord) => void;
  onDiscard: (request: AppointmentRecord) => void;
}

const BUTTON =
  'inline-flex min-h-10 cursor-pointer items-center rounded-lg px-3.5 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50';

// What the agent detected in this conversation, as it is: some fields may be
// missing. Nothing enters the agenda until a person reviews it.
export function AssistantRequest({ request, busy, onReview, onDiscard }: AssistantRequestProps) {
  const t = useTranslation();
  const locale = useLocale();
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const marks = assistantMarks(request);

  const rows: { field: AssistantField; value: string | null }[] = [
    { field: 'contactName', value: request.contactName?.trim() || null },
    { field: 'date', value: request.date ? formatDay(request.date, locale) : null },
    { field: 'time', value: request.time ? formatTime(request.time, locale) : null },
    { field: 'durationMinutes', value: request.durationMinutes ? t.duration(request.durationMinutes) : null },
    { field: 'reason', value: request.reason?.trim() || null },
  ];

  return (
    <section
      aria-labelledby="assistant-request-title"
      aria-busy={busy}
      className="flex flex-col gap-3 rounded-xl border border-primary-muted bg-primary-surface p-4"
    >
      <div className="flex flex-col gap-0.5">
        <h2 id="assistant-request-title" className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <SparkleIcon size={16} weight="fill" className="text-primary" aria-hidden />
          {t.assistant.requestTitle}
        </h2>
        <p className="text-sm text-ink-soft">{t.assistant.requestHint}</p>
      </div>

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        {rows.map(({ field, value }) => (
          <div key={field} className="contents">
            <dt className="text-ink-soft">{t.assistant.fieldLabels[field]}</dt>
            <dd className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              {value ? (
                <span className="break-words font-medium text-ink">{value}</span>
              ) : (
                <span className="font-medium text-warning">{t.assistant.missing}</span>
              )}
              {value && marks[field] ? <AssistantMark at={marks[field]} /> : null}
            </dd>
          </div>
        ))}
      </dl>

      {confirmingDiscard ? (
        <div role="group" aria-label={t.assistant.discardQuestion} className="flex flex-wrap items-center gap-1">
          <p className="mr-1 text-sm font-medium text-ink">{t.assistant.discardQuestion}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => onDiscard(request)}
            className={`${BUTTON} bg-error text-ink-inverse hover:opacity-90`}
          >
            {t.assistant.discard}
          </button>
          <button
            type="button"
            onClick={() => setConfirmingDiscard(false)}
            className={`${BUTTON} text-ink-soft hover:bg-surface hover:text-ink`}
          >
            {t.card.keep}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onReview(request)}
            className={`${BUTTON} bg-primary text-primary-contrast hover:bg-primary-hover`}
          >
            {t.assistant.review}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmingDiscard(true)}
            className={`${BUTTON} text-ink-soft hover:bg-surface hover:text-ink`}
          >
            {t.assistant.discard}
          </button>
        </div>
      )}
    </section>
  );
}
