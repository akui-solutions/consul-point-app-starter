// @vitest-environment jsdom
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@/config';
import { SESSION_EXPIRED } from '@/services/api';
import { MODEL_ERROR, ModelApiError } from '@/services/modelApi';
import { mockModelApi, resetMockStores } from '@/services/mockApi';
import { PUBLIC_ERROR, publicRuntime, PublicRuntimeError } from '@/services/publicRuntime';
import { renderWithLocale } from '@/test/render';
import { PublicScreen } from '..';

vi.mock('@/config', async (original) => ({
  ...(await original<typeof import('@/config')>()),
  IS_MOCK: true,
}));

afterEach(() => {
  cleanup();
  resetMockStores();
  vi.restoreAllMocks();
});

const publicView = { key: 'booking', route: '/public/booking', params: {} };

const config: AppConfig = {
  language: 'en',
  theme: 'light',
  miniAppId: 'test-app',
  folderId: null,
  applicationId: null,
  chatId: null,
  apiBaseUrl: null,
  token: null,
  syncEnabled: false,
  storageKey: 'miniapp_data_test-app',
  publicView,
};

const SLOW = { timeout: 4000 };

function renderBooking(route = publicView.route) {
  renderWithLocale(<PublicScreen config={config} publicView={{ ...publicView, route }} />);
}

async function fillAndSend(name = 'Sample Person') {
  await userEvent.type(screen.getByLabelText('Full name'), name);
  await userEvent.click(screen.getByRole('button', { name: 'Request appointment' }));
}

describe('BookingView', () => {
  it('sends a request without a status or a start, and confirms the day and time', async () => {
    const create = vi.spyOn(mockModelApi, 'create');
    renderBooking();

    await fillAndSend();

    const title = await screen.findByRole('heading', { name: 'Request sent' }, SLOW);
    expect(document.activeElement).toBe(title);
    const sent = create.mock.calls[0][1] as Record<string, unknown>;
    expect(sent.contactName).toBe('Sample Person');
    expect(sent.durationMinutes).toBe(30);
    expect(sent.publicRequest).toBe(true);
    // Neither: a visitor cannot confirm, nor put the request in the agenda.
    expect(sent).not.toHaveProperty('status');
    expect(sent).not.toHaveProperty('startsAt');

    await userEvent.click(screen.getByRole('button', { name: 'Request another appointment' }));
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('');
  });

  it('asks for the name and a time from now on before sending', async () => {
    const create = vi.spyOn(publicRuntime, 'create');
    renderBooking();

    await userEvent.clear(screen.getByLabelText('Date'));
    await userEvent.type(screen.getByLabelText('Date'), '2020-01-01');
    await userEvent.click(screen.getByRole('button', { name: 'Request appointment' }));

    expect(screen.getByText('Fill in this field.')).toBeTruthy();
    expect(screen.getByText('Choose a day and time from now on.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it('replaces the form when the link is no longer available', async () => {
    vi.spyOn(publicRuntime, 'create').mockRejectedValue(new ModelApiError(404, 'Not found', null, []));
    renderBooking();

    await fillAndSend();

    expect(await screen.findByRole('heading', { name: 'This link is no longer available' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Request appointment' })).toBeNull();
  });

  it('says the session ended when it could not be renewed', async () => {
    vi.spyOn(publicRuntime, 'create').mockRejectedValue(new Error(SESSION_EXPIRED));
    renderBooking();

    await fillAndSend();

    expect(await screen.findByRole('heading', { name: 'The session ended' })).toBeTruthy();
  });

  it('keeps the form with a message when the data is rejected or sending fails', async () => {
    const create = vi.spyOn(publicRuntime, 'create').mockRejectedValueOnce(new ModelApiError(422, 'Invalid', null, []));
    renderBooking();

    await fillAndSend();
    expect((await screen.findByRole('alert')).textContent).toBe('Check the details and try again.');

    create.mockRejectedValueOnce(new ModelApiError(500, 'Server error', null, []));
    await userEvent.click(screen.getByRole('button', { name: 'Request appointment' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The request could not be sent. Try again in a few minutes.'
    );

    create.mockRejectedValueOnce(new ModelApiError(409, 'Schema', MODEL_ERROR.SCHEMA_UNUSABLE, []));
    await userEvent.click(screen.getByRole('button', { name: 'Request appointment' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/configuration problem/);

    create.mockRejectedValueOnce(new PublicRuntimeError(413, 'Too large', PUBLIC_ERROR.TOO_LARGE, [], null, 65536));
    await userEvent.click(screen.getByRole('button', { name: 'Request appointment' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/too long/);
  });

  it('blocks sending until the wait of a limit is over, and keeps what was typed', async () => {
    const create = vi
      .spyOn(publicRuntime, 'create')
      .mockRejectedValueOnce(new PublicRuntimeError(429, 'Too many', PUBLIC_ERROR.SUBMIT_LIMIT, [], 540, null));
    renderBooking();

    await fillAndSend();

    expect((await screen.findByRole('alert')).textContent).toBe(
      'You have tried too many times. Try again in 9 minutes.'
    );
    const submit = screen.getByRole('button', { name: 'Request appointment' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Sample Person');

    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 541_000);
    await waitFor(() => expect(submit.disabled).toBe(false), SLOW);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('PublicScreen', () => {
  it('says so when the view opens a screen the app does not have', () => {
    renderBooking('/public/unknown');

    expect(screen.getByRole('heading', { name: 'This page does not exist' })).toBeTruthy();
  });
});
