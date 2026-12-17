import { describe, expect, it } from 'vitest';
import type { AppointmentRecord } from '../../types';
import { assistantMarks, formatMarkTime, lastMark, needsReview } from '../assistant';
import { startsAtOf } from '../dates';

const mark = (at: string) => ({ chatId: 'chat-1', promptTemplateId: 'agent-1', at });

const complete: AppointmentRecord = {
  contactName: 'Lucía Paredes Soto',
  date: '2030-05-15',
  time: '10:00',
  startsAt: startsAtOf({ date: '2030-05-15', time: '10:00' }),
  durationMinutes: 30,
  status: 'pending',
};

describe('assistantMarks', () => {
  it('keeps only the fields the agent may write, with a valid time', () => {
    const record: AppointmentRecord = {
      ...complete,
      assistantMeta: {
        fields: {
          date: mark('2030-05-14T09:00:00.000Z'),
          reason: mark('2030-05-14T09:05:00.000Z'),
          notes: mark('2030-05-14T09:00:00.000Z'),
          time: mark('not a date'),
        },
      },
    };

    const marks = assistantMarks(record);

    expect(marks).toEqual({ date: '2030-05-14T09:00:00.000Z', reason: '2030-05-14T09:05:00.000Z' });
    expect(lastMark(marks)).toBe('2030-05-14T09:05:00.000Z');
  });

  it('finds nothing on a record the agent never touched', () => {
    expect(assistantMarks(complete)).toEqual({});
    expect(lastMark({})).toBeNull();
  });
});

describe('needsReview', () => {
  it('passes a record the app saved with everything it needs', () => {
    expect(needsReview(complete)).toBe(false);
  });

  it('holds back a record with a missing field or no start', () => {
    expect(needsReview({ ...complete, time: undefined })).toBe(true);
    expect(needsReview({ ...complete, contactName: '  ' })).toBe(true);
    expect(needsReview({ ...complete, startsAt: undefined })).toBe(true);
  });

  it('holds back a record whose day or time the agent changed after it was saved', () => {
    expect(needsReview({ ...complete, time: '12:00' })).toBe(true);
  });
});

describe('formatMarkTime', () => {
  const now = new Date(2030, 4, 15, 18, 0);

  it('shows only the time for today and adds the day otherwise', () => {
    expect(formatMarkTime(new Date(2030, 4, 15, 10, 42).toISOString(), now, 'es')).toBe('10:42');
    expect(formatMarkTime(new Date(2030, 4, 12, 10, 42).toISOString(), now, 'es')).toMatch(/^12 may,? 10:42$/);
  });
});
