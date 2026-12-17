import { useEffect, useState } from 'react';
import type { Contact } from '@/services/contactsService';
import { loadContactImage, peekContactImage } from '@/services/contactImagesService';

// The photo of a contact, or null while it loads and when there is none.
// Nothing is requested for a contact the listing says has no photo, nor for a
// name that is not in Contacts.
export function useContactImage(contact: Contact | undefined): string | null {
  const id = contact?.hasImage ? contact.id : null;
  const cached = id ? peekContactImage(id) : null;
  const [, rerender] = useState(0);

  useEffect(() => {
    if (!id || cached !== undefined) return;
    let active = true;
    void loadContactImage(id).then(() => {
      if (active) rerender((n) => n + 1);
    });
    return () => {
      active = false;
    };
  }, [id, cached]);

  return cached ?? null;
}
