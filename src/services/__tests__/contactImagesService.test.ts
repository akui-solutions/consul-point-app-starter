import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadContactImage, peekContactImage, resetContactImages } from '../contactImagesService';

// These tests are about the real API, even when .env.local turns the mock on.
const { sessionFetch } = vi.hoisted(() => {
  vi.stubEnv('VITE_DEV_MOCK', 'false');
  return { sessionFetch: vi.fn() };
});

vi.mock('../api', () => ({ sessionFetch }));

const image = (type = 'image/png') =>
  new Response(new Blob([new Uint8Array([1, 2, 3])]), { status: 200, headers: { 'content-type': type } });

beforeEach(() => {
  sessionFetch.mockReset();
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:photo');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
});

afterEach(() => {
  resetContactImages();
  vi.restoreAllMocks();
});

describe('contact photos', () => {
  it('downloads each photo once with the session, however many avatars ask for it', async () => {
    sessionFetch.mockResolvedValue(image());

    const [first, second] = await Promise.all([loadContactImage('c 1'), loadContactImage('c 1')]);
    const third = await loadContactImage('c 1');

    expect([first, second, third]).toEqual(['blob:photo', 'blob:photo', 'blob:photo']);
    expect(sessionFetch).toHaveBeenCalledTimes(1);
    expect(sessionFetch).toHaveBeenCalledWith('/contacts/c%201/image');
    expect(peekContactImage('c 1')).toBe('blob:photo');
  });

  it('shows initials, without asking again, for anything but an image', async () => {
    sessionFetch
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response('{}', { status: 403 }))
      .mockResolvedValueOnce(new Response('{}', { status: 404 }))
      .mockResolvedValueOnce(image('application/octet-stream'));

    for (const id of ['none', 'forbidden', 'gone', 'svg']) {
      await expect(loadContactImage(id)).resolves.toBeNull();
      await expect(loadContactImage(id)).resolves.toBeNull();
      expect(peekContactImage(id)).toBeNull();
    }
    expect(sessionFetch).toHaveBeenCalledTimes(4);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('does not remember a network failure, so a later avatar can try again', async () => {
    sessionFetch.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(image());

    await expect(loadContactImage('c-2')).resolves.toBeNull();
    expect(peekContactImage('c-2')).toBeUndefined();
    await expect(loadContactImage('c-2')).resolves.toBe('blob:photo');
    expect(sessionFetch).toHaveBeenCalledTimes(2);
  });

  it('frees the downloaded photos', async () => {
    sessionFetch.mockResolvedValue(image());
    await loadContactImage('c-3');

    resetContactImages();

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo');
    expect(peekContactImage('c-3')).toBeUndefined();
  });
});
