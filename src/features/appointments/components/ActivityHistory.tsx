import { ClockCounterClockwiseIcon, XIcon } from '@phosphor-icons/react';
import { useEffect, useId, useRef } from 'react';
import { useLocale, type Locale } from '@/i18n';
import type { ActivityChange, ActivityEntry } from '@/services/activityLog';
import { useActivityHistory } from '../hooks/useActivityHistory';
import { HISTORY_FIELDS } from '../hooks/useAppointments';
import { useTranslation } from '../i18n';
import type { AppointmentsTranslations } from '../i18n/es';
import { APPOINTMENT_STATUSES, type AppointmentRecord, type AppointmentStatus } from '../types';
import { formatDay, formatTime } from '../utils/dates';

interface ActivityHistoryProps {
  appointment: AppointmentRecord;
  onClose: () => void;
}

type HistoryField = (typeof HISTORY_FIELDS)[number];

const isHistoryField = (field: string): field is HistoryField => (HISTORY_FIELDS as readonly string[]).includes(field);

// A logged value as the user reads it. The log holds what the app sent, so
// anything unexpected is shown as it is.
function formatValue(
  field: HistoryField,
  value: ActivityChange['before'],
  t: AppointmentsTranslations,
  locale: Locale
): string {
  if (value === null || value === undefined || value === '') return t.history.none;
  if (field === 'status' && APPOINTMENT_STATUSES.includes(value as AppointmentStatus)) {
    return t.status[value as AppointmentStatus];
  }
  if (field === 'date' && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return formatDay(value, locale);
  if (field === 'time' && typeof value === 'string' && /^\d{2}:\d{2}$/.test(value)) return formatTime(value, locale);
  if (field === 'durationMinutes' && typeof value === 'number') return t.duration(value);
  return String(value);
}

function actionLabel(action: string, t: AppointmentsTranslations): string {
  const labels: Record<string, string> = t.history.actions;
  return labels[action] ?? t.history.actions.other;
}

const formatWhen = (at: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(
    new Date(at)
  );

function Entry({ entry }: { entry: ActivityEntry }) {
  const t = useTranslation();
  const locale = useLocale();
  const changes = (entry.changes ?? []).filter((change) => isHistoryField(change.field));

  return (
    <li className="flex flex-col gap-1 border-l-2 border-line py-1 pl-3">
      <p className="text-sm text-ink">
        <span className="font-semibold">{entry.actorName ?? t.history.someone}</span> {actionLabel(entry.action, t)}
      </p>
      <time dateTime={entry.createdAt} className="text-xs text-ink-faint">
        {formatWhen(entry.createdAt, locale)}
      </time>
      {changes.length > 0 ? (
        <ul className="flex flex-col gap-0.5 text-[0.8125rem] text-ink-soft">
          {changes.map((change) => {
            const field = change.field as HistoryField;
            const after = formatValue(field, change.after, t, locale);
            return (
              <li key={field}>
                {t.history.fields[field]}:{' '}
                {change.before === undefined || change.before === null ? (
                  <span className="text-ink">{after}</span>
                ) : (
                  <>
                    {formatValue(field, change.before, t, locale)} → <span className="text-ink">{after}</span>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </li>
  );
}

export function ActivityHistory({ appointment, onClose }: ActivityHistoryProps) {
  const t = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const history = useActivityHistory(appointment._id ?? '');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[min(calc(100%-2rem),28rem)] rounded-xl border border-line bg-bg p-0 text-ink shadow-lg backdrop:bg-black/50"
    >
      <div className="flex max-h-[80vh] flex-col gap-4 p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <h2 id={titleId} className="flex items-center gap-2 text-lg font-semibold text-ink">
              <ClockCounterClockwiseIcon size={20} aria-hidden />
              {t.history.title}
            </h2>
            {appointment.contactName ? (
              <p className="break-words text-sm text-ink-soft">{appointment.contactName}</p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label={t.actions.close}
            onClick={onClose}
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-surface hover:text-ink"
          >
            <XIcon size={20} aria-hidden />
          </button>
        </div>

        <div className="-mx-1 overflow-y-auto px-1" aria-busy={history.state === 'loading'}>
          {history.state === 'loading' ? (
            <p className="text-sm text-ink-soft">{t.history.loading}</p>
          ) : history.state === 'gone' ? (
            <p className="text-sm text-ink-soft">{t.history.gone}</p>
          ) : history.state === 'error' ? (
            <div role="alert" className="flex flex-col items-start gap-2">
              <p className="text-sm text-ink">{t.history.error}</p>
              <button
                type="button"
                onClick={() => void history.reload()}
                className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-line-strong px-3.5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-paper"
              >
                {t.error.retry}
              </button>
            </div>
          ) : history.entries.length === 0 ? (
            <p className="text-sm text-ink-soft">{t.history.empty}</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {history.entries.map((entry) => (
                <Entry key={entry.id} entry={entry} />
              ))}
            </ol>
          )}
        </div>

        {history.state === 'ready' && history.hasMore ? (
          <button
            type="button"
            disabled={history.loadingMore}
            onClick={() => void history.loadMore()}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center self-start rounded-lg border border-line-strong px-3.5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-paper disabled:cursor-wait disabled:opacity-60"
          >
            {history.loadingMore ? t.loadingMore : t.history.more}
          </button>
        ) : null}
      </div>
    </dialog>
  );
}
