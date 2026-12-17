import { describe, expect, it } from 'vitest';
import { toContact, toPrefill } from '../contactsService';

describe('toContact', () => {
  it('maps a contact with its email', () => {
    expect(
      toContact({
        id: 'c-1',
        firstName: ' Sample ',
        lastName: 'Person',
        identities: [
          { type: 'PHONE', value: '000' },
          { type: 'EMAIL', value: 'sample@example.com' },
        ],
        image: { id: 'i-1', name: 'photo', ext: 'png', source: 'CONTACT' },
      })
    ).toEqual({ id: 'c-1', name: 'Sample Person', email: 'sample@example.com', hasImage: true });
  });

  it('drops records without an id or a name, and tolerates missing fields', () => {
    expect(toContact({ id: 'c-2' })).toBeNull();
    expect(toContact({ firstName: 'Sample' })).toBeNull();
    expect(toContact({ id: 'c-3', firstName: 'Sample', identities: null })).toEqual({
      id: 'c-3',
      name: 'Sample',
      email: null,
      hasImage: false,
    });
    expect(toContact({ id: 'c-4', firstName: 'Sample', image: null })?.hasImage).toBe(false);
    expect(toContact({ id: 42, firstName: { nested: true } })).toBeNull();
  });
});

describe('toPrefill', () => {
  it('puts the first word in the first name and the rest in the last name', () => {
    expect(toPrefill('  Sample   Person Example ')).toEqual({ firstName: 'Sample', lastName: 'Person Example' });
    expect(toPrefill('Sample')).toEqual({ firstName: 'Sample' });
    expect(toPrefill('   ')).toEqual({});
  });
});
