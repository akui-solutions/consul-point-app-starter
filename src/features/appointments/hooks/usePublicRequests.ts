import { useCallback, useEffect, useRef, useState } from 'react';
import { isLastPage, modelApi, type CountResult, type RecordQuery } from '@/services/modelApi';
import { APPOINTMENT_MODEL, type Appointment } from '../types';

const MODEL = APPOINTMENT_MODEL;
const PAGE_SIZE = 10;

const PENDING_REQUEST = { field: 'publicRequest', op: 'eq', value: true } as const;

// The requests from the public link nobody has handled yet, soonest first. They
// have no status and no start, so the agenda's queries and counts leave them
// out: they are found by `publicRequest`, which the app clears when it saves one.
export function publicRequestsQuery(bookmark?: string): RecordQuery {
  return { where: [PENDING_REQUEST], sort: { field: 'date', order: 'asc' }, limit: PAGE_SIZE, bookmark };
}

export type PublicRequestsState = 'loading' | 'ready' | 'error';

export function usePublicRequests(enabled: boolean) {
  const [requests, setRequests] = useState<Appointment[]>([]);
  const [count, setCount] = useState<CountResult | null>(null);
  const [state, setState] = useState<PublicRequestsState>('loading');
  const [bookmark, setBookmark] = useState<string>();
  const [hasMore, setHasMore] = useState(false);
  // Only the latest load may fill the list.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const [page, total] = await Promise.all([
        modelApi.query<Appointment>(MODEL, publicRequestsQuery()),
        modelApi.count(MODEL, [PENDING_REQUEST]),
      ]);
      if (request !== latest.current) return;
      setRequests(page.docs);
      setCount(total);
      setBookmark(page.bookmark);
      setHasMore(!isLastPage(page, PAGE_SIZE));
      setState('ready');
    } catch {
      if (request === latest.current) setState('error');
    }
  }, []);

  const loadMore = useCallback(async () => {
    const request = latest.current;
    const page = await modelApi.query<Appointment>(MODEL, publicRequestsQuery(bookmark));
    if (request !== latest.current) return;
    setRequests((current) => [...current, ...page.docs.filter((doc) => !current.some((item) => item._id === doc._id))]);
    setBookmark(page.bookmark);
    setHasMore(!isLastPage(page, PAGE_SIZE));
  }, [bookmark]);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  return { requests, count, state, hasMore, reload: load, loadMore };
}
