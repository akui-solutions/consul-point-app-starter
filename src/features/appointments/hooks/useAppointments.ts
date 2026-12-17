import { useCallback, useEffect, useRef, useState } from 'react';
import { diffFields, logActivity, type ActivityChange } from '@/services/activityLog';
import { isSessionExpired } from '@/services/api';
import {
  isLastPage,
  modelApi,
  saveChange,
  toData,
  type Condition,
  type CountResult,
  type DocData,
  type RecordQuery,
} from '@/services/modelApi';
import {
  APPOINTMENT_MODEL,
  APPOINTMENT_STATUSES,
  type AgendaScope,
  type Appointment,
  type AppointmentDraft,
  type AppointmentRecord,
  type AppointmentStatus,
  type StatusFilterValue,
  statusOf,
} from '../types';
import { startOfLocalDay, startsAtOf } from '../utils/dates';
import { classifySaveError } from '../utils/saveErrors';

const MODEL = APPOINTMENT_MODEL;

export const PAGE_SIZE = 25;

export type AgendaLoadState = 'loading' | 'ready' | 'error' | 'expired';

// The app's names for what happened to an appointment, in its history.
export type AppointmentAction = 'CREATED' | 'UPDATED' | 'STATUS_CHANGED' | 'AGENT_REQUEST_BOOKED' | 'DELETED';

// The fields the history shows. Never the name, the contact, the reason or
// the notes: the log cannot be edited, and only a full purge removes
// personal data from it.
export const HISTORY_FIELDS = ['date', 'time', 'durationMinutes', 'status'] as const;

function historyChanges(before: Partial<AppointmentRecord>, after: AppointmentRecord): ActivityChange[] | undefined {
  const changes = diffFields<Partial<AppointmentRecord>>(before, after, [...HISTORY_FIELDS]);
  return changes.length > 0 ? changes : undefined;
}
export type AgendaCounts = Record<StatusFilterValue, CountResult>;

// "Upcoming" starts at the user's local midnight, so today's appointments stay
// in it all day, ended or not; "past" is every day before today.
function scopeCondition(scope: AgendaScope, now: Date): Condition {
  return { field: 'startsAt', op: scope === 'upcoming' ? 'gte' : 'lt', value: startOfLocalDay(now) };
}

function statusCondition(status: StatusFilterValue): Condition[] {
  return status === 'all' ? [] : [{ field: 'status', op: 'eq', value: status }];
}

// One page of the agenda, in the order it is shown. A sorted query leaves out
// the records without the sort field: every appointment the app saves has
// `startsAt` (see withStartsAt).
export function agendaQuery(scope: AgendaScope, status: StatusFilterValue, now: Date, bookmark?: string): RecordQuery {
  return {
    where: [scopeCondition(scope, now), ...statusCondition(status)],
    sort: { field: 'startsAt', order: scope === 'upcoming' ? 'asc' : 'desc' },
    limit: PAGE_SIZE,
    bookmark,
  };
}

// Whether a record the app just saved belongs in the list on screen, so it can
// be placed without asking for the page again.
function inView(appointment: Appointment, scope: AgendaScope, status: StatusFilterValue, now: Date): boolean {
  if (!appointment.startsAt) return false;
  const boundary = startOfLocalDay(now);
  const inScope = scope === 'upcoming' ? appointment.startsAt >= boundary : appointment.startsAt < boundary;
  return inScope && (status === 'all' || statusOf(appointment) === status);
}

// Every save recomputes `startsAt` from the day and time it carries.
export function withStartsAt<T extends { date?: string; time?: string; startsAt?: string }>(data: T): T {
  return data.date && data.time ? { ...data, startsAt: startsAtOf({ date: data.date, time: data.time }) } : data;
}

// Whoever saves a request from the public link has handled it: it leaves the
// requests and, with its start, enters the agenda.
export function handled<T extends { publicRequest?: boolean | null }>(data: T): T {
  return data.publicRequest ? { ...data, publicRequest: null } : data;
}

// The fields the user changed in the form, against the record they opened.
// Only these are applied again if someone else saved in the meantime, so the
// other person's changes to the rest of the record are kept.
export function changedFields(original: AppointmentRecord, draft: AppointmentDraft): Partial<AppointmentDraft> {
  const before = toData(original) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(draft).filter(
      ([key, value]) => JSON.stringify(before[key] ?? null) !== JSON.stringify(value ?? null)
    )
  ) as Partial<AppointmentDraft>;
}

// How many appointments the period holds, in total and per status, each with
// its own count: the platform answers up to 10,000 and says when it stopped.
async function countAgenda(scope: AgendaScope, now: Date): Promise<AgendaCounts> {
  const values: StatusFilterValue[] = ['all', ...APPOINTMENT_STATUSES];
  const results = await Promise.all(
    values.map((status) => modelApi.count(MODEL, [scopeCondition(scope, now), ...statusCondition(status)]))
  );
  return Object.fromEntries(values.map((status, index) => [status, results[index]])) as AgendaCounts;
}

interface AgendaOptions {
  // Called when a change was saved but could not be written to its history.
  onHistoryError?: () => void;
}

export function useAppointments(
  enabled: boolean,
  scope: AgendaScope,
  status: StatusFilterValue,
  { onHistoryError }: AgendaOptions = {}
) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [state, setState] = useState<AgendaLoadState>('loading');
  const [bookmark, setBookmark] = useState<string>();
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [counts, setCounts] = useState<AgendaCounts | null>(null);
  // Whether the agenda holds anything at all, in any period.
  const [total, setTotal] = useState<CountResult | null>(null);

  const historyError = useRef(onHistoryError);
  historyError.current = onHistoryError;

  // Written after the change is saved, never before: an entry cannot be taken
  // back. The platform stamps who and when. A failure here does not undo the
  // change, which is already saved: the screen only says so.
  const logHistory = useCallback(
    (recordId: string | undefined, action: AppointmentAction, changes?: ActivityChange[]) => {
      if (!recordId) return;
      logActivity({ recordId, modelName: MODEL, action, ...(changes ? { changes } : {}) }).catch(() =>
        historyError.current?.()
      );
    },
    []
  );

  // Only the answer to the latest request is shown: switching period or
  // status while a page is on its way must not show the old one.
  const latest = useRef(0);

  const refreshCounts = useCallback(async () => {
    const now = new Date();
    try {
      const [byStatus, all] = await Promise.all([countAgenda(scope, now), modelApi.count(MODEL)]);
      setCounts(byStatus);
      setTotal(all);
    } catch {
      // The numbers are a help, not the agenda: without them the list still works.
      setCounts(null);
    }
  }, [scope]);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setState('loading');
    try {
      const page = await modelApi.query<Appointment>(MODEL, agendaQuery(scope, status, new Date()));
      if (request !== latest.current) return;
      setAppointments(page.docs);
      setBookmark(page.bookmark);
      setHasMore(!isLastPage(page, PAGE_SIZE));
      setState('ready');
    } catch (error) {
      if (request !== latest.current) return;
      setState(isSessionExpired(error) ? 'expired' : 'error');
    }
  }, [scope, status]);

  const loadMore = useCallback(async () => {
    const request = latest.current;
    setLoadingMore(true);
    try {
      const page = await modelApi.query<Appointment>(MODEL, agendaQuery(scope, status, new Date(), bookmark));
      if (request !== latest.current) return;
      setAppointments((current) => [
        ...current,
        ...page.docs.filter((doc) => !current.some((item) => item._id === doc._id)),
      ]);
      setBookmark(page.bookmark);
      setHasMore(!isLastPage(page, PAGE_SIZE));
    } finally {
      setLoadingMore(false);
    }
  }, [scope, status, bookmark]);

  const reload = useCallback(async () => {
    await Promise.all([load(), refreshCounts()]);
  }, [load, refreshCounts]);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  useEffect(() => {
    if (enabled) void refreshCounts();
  }, [enabled, refreshCounts]);

  // Puts a saved record where it belongs in the list on screen, or takes it
  // out when it no longer matches the period or the status filter.
  const place = useCallback(
    (saved: Appointment) => {
      setAppointments((current) => {
        const others = current.filter((item) => item._id !== saved._id);
        return inView(saved, scope, status, new Date()) ? [...others, saved] : others;
      });
      void refreshCounts();
    },
    [scope, status, refreshCounts]
  );

  // A record that changed or disappeared under the user: what is on screen is
  // stale, so bring the current agenda before they try again.
  const refreshIfStale = useCallback(
    (error: unknown) => {
      const failure = classifySaveError(error);
      if (failure === 'conflict' || failure === 'notFound') void reload();
    },
    [reload]
  );

  const create = useCallback(
    async (draft: AppointmentDraft) => {
      const created = await modelApi.create<Appointment>(MODEL, withStartsAt(draft));
      place(created);
      logHistory(created._id, 'CREATED', historyChanges({}, created));
    },
    [place, logHistory]
  );

  // saveChange applies the change on top of the latest version of the record;
  // on a conflict it reads it again and reapplies the change.
  const save = useCallback(
    async (
      appointment: AppointmentRecord,
      action: AppointmentAction,
      change: (current: AppointmentRecord) => DocData<AppointmentRecord>
    ) => {
      // The version the change was finally applied to, for the history.
      let base = appointment;
      try {
        // What is saved is complete: the form does not send an incomplete record.
        const saved = await saveChange<AppointmentRecord>(MODEL, appointment, (current) => {
          base = current;
          return handled(withStartsAt(change(current)));
        });
        place(saved as Appointment);
        // A request from the link has no status yet, and reads as pending.
        const before = base.publicRequest ? { ...base, status: statusOf(base) } : base;
        logHistory(saved._id, action, historyChanges(before, saved));
      } catch (error) {
        refreshIfStale(error);
        throw error;
      }
    },
    [place, refreshIfStale, logHistory]
  );

  const update = useCallback(
    (appointment: AppointmentRecord, draft: AppointmentDraft) => {
      const changes = changedFields(appointment, draft);
      // A record the agent created has no status until someone books it. A
      // request from a public link has none either, but no agent detected it.
      const action = !appointment.status && appointment.requestChatId ? 'AGENT_REQUEST_BOOKED' : 'UPDATED';
      return save(appointment, action, (current) => ({ ...toData(current), ...changes }));
    },
    [save]
  );

  const setStatus = useCallback(
    (appointment: Appointment, next: AppointmentStatus) =>
      save(appointment, 'STATUS_CHANGED', (current) => ({ ...toData(current), status: next })),
    [save]
  );

  const remove = useCallback(
    async (appointment: AppointmentRecord) => {
      try {
        await modelApi.remove(MODEL, appointment._id!, appointment._rev!);
        setAppointments((current) => current.filter((item) => item._id !== appointment._id));
        void refreshCounts();
        logHistory(appointment._id, 'DELETED');
      } catch (error) {
        refreshIfStale(error);
        throw error;
      }
    },
    [refreshCounts, refreshIfStale, logHistory]
  );

  return {
    appointments,
    state,
    hasMore,
    loadingMore,
    loadMore,
    counts,
    total,
    reload,
    create,
    update,
    setStatus,
    remove,
  };
}
