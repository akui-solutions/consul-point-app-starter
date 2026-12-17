import { useCallback, useEffect, useState } from 'react';
import { isSessionExpired } from '@/services/api';
import { isLastPage, modelApi, saveChange, toData } from '@/services/modelApi';
import type { Appointment, AppointmentDraft, AppointmentStatus } from '../types';
import { classifySaveError } from '../utils/saveErrors';

// Name of the collection in the application's settings. It cannot change once created.
const MODEL = 'appointment';

const PAGE_SIZE = 100;
const MAX_PAGES = 20;

export type AgendaLoadState = 'loading' | 'ready' | 'error' | 'expired';

// An agenda is small enough to load whole and filter in memory. The bookmark
// comes back on every page, the last one too: a short page is the end.
async function listAll(): Promise<Appointment[]> {
  const all: Appointment[] = [];
  let bookmark: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const res = await modelApi.list<Appointment>(MODEL, PAGE_SIZE, bookmark);
    all.push(...res.docs);
    if (isLastPage(res, PAGE_SIZE)) break;
    bookmark = res.bookmark;
  }
  return all;
}

// The fields the user changed in the form, against the record they opened.
// Only these are applied again if someone else saved in the meantime, so the
// other person's changes to the rest of the record are kept.
export function changedFields(original: Appointment, draft: AppointmentDraft): Partial<AppointmentDraft> {
  const before = toData(original) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(draft).filter(
      ([key, value]) => JSON.stringify(before[key] ?? null) !== JSON.stringify(value ?? null)
    )
  ) as Partial<AppointmentDraft>;
}

export function useAppointments(enabled: boolean) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [state, setState] = useState<AgendaLoadState>('loading');

  const load = useCallback(async () => {
    setState('loading');
    try {
      setAppointments(await listAll());
      setState('ready');
    } catch (error) {
      setState(isSessionExpired(error) ? 'expired' : 'error');
    }
  }, []);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  // A record that changed or disappeared under the user: what is on screen is
  // stale, so bring the current agenda before they try again.
  const refreshIfStale = useCallback(
    (error: unknown) => {
      const failure = classifySaveError(error);
      if (failure === 'conflict' || failure === 'notFound') void load();
    },
    [load]
  );

  const create = useCallback(async (draft: AppointmentDraft) => {
    const created = await modelApi.create<Appointment>(MODEL, draft);
    setAppointments((current) => [...current, created]);
  }, []);

  // saveChange applies the change on top of the latest version of the record;
  // on a conflict it reads it again and reapplies the change.
  const save = useCallback(
    async (appointment: Appointment, change: (current: Appointment) => AppointmentDraft) => {
      try {
        const saved = await saveChange<Appointment>(MODEL, appointment, change);
        setAppointments((current) => current.map((item) => (item._id === saved._id ? saved : item)));
      } catch (error) {
        refreshIfStale(error);
        throw error;
      }
    },
    [refreshIfStale]
  );

  const update = useCallback(
    (appointment: Appointment, draft: AppointmentDraft) => {
      const changes = changedFields(appointment, draft);
      return save(appointment, (current) => ({ ...toData(current), ...changes }));
    },
    [save]
  );

  const setStatus = useCallback(
    (appointment: Appointment, status: AppointmentStatus) =>
      save(appointment, (current) => ({ ...toData(current), status })),
    [save]
  );

  const remove = useCallback(
    async (appointment: Appointment) => {
      try {
        await modelApi.remove(MODEL, appointment._id!, appointment._rev!);
        setAppointments((current) => current.filter((item) => item._id !== appointment._id));
      } catch (error) {
        refreshIfStale(error);
        throw error;
      }
    },
    [refreshIfStale]
  );

  return { appointments, state, reload: load, create, update, setStatus, remove };
}
