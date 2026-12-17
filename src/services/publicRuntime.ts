import { IS_MOCK } from '@/config';
import { sessionFetch } from './api';
import { mockModelApi } from './mockApi';
import { ModelApiError, type BaseDoc, type Condition, type ListResponse, type RecordQuery } from './modelApi';

// What a public view may do with the app's records: only the models, fields
// and filters the view declares. Anything else answers 403 or 400.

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
    };
    const message = Array.isArray(answer.message) ? answer.message.join('; ') : answer.message;
    throw new ModelApiError(res.status, message ?? `HTTP ${res.status}`, answer.code ?? null, answer.errors ?? []);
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
  // data is added by the platform. Answers only the view's `returnFields`, never the id.
  create<T>(modelName: string, data: Partial<T>): Promise<Partial<T>>;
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
