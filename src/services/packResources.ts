import { getConfig, IS_MOCK } from '@/config';
import { apiCall } from './api';

export type PackResourceType = 'FOLDER' | 'MICROAGENT' | 'SCHEMA';

export interface PackResource {
  // Stable id of the resource inside the app's pack: the one to look for.
  packResourceId: string;
  type: PackResourceType;
  packName: string;
  connectedToApp: boolean;
  status: 'AVAILABLE' | 'UNAVAILABLE';
  reason: 'DELETED' | 'UNLINKED' | 'NOT_INSTALLED' | null;
  // The organization's current resource; only set when AVAILABLE.
  resource: { id: string; name: string } | null;
}

export interface PackResources {
  storeItemId: string | null;
  resources: PackResource[];
}

const EMPTY: PackResources = { storeItemId: null, resources: [] };

let cached: { token: string; promise: Promise<PackResources> } | null = null;

// The folders, micro-agents and data schemas the app's pack installed in this
// organization, as they are now. Asked once per session and kept in memory
// only: the organization can delete, rename or unlink them at any time.
// An app that does not come from the catalog, or a failed call, gets an empty
// list, so the app falls back to letting the user pick.
export function getPackResources(): Promise<PackResources> {
  if (IS_MOCK) return Promise.resolve(EMPTY);

  const { token } = getConfig();
  if (!token) return Promise.resolve(EMPTY);
  if (cached?.token === token) return cached.promise;

  const promise = apiCall<PackResources>('/mini-app-runtime/pack-resources').catch(() => {
    cached = null;
    return EMPTY;
  });
  cached = { token, promise };
  return promise;
}

// The current id and name of a pack resource, or null when the app must ask the
// user instead (not installed, deleted, unlinked, or not a catalog app). With
// one resource of a type, the type is enough; with several, pass its
// packResourceId.
export function pickPackResource(
  list: PackResources,
  type: PackResourceType,
  packResourceId?: string
): { id: string; name: string } | null {
  const match = list.resources.find(
    (item) => item.type === type && (packResourceId === undefined || item.packResourceId === packResourceId)
  );
  return match?.status === 'AVAILABLE' ? match.resource : null;
}

export async function findPackResource(
  type: PackResourceType,
  packResourceId?: string
): Promise<{ id: string; name: string } | null> {
  return pickPackResource(await getPackResources(), type, packResourceId);
}
