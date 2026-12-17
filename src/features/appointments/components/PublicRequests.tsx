import { LinkSimpleIcon } from '@phosphor-icons/react';
import { useLocale } from '@/i18n';
import type { CountResult } from '@/services/modelApi';
import { useTranslation } from '../i18n';
import type { Appointment } from '../types';
import { formatDay, formatTime } from '../utils/dates';

interface PublicRequestsProps {
  requests: Appointment[];
  count: CountResult | null;
  failed: boolean;
  hasMore: boolean;
  busyId: string | null;
  onConfirm: (request: Appointment) => void;
  onReview: (request: Appointment) => void;
  onReject: (request: Appointment) => void;
  onRetry: () => void;
  onLoadMore: () => void;
}

const BUTTON =
  'inline-flex min-h-10 cursor-pointer items-center rounded-lg px-3.5 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50';

// What visitors asked for from the public link. Nothing enters the agenda, nor
// its counts, until someone confirms, reviews or rejects it.
export function PublicRequests({
  requests,
  count,
  failed,
  hasMore,
  busyId,
  onConfirm,
  onReview,
  onReject,
  onRetry,
  onLoadMore,
}: PublicRequestsProps) {
  const t = useTranslation();
  const locale = useLocale();
  const total = count
    ? count.capped
      ? t.moreThan(count.count.toLocaleString(locale))
      : count.count.toLocaleString(locale)
    : null;

  if (failed) {
    return (
      <p
        role="alert"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-2 text-sm text-ink-soft"
      >
        {t.publicRequests.error}
        <button type="button" onClick={onRetry} className={`${BUTTON} min-h-9 px-2 text-primary hover:bg-paper`}>
          {t.publicRequests.retry}
        </button>
      </p>
    );
  }
  if (requests.length === 0) return null;

  return (
    <section
      aria-labelledby="public-requests-title"
      className="flex flex-col gap-3 rounded-xl border border-line bg-paper p-4"
    >
      <div className="flex flex-col gap-0.5">
        <h2 id="public-requests-title" className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <LinkSimpleIcon size={16} weight="bold" className="text-primary" aria-hidden />
          {t.publicRequests.title}
          {total ? <span className="font-normal text-ink-soft">({total})</span> : null}
        </h2>
        <p className="text-sm text-ink-soft">{t.publicRequests.hint}</p>
      </div>

      <ul className="flex flex-col divide-y divide-line">
        {requests.map((request) => {
          const busy = busyId === request._id;
          const summary = [
            `${formatDay(request.date, locale)}, ${formatTime(request.time, locale)}`,
            t.duration(request.durationMinutes),
            request.reason?.trim(),
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <li
              key={request._id}
              aria-busy={busy}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 basis-48 flex-1 flex-col">
                <p className="break-words text-[0.9375rem] font-medium text-ink">{request.contactName}</p>
                <p className="text-sm text-ink-soft">{summary}</p>
              </div>
              <div role="group" aria-label={request.contactName} className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onConfirm(request)}
                  className={`${BUTTON} bg-primary text-primary-contrast hover:bg-primary-hover`}
                >
                  {t.publicRequests.confirm}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onReview(request)}
                  className={`${BUTTON} border border-line-strong text-ink hover:bg-bg`}
                >
                  {t.publicRequests.review}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onReject(request)}
                  className={`${BUTTON} text-ink-soft hover:bg-bg hover:text-ink`}
                >
                  {t.publicRequests.reject}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {hasMore ? (
        <button type="button" onClick={onLoadMore} className={`${BUTTON} self-start text-primary hover:bg-bg`}>
          {t.publicRequests.more}
        </button>
      ) : null}
    </section>
  );
}
