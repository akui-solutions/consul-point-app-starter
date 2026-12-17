import { IS_MOCK } from '@/config';
import { sessionFetch } from './api';
import { mockFetchContactImage } from './mockApi';

// One download per contact and session: the list shows initials first and
// swaps in the photo when it arrives. The backend sends no cache headers, so
// this is the only cache. Blob URLs live until the page is left.
const pending = new Map<string, Promise<string | null>>();
const resolved = new Map<string, string | null>();

/** The cached photo, null when there is none, undefined when not fetched yet. */
export function peekContactImage(contactId: string): string | null | undefined {
  return resolved.get(contactId);
}

export function loadContactImage(contactId: string): Promise<string | null> {
  const known = resolved.get(contactId);
  if (known !== undefined) return Promise.resolve(known);
  let request = pending.get(contactId);
  if (!request) {
    request = download(contactId)
      .then((url) => {
        resolved.set(contactId, url);
        return url;
      })
      // A network failure is not "no photo": a later mount may try again.
      .catch(() => null)
      .finally(() => pending.delete(contactId));
    pending.set(contactId, request);
  }
  return request;
}

// An <img src> cannot carry the session headers, so the photo is fetched and
// shown through a blob URL. Anything but a 200 with an image type (204 without
// photo, 403 without the permission, 404 when removed, octet-stream for SVG
// and other types served as a download) means initials, never an error.
async function download(contactId: string): Promise<string | null> {
  if (IS_MOCK) return mockFetchContactImage(contactId);
  const response = await sessionFetch(`/contacts/${encodeURIComponent(contactId)}/image`);
  if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('image/')) return null;
  return URL.createObjectURL(await response.blob());
}

function revokeAll(): void {
  for (const url of resolved.values()) {
    if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
  }
  resolved.clear();
}

// Lets each test start with an empty cache.
export const resetContactImages = revokeAll;

if (typeof window !== 'undefined') window.addEventListener('pagehide', revokeAll);
