import { useCallback, useEffect, useState } from 'react';
import { ActivityError, listActivity, type ActivityEntry } from '@/services/activityLog';
import { APPOINTMENT_MODEL } from '../types';

const MODEL = APPOINTMENT_MODEL;
const PAGE_SIZE = 20;

export type HistoryState = 'loading' | 'ready' | 'error' | 'gone';

// Who did what to one appointment, and when, newest first. The platform
// stamps every entry; nobody can edit or delete one.
export function useActivityHistory(recordId: string) {
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [state, setState] = useState<HistoryState>('loading');
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const result = await listActivity(recordId, MODEL, 1, PAGE_SIZE);
      setEntries(result.data);
      setPage(result.page);
      setLastPage(result.lastPage);
      setState('ready');
    } catch (error) {
      // 404: the record is gone, or the user may no longer see it.
      setState(error instanceof ActivityError && error.status === 404 ? 'gone' : 'error');
    }
  }, [recordId]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try {
      const result = await listActivity(recordId, MODEL, page + 1, PAGE_SIZE);
      setEntries((current) => [...current, ...result.data.filter((entry) => !current.some((e) => e.id === entry.id))]);
      setPage(result.page);
      setLastPage(result.lastPage);
    } catch {
      setState('error');
    } finally {
      setLoadingMore(false);
    }
  }, [recordId, page]);

  return { entries, state, hasMore: page < lastPage, loadingMore, loadMore, reload: load };
}
