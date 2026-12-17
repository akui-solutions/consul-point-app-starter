// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MODEL_ERROR, toData } from '@/services/modelApi';
import type { Appointment } from '../../types';
import { useAppointments } from '../useAppointments';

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
  date: '2026-12-20',
  time: '10:00',
  durationMinutes: 30,
  status: 'pending',
  notes: 'Prefiere por la mañana.',
};

const SERVER_KEYS = ['_id', '_rev', 'tenantId', 'createdAt', 'updatedAt', 'assistantMeta', 'publicOrigin'];

const puts = () => sessionFetch.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');
const putBody = (index: number) => JSON.parse(puts()[index][1].body as string);

async function renderLoaded() {
  sessionFetch.mockResolvedValueOnce(json(200, { docs: [stored], bookmark: 'b' }));
  const hook = renderHook(() => useAppointments(true));
  await waitFor(() => expect(hook.result.current.state).toBe('ready'));
  return hook;
}

beforeEach(() => sessionFetch.mockReset());

describe('useAppointments', () => {
  it('sends an edited record without any of the keys the server owns', async () => {
    const { result } = await renderLoaded();
    sessionFetch.mockResolvedValueOnce(json(200, { ...stored, _rev: '2-b', status: 'confirmed' }));

    await act(() => result.current.setStatus(stored, 'confirmed'));

    const { data, _rev } = putBody(0);
    expect(_rev).toBe('1-a');
    expect(data.status).toBe('confirmed');
    for (const key of SERVER_KEYS) expect(data).not.toHaveProperty(key);
    expect(result.current.appointments[0].status).toBe('confirmed');
  });

  it('after a conflict, applies only what the user changed to the latest version', async () => {
    const { result } = await renderLoaded();
    const latest = { ...stored, _rev: '2-b', notes: 'Cambiado por otra persona.' };
    sessionFetch
      .mockResolvedValueOnce(json(409, { code: MODEL_ERROR.CONFLICT }))
      .mockResolvedValueOnce(json(200, latest))
      .mockResolvedValueOnce(json(200, { ...latest, _rev: '3-c', time: '11:30' }));

    // The form sends everything it shows; only the time was changed.
    await act(() => result.current.update(stored, { ...toData(stored), time: '11:30' }));

    const retried = putBody(1);
    expect(retried._rev).toBe('2-b');
    expect(retried.data).toMatchObject({ time: '11:30', notes: 'Cambiado por otra persona.' });
    for (const key of SERVER_KEYS) expect(retried.data).not.toHaveProperty(key);
  });

  it('clears an optional field with null, since a field left out keeps its value', async () => {
    const { result } = await renderLoaded();
    sessionFetch.mockResolvedValueOnce(json(200, { ...stored, _rev: '2-b', notes: null }));

    await act(() => result.current.update(stored, { ...toData(stored), notes: null }));

    expect(putBody(0).data.notes).toBeNull();
  });

  it('reloads the agenda when the record is gone, and keeps the error for the screen', async () => {
    const { result } = await renderLoaded();
    sessionFetch
      .mockResolvedValueOnce(json(404, { message: 'Document a1 not found' }))
      .mockResolvedValueOnce(json(200, { docs: [] }));

    const error = await act(() => result.current.setStatus(stored, 'confirmed').catch((e: unknown) => e));

    expect(error).toMatchObject({ status: 404 });
    await waitFor(() => expect(result.current.appointments).toEqual([]));
  });
});
