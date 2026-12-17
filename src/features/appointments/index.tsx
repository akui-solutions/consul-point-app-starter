import { CalendarBlankIcon, FlaskIcon, FunnelSimpleIcon } from '@phosphor-icons/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { LoadingState } from '@/components/LoadingState';
import { NoContextState } from '@/components/NoContextState';
import { IS_MOCK, type AppConfig } from '@/config';
import { useLocale } from '@/i18n';
import { isEmbedded, parentSync } from '@/services/parentSync';
import { AgendaToolbar } from './components/AgendaToolbar';
import { ActivityHistory } from './components/ActivityHistory';
import { AppointmentForm } from './components/AppointmentForm';
import { AppointmentList } from './components/AppointmentList';
import { AssistantRequest } from './components/AssistantRequest';
import { PublicRequests } from './components/PublicRequests';
import { Notice, type NoticeContent } from './components/Notice';
import { useAppointments } from './hooks/useAppointments';
import { useAssistantRequest } from './hooks/useAssistantRequest';
import { usePublicRequests } from './hooks/usePublicRequests';
import { useContacts } from './hooks/useContacts';
import { useSessionUser } from './hooks/useSessionUser';
import { useTranslation } from './i18n';
import {
  type AgendaScope,
  type Appointment,
  type AppointmentDraft,
  type AppointmentRecord,
  type AppointmentStatus,
  type StatusFilterValue,
} from './types';
import { buildConfirmationText } from './utils/confirmationText';
import { groupByDay } from './utils/dates';
import { classifySaveError, type SaveFailure } from './utils/saveErrors';

interface AppointmentsProps {
  config: AppConfig;
}

// `reviewing`: what the agent detected. `fromLink`: a request from the public link.
type FormTarget = { appointment: AppointmentRecord | null; reviewing?: boolean; fromLink?: boolean } | null;

export function Appointments({ config }: AppointmentsProps) {
  const t = useTranslation();
  const locale = useLocale();
  const hasContext = IS_MOCK || config.syncEnabled;

  const [scope, setScope] = useState<AgendaScope>('upcoming');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('all');

  const { user } = useSessionUser(hasContext);
  const [notice, setNotice] = useState<NoticeContent | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const agenda = useAppointments(hasContext, scope, statusFilter, {
    onHistoryError: () => setNotice({ tone: 'info', message: t.notice.historyError }),
  });
  const { contacts, addContact } = useContacts(hasContext);
  // Each card finds its contact here, for the photo.
  const contactsById = useMemo(
    () => new Map(contacts.contacts.map((contact) => [contact.id, contact])),
    [contacts.contacts]
  );
  // Only next to a conversation: the agent links what it detects to the chat.
  const assistant = useAssistantRequest(hasContext ? config.chatId : null);
  const linkRequests = usePublicRequests(hasContext);
  const [form, setForm] = useState<FormTarget>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<Appointment | null>(null);

  // "Today", "tomorrow" and "yesterday" depend on the clock, so it is read
  // again whenever the agenda changes.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => setNow(new Date()), [agenda.appointments]);

  // The platform filters and sorts: the screen only groups what it received.
  const groups = useMemo(() => groupByDay(agenda.appointments, scope), [agenda.appointments, scope]);

  // One text per reason, chosen by the error's code: never the server's message.
  const failureMessages: Record<SaveFailure, string> = {
    conflict: t.notice.conflict,
    accessDenied: t.notice.accessDenied,
    notFound: t.notice.notFound,
    invalid: t.notice.invalid,
    configError: t.notice.configError,
    unknown: t.notice.actionError,
  };

  const reportFailure = (error: unknown) =>
    setNotice({ tone: 'error', message: failureMessages[classifySaveError(error)] });

  const runOnCard = async (appointment: AppointmentRecord, action: () => Promise<void>) => {
    setBusyId(appointment._id ?? null);
    try {
      await action();
    } catch (error) {
      reportFailure(error);
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = (appointment: Appointment, status: AppointmentStatus) =>
    void runOnCard(appointment, () => agenda.setStatus(appointment, status));

  const handleDelete = (appointment: Appointment) => void runOnCard(appointment, () => agenda.remove(appointment));

  // Discarding what the agent detected deletes its record: the next thing it
  // detects in this conversation starts a new one.
  const handleDiscard = (request: AppointmentRecord) =>
    void runOnCard(request, async () => {
      await agenda.remove(request);
      await assistant.reload();
    });

  // Whatever is done with a request from the link, it leaves the requests:
  // read them again whatever happened, so the block is current.
  const handleRequestStatus = (request: Appointment, status: AppointmentStatus) =>
    void runOnCard(request, () => agenda.setStatus(request, status)).finally(() => void linkRequests.reload());

  const handleSubmit = async (draft: AppointmentDraft) => {
    // Once reviewed, the request is a booking in the agenda: it leaves the
    // request card. Read it again whatever happened, so the card is current.
    const reviewing = Boolean(form?.reviewing);
    const fromLink = Boolean(form?.fromLink);
    const refresh = () => {
      if (reviewing) void assistant.reload();
      if (fromLink) void linkRequests.reload();
    };
    try {
      if (form?.appointment) await agenda.update(form.appointment, draft);
      else await agenda.create(draft);
      refresh();
    } catch (error) {
      refresh();
      // The form can fix a field the model rejected (422) or a value the user
      // may not use (403). Nothing typed fixes the rest: close it and say why.
      const failure = classifySaveError(error);
      if (failure === 'conflict' || failure === 'notFound' || failure === 'configError') {
        setForm(null);
        reportFailure(error);
        return;
      }
      throw error;
    }
  };

  const handleInsert = (appointment: Appointment) => {
    const text = buildConfirmationText(appointment, t, locale);
    if (config.chatId && isEmbedded()) {
      parentSync.insertMessageText(config.chatId, text);
      setNotice({ tone: 'info', message: t.notice.inserted });
    } else {
      setNotice({ tone: 'info', message: t.notice.insertedOutside, detail: text });
    }
  };

  const handleViewContact = (appointment: Appointment) => {
    if (!appointment.contactId) return;
    if (isEmbedded()) parentSync.navigate(`/contacts/${encodeURIComponent(appointment.contactId)}`);
    else setNotice({ tone: 'info', message: t.notice.platformOnly });
  };

  if (!hasContext) return <NoContextState />;

  // Counted across every period, so the first-use message is only shown when
  // nothing was ever booked, not when one period happens to be empty.
  const nothingBooked = agenda.total?.count === 0;

  const handleLoadMore = () =>
    void agenda.loadMore().catch(() => setNotice({ tone: 'error', message: t.notice.loadMoreError }));

  const toolbar = (
    <AgendaToolbar
      scope={scope}
      onScopeChange={setScope}
      status={statusFilter}
      onStatusChange={setStatusFilter}
      counts={agenda.counts}
      showFilters={agenda.counts !== null && !nothingBooked}
      onCreate={agenda.state === 'ready' ? () => setForm({ appointment: null }) : undefined}
    />
  );

  const demoNote = IS_MOCK ? (
    <p className="flex items-center gap-1.5 text-xs text-ink-soft">
      <FlaskIcon size={14} aria-hidden />
      {t.demo.note}
    </p>
  ) : null;

  if (agenda.state !== 'ready') {
    return (
      <div className="flex flex-col gap-4">
        {toolbar}
        {agenda.state === 'loading' ? (
          <LoadingState />
        ) : (
          <ErrorState sessionExpired={agenda.state === 'expired'} onRetry={() => void agenda.reload()} />
        )}
      </div>
    );
  }

  const emptyScope = scope === 'upcoming' ? t.emptyUpcoming : t.emptyPast;
  const clearFilter = (
    <button
      type="button"
      onClick={() => setStatusFilter('all')}
      className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-line-strong px-4 text-sm font-medium text-ink transition-colors duration-150 hover:bg-paper"
    >
      {t.emptyFiltered.clear}
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      {toolbar}

      {assistant.request ? (
        <AssistantRequest
          request={assistant.request}
          busy={busyId !== null && busyId === assistant.request._id}
          onReview={(request) => setForm({ appointment: request, reviewing: true })}
          onDiscard={handleDiscard}
        />
      ) : null}

      <PublicRequests
        requests={linkRequests.requests}
        count={linkRequests.count}
        failed={linkRequests.state === 'error'}
        hasMore={linkRequests.hasMore}
        busyId={busyId}
        onConfirm={(request) => handleRequestStatus(request, 'confirmed')}
        onReview={(request) => setForm({ appointment: request, fromLink: true })}
        onReject={(request) => handleRequestStatus(request, 'cancelled')}
        onRetry={() => void linkRequests.reload()}
        onLoadMore={() =>
          void linkRequests.loadMore().catch(() => setNotice({ tone: 'error', message: t.notice.loadMoreError }))
        }
      />

      {nothingBooked ? (
        <EmptyState
          icon={<CalendarBlankIcon size={32} />}
          title={t.emptyAgenda.title}
          description={t.emptyAgenda.description}
        />
      ) : groups.length > 0 ? (
        <>
          <AppointmentList
            groups={groups}
            now={now}
            busyId={busyId}
            contactsById={contactsById}
            canInsert={Boolean(config.chatId)}
            onStatusChange={handleStatusChange}
            onEdit={(appointment) => setForm({ appointment })}
            onDelete={handleDelete}
            onInsert={handleInsert}
            onViewContact={handleViewContact}
            onHistory={setHistoryFor}
          />
          {agenda.hasMore ? (
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={agenda.loadingMore}
              className="inline-flex min-h-10 cursor-pointer items-center justify-center self-center rounded-lg border border-line-strong px-4 text-sm font-medium text-ink transition-colors duration-150 hover:bg-paper disabled:cursor-wait disabled:opacity-60"
            >
              {agenda.loadingMore ? t.loadingMore : t.loadMore}
            </button>
          ) : null}
        </>
      ) : statusFilter === 'all' ? (
        <EmptyState
          icon={<CalendarBlankIcon size={32} />}
          title={emptyScope.title}
          description={emptyScope.description}
        />
      ) : (
        <EmptyState
          icon={<FunnelSimpleIcon size={32} />}
          title={t.emptyFiltered.title}
          description={t.emptyFiltered.description}
          action={clearFilter}
        />
      )}

      {demoNote}

      {form ? (
        <AppointmentForm
          key={form.appointment?._id ?? 'new'}
          appointment={form.appointment}
          reviewing={form.reviewing}
          contacts={contacts}
          onContactCreated={addContact}
          defaults={{
            createdById: user?.id ?? undefined,
            createdByName: user?.name ?? undefined,
            chatId: config.chatId ?? undefined,
          }}
          onSubmit={handleSubmit}
          onClose={() => setForm(null)}
        />
      ) : null}

      {historyFor ? (
        <ActivityHistory key={historyFor._id} appointment={historyFor} onClose={() => setHistoryFor(null)} />
      ) : null}

      {notice ? <Notice notice={notice} onDismiss={dismissNotice} /> : null}
    </div>
  );
}
