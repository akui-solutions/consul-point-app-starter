import { describe, expect, it } from 'vitest';
import { type PackResource, pickPackResource } from '../packResources';

const folder = (overrides: Partial<PackResource> = {}): PackResource => ({
  packResourceId: 'folder-1',
  type: 'FOLDER',
  packName: 'Invoices',
  connectedToApp: true,
  status: 'AVAILABLE',
  reason: null,
  resource: { id: 'org-folder-1', name: 'Invoices 2026' },
  ...overrides,
});

describe('pickPackResource', () => {
  it('returns the current id and name of an available resource', () => {
    expect(pickPackResource({ storeItemId: 'item', resources: [folder()] }, 'FOLDER')).toEqual({
      id: 'org-folder-1',
      name: 'Invoices 2026',
    });
  });

  it('looks a resource up by its pack id when there are several of a type', () => {
    const list = {
      storeItemId: 'item',
      resources: [folder(), folder({ packResourceId: 'folder-2', resource: { id: 'org-folder-2', name: 'Orders' } })],
    };
    expect(pickPackResource(list, 'FOLDER', 'folder-2')).toEqual({ id: 'org-folder-2', name: 'Orders' });
  });

  it('returns null so the app asks the user when the resource cannot be used', () => {
    const unlinked = folder({ status: 'UNAVAILABLE', reason: 'UNLINKED', resource: null });
    expect(pickPackResource({ storeItemId: 'item', resources: [unlinked] }, 'FOLDER')).toBeNull();
    expect(pickPackResource({ storeItemId: null, resources: [] }, 'FOLDER')).toBeNull();
    expect(pickPackResource({ storeItemId: 'item', resources: [folder()] }, 'SCHEMA')).toBeNull();
  });
});
