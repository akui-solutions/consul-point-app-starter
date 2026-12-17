import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestContactCreation } from '../parentSync';
import { stubWindow } from './windowStub';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// The request id is the app's own: read it from what was posted.
const sentRequestId = (parent: { postMessage: ReturnType<typeof vi.fn> }) =>
  (parent.postMessage.mock.calls[0][0] as { requestId: string }).requestId;

const reply = (requestId: string, rest: Record<string, unknown>) => ({
  source: 'aku-parent',
  type: 'CREATE_CONTACT_RESULT',
  requestId,
  ...rest,
});

describe('creating a contact through the platform', () => {
  it('asks for the prefilled form and resolves with the contact the user saved', async () => {
    const { parent, answer, listeners } = stubWindow(true);
    const pending = requestContactCreation({ firstName: 'Sample', lastName: 'Person' });
    const id = sentRequestId(parent);

    expect(id).toMatch(/^[\w-]{1,64}$/);
    expect(parent.postMessage).toHaveBeenCalledWith(
      {
        source: 'aku-iframe',
        type: 'CREATE_CONTACT',
        requestId: id,
        prefill: { firstName: 'Sample', lastName: 'Person' },
      },
      '*'
    );
    answer(reply(id, { status: 'opened' }));
    answer(reply(id, { status: 'created', contact: { id: 'c-9', name: 'Sample Person', phone: null, email: '' } }));

    await expect(pending).resolves.toEqual({
      status: 'created',
      contact: { id: 'c-9', name: 'Sample Person', phone: null, email: null },
    });
    expect(listeners.size).toBe(0);
  });

  it('waits for the user once the form is open, and hears only its own request from the parent', async () => {
    vi.useFakeTimers();
    const { parent, answer } = stubWindow(true);
    const pending = requestContactCreation({});
    const id = sentRequestId(parent);

    answer(reply(id, { status: 'opened' }));
    vi.advanceTimersByTime(60_000);
    answer(reply('someone-else', { status: 'cancelled' }));
    answer(reply(id, { status: 'cancelled' }), { source: {} });
    answer({ ...reply(id, { status: 'cancelled' }), source: 'aku-iframe' });
    answer(reply(id, { status: 'cancelled' }));

    await expect(pending).resolves.toEqual({ status: 'cancelled' });
  });

  it('passes on why the platform refused, reading an unknown reason as invalid', async () => {
    const first = stubWindow(true);
    const forbidden = requestContactCreation({});
    first.answer(reply(sentRequestId(first.parent), { status: 'rejected', reason: 'forbidden' }));
    await expect(forbidden).resolves.toEqual({ status: 'rejected', reason: 'forbidden' });

    const second = stubWindow(true);
    const unknown = requestContactCreation({});
    second.answer(reply(sentRequestId(second.parent), { status: 'rejected', reason: 'later-reason' }));
    await expect(unknown).resolves.toEqual({ status: 'rejected', reason: 'invalid' });
  });

  it('treats an unreadable contact as an invalid answer', async () => {
    const { parent, answer } = stubWindow(true);
    const pending = requestContactCreation({});
    answer(reply(sentRequestId(parent), { status: 'created', contact: { name: 'no id' } }));
    await expect(pending).resolves.toEqual({ status: 'rejected', reason: 'invalid' });
  });

  it('gives up on a platform that never answers, and stops listening', async () => {
    vi.useFakeTimers();
    const { listeners } = stubWindow(true);
    const pending = requestContactCreation({});
    vi.advanceTimersByTime(1999);
    expect(listeners.size).toBe(1);
    vi.advanceTimersByTime(1);
    await expect(pending).resolves.toEqual({ status: 'unsupported' });
    expect(listeners.size).toBe(0);
  });

  it('says nothing outside the platform', async () => {
    const { parent } = stubWindow(false);
    await expect(requestContactCreation({ firstName: 'Sample' })).resolves.toEqual({ status: 'unsupported' });
    expect(parent.postMessage).not.toHaveBeenCalled();
  });
});
