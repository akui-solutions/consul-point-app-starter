import { getConfig, IS_MOCK } from '@/config';
import { sessionFetch } from './api';
import { mockModelApi } from './mockApi';
import { ModelApiError, MODEL_ERROR } from './modelErrors';

// The app's own records (data models). Each model is a collection declared
// for the app; the platform validates, restricts and versions its records.
// Contract: "Data models" in mini-app-contract.md.

// Who changed a field the assistant filled, and when it was released.
export interface AssistantMeta {
  createdByAssistant?: boolean;
  fields?: Record<string, { chatId: string; promptTemplateId: string; at: string }>;
  released?: Record<string, string>;
}

// Which public view and link created the record (only records made from one).
export interface PublicOrigin {
  viewKey: string;
  linkId: string;
}

// Keys the server owns: read them, never send them back inside `data`.
export interface BaseDoc {
  _id?: string;
  _rev?: string;
  tenantId?: string;
  createdAt?: string;
  // Only after the first edit: a never-edited record has none.
  updatedAt?: string;
  assistantMeta?: AssistantMeta;
  publicOrigin?: PublicOrigin;
}

const SERVER_KEYS = [
  '_id',
  '_rev',
  '_deleted',
  'tenantId',
  'createdAt',
  'updatedAt',
  'assistantMeta',
  'publicOrigin',
] as const;

export type DocData<T> = Omit<T, keyof BaseDoc>;

export interface ListResponse<T> {
  docs: T[];
  // Present on every page, the last one too: use isLastPage to stop.
  bookmark?: string;
}

export type Scalar = string | number | boolean;
export type QueryOp = 'eq' | 'ne' | 'in' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains';

export interface Condition {
  field: string;
  op: QueryOp;
  // `in` takes 1 to 50 values; every other op takes one.
  value: Scalar | Scalar[];
}

export interface RecordQuery {
  where?: Condition[]; // up to 10, all must match
  sort?: { field: string; order?: 'asc' | 'desc' };
  fields?: string[]; // projection; _id and _rev always come back
  limit?: number; // 1 to 500
  bookmark?: string;
}

export interface CountResult {
  count: number;
  // true when 10,000 or more match: show "more than 10,000", not the number.
  capped: boolean;
}

export const PAGE_SIZE = 25;

// The codes and the error class live in their own module so the demo store
// (mockApi.ts) can throw the same errors without importing this file back.
export { MODEL_ERROR, ModelApiError } from './modelErrors';

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await sessionFetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      message?: string | string[];
      code?: string;
      errors?: ModelApiError['errors'];
    };
    const message = Array.isArray(body.message) ? body.message.join('; ') : body.message;
    throw new ModelApiError(res.status, message ?? `HTTP ${res.status}`, body.code ?? null, body.errors ?? []);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

function modelPath(modelName: string, suffix = ''): string {
  const { miniAppId } = getConfig();
  return `/mini-apps/${encodeURIComponent(miniAppId)}/models/${encodeURIComponent(modelName)}/data${suffix}`;
}

const docPath = (modelName: string, docId: string) => modelPath(modelName, `/${encodeURIComponent(docId)}`);

// What a record looks like on the way out: without the keys the server owns.
// A strict model that does not declare createdAt/updatedAt rejects them.
export function toData<T extends BaseDoc>(doc: T | DocData<T>): DocData<T> {
  const data = { ...doc } as Record<string, unknown>;
  for (const key of SERVER_KEYS) delete data[key];
  return data as DocData<T>;
}

// A page shorter than the limit is the last one; the bookmark never runs out.
export const isLastPage = (page: { docs: unknown[] }, limit: number) => page.docs.length < limit;

const realModelApi = {
  // Unspecified order: use query() with sort when the order matters.
  list<T extends BaseDoc>(modelName: string, limit = PAGE_SIZE, bookmark?: string): Promise<ListResponse<T>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (bookmark) params.set('bookmark', bookmark);
    return request(`${modelPath(modelName)}?${params}`);
  },

  // 404 both when it does not exist and when the user may not see it.
  get<T extends BaseDoc>(modelName: string, docId: string): Promise<T> {
    return request(docPath(modelName, docId));
  },

  query<T extends BaseDoc>(modelName: string, query: RecordQuery): Promise<ListResponse<T>> {
    return request(modelPath(modelName, '/query'), { method: 'POST', body: JSON.stringify(query) });
  },

  count(modelName: string, where: Condition[] = []): Promise<CountResult> {
    return request(modelPath(modelName, '/count'), { method: 'POST', body: JSON.stringify({ where }) });
  },

  create<T extends BaseDoc>(modelName: string, data: DocData<T>): Promise<T> {
    return request(modelPath(modelName), { method: 'POST', body: JSON.stringify({ data: toData(data) }) });
  },

  // The server lays `data` over the stored record: an omitted field keeps its
  // value, null clears it. Send the whole record anyway: a strict model checks
  // `required` against what is sent.
  update<T extends BaseDoc>(modelName: string, docId: string, data: DocData<T>, rev: string): Promise<T> {
    return request(docPath(modelName, docId), {
      method: 'PUT',
      body: JSON.stringify({ data: toData(data), _rev: rev }),
    });
  },

  remove(modelName: string, docId: string, rev: string): Promise<void> {
    return request(`${docPath(modelName, docId)}?rev=${encodeURIComponent(rev)}`, { method: 'DELETE' });
  },
};

export type ModelApi = typeof realModelApi;

// Demo mode (`yarn dev:mock`) uses the in-memory store in mockApi.ts, which
// follows the same rules. Each model must be declared for the app before it
// runs (see MODELS.md).
export const modelApi: ModelApi = IS_MOCK ? mockModelApi : realModelApi;

export const isConflict = (e: unknown) => e instanceof ModelApiError && e.code === MODEL_ERROR.CONFLICT;

// Saves the user's change on top of the latest version of the record. On a
// conflict it re-reads the record and applies the change again, never resends
// the old body: that would overwrite what the other person saved. `change`
// must be pure, and must re-check what it depends on (still pending, a free
// seat, a quota) against the record it receives: when the change no longer
// makes sense, it throws, and that error reaches the caller without a save.
export async function saveChange<T extends BaseDoc>(
  modelName: string,
  doc: T,
  change: (current: T) => DocData<T>,
  attempts = 3
): Promise<T> {
  let current = doc;
  for (let attempt = 1; ; attempt++) {
    try {
      return await modelApi.update<T>(modelName, current._id!, change(current), current._rev!);
    } catch (e) {
      if (!isConflict(e) || attempt >= attempts) throw e;
      current = await modelApi.get<T>(modelName, current._id!);
    }
  }
}
