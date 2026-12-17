import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityError, diffFields, listActivity, logActivity } from '../activityLog';

// These tests are about the real API, even when .env.local turns the mock on.
const { sessionFetch } = vi.hoisted(() => {
  vi.stubEnv('VITE_DEV_MOCK', 'false');
  return { sessionFetch: vi.fn() };
});

vi.mock('../api', () => ({ sessionFetch }));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

beforeEach(() => sessionFetch.mockReset());

describe('activityLog', () => {
  it('sends only what happened, never who or when', async () => {
    sessionFetch.mockResolvedValue(json(201, { id: 'a1' }));

    await logActivity({ recordId: 'o-1', modelName: 'order', action: 'STATUS_CHANGED' });

    const [path, init] = sessionFetch.mock.calls[0];
    expect(path).toBe('/mini-app-runtime/activity');
    expect(JSON.parse(init.body)).toEqual({ recordId: 'o-1', modelName: 'order', action: 'STATUS_CHANGED' });
  });

  it('lists a record with its model', async () => {
    sessionFetch.mockResolvedValue(json(200, { data: [], total: 0, page: 1, lastPage: 1 }));

    await listActivity('o-1', 'order');

    expect(sessionFetch.mock.calls[0][0]).toBe(
      '/mini-app-runtime/activity?recordId=o-1&modelName=order&page=1&limit=20'
    );
  });

  it('keeps the status and code of a rejection', async () => {
    sessionFetch.mockResolvedValue(
      json(400, { message: 'modelName is required', code: 'MINI_APP_ACTIVITY_MODEL_REQUIRED' })
    );

    const error = await logActivity({ recordId: 'o-1', modelName: '', action: 'X' }).catch((e) => e);

    expect(error).toBeInstanceOf(ActivityError);
    expect(error).toMatchObject({ status: 400, code: 'MINI_APP_ACTIVITY_MODEL_REQUIRED' });
  });
});

describe('diffFields', () => {
  it('takes a model record typed as an interface', () => {
    interface Booking {
      _id?: string;
      status: string;
    }
    const before: Booking = { _id: 'b1', status: 'pending' };
    const after: Booking = { _id: 'b1', status: 'approved' };

    expect(diffFields(before, after, ['status'])).toEqual([{ field: 'status', before: 'pending', after: 'approved' }]);
  });

  it('lists only the fields that changed, with flat values', () => {
    const before = { status: 'open', tags: ['a'], note: 'x' };
    const after = { status: 'closed', tags: ['a', 'b'], note: 'x' };

    expect(diffFields(before, after, ['status', 'tags', 'note'])).toEqual([
      { field: 'status', before: 'open', after: 'closed' },
      { field: 'tags', before: '["a"]', after: '["a","b"]' },
    ]);
  });
});
