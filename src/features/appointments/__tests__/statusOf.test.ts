import { describe, expect, it } from 'vitest';
import { statusOf } from '../types';

describe('statusOf', () => {
  it('reads a missing status as pending, as a request from a public link arrives', () => {
    expect(statusOf({})).toBe('pending');
  });

  it('keeps the status it has', () => {
    expect(statusOf({ status: 'confirmed' })).toBe('confirmed');
  });
});
