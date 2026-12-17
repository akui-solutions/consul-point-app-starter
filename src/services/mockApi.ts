import { getConfig } from '@/config';
import { buildMockActivity, buildMockAppointments, mockContacts, mockUserName } from './mockData';
import type { ActivityEntry, ActivityInput, ActivityPage } from './activityLog';
import type { ContactPrefill, CreateContactResult } from './parentSync';
import { MODEL_ERROR, ModelApiError } from './modelErrors';
// Types only: modelApi.ts imports this file, so importing values from it here
// would make a cycle that breaks whenever this file happens to load first.
import type { BaseDoc, Condition, ListResponse, ModelApi, RecordQuery } from './modelApi';

type AnyDoc = Record<string, unknown> & { _id: string; _rev: string };

const stores = new Map<string, AnyDoc[]>();

function getStore(modelName: string): AnyDoc[] {
  let store = stores.get(modelName);
  if (!store) {
    store = modelName === 'appointment' ? (buildMockAppointments(getConfig().language) as AnyDoc[]) : [];
    stores.set(modelName, store);
  }
  return store;
}

let activity: ActivityEntry[] | null = null;

// Contacts "saved" through the demo's stand-in for the platform's form.
const createdContacts: { id: string; firstName: string; lastName: string }[] = [];

function getActivity(): ActivityEntry[] {
  activity ??= buildMockActivity(getConfig().language) as unknown as ActivityEntry[];
  return activity;
}

// Lets each test start from the seed data.
export function resetMockStores(): void {
  stores.clear();
  activity = null;
  createdContacts.length = 0;
}

const delay = <T>(value: T, ms = 350): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), ms));
const fail = (error: ModelApiError, ms = 350): Promise<never> =>
  new Promise((_, reject) => setTimeout(() => reject(error), ms));

const uid = () => `mock-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const nextRev = (rev?: string) => `${(Number.parseInt(rev ?? '0', 10) || 1) + 1}-demo`;

const notFound = (docId: string) => new ModelApiError(404, `Document ${docId} not found`, null, []);
const conflict = () => new ModelApiError(409, 'Document was modified by someone else', MODEL_ERROR.CONFLICT, []);

// Like the API: these keys are dropped from what the app sends before the
// schema is checked...
const DROPPED_KEYS = ['_id', '_rev', '_deleted', 'tenantId', 'assistantMeta', 'publicOrigin'];
// ...and these are not, so a strict model that does not declare them answers
// 422. Sending them is a bug in the app: toData removes them.
const TIMESTAMP_KEYS = ['createdAt', 'updatedAt'];

function checkData(data: object): Record<string, unknown> {
  const clean = Object.fromEntries(Object.entries(data).filter(([key]) => !DROPPED_KEYS.includes(key)));
  if (TIMESTAMP_KEYS.some((key) => key in clean)) {
    throw new ModelApiError(422, 'Payload does not match model schema', null, [
      { field: '', message: 'must NOT have additional properties' },
    ]);
  }
  return structuredClone(clean);
}

interface AgentMeta {
  createdByAssistant?: boolean;
  fields?: Record<string, unknown>;
  released?: Record<string, string>;
}

// Like the API: changing a value the agent wrote takes its mark away and
// records the field as released; sending the same value keeps the mark.
function releaseAgentFields(stored: AnyDoc, sent: Record<string, unknown>): { assistantMeta?: AgentMeta } {
  const meta = stored.assistantMeta as AgentMeta | undefined;
  if (!meta?.fields) return {};
  const changed = Object.keys(meta.fields).filter(
    (field) => field in sent && JSON.stringify(sent[field]) !== JSON.stringify(stored[field])
  );
  if (changed.length === 0) return {};
  const now = new Date().toISOString();
  return {
    assistantMeta: {
      ...meta,
      fields: Object.fromEntries(Object.entries(meta.fields).filter(([field]) => !changed.includes(field))),
      released: { ...meta.released, ...Object.fromEntries(changed.map((field) => [field, now])) },
    },
  };
}

// Same rules as the API: a record without the field never matches, not even `ne`.
function matches(doc: AnyDoc, { field, op, value }: Condition): boolean {
  const stored = doc[field];
  if (stored === undefined || stored === null) return false;
  const values: unknown[] = Array.isArray(stored) ? stored : [stored];
  switch (op) {
    case 'eq':
      return values.includes(value);
    case 'ne':
      return !values.includes(value);
    case 'in':
      return values.some((item) => (value as unknown[]).includes(item));
    case 'contains':
      return values.some((item) => String(item).toLowerCase().includes(String(value).toLowerCase()));
    case 'gt':
      return (stored as never) > (value as never);
    case 'gte':
      return (stored as never) >= (value as never);
    case 'lt':
      return (stored as never) < (value as never);
    case 'lte':
      return (stored as never) <= (value as never);
  }
}

// The bookmark is the offset as text; like the API, it comes back on every page.
function page<T>(all: AnyDoc[], limit: number, bookmark?: string): Promise<ListResponse<T>> {
  const start = bookmark ? Number(bookmark) : 0;
  const docs = structuredClone(all.slice(start, start + limit)) as unknown as T[];
  return delay({ docs, bookmark: String(start + limit) });
}

function withCheckedData<T>(data: object, then: (clean: Record<string, unknown>) => Promise<T>): Promise<T> {
  try {
    return then(checkData(data));
  } catch (error) {
    return fail(error as ModelApiError);
  }
}

// In-memory stand-in for the platform's records. It lives until the page reloads.
export const mockModelApi: ModelApi = {
  list<T extends BaseDoc>(modelName: string, limit = 25, bookmark?: string) {
    return page<T>(getStore(modelName), limit, bookmark);
  },

  get<T extends BaseDoc>(modelName: string, docId: string) {
    const doc = getStore(modelName).find((item) => item._id === docId);
    return doc ? delay(structuredClone(doc) as unknown as T) : fail(notFound(docId));
  },

  query<T extends BaseDoc>(modelName: string, { where = [], sort, fields, limit = 25, bookmark }: RecordQuery) {
    let all = getStore(modelName).filter((doc) => where.every((condition) => matches(doc, condition)));
    if (sort) {
      const direction = sort.order === 'desc' ? -1 : 1;
      all = all
        .filter((doc) => doc[sort.field] !== undefined)
        .sort((a, b) => ((a[sort.field] as never) > (b[sort.field] as never) ? direction : -direction));
    }
    if (fields) {
      all = all.map((doc) => Object.fromEntries(['_id', '_rev', ...fields].map((key) => [key, doc[key]])) as AnyDoc);
    }
    return page<T>(all, limit, bookmark);
  },

  count(modelName: string, where: Condition[] = []) {
    const count = getStore(modelName).filter((doc) => where.every((condition) => matches(doc, condition))).length;
    return delay({ count: Math.min(count, 10_000), capped: count >= 10_000 });
  },

  create<T extends BaseDoc>(modelName: string, data: object) {
    return withCheckedData(data, (clean) => {
      const doc: AnyDoc = {
        ...clean,
        _id: uid(),
        _rev: nextRev(),
        tenantId: 'demo-org',
        createdAt: new Date().toISOString(),
      };
      getStore(modelName).push(doc);
      return delay(structuredClone(doc) as unknown as T);
    });
  },

  update<T extends BaseDoc>(modelName: string, docId: string, data: object, rev: string) {
    const store = getStore(modelName);
    const index = store.findIndex((doc) => doc._id === docId);
    if (index === -1) return fail(notFound(docId));
    if (store[index]._rev !== rev) return fail(conflict());
    return withCheckedData(data, (clean) => {
      // Like the API, what is sent is laid over the stored record, and a field
      // the agent wrote that a person changes is theirs from then on.
      const updated: AnyDoc = {
        ...store[index],
        ...clean,
        ...releaseAgentFields(store[index], clean),
        _rev: nextRev(rev),
        updatedAt: new Date().toISOString(),
      };
      store[index] = updated;
      return delay(structuredClone(updated) as unknown as T);
    });
  },

  remove(modelName: string, docId: string, rev: string) {
    const store = getStore(modelName);
    const index = store.findIndex((doc) => doc._id === docId);
    if (index === -1) return fail(notFound(docId));
    if (store[index]._rev !== rev) return fail(conflict());
    store.splice(index, 1);
    return delay(undefined);
  },
};

export function mockFetchContacts() {
  return delay(
    [
      ...mockContacts.map((contact) => ({
        id: contact.id,
        firstName: contact.firstName,
        lastName: contact.lastName,
        identities: [{ type: 'EMAIL', value: contact.email }],
        image: contact.hasImage ? { id: `image-${contact.id}`, name: 'photo', ext: 'png', source: 'CONTACT' } : null,
      })),
      ...createdContacts.map((contact) => ({ ...contact, identities: [], image: null })),
    ],
    400
  );
}

// Plays the platform's "new contact" form: the demo user saves it as prefilled.
export function mockCreateContact(prefill: ContactPrefill): Promise<CreateContactResult> {
  const firstName = prefill.firstName ?? '';
  const lastName = prefill.lastName ?? '';
  const id = `contact-new-${createdContacts.length + 1}`;
  createdContacts.push({ id, firstName, lastName });
  const name = [firstName, lastName].filter(Boolean).join(' ');
  return delay({ status: 'created', contact: { id, name, phone: null, email: null } }, 700);
}

const PORTRAIT_TONES = ['#7c9a92', '#a38b6d', '#8a84a8', '#6f8fae', '#b07c7c'];

// An invented figure for the demo people that have a photo. Never real photos.
export function mockFetchContactImage(id: string): Promise<string | null> {
  const contact = mockContacts.find((candidate) => candidate.id === id);
  if (!contact?.hasImage) return delay(null, 300);
  const tone = PORTRAIT_TONES[mockContacts.indexOf(contact) % PORTRAIT_TONES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <rect width="96" height="96" fill="${tone}"/>
  <circle cx="48" cy="38" r="17" fill="#ffffffcc"/>
  <path d="M16 96 C16 68 80 68 80 96 Z" fill="#ffffffcc"/>
</svg>`;
  return delay(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, 300);
}

// In-memory stand-in for the activity log. Like the platform, it stamps who
// and when itself: the app only says what happened.
export function mockLogActivity(entry: ActivityInput): Promise<ActivityEntry> {
  const created: ActivityEntry = {
    id: uid(),
    modelName: entry.modelName,
    recordId: entry.recordId,
    action: entry.action,
    changes: entry.changes ?? null,
    actorUserId: 'demo-user',
    actorName: mockUserName(getConfig().language),
    createdAt: new Date().toISOString(),
  };
  getActivity().push(created);
  return delay(structuredClone(created), 150);
}

export function mockListActivity(recordId: string, modelName: string, page = 1, limit = 20): Promise<ActivityPage> {
  const entries = getActivity()
    .filter((entry) => entry.recordId === recordId && entry.modelName === modelName)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const data = entries.slice((page - 1) * limit, page * limit);
  return delay(
    {
      data: structuredClone(data),
      total: entries.length,
      page,
      lastPage: Math.max(1, Math.ceil(entries.length / limit)),
    },
    300
  );
}
