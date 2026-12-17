import { useCallback, useEffect, useRef, useState } from 'react';
import { createContact, type Contact } from '@/services/contactsService';

export type ContactCreation =
  | { status: 'idle' }
  // The platform's form is open: the user takes as long as they need.
  | { status: 'pending' }
  | { status: 'created'; name: string }
  | { status: 'cancelled' }
  | { status: 'rejected'; reason: 'invalid' | 'forbidden' | 'busy' }
  // Outside the platform, or a platform that cannot open the form.
  | { status: 'unsupported' };

// Asks the platform to create the typed name as a contact and hands the new
// contact over, so the appointment is linked to it without leaving the form.
export function useContactCreation(onCreated: (contact: Contact) => void) {
  const [state, setState] = useState<ContactCreation>({ status: 'idle' });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const create = useCallback(
    async (name: string) => {
      setState({ status: 'pending' });
      const result = await createContact(name).catch(() => ({ status: 'unsupported' }) as const);
      if (!mounted.current) return;
      if (result.status === 'created') {
        const { id, name: savedName, email } = result.contact;
        onCreated({ id, name: savedName || name.trim(), email, hasImage: false });
        setState({ status: 'created', name: savedName || name.trim() });
        return;
      }
      setState(result);
    },
    [onCreated]
  );

  const reset = useCallback(() => setState({ status: 'idle' }), []);

  return { state, create, reset };
}
