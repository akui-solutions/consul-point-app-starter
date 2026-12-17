import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MODEL_ERROR, ModelApiError, isLastPage, modelApi, saveChange, toData, type BaseDoc } from '../modelApi';

// These tests are about the real API, even when .env.local turns the mock on.
const { sessionFetch } = vi.hoisted(() => {
  vi.stubEnv('VITE_DEV_MOCK', 'false');
  return { sessionFetch: vi.fn() };
});

vi.mock('../api', () => ({ sessionFetch }));
vi.mock('@/config', () => ({ getConfig: () => ({ miniAppId: 'app-1' }), IS_MOCK: false }));

interface Task extends BaseDoc {
  title: string;
  done: boolean;
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

const sentBody = (call: number) => JSON.parse(sessionFetch.mock.calls[call][1].body as string);

const conflict = () =>
  json(409, { statusCode: 409, message: 'Document t1 was modified by someone else.', code: MODEL_ERROR.CONFLICT });

beforeEach(() => sessionFetch.mockReset());

describe('modelApi', () => {
  it('never sends the keys the server owns inside data', async () => {
    sessionFetch.mockResolvedValue(json(200, { _id: 't1', _rev: '2-b', title: 'A', done: true }));
    const read = {
      _id: 't1',
      _rev: '1-a',
      tenantId: 'org',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      assistantMeta: { createdByAssistant: true },
      publicOrigin: { viewKey: 'booking', linkId: 'link-1' },
      title: 'A',
      done: true,
    };

    await modelApi.update<Task>('task', 't1', read as Task, '1-a');

    expect(sentBody(0)).toEqual({ data: { title: 'A', done: true }, _rev: '1-a' });
  });

  it('keeps the status, code and field errors of a failed call', async () => {
    sessionFetch.mockResolvedValue(
      json(422, { message: 'Payload does not match model schema', errors: [{ field: 'title', message: 'required' }] })
    );

    const error = await modelApi.create<Task>('task', { title: '', done: false }).catch((e) => e);

    expect(error).toBeInstanceOf(ModelApiError);
    expect(error).toMatchObject({ status: 422, code: null, errors: [{ field: 'title' }] });
  });

  it('joins a validation message that comes as a list', async () => {
    sessionFetch.mockResolvedValue(json(400, { message: ['limit must not be greater than 500'] }));

    const error = await modelApi.list('task', 900).catch((e) => e);

    expect(error.message).toBe('limit must not be greater than 500');
  });

  it('queries and counts with the conditions in the body', async () => {
    sessionFetch.mockResolvedValueOnce(json(200, { docs: [], bookmark: 'b' }));
    sessionFetch.mockResolvedValueOnce(json(200, { count: 10000, capped: true }));
    const where = [{ field: 'done', op: 'eq' as const, value: false }];

    await modelApi.query('task', { where, sort: { field: 'createdAt', order: 'desc' }, limit: 50 });
    const count = await modelApi.count('task', where);

    expect(sessionFetch.mock.calls[0][0]).toBe('/mini-apps/app-1/models/task/data/query');
    expect(sentBody(0)).toEqual({ where, sort: { field: 'createdAt', order: 'desc' }, limit: 50 });
    expect(sessionFetch.mock.calls[1][0]).toBe('/mini-apps/app-1/models/task/data/count');
    expect(count).toEqual({ count: 10000, capped: true });
  });

  it('encodes record ids, which may hold a colon', async () => {
    sessionFetch.mockResolvedValue(new Response(null, { status: 204 }));

    await modelApi.remove('task', 'org:assistant-1', '3-c');

    expect(sessionFetch.mock.calls[0][0]).toBe('/mini-apps/app-1/models/task/data/org%3Aassistant-1?rev=3-c');
  });
});

describe('isLastPage', () => {
  it('ends on a short page even though a bookmark came back', () => {
    expect(isLastPage({ docs: [1, 2] }, 25)).toBe(true);
    expect(isLastPage({ docs: Array(25).fill(0) }, 25)).toBe(false);
  });
});

describe('toData', () => {
  it('leaves the fields of the record', () => {
    expect(toData<Task>({ _id: 'x', _rev: '1', title: 'A', done: false })).toEqual({ title: 'A', done: false });
  });

  it('drops the origin of a record created from a public view', () => {
    const fromView: Task = { title: 'A', done: false, publicOrigin: { viewKey: 'booking', linkId: 'link-1' } };
    expect(toData<Task>(fromView)).toEqual({ title: 'A', done: false });
  });
});

describe('saveChange', () => {
  const doc: Task = { _id: 't1', _rev: '1-a', title: 'A', done: false };

  it('re-reads the record and applies the change again after a conflict', async () => {
    sessionFetch
      .mockResolvedValueOnce(conflict())
      .mockResolvedValueOnce(json(200, { _id: 't1', _rev: '2-b', title: 'Renamed by someone', done: false }))
      .mockResolvedValueOnce(json(200, { _id: 't1', _rev: '3-c', title: 'Renamed by someone', done: true }));

    const saved = await saveChange<Task>('task', doc, (current) => ({ ...toData(current), done: true }));

    expect(sentBody(2)).toEqual({ data: { title: 'Renamed by someone', done: true }, _rev: '2-b' });
    expect(saved._rev).toBe('3-c');
  });

  it('gives up after the attempts and keeps the conflict', async () => {
    sessionFetch.mockImplementation((_: string, init?: RequestInit) =>
      Promise.resolve(init?.method === 'PUT' ? conflict() : json(200, doc))
    );

    const error = await saveChange<Task>('task', doc, (c) => toData(c), 2).catch((e) => e);

    expect(error.code).toBe(MODEL_ERROR.CONFLICT);
    expect(sessionFetch.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(2);
  });

  it('stops without saving when the re-read record no longer allows the change', async () => {
    sessionFetch
      .mockResolvedValueOnce(conflict())
      .mockResolvedValueOnce(json(200, { _id: 't1', _rev: '2-b', title: 'A', done: true }));
    const alreadyDone = new Error('ALREADY_DONE');

    const error = await saveChange<Task>('task', doc, (current) => {
      if (current.done) throw alreadyDone;
      return { ...toData(current), done: true };
    }).catch((e) => e);

    expect(error).toBe(alreadyDone);
    expect(sessionFetch).toHaveBeenCalledTimes(2);
  });

  it('does not retry other errors', async () => {
    sessionFetch.mockResolvedValue(json(403, { message: 'denied', code: MODEL_ERROR.ACCESS_DENIED }));

    const error = await saveChange<Task>('task', doc, (c) => toData(c)).catch((e) => e);

    expect(error.code).toBe(MODEL_ERROR.ACCESS_DENIED);
    expect(sessionFetch).toHaveBeenCalledTimes(1);
  });
});
