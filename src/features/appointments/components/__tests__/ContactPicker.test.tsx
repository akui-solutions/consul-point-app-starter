// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Contact } from '@/services/contactsService';
import type { CreateContactResult } from '@/services/parentSync';
import { renderWithLocale } from '@/test/render';
import type { ContactsState } from '../../types';
import { ContactPicker } from '../ContactPicker';

const { createContact } = vi.hoisted(() => ({ createContact: vi.fn() }));

vi.mock('@/services/contactsService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/contactsService')>()),
  createContact,
}));

beforeEach(() => createContact.mockReset());
afterEach(cleanup);

const available: ContactsState = {
  status: 'available',
  contacts: [
    { id: 'c-1', name: 'Núria Sample', email: 'nuria@example.com', hasImage: false },
    { id: 'c-2', name: 'Other Person', email: null, hasImage: false },
  ],
};

describe('ContactPicker', () => {
  it('suggests contacts matching what was typed, ignoring accents and case', () => {
    renderWithLocale(
      <ContactPicker
        name="nuria"
        contactId={undefined}
        contacts={available}
        error={null}
        onChange={vi.fn()}
        onContactCreated={vi.fn()}
      />
    );

    const suggestions = screen.getByRole('list', { name: 'Matching contacts' });
    expect(suggestions.textContent).toContain('Núria Sample');
    expect(suggestions.textContent).not.toContain('Other Person');
  });

  it('links the appointment to the contact that was picked', async () => {
    const onChange = vi.fn();
    renderWithLocale(
      <ContactPicker
        name="nuria"
        contactId={undefined}
        contacts={available}
        error={null}
        onChange={onChange}
        onContactCreated={vi.fn()}
      />
    );

    await userEvent.click(screen.getByRole('button', { name: /Núria Sample/ }));

    expect(onChange).toHaveBeenCalledWith({ name: 'Núria Sample', contactId: 'c-1' });
  });

  it('drops the link as soon as the name is edited', async () => {
    const onChange = vi.fn();
    renderWithLocale(
      <ContactPicker
        name="Núria Sample"
        contactId="c-1"
        contacts={available}
        error={null}
        onChange={onChange}
        onContactCreated={vi.fn()}
      />
    );
    expect(screen.getByText('Linked to a contact')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();

    await userEvent.type(screen.getByRole('textbox', { name: 'Contact' }), 'x');

    expect(onChange).toHaveBeenLastCalledWith({ name: 'Núria Samplex', contactId: undefined });
  });

  it('still takes a typed name when the app has no access to contacts', () => {
    renderWithLocale(
      <ContactPicker
        name="Someone"
        contactId={undefined}
        contacts={{ status: 'unavailable', contacts: [] }}
        error={null}
        onChange={vi.fn()}
        onContactCreated={vi.fn()}
      />
    );

    expect(screen.getByText(/no access to contacts/)).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
    // Without the list the app cannot tell the name is not a contact already.
    expect(screen.queryByRole('button', { name: /Create contact/ })).toBeNull();
  });
});

// The picker as the form holds it, so creating a contact can link it.
function Harness({ initialName, onContactCreated }: { initialName: string; onContactCreated: (c: Contact) => void }) {
  const [value, setValue] = useState<{ name: string; contactId: string | undefined }>({
    name: initialName,
    contactId: undefined,
  });
  return (
    <ContactPicker
      name={value.name}
      contactId={value.contactId}
      contacts={available}
      error={null}
      onChange={setValue}
      onContactCreated={onContactCreated}
    />
  );
}

describe('creating a contact from the typed name', () => {
  it('offers it only when the name is not a contact', () => {
    renderWithLocale(
      <ContactPicker
        name="nuria sample"
        contactId={undefined}
        contacts={available}
        error={null}
        onChange={vi.fn()}
        onContactCreated={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /Create contact/ })).toBeNull();

    cleanup();
    renderWithLocale(
      <ContactPicker
        name="N"
        contactId={undefined}
        contacts={available}
        error={null}
        onChange={vi.fn()}
        onContactCreated={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /Create contact/ })).toBeNull();
  });

  it('links the appointment to the contact the user saved in the platform’s form', async () => {
    createContact.mockResolvedValue({
      status: 'created',
      contact: { id: 'c-new', name: 'New Person', phone: null, email: null },
    } satisfies CreateContactResult);
    const onContactCreated = vi.fn();
    renderWithLocale(<Harness initialName=" New Person " onContactCreated={onContactCreated} />);

    await userEvent.click(screen.getByRole('button', { name: 'Create contact "New Person"' }));

    expect(createContact).toHaveBeenCalledWith('New Person');
    expect(onContactCreated).toHaveBeenCalledWith({ id: 'c-new', name: 'New Person', email: null, hasImage: false });
    expect(await screen.findByText('"New Person" was created in Contacts.')).toBeTruthy();
    expect(screen.getByText('Linked to a contact')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Create contact/ })).toBeNull();
  });

  it('waits while the form is open, and says nothing when the user cancels it', async () => {
    let finish: (result: CreateContactResult) => void = () => undefined;
    createContact.mockReturnValue(new Promise<CreateContactResult>((resolve) => (finish = resolve)));
    renderWithLocale(<Harness initialName="New Person" onContactCreated={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: /Create contact/ }));
    const waiting = screen.getByRole('button', { name: /Fill in the Contacts form/ }) as HTMLButtonElement;
    expect(waiting.disabled).toBe(true);

    finish({ status: 'cancelled' });

    expect(await screen.findByRole('button', { name: 'Create contact "New Person"' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it.each([
    [{ status: 'rejected', reason: 'forbidden' }, /permission to create contacts/],
    [{ status: 'rejected', reason: 'busy' }, /already open/],
    [{ status: 'rejected', reason: 'invalid' }, /did not accept this name/],
    [{ status: 'unsupported' }, /can’t be opened from here/],
  ] as [CreateContactResult, RegExp][])('says why it was not created: %o', async (result, message) => {
    createContact.mockResolvedValue(result);
    const onContactCreated = vi.fn();
    renderWithLocale(<Harness initialName="New Person" onContactCreated={onContactCreated} />);

    await userEvent.click(screen.getByRole('button', { name: /Create contact/ }));

    expect((await screen.findByRole('status')).textContent).toMatch(message);
    expect(onContactCreated).not.toHaveBeenCalled();
    expect(screen.queryByText('Linked to a contact')).toBeNull();
  });

  it('clears the outcome once the name is edited', async () => {
    createContact.mockResolvedValue({ status: 'rejected', reason: 'busy' });
    renderWithLocale(<Harness initialName="New Person" onContactCreated={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /Create contact/ }));
    expect((await screen.findByRole('status')).textContent).toMatch(/already open/);

    await userEvent.type(screen.getByRole('textbox', { name: 'Contact' }), 'a');

    expect(screen.getByRole('status').textContent).toBe('');
  });
});
