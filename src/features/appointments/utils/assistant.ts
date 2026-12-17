import type { Locale } from '@/i18n';
import { ASSISTANT_FIELDS, type AppointmentRecord } from '../types';
import { startsAtOf } from './dates';

export type AssistantField = (typeof ASSISTANT_FIELDS)[number];

// When the agent wrote each field it still holds, from `assistantMeta`, which
// only the server writes. A field a person changed or cleared since is no
// longer listed there: it is theirs.
export function assistantMarks(record: AppointmentRecord): Partial<Record<AssistantField, string>> {
  const fields = record.assistantMeta?.fields ?? {};
  const marks: Partial<Record<AssistantField, string>> = {};
  for (const field of ASSISTANT_FIELDS) {
    const at = fields[field]?.at;
    if (typeof at === 'string' && !Number.isNaN(Date.parse(at))) marks[field] = at;
  }
  return marks;
}

// The most recent time the agent wrote any of the fields, or null.
export function lastMark(marks: Partial<Record<AssistantField, string>>): string | null {
  const times = Object.values(marks).sort();
  return times.length > 0 ? times[times.length - 1] : null;
}

// What a booking needs before it enters the agenda. The agent may leave any of
// it out, and `startsAt` is written by the app only, so a record the agent
// created, or whose day or time it changed later, is reviewed by a person first.
export function needsReview(record: AppointmentRecord): boolean {
  const { contactName, date, time, durationMinutes, startsAt } = record;
  if (!contactName?.trim() || !date || !time || !durationMinutes) return true;
  return startsAt !== startsAtOf({ date, time });
}

// "10:42" when it was today, "12 dic, 10:42" otherwise, in the user's timezone.
export function formatMarkTime(at: string, now: Date, locale: Locale): string {
  const when = new Date(at);
  const sameDay = when.toDateString() === now.toDateString();
  return new Intl.DateTimeFormat(
    locale,
    sameDay
      ? { hour: 'numeric', minute: '2-digit' }
      : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }
  ).format(when);
}
