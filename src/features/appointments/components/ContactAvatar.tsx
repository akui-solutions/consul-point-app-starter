import { useState } from 'react';
import type { Contact } from '@/services/contactsService';
import { useContactImage } from '../hooks/useContactImage';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

interface UserAvatarProps {
  name: string;
  // Photo; initials are shown without it, while it loads and if it cannot be decoded.
  src?: string | null;
  className?: string;
}

// Decorative: the name is always written next to it.
export function UserAvatar({ name, src, className = '' }: UserAvatarProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const image = src && failed !== src ? src : null;
  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-8 w-8 shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-primary-surface text-xs font-semibold text-primary ring-1 ring-primary-muted ${className}`}
    >
      {image ? (
        <img src={image} alt="" className="h-full w-full object-cover" onError={() => setFailed(image)} />
      ) : (
        initials(name)
      )}
    </span>
  );
}

interface ContactAvatarProps {
  // The contact the record is linked to, when it is still in Contacts.
  contact: Contact | undefined;
  // The name stored on the record: it stays even if the contact is gone.
  name: string;
  className?: string;
}

// The contact's photo from Contacts, or the initials of the stored name.
export function ContactAvatar({ contact, name, className }: ContactAvatarProps) {
  const src = useContactImage(contact);
  return <UserAvatar name={name} src={src} className={className} />;
}
