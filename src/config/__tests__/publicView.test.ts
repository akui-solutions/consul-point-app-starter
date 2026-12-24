import { describe, expect, it } from 'vitest';
import { toPublicView } from '..';

describe('toPublicView', () => {
  it('reads the view the platform hands over', () => {
    expect(toPublicView({ key: 'booking', route: '/public/booking', params: { ref: 'newsletter' } })).toEqual({
      key: 'booking',
      route: '/public/booking',
      params: { ref: 'newsletter' },
    });
  });

  it('keeps only text params and tolerates none', () => {
    expect(
      toPublicView({ key: 'booking', route: '/public/booking', params: { ref: 'x', n: 1, o: {} } })?.params
    ).toEqual({ ref: 'x' });
    expect(toPublicView({ key: 'booking', route: '/public/booking' })?.params).toEqual({});
  });

  it('keeps the tracking address only when it is text', () => {
    const view = { key: 'booking', route: '/public/booking' };
    expect(toPublicView({ ...view, trackingUrlBase: 'https://app.example/v/s' })?.trackingUrlBase).toBe(
      'https://app.example/v/s'
    );
    expect(toPublicView({ ...view, trackingUrlBase: 7 })).not.toHaveProperty('trackingUrlBase');
  });

  it('is null outside a public view or when the value is malformed', () => {
    expect(toPublicView(undefined)).toBeNull();
    expect(toPublicView('booking')).toBeNull();
    expect(toPublicView({ key: 'booking' })).toBeNull();
    expect(toPublicView({ route: '/public/booking' })).toBeNull();
  });
});
