import type { Contact } from '@/services/contactsService';
import type { BaseDoc, DocData } from '@/services/modelApi';

export const APPOINTMENT_STATUSES = ['pending', 'confirmed', 'cancelled'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const DURATION_OPTIONS = [15, 30, 45, 60, 90] as const;

// Mirrors the `appointment` data model in MODELS.md. Keep both in step.
export interface Appointment extends BaseDoc {
  contactName: string;
  // Fields that can be cleared hold null once cleared: an edit that leaves a
  // field out keeps its stored value.
  contactId?: string | null;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  /** Local time, HH:mm (24 h). */
  time: string;
  durationMinutes: number;
  /** When it starts, as a UTC instant (ISO 8601). Written by the app from date and time; the agenda is queried and sorted by it. */
  startsAt?: string;
  status: AppointmentStatus;
  reason?: string | null;
  notes?: string | null;
  createdById?: string;
  createdByName?: string;
  chatId?: string;
}

// What the app sends: the record without the keys the server owns.
export type AppointmentDraft = DocData<Appointment>;

export type AgendaScope = 'upcoming' | 'past';
export type StatusFilterValue = 'all' | AppointmentStatus;

export type ContactsState =
  | { status: 'loading'; contacts: Contact[] }
  | { status: 'available'; contacts: Contact[] }
  // The app was not granted access to contacts: it keeps working with typed names.
  | { status: 'unavailable'; contacts: Contact[] };

export interface DayGroup {
  date: string;
  appointments: Appointment[];
}
