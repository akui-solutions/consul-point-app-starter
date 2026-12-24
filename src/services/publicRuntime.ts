import { getConfig, IS_MOCK } from '@/config';
import { sessionFetch } from './api';
import { mockModelApi } from './mockApi';
import { ModelApiError, type BaseDoc, type Condition, type ListResponse, type RecordQuery } from './modelApi';

// What a public view may do with the app's records: only the models, fields
// and filters the view declares. Anything else answers 403 or 400.

// The codes that change what the screen does. Branch on these, never on message.
export const PUBLIC_ERROR = {
  READ_LIMIT: 'MINI_APP_PUBLIC_READ_LIMIT_REACHED', // 429: too many queries and counts this minute
  SUBMIT_LIMIT: 'MINI_APP_PUBLIC_SUBMIT_LIMIT_REACHED', // 429: too many submissions; failed ones count too
  TOO_LARGE: 'MINI_APP_PUBLIC_PAYLOAD_TOO_LARGE', // 413: the submission is over maxBytes
  FORBIDDEN: 'MINI_APP_PUBLIC_VIEW_FORBIDDEN', // 403: the view does not declare it; a bug of the app
} as const;

export class PublicRuntimeError extends ModelApiError {
  // 429: how long to wait before trying again, when the platform says it.
  readonly retryAfterSeconds: number | null;
  // 413: the most a submission may weigh, when the platform says it.
  readonly maxBytes: number | null;

  constructor(
    status: number,
    message: string,
    code: string | null,
    errors: ModelApiError['errors'],
    retryAfterSeconds: number | null,
    maxBytes: number | null
  ) {
    super(status, message, code, errors);
    this.name = 'PublicRuntimeError';
    this.retryAfterSeconds = retryAfterSeconds;
    this.maxBytes = maxBytes;
  }
}

const positive = (value: unknown): number | null => {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};

async function request<T>(path: string, body: unknown): Promise<T> {
  const res = await sessionFetch(`/mini-app-public-runtime${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const answer = (await res.json().catch(() => ({}))) as {
      message?: string | string[];
      code?: string;
      errors?: ModelApiError['errors'];
      retryAfterSeconds?: number;
      maxBytes?: number;
    };
    const message = Array.isArray(answer.message) ? answer.message.join('; ') : answer.message;
    throw new PublicRuntimeError(
      res.status,
      message ?? `HTTP ${res.status}`,
      answer.code ?? null,
      answer.errors ?? [],
      positive(answer.retryAfterSeconds) ?? positive(res.headers.get('Retry-After')),
      positive(answer.maxBytes)
    );
  }
  return res.json() as Promise<T>;
}

const modelPath = (modelName: string, action: 'query' | 'count' | 'records') =>
  `/models/${encodeURIComponent(modelName)}/${action}`;

export interface PublicRuntime {
  // Fields outside the view's `fields` answer 400; a model it does not declare, 403.
  query<T extends BaseDoc>(modelName: string, query?: RecordQuery): Promise<ListResponse<T>>;
  count(modelName: string, where?: Condition[]): Promise<{ count: number; capped: boolean }>;
  // Keys outside the view's `create.fields` are dropped; the link's automatic
  // data is added by the platform. Answers only the view's `returnFields`, never the id,
  // plus `_trackingCode` when the view declares `trackingFields`.
  create<T>(modelName: string, data: Partial<T>): Promise<Partial<T> & { _trackingCode?: string }>;
}

const realPublicRuntime: PublicRuntime = {
  query: (modelName, query = {}) => request(modelPath(modelName, 'query'), query),
  count: (modelName, where = []) => request(modelPath(modelName, 'count'), { where }),
  create: (modelName, data) => request(modelPath(modelName, 'records'), { data }),
};

// The demo keeps what a visitor books in the same memory as the agenda, and
// answers as a view whose `returnFields` are the day and time.
const mockPublicRuntime: PublicRuntime = {
  query: (modelName, query = {}) => mockModelApi.query(modelName, query),
  count: (modelName, where = []) => mockModelApi.count(modelName, where),
  create: async <T>(modelName: string, data: Partial<T>) => {
    const created = await mockModelApi.create<BaseDoc & Record<string, unknown>>(modelName, { ...data });
    return { date: created.date, time: created.time } as unknown as Partial<T>;
  },
};

export const publicRuntime: PublicRuntime = IS_MOCK ? mockPublicRuntime : realPublicRuntime;

// The link was turned off or deleted, or its view or app is gone: the same
// answer for every reason. Say the link is no longer available; never retry.
export const isLinkUnavailable = (error: unknown): boolean => error instanceof ModelApiError && error.status === 404;

// The data does not meet the model's schema: `errors` names the fields.
export const isRejectedData = (error: unknown): boolean => error instanceof ModelApiError && error.status === 422;

// The visitor went over a limit: block the action for `retryAfterSeconds`.
export const isRateLimited = (error: unknown): error is PublicRuntimeError =>
  error instanceof PublicRuntimeError && error.status === 429;

export const isTooLarge = (error: unknown): error is PublicRuntimeError =>
  error instanceof PublicRuntimeError && error.status === 413;

// The page where the visitor follows what they sent, or null when the view has
// no tracking. Show it as text to copy: the app cannot open it. The code is opaque.
export function trackingUrl(code: string | undefined): string | null {
  const base = getConfig().publicView?.trackingUrlBase;
  return base && code ? `${base}/${encodeURIComponent(code)}` : null;
}
