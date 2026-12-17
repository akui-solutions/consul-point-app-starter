import type { Contact } from '@/services/contactsService';
import type { BaseDoc, DocData } from '@/services/modelApi';

export const APPOINTMENT_STATUSES = ['pending', 'confirmed', 'cancelled'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

// Name of the collection in the application's settings. It cannot change once created.
export const APPOINTMENT_MODEL = 'appointment';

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
  /** The conversation where the agent detected a booking request. Written only by the agent. */
  requestChatId?: string;
  /** A request from the public link nobody has handled yet. Written by the public view; cleared (null) on the first save. */
  publicRequest?: boolean | null;
}

// What the app sends: the record without the keys the server owns.
export type AppointmentDraft = DocData<Appointment>;

// The fields the agent may write from a conversation (assistantWrite in MODELS.md).
export const ASSISTANT_FIELDS = ['contactName', 'date', 'time', 'durationMinutes', 'reason'] as const;

// A record as it may come from the platform. The agent creates a record with
// only what it detected, so any of its fields may be missing, and so may the
// status and the start: a person completes them when reviewing it.
export type AppointmentRecord = Omit<Appointment, 'contactName' | 'date' | 'time' | 'durationMinutes' | 'status'> &
  Partial<Pick<Appointment, 'contactName' | 'date' | 'time' | 'durationMinutes' | 'status'>>;

// A record without a status was created by the agent or requested from a
// public link, and nobody has booked or confirmed it yet: it reads as pending.
export const statusOf = (record: Pick<AppointmentRecord, 'status'>): AppointmentStatus => record.status ?? 'pending';

// What a visitor fills in from the public booking view. The view's
// `create.fields` must list exactly these keys: never the status, which a
// visitor cannot set, nor `startsAt`, which puts an appointment in the agenda.
export type BookingRequest = Pick<
  Appointment,
  'contactName' | 'date' | 'time' | 'durationMinutes' | 'reason' | 'publicRequest'
>;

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
