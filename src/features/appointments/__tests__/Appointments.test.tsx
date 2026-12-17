// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@/config';
import { resetMockStores } from '@/services/mockApi';
import { renderWithLocale } from '@/test/render';

// The whole feature against the in-memory stand-in for the platform, the same
// one `dev:mock` uses.
vi.mock('@/config', async (original) => ({
  ...(await original<typeof import('@/config')>()),
  IS_MOCK: true,
}));

// jsdom has no modal dialogs.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false;
  this.dispatchEvent(new Event('close'));
};

afterEach(() => {
  cleanup();
  resetMockStores();
});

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
  publicView: null,
};

const SLOW = { timeout: 4000 };

async function renderAgenda(overrides: Partial<AppConfig> = {}) {
  const { Appointments } = await import('../index');
  renderWithLocale(<Appointments config={{ ...config, ...overrides }} />);
  // Booked for tomorrow in the demo data, so it is upcoming at any time of day.
  const name = await screen.findByText('Valentina Ortega Ruiz', {}, SLOW);
  return within(name.closest('article') as HTMLElement);
}

describe('Appointments', () => {
  it('lists the agenda by day and confirms a pending appointment', async () => {
    const row = await renderAgenda();
    expect(screen.getByText('Tomorrow')).toBeTruthy();
    expect(row.getByText('Pending')).toBeTruthy();

    await userEvent.click(row.getByRole('button', { name: 'Confirm' }));

    expect(await row.findByText('Confirmed', {}, SLOW)).toBeTruthy();
    expect(row.queryByRole('button', { name: 'Confirm' })).toBeNull();
  });

  it('filters by status', async () => {
    await renderAgenda();

    // The platform filters: each status is a query of its own.
    await userEvent.click(screen.getByRole('button', { name: /^Cancelled/ }));

    expect(await screen.findByText('No appointments with that status', {}, SLOW)).toBeTruthy();
    expect(screen.queryByText('Valentina Ortega Ruiz')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(await screen.findByText('Valentina Ortega Ruiz', {}, SLOW)).toBeTruthy();
  });

  it('offers to insert the confirmation only next to a conversation', async () => {
    const row = await renderAgenda();
    await userEvent.click(row.getByRole('button', { name: /More actions/ }));
    expect(screen.queryByRole('menuitem', { name: /Insert confirmation/ })).toBeNull();
    cleanup();

    const inChat = await renderAgenda({ chatId: 'chat-1' });
    await userEvent.click(inChat.getByRole('button', { name: /More actions/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Insert confirmation/ }));

    // Outside the platform there is no composer: the text is shown instead.
    expect(await screen.findByText(/Hi Valentina, we booked your appointment/)).toBeTruthy();
  });

  it('counts each status of the period and lists past days most recent first', async () => {
    await renderAgenda();
    // Upcoming in the demo: four pending, two confirmed, none cancelled.
    expect(await screen.findByRole('button', { name: /^Pending\s*4$/ }, SLOW)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Cancelled\s*0$/ })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Past' }));

    const recent = await screen.findByText('Tomás Herrera Díaz', {}, SLOW);
    const older = screen.getByText('Julián Cárdenas Mora');
    expect(recent.compareDocumentPosition(older) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('Valentina Ortega Ruiz')).toBeNull();
  });

  it('edits an appointment that came with the keys the server adds', async () => {
    const row = await renderAgenda();

    await userEvent.click(row.getByRole('button', { name: /More actions/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit appointment' }));
    const time = screen.getByLabelText('Time');
    await userEvent.clear(time);
    await userEvent.type(time, '12:45');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    // The demo store answers 422 to a record sent back with createdAt or
    // updatedAt, as a strict model does.
    expect(await row.findByText('12:45 PM', {}, SLOW)).toBeTruthy();
  });

  it('shows what the agent detected in this conversation and books it once reviewed', async () => {
    await renderAgenda({ chatId: 'demo-chat' });
    const request = within(await screen.findByRole('region', { name: /detected by the agent/ }, SLOW));
    expect(request.getByText('Daniela Soler Ibáñez')).toBeTruthy();
    // The agent did not catch the time.
    expect(request.getByText('Missing')).toBeTruthy();
    expect(request.getAllByText(/^Detected by the agent ·/).length).toBeGreaterThan(0);

    await userEvent.click(request.getByRole('button', { name: 'Review and book' }));
    expect(screen.getByRole('heading', { name: 'Review the detected appointment' })).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Time'), '10:30');
    await userEvent.click(screen.getByRole('button', { name: 'Book appointment' }));

    await vi.waitFor(() => expect(screen.queryByRole('region', { name: /detected by the agent/ })).toBeNull(), SLOW);
    const booked = within(
      (await screen.findByText('Daniela Soler Ibáñez', {}, SLOW)).closest('article') as HTMLElement
    );
    expect(booked.getByText(/: name, date, duration, reason$/)).toBeTruthy();
  });

  it('shows the request only next to its own conversation', async () => {
    await renderAgenda({ chatId: 'chat-1' });
    expect(screen.queryByRole('region', { name: /detected by the agent/ })).toBeNull();
  });

  it('drops the mark of a value the user changes', async () => {
    const row = await renderAgenda();
    expect(row.getByText(/: reason$/)).toBeTruthy();

    await userEvent.click(row.getByRole('button', { name: /More actions/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit appointment' }));
    await userEvent.clear(screen.getByLabelText(/^Reason/));
    await userEvent.type(screen.getByLabelText(/^Reason/), 'Second opinion');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await row.findByText(/Second opinion/, {}, SLOW)).toBeTruthy();
    expect(row.queryByText(/Detected by the agent/)).toBeNull();
  });

  it("shows an appointment's history, newest first, with each change", async () => {
    const row = await renderAgenda();

    await userEvent.click(row.getByRole('button', { name: 'Confirm' }));
    await row.findByText('Confirmed', {}, SLOW);
    await userEvent.click(row.getByRole('button', { name: /More actions/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'View history' }));

    const history = within(await screen.findByRole('dialog', { name: 'Appointment history' }));
    const entries = await history.findAllByRole('listitem', {}, SLOW);
    const text = entries.filter((item) => item.parentElement?.tagName === 'OL').map((item) => item.textContent);
    // The demo user's name follows the demo data's language, not the screen's.
    expect(text[0]).toMatch(/^(Demo User|Usuario Demo) changed the status.*Status: Pending → Confirmed$/);
    expect(text[1]).toMatch(/^(Demo User|Usuario Demo) edited the appointment.*Time: 10:30 AM → 11:15 AM$/);
    expect(text[2]).toMatch(/^Marta Gil Serrano booked the appointment/);
  });

  it("shows each contact's photo, and the initials of whoever has none", async () => {
    const row = await renderAgenda();
    // Avatars are decorative: the name is written next to them.
    const article = screen.getByText('Valentina Ortega Ruiz').closest('article') as HTMLElement;
    await vi.waitFor(() => expect(article.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/svg/), SLOW);
    expect(row.getByText('Valentina Ortega Ruiz')).toBeTruthy();

    const withoutPhoto = screen.getByText('Camila Núñez Prado').closest('article') as HTMLElement;
    expect(withoutPhoto.querySelector('img')).toBeNull();
    expect(within(withoutPhoto).getByText('CN').getAttribute('aria-hidden')).toBe('true');
  });

  it('creates the detected person as a contact and links the booking to it', async () => {
    await renderAgenda({ chatId: 'demo-chat' });
    const request = within(await screen.findByRole('region', { name: /detected by the agent/ }, SLOW));
    await userEvent.click(request.getByRole('button', { name: 'Review and book' }));

    await userEvent.click(await screen.findByRole('button', { name: 'Create contact "Daniela Soler Ibáñez"' }, SLOW));
    expect(await screen.findByText('"Daniela Soler Ibáñez" was created in Contacts.', {}, SLOW)).toBeTruthy();
    expect(screen.getByText('Linked to a contact')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Time'), '10:30');
    await userEvent.click(screen.getByRole('button', { name: 'Book appointment' }));

    const booked = within(
      (await screen.findByText('Daniela Soler Ibáñez', { selector: 'h3' }, SLOW)).closest('article') as HTMLElement
    );
    await userEvent.click(booked.getByRole('button', { name: /More actions/ }));
    expect(screen.getByRole('menuitem', { name: 'View contact' })).toBeTruthy();
  });

  it('keeps the requests from the public link out of the agenda until someone handles them', async () => {
    await renderAgenda();
    const block = within(await screen.findByRole('region', { name: /Requests from the link/ }, SLOW));
    expect(block.getByRole('heading', { name: /\(2\)/ })).toBeTruthy();
    const agenda = () => screen.getAllByRole('article').map((article) => article.textContent ?? '');
    expect(agenda().some((text) => text.includes('Irene Castaño Vidal'))).toBe(false);

    await userEvent.click(
      within(block.getByRole('group', { name: 'Irene Castaño Vidal' })).getByRole('button', { name: 'Confirm' })
    );

    const booked = within(
      (await screen.findByText('Irene Castaño Vidal', { selector: 'h3' }, SLOW)).closest('article') as HTMLElement
    );
    expect(booked.getByText('Confirmed')).toBeTruthy();
    await vi.waitFor(() => expect(block.getByRole('heading', { name: /\(1\)/ })).toBeTruthy(), SLOW);

    await userEvent.click(
      within(block.getByRole('group', { name: 'Hugo Benítez Roca' })).getByRole('button', { name: 'Reject' })
    );
    await vi.waitFor(() => expect(screen.queryByRole('region', { name: /Requests from the link/ })).toBeNull(), SLOW);
  });

  it('asks before deleting', async () => {
    const row = await renderAgenda();

    await userEvent.click(row.getByRole('button', { name: /More actions/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete appointment' }));
    expect(screen.getByText('Valentina Ortega Ruiz')).toBeTruthy();

    await userEvent.click(row.getByRole('button', { name: 'Delete' }));

    await vi.waitFor(() => expect(screen.queryByText('Valentina Ortega Ruiz')).toBeNull(), SLOW);
  });

  it('asks to be opened from the platform when there is no session', async () => {
    vi.resetModules();
    vi.doMock('@/config', async (original) => ({
      ...(await original<typeof import('@/config')>()),
      IS_MOCK: false,
    }));
    const { Appointments } = await import('../index');
    const { LocaleProvider } = await import('@/i18n');
    const { render } = await import('@testing-library/react');

    render(
      <LocaleProvider locale="en">
        <Appointments config={config} />
      </LocaleProvider>
    );

    expect(screen.getByText('Open this application from the platform')).toBeTruthy();
    vi.doUnmock('@/config');
  });
});
