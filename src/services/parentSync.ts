type Tag = string | { type: string; id?: string | number };

// Inside the platform the app runs in an iframe; outside it there is no one to talk to.
export const isEmbedded = (): boolean => window !== window.parent;

function post(message: Record<string, unknown>): void {
  if (!isEmbedded()) return;
  window.parent.postMessage({ source: 'aku-iframe', ...message }, '*');
}

const notifyParent = (api: string, tags: Tag[]): void => post({ type: 'INVALIDATE_TAGS', api, tags });

// A platform that predates OPEN_URL never answers; past this the app opens the
// link itself, which such a platform still allows.
const OPEN_URL_ACK_TIMEOUT_MS = 1000;

// Opens a link in a new tab. Inside the platform the app cannot open windows
// itself, so it asks the platform to do it. Call it straight from the click.
export function openExternalUrl(url: string): void {
  const openHere = () => window.open(url, '_blank', 'noopener,noreferrer');
  if (!isEmbedded()) {
    openHere();
    return;
  }
  const finish = () => {
    window.removeEventListener('message', onMessage);
    clearTimeout(timer);
  };
  const onMessage = (event: MessageEvent) => {
    if (event.source !== window.parent) return;
    const msg = event.data as { source?: unknown; type?: unknown } | null;
    if (msg?.source !== 'aku-parent' || msg.type !== 'OPEN_URL_RESULT') return;
    finish();
  };
  const timer = setTimeout(() => {
    finish();
    openHere();
  }, OPEN_URL_ACK_TIMEOUT_MS);
  window.addEventListener('message', onMessage);
  post({ type: 'OPEN_URL', url });
}

// ── Creating a contact through the platform's own form ─────────────────────

export interface ContactPrefill {
  firstName?: string;
  lastName?: string;
  /** E.164. */
  phone?: string;
  email?: string;
}

export interface CreatedContact {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
}

export type CreateContactResult =
  | { status: 'created'; contact: CreatedContact }
  | { status: 'cancelled' }
  | { status: 'rejected'; reason: 'invalid' | 'forbidden' | 'busy' }
  // Outside the platform, or a platform that predates CREATE_CONTACT (it never answers).
  | { status: 'unsupported' };

// The platform answers "opened" right away; after that the user takes as long as they need.
const CREATE_CONTACT_ACK_TIMEOUT_MS = 2000;
const REJECT_REASONS = ['invalid', 'forbidden', 'busy'] as const;
let createRequestSeq = 0;

const optionalText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

function readCreatedContact(raw: unknown): CreatedContact | null {
  const contact = raw as Record<string, unknown> | null;
  if (!contact || typeof contact.id !== 'string' || !contact.id || typeof contact.name !== 'string') return null;
  return { id: contact.id, name: contact.name, phone: optionalText(contact.phone), email: optionalText(contact.email) };
}

// Asks the platform to open its "new contact" form over the app, prefilled. The
// app only reads contacts: the platform creates it with the user's own
// permissions, if they save it. Every answer is matched by the request id.
export function requestContactCreation(prefill: ContactPrefill): Promise<CreateContactResult> {
  if (!isEmbedded()) return Promise.resolve({ status: 'unsupported' });
  createRequestSeq += 1;
  const requestId = `contact-${Date.now().toString(36)}-${createRequestSeq}`;

  return new Promise((resolve) => {
    const finish = (result: CreateContactResult) => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      resolve(result);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return;
      const msg = event.data as Record<string, unknown> | null;
      if (msg?.source !== 'aku-parent' || msg.type !== 'CREATE_CONTACT_RESULT' || msg.requestId !== requestId) return;
      if (msg.status === 'opened') {
        clearTimeout(timer);
        return;
      }
      if (msg.status === 'cancelled') return finish({ status: 'cancelled' });
      if (msg.status === 'rejected') {
        const reason = REJECT_REASONS.find((known) => known === msg.reason) ?? 'invalid';
        return finish({ status: 'rejected', reason });
      }
      if (msg.status === 'created') {
        const contact = readCreatedContact(msg.contact);
        finish(contact ? { status: 'created', contact } : { status: 'rejected', reason: 'invalid' });
      }
    };
    const timer = setTimeout(() => finish({ status: 'unsupported' }), CREATE_CONTACT_ACK_TIMEOUT_MS);
    window.addEventListener('message', onMessage);
    post({ type: 'CREATE_CONTACT', requestId, prefill });
  });
}

export const parentSync = {
  // Opens a page of the platform. Only the paths it allows are followed.
  navigate: (path: string): void => post({ type: 'NAVIGATE', path }),
  // Puts text in the composer of the open conversation. The user still decides
  // whether to send it. Only the chat the app was opened next to is accepted.
  insertMessageText: (chatId: string, text: string): void => post({ type: 'INSERT_MESSAGE_TEXT', chatId, text }),
  knowledgeHub: {
    invalidateFolder: (folderId: string) =>
      notifyParent('knowledgeHub', [
        { type: 'KnowledgeHub', id: 'LIST' },
        { type: 'KnowledgeHub', id: folderId },
      ]),
    invalidateList: () => notifyParent('knowledgeHub', [{ type: 'KnowledgeHub', id: 'LIST' }]),
  },
  applications: {
    invalidate: () => notifyParent('applications', [{ type: 'Applications', id: 'LIST' }]),
  },
  conversations: {
    invalidate: () => notifyParent('conversations', [{ type: 'Conversations', id: 'LIST' }]),
  },
};
