// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MODEL_ERROR, toData } from '@/services/modelApi';
import type { AgendaScope, Appointment, StatusFilterValue } from '../../types';
import { startOfLocalDay, startsAtOf } from '../../utils/dates';
import { PAGE_SIZE, useAppointments } from '../useAppointments';

// Against the real modelApi: only the network is replaced.
const { sessionFetch } = vi.hoisted(() => ({ sessionFetch: vi.fn() }));

vi.mock('@/services/api', () => ({ sessionFetch, isSessionExpired: () => false }));
vi.mock('@/config', () => ({ getConfig: () => ({ miniAppId: 'app-1' }), IS_MOCK: false }));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

// A record as the platform returns it: with the keys the server owns.
const stored: Appointment = {
  _id: 'a1',
  _rev: '1-a',
  tenantId: 'org-1',
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-02T09:00:00.000Z',
  assistantMeta: { createdByAssistant: false },
  publicOrigin: { viewKey: 'booking', linkId: 'link-1' },
  contactName: 'Lucía Paredes Soto',
  date: '2099-12-20',
  time: '10:00',
  startsAt: startsAtOf({ date: '2099-12-20', time: '10:00' }),
  durationMinutes: 30,
  status: 'pending',
  notes: 'Prefiere por la mañana.',
};

const SERVER_KEYS = ['_id', '_rev', 'tenantId', 'createdAt', 'updatedAt', 'assistantMeta', 'publicOrigin'];

type Init = RequestInit | undefined;
type Handler = (path: string, init: Init) => Response | undefined;

// A small stand-in for the platform: queries and counts answer by default,
// and each test queues the answers to its writes.
let queries: Response[];
let writes: Response[];
let logAnswer: () => Response;
const handlers: Handler[] = [
  (path) => (path.startsWith('/mini-app-runtime/activity') ? logAnswer() : undefined),
  (path) => (path.endsWith('/count') ? json(200, { count: 3, capped: false }) : undefined),
  (path) => (path.endsWith('/query') ? (queries.shift() ?? json(200, { docs: [] })) : undefined),
];

beforeEach(() => {
  queries = [json(200, { docs: [stored], bookmark: 'b1' })];
  writes = [];
  logAnswer = () => json(201, { id: 'entry-1' });
  sessionFetch.mockReset();
  sessionFetch.mockImplementation((path: string, init: Init) =>
    Promise.resolve(handlers.map((handler) => handler(path, init)).find(Boolean) ?? writes.shift())
  );
});

const callsTo = (suffix: string) => sessionFetch.mock.calls.filter(([path]) => (path as string).endsWith(suffix));
const bodyOf = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string);
const puts = () => sessionFetch.mock.calls.filter(([, init]) => (init as Init)?.method === 'PUT');

const onHistoryError = vi.fn();
const logged = () => callsTo('/mini-app-runtime/activity').map(bodyOf);

async function renderLoaded(scope: AgendaScope = 'upcoming', status: StatusFilterValue = 'all') {
  onHistoryError.mockReset();
  const hook = renderHook(() => useAppointments(true, scope, status, { onHistoryError }));
  await waitFor(() => expect(hook.result.current.state).toBe('ready'));
  await waitFor(() => expect(hook.result.current.counts).not.toBeNull());
  return hook;
}

describe('useAppointments: reading', () => {
  it('asks for upcoming appointments from local midnight, sorted by start', async () => {
    await renderLoaded('upcoming', 'pending');

    expect(bodyOf(callsTo('/query')[0])).toEqual({
      where: [
        { field: 'startsAt', op: 'gte', value: startOfLocalDay(new Date()) },
        { field: 'status', op: 'eq', value: 'pending' },
      ],
      sort: { field: 'startsAt', order: 'asc' },
      limit: PAGE_SIZE,
    });
  });

  it('asks for past appointments before local midnight, most recent first', async () => {
    await renderLoaded('past');

    const body = bodyOf(callsTo('/query')[0]);
    expect(body.where).toEqual([{ field: 'startsAt', op: 'lt', value: startOfLocalDay(new Date()) }]);
    expect(body.sort).toEqual({ field: 'startsAt', order: 'desc' });
  });

  it('offers more while a page comes back full, and asks for it with the bookmark', async () => {
    const page = (from: number, count: number) =>
      Array.from({ length: count }, (_, index) => ({ ...stored, _id: `a${from + index}` }));
    queries = [
      json(200, { docs: page(0, PAGE_SIZE), bookmark: 'b1' }),
      json(200, { docs: page(PAGE_SIZE, 3), bookmark: 'b2' }),
    ];
    const { result } = await renderLoaded();
    expect(result.current.hasMore).toBe(true);

    await act(() => result.current.loadMore());

    expect(bodyOf(callsTo('/query')[1]).bookmark).toBe('b1');
    expect(result.current.appointments).toHaveLength(PAGE_SIZE + 3);
    // A short page is the last one, even though a bookmark came back.
    expect(result.current.hasMore).toBe(false);
  });

  it('counts the period per status, keeping whether the count stopped at 10,000', async () => {
    handlers.unshift((path, init) =>
      path.endsWith('/count') && bodyOf([path, init]).where?.some((c: { value: string }) => c.value === 'pending')
        ? json(200, { count: 10000, capped: true })
        : undefined
    );
    const { result } = await renderLoaded();
    handlers.shift();

    expect(result.current.counts?.pending).toEqual({ count: 10000, capped: true });
    expect(result.current.counts?.all).toEqual({ count: 3, capped: false });
    // Every count but the total carries the period.
    const where = callsTo('/count').map((call) => bodyOf(call).where);
    expect(where.filter((conditions) => conditions.length === 0)).toHaveLength(1);
  });
});

describe('useAppointments: saving', () => {
  it('sends an edited record without any of the keys the server owns', async () => {
    const { result } = await renderLoaded();
    writes = [json(200, { ...stored, _rev: '2-b', status: 'confirmed' })];

    await act(() => result.current.setStatus(stored, 'confirmed'));

    const { data, _rev } = bodyOf(puts()[0]);
    expect(_rev).toBe('1-a');
    expect(data.status).toBe('confirmed');
    for (const key of SERVER_KEYS) expect(data).not.toHaveProperty(key);
    expect(result.current.appointments[0].status).toBe('confirmed');
  });

  it('writes startsAt again when the day or the time changes', async () => {
    const { result } = await renderLoaded();
    writes = [json(200, { ...stored, _rev: '2-b', time: '16:15' })];

    await act(() => result.current.update(stored, { ...toData(stored), time: '16:15' }));

    expect(bodyOf(puts()[0]).data.startsAt).toBe(startsAtOf({ date: '2099-12-20', time: '16:15' }));
  });

  it('after a conflict, applies only what the user changed to the latest version', async () => {
    const { result } = await renderLoaded();
    const latest = { ...stored, _rev: '2-b', notes: 'Cambiado por otra persona.' };
    writes = [
      json(409, { code: MODEL_ERROR.CONFLICT }),
      json(200, latest),
      json(200, { ...latest, _rev: '3-c', time: '11:30' }),
    ];

    // The form sends everything it shows; only the time was changed.
    await act(() => result.current.update(stored, { ...toData(stored), time: '11:30' }));

    const retried = bodyOf(puts()[1]);
    expect(retried._rev).toBe('2-b');
    expect(retried.data).toMatchObject({ time: '11:30', notes: 'Cambiado por otra persona.' });
    for (const key of SERVER_KEYS) expect(retried.data).not.toHaveProperty(key);
  });

  it('clears an optional field with null, since a field left out keeps its value', async () => {
    const { result } = await renderLoaded();
    writes = [json(200, { ...stored, _rev: '2-b', notes: null })];

    await act(() => result.current.update(stored, { ...toData(stored), notes: null }));

    expect(bodyOf(puts()[0]).data.notes).toBeNull();
  });

  it('books a record the agent created without sending assistantMeta, with a status and a start', async () => {
    const { result } = await renderLoaded();
    const request = {
      _id: 'assistant-m1-chat-1',
      _rev: '1-a',
      requestChatId: 'chat-1',
      contactName: 'Daniela Soler Ibáñez',
      date: '2099-12-22',
      durationMinutes: 45,
      assistantMeta: {
        createdByAssistant: true,
        fields: { date: { chatId: 'chat-1', promptTemplateId: 'p1', at: '2099-12-01T10:00:00.000Z' } },
      },
    };
    writes = [json(200, { ...request, _rev: '2-b', time: '09:15', status: 'pending' })];

    await act(() =>
      result.current.update(request, {
        contactName: 'Daniela Soler Ibáñez',
        date: '2099-12-22',
        time: '09:15',
        durationMinutes: 45,
        status: 'pending',
      })
    );

    const { data } = bodyOf(puts()[0]);
    expect(data).not.toHaveProperty('assistantMeta');
    expect(data).toMatchObject({
      requestChatId: 'chat-1',
      time: '09:15',
      status: 'pending',
      startsAt: startsAtOf({ date: '2099-12-22', time: '09:15' }),
    });
  });

  it('takes a record out of the list when it no longer matches the status filter', async () => {
    const { result } = await renderLoaded('upcoming', 'pending');
    writes = [json(200, { ...stored, _rev: '2-b', status: 'confirmed' })];

    await act(() => result.current.setStatus(stored, 'confirmed'));

    expect(result.current.appointments).toEqual([]);
  });

  it('reloads the agenda when the record is gone, and keeps the error for the screen', async () => {
    const { result } = await renderLoaded();
    writes = [json(404, { message: 'Document a1 not found' })];
    queries = [json(200, { docs: [] })];

    const error = await act(() => result.current.setStatus(stored, 'confirmed').catch((e: unknown) => e));

    expect(error).toMatchObject({ status: 404 });
    await waitFor(() => expect(result.current.appointments).toEqual([]));
  });
});

describe('useAppointments: history', () => {
  it('logs a change after it is saved, with what changed and no personal data', async () => {
    const { result } = await renderLoaded();
    writes = [json(200, { ...stored, _rev: '2-b', time: '11:30', notes: 'Otra nota' })];

    await act(() => result.current.update(stored, { ...toData(stored), time: '11:30', notes: 'Otra nota' }));

    await waitFor(() => expect(logged()).toHaveLength(1));
    const order = sessionFetch.mock.calls.map(([path, init]) => `${(init as Init)?.method ?? 'GET'} ${path}`);
    expect(order.findIndex((call) => call.startsWith('PUT'))).toBeLessThan(
      order.findIndex((call) => call.endsWith('/mini-app-runtime/activity'))
    );
    // The notes changed too, but they never reach the log.
    expect(logged()[0]).toEqual({
      recordId: 'a1',
      modelName: 'appointment',
      action: 'UPDATED',
      changes: [{ field: 'time', before: '10:00', after: '11:30' }],
    });
  });

  it('names the change by what the user did', async () => {
    const { result } = await renderLoaded();
    writes = [json(200, { ...stored, _rev: '2-b', status: 'confirmed' }), new Response(null, { status: 204 })];

    await act(() => result.current.setStatus(stored, 'confirmed'));
    await act(() => result.current.remove({ ...stored, _rev: '2-b' }));

    await waitFor(() => expect(logged()).toHaveLength(2));
    expect(logged()[0]).toMatchObject({
      action: 'STATUS_CHANGED',
      changes: [{ field: 'status', before: 'pending', after: 'confirmed' }],
    });
    expect(logged()[1]).toEqual({ recordId: 'a1', modelName: 'appointment', action: 'DELETED' });
  });

  it('handles a request from the public link: it gets a status and a start, and leaves the requests', async () => {
    const { result } = await renderLoaded();
    const { status: _none, startsAt: _noStart, ...request } = { ...stored, _id: 'p1', publicRequest: true };
    writes = [json(200, { ...request, _rev: '2-b', status: 'confirmed', publicRequest: null })];

    await act(() => result.current.setStatus(request as Appointment, 'confirmed'));

    const { data } = bodyOf(puts()[0]);
    expect(data).toMatchObject({
      status: 'confirmed',
      publicRequest: null,
      startsAt: startsAtOf({ date: request.date, time: request.time }),
    });
    await waitFor(() => expect(logged()).toHaveLength(1));
    // It read as pending, and no agent detected it.
    expect(logged()[0]).toMatchObject({
      recordId: 'p1',
      action: 'STATUS_CHANGED',
      changes: [{ field: 'status', before: 'pending', after: 'confirmed' }],
    });
  });

  it('logs the review of a request from the link as an edit, not as the agent’s', async () => {
    const { result } = await renderLoaded();
    const { status: _none, ...request } = { ...stored, _id: 'p2', publicRequest: true };
    writes = [json(200, { ...request, _rev: '2-b', status: 'pending', publicRequest: null })];

    await act(() => result.current.update(request, { ...toData(request), status: 'pending' }));

    expect(bodyOf(puts()[0]).data.publicRequest).toBeNull();
    await waitFor(() => expect(logged()).toHaveLength(1));
    expect(logged()[0]).toMatchObject({ recordId: 'p2', action: 'UPDATED' });
  });

  it('keeps the change when the log fails, and says so', async () => {
    const { result } = await renderLoaded();
    writes = [json(200, { ...stored, _rev: '2-b', status: 'confirmed' })];
    logAnswer = () => json(500, { message: 'Internal server error' });

    await act(() => result.current.setStatus(stored, 'confirmed'));

    await waitFor(() => expect(onHistoryError).toHaveBeenCalledTimes(1));
    expect(result.current.appointments[0]).toMatchObject({ _rev: '2-b', status: 'confirmed' });
  });

  it('logs nothing when the save fails', async () => {
    const { result } = await renderLoaded();
    writes = [json(422, { message: 'Payload does not match model schema', errors: [] })];

    await act(() => result.current.setStatus(stored, 'confirmed').catch(() => undefined));

    expect(logged()).toHaveLength(0);
  });
});
