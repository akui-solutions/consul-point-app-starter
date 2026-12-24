import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelApiError } from '../modelApi';
import {
  isLinkUnavailable,
  isRateLimited,
  isRejectedData,
  isTooLarge,
  PUBLIC_ERROR,
  publicRuntime,
  trackingUrl,
} from '../publicRuntime';
import { getSessionUser } from '../session';
import { stubWindow } from './windowStub';

const API = 'https://api.example/api';

function openAs(params: Record<string, unknown>) {
  stubWindow(true);
  (window as unknown as { MINI_APP_PARAMS: unknown }).MINI_APP_PARAMS = {
    apiBaseUrl: API,
    token: 'public-token',
    ...params,
  };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('publicRuntime', () => {
  it('creates through the public runtime with the bearer and no app header', async () => {
    openAs({ miniAppId: 'app-1', publicView: { key: 'booking', route: '/public/booking', params: {} } });
    fetchMock.mockResolvedValue(json(201, { date: '2027-01-10', time: '10:00' }));

    const saved = await publicRuntime.create('appointment', { contactName: 'Sample Person', date: '2027-01-10' });

    expect(saved).toEqual({ date: '2027-01-10', time: '10:00' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API}/mini-app-public-runtime/models/appointment/records`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ data: { contactName: 'Sample Person', date: '2027-01-10' } });
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer public-token');
    expect(headers['X-mini-app-id']).toBeUndefined();
  });

  it('queries and counts with the conditions in the body', async () => {
    openAs({ publicView: { key: 'booking', route: '/public/booking' } });
    fetchMock
      .mockResolvedValueOnce(json(200, { docs: [] }))
      .mockResolvedValueOnce(json(200, { count: 3, capped: false }));

    await publicRuntime.query('appointment', { fields: ['date'], limit: 10 });
    const count = await publicRuntime.count('appointment', [{ field: 'date', op: 'eq', value: '2027-01-10' }]);

    expect(fetchMock.mock.calls[0][0]).toBe(`${API}/mini-app-public-runtime/models/appointment/query`);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ fields: ['date'], limit: 10 });
    expect(fetchMock.mock.calls[1][0]).toBe(`${API}/mini-app-public-runtime/models/appointment/count`);
    expect(count).toEqual({ count: 3, capped: false });
  });

  it('turns a 404 into an unavailable link and a 422 into rejected data, with the fields', async () => {
    openAs({ publicView: { key: 'booking', route: '/public/booking' } });
    fetchMock
      .mockResolvedValueOnce(json(404, { message: 'Public link not found' }))
      .mockResolvedValueOnce(json(422, { message: 'Invalid data', errors: [{ field: '/date', message: 'bad' }] }));

    const gone = await publicRuntime.create('appointment', {}).catch((caught: unknown) => caught);
    const rejected = await publicRuntime.create('appointment', {}).catch((caught: unknown) => caught);

    expect(isLinkUnavailable(gone)).toBe(true);
    expect(isRejectedData(rejected)).toBe(true);
    expect((rejected as ModelApiError).errors).toEqual([{ field: '/date', message: 'bad' }]);
    expect(isLinkUnavailable(new ModelApiError(403, 'Forbidden', null, []))).toBe(false);
  });

  it('says how long to wait over a limit, and the size allowed', async () => {
    openAs({ publicView: { key: 'booking', route: '/public/booking' } });
    fetchMock
      .mockResolvedValueOnce(
        json(429, { code: PUBLIC_ERROR.SUBMIT_LIMIT, message: 'Too many', retryAfterSeconds: 540 })
      )
      .mockResolvedValueOnce(new Response('{}', { status: 429, headers: { 'Retry-After': '30' } }))
      .mockResolvedValueOnce(json(413, { code: PUBLIC_ERROR.TOO_LARGE, message: 'Too large', maxBytes: 65536 }));

    const send = () => publicRuntime.create('appointment', {}).catch((caught: unknown) => caught);
    const limited = await send();
    const fromHeader = await send();
    const large = await send();

    expect(isRateLimited(limited)).toBe(true);
    expect(limited).toMatchObject({ code: PUBLIC_ERROR.SUBMIT_LIMIT, retryAfterSeconds: 540 });
    expect(fromHeader).toMatchObject({ code: null, retryAfterSeconds: 30 });
    expect(isTooLarge(large)).toBe(true);
    expect(large).toMatchObject({ maxBytes: 65536, retryAfterSeconds: null });
  });
});

describe('trackingUrl', () => {
  it('builds the address only when the view has tracking and there is a code', () => {
    const view = { key: 'booking', route: '/public/booking', params: {} };
    openAs({ publicView: { ...view, trackingUrlBase: 'https://app.example/v/s' } });
    expect(trackingUrl('a.b/c')).toBe('https://app.example/v/s/a.b%2Fc');
    expect(trackingUrl(undefined)).toBeNull();

    openAs({ publicView: view });
    expect(trackingUrl('a.b')).toBeNull();
  });
});

describe('getSessionUser in a public view', () => {
  it('asks no one: a visitor has no account', async () => {
    openAs({ publicView: { key: 'booking', route: '/public/booking' } });

    expect(await getSessionUser()).toEqual({ id: null, name: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
