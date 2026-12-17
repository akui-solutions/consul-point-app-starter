import { useCallback, useEffect, useState } from 'react';
import { fetchContacts, type Contact } from '@/services/contactsService';
import type { ContactsState } from '../types';

interface UseContactsResult {
  contacts: ContactsState;
  // A contact the user has just created through the platform's form: it joins
  // the list without reading it all again.
  addContact: (contact: Contact) => void;
}

// The list is a convenience for the form. If it cannot be read, for any reason,
// the form falls back to a typed name instead of blocking the booking.
export function useContacts(enabled: boolean): UseContactsResult {
  const [contacts, setContacts] = useState<ContactsState>({ status: 'loading', contacts: [] });

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetchContacts()
      .then((result) => {
        if (!active) return;
        setContacts({ status: result.available ? 'available' : 'unavailable', contacts: result.contacts });
      })
      .catch(() => {
        if (active) setContacts({ status: 'unavailable', contacts: [] });
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  const addContact = useCallback((contact: Contact) => {
    setContacts((current) => ({
      ...current,
      contacts: [...current.contacts.filter((known) => known.id !== contact.id), contact].sort((a, b) =>
        a.name.localeCompare(b.name)
      ),
    }));
  }, []);

  return { contacts, addContact };
}
