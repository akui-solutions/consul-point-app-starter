import { LinkSimpleIcon, UserPlusIcon } from '@phosphor-icons/react';
import { useCallback, useId, useMemo } from 'react';
import type { Contact } from '@/services/contactsService';
import { useContactCreation, type ContactCreation } from '../hooks/useContactCreation';
import { useTranslation } from '../i18n';
import type { ContactsState } from '../types';
import { ContactAvatar } from './ContactAvatar';

interface ContactPickerProps {
  name: string;
  contactId: string | undefined;
  contacts: ContactsState;
  error: string | null;
  onChange: (value: { name: string; contactId: string | undefined }) => void;
  // A contact the user has just created through the platform's form.
  onContactCreated: (contact: Contact) => void;
}

const MAX_SUGGESTIONS = 5;
const MIN_NAME_TO_CREATE = 2;

const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// A name is always enough to book. Picking a suggestion also links the
// appointment to that contact, which is what enables "view contact" later.
// When the name is not a contact yet, the platform's own form can create it.
export function ContactPicker({ name, contactId, contacts, error, onChange, onContactCreated }: ContactPickerProps) {
  const t = useTranslation();
  const inputId = useId();
  const hintId = useId();

  const linkCreated = useCallback(
    (contact: Contact) => {
      onContactCreated(contact);
      onChange({ name: contact.name, contactId: contact.id });
    },
    [onContactCreated, onChange]
  );
  const creation = useContactCreation(linkCreated);
  const pending = creation.state.status === 'pending';

  const suggestions = useMemo<Contact[]>(() => {
    const query = normalize(name.trim());
    if (!query || contactId) return [];
    return contacts.contacts.filter((contact) => normalize(contact.name).includes(query)).slice(0, MAX_SUGGESTIONS);
  }, [name, contactId, contacts.contacts]);

  // Only with the list at hand can the app tell that the name is not a contact.
  const typed = name.trim();
  const canCreate =
    contacts.status === 'available' &&
    !contactId &&
    typed.length >= MIN_NAME_TO_CREATE &&
    !contacts.contacts.some((contact) => normalize(contact.name) === normalize(typed));
  const creationMessage = creationText(creation.state, t.form.createContact);

  const hint = contacts.status === 'unavailable' ? t.form.contactsUnavailable : contactId ? null : t.form.contactHint;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-ink">
        {t.form.contact}
      </label>
      <input
        id={inputId}
        type="text"
        value={name}
        autoComplete="off"
        placeholder={t.form.contactPlaceholder}
        aria-invalid={Boolean(error)}
        aria-describedby={hintId}
        onChange={(event) => {
          if (!pending) creation.reset();
          onChange({ name: event.target.value, contactId: undefined });
        }}
        className={`min-h-11 rounded-lg border bg-bg px-3 text-[0.9375rem] text-ink placeholder:text-ink-faint ${
          error ? 'border-error' : 'border-line-strong'
        }`}
      />
      <div id={hintId} className="text-xs">
        {error ? <p className="font-semibold text-error">{error}</p> : null}
        {contactId ? (
          <p className="inline-flex items-center gap-1 font-semibold text-primary">
            <LinkSimpleIcon size={14} aria-hidden />
            {t.form.contactLinked}
          </p>
        ) : null}
        {!error && hint ? <p className="text-ink-soft">{hint}</p> : null}
        {/* Always in the page, so the outcome of the platform's form is read out. */}
        <p role="status" className={creationMessage?.tone === 'error' ? 'font-semibold text-error' : 'text-ink-soft'}>
          {creationMessage?.text}
        </p>
      </div>
      {suggestions.length > 0 ? (
        <ul
          aria-label={t.form.contactSuggestions}
          className="flex flex-col overflow-hidden rounded-lg border border-line"
        >
          {suggestions.map((contact) => (
            <li key={contact.id} className="border-b border-line last:border-b-0">
              <button
                type="button"
                onClick={() => onChange({ name: contact.name, contactId: contact.id })}
                className="flex min-h-11 w-full cursor-pointer items-center gap-3 bg-bg px-3 py-1.5 text-left transition-colors duration-150 hover:bg-primary-surface"
              >
                <ContactAvatar contact={contact} name={contact.name} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium text-ink">{contact.name}</span>
                  {contact.email ? <span className="truncate text-xs text-ink-soft">{contact.email}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {canCreate || pending ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => void creation.create(typed)}
          className="inline-flex min-h-10 max-w-full cursor-pointer items-center gap-2 self-start rounded-lg border border-line-strong px-3 text-sm font-medium text-ink transition-colors duration-150 hover:bg-paper disabled:cursor-wait disabled:opacity-60"
        >
          <UserPlusIcon size={18} aria-hidden className="shrink-0 text-primary" />
          <span className="truncate">
            {pending ? t.form.createContact.pending : t.form.createContact.action(typed)}
          </span>
        </button>
      ) : null}
    </div>
  );
}

type CreateContactTexts = ReturnType<typeof useTranslation>['form']['createContact'];

// What the user is told once the platform's form closes. Cancelling says nothing.
function creationText(
  state: ContactCreation,
  texts: CreateContactTexts
): { tone: 'info' | 'error'; text: string } | null {
  switch (state.status) {
    case 'created':
      return { tone: 'info', text: texts.created(state.name) };
    case 'rejected':
      return { tone: 'error', text: texts[state.reason] };
    case 'unsupported':
      return { tone: 'error', text: texts.unsupported };
    default:
      return null;
  }
}
