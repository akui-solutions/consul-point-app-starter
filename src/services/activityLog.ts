import { IS_MOCK } from '@/config';
import { sessionFetch } from './api';
import { mockListActivity, mockLogActivity } from './mockApi';

// A log of what happened to the app's records, which nobody can edit or
// delete one by one. The platform stamps the date and the user from the
// session; the app only says what happened. Contract: "Activity log" in
// mini-app-contract.md.

const PATH = '/mini-app-runtime/activity';

export type ChangeValue = string | number | boolean | null;

export interface ActivityChange {
  field: string; // up to 100 characters
  // Text up to 2,000 characters; no objects or lists. Keep personal data out:
  // only a full purge by an admin removes it.
  before?: ChangeValue;
  after?: ChangeValue;
}

export interface ActivityInput {
  recordId: string; // 1 to 200 characters; the model's _id for a model record
  // Always send it: once a model restricts its records, an entry without it
  // is rejected (MINI_APP_ACTIVITY_MODEL_REQUIRED).
  modelName: string;
  // The app's own name for what happened: letters, digits and _ . : - (up to 100).
  // AGENT_QUERY, EMAIL_SENT and EMAIL_REJECTED are the platform's.
  action: string;
  changes?: ActivityChange[]; // up to 50
}

export interface ActivityEntry {
  id: string;
  modelName: string | null;
  recordId: string;
  action: string;
  changes: ActivityChange[] | null;
  actorUserId: string;
  // The name at the time of writing; null when the user has none.
  actorName: string | null;
  createdAt: string;
}

export interface ActivityPage {
  data: ActivityEntry[]; // newest first
  total: number;
  page: number;
  lastPage: number;
}

export class ActivityError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, message: string, code: string | null) {
    super(message);
    this.name = 'ActivityError';
    this.status = status;
    this.code = code;
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await sessionFetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string | string[]; code?: string };
    const message = Array.isArray(body.message) ? body.message.join('; ') : body.message;
    throw new ActivityError(res.status, message ?? `HTTP ${res.status}`, body.code ?? null);
  }
  return res.json() as Promise<T>;
}

// Log after the change is saved, never before: an entry cannot be taken back.
// A 404 means the record does not exist or the user may not see it.
function realLogActivity(entry: ActivityInput): Promise<ActivityEntry> {
  return call(PATH, { method: 'POST', body: JSON.stringify(entry) });
}

function realListActivity(
  recordId: string,
  modelName: string,
  page = 1,
  limit = 20 // up to 100
): Promise<ActivityPage> {
  const params = new URLSearchParams({ recordId, modelName, page: String(page), limit: String(limit) });
  return call(`${PATH}?${params}`);
}

// Demo mode (`yarn dev:mock`) keeps the log in memory, in mockApi.ts.
export const logActivity: typeof realLogActivity = IS_MOCK ? mockLogActivity : realLogActivity;
export const listActivity: typeof realListActivity = IS_MOCK ? mockListActivity : realListActivity;

// The changed fields between two versions of a record, ready for `changes`.
// Pass only the fields worth showing in the history.
export function diffFields<T extends object>(before: T, after: T, fields: (keyof T & string)[]): ActivityChange[] {
  const asValue = (v: unknown): ChangeValue =>
    v === undefined || v === null
      ? null
      : typeof v === 'object'
        ? JSON.stringify(v).slice(0, 2000)
        : (v as ChangeValue);
  return fields
    .filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]))
    .map((field) => ({ field, before: asValue(before[field]), after: asValue(after[field]) }));
}
