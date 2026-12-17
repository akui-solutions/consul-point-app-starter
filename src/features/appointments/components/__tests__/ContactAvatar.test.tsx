// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { initials, UserAvatar } from '../ContactAvatar';

afterEach(cleanup);

describe('UserAvatar', () => {
  it('takes the initials of the first two words', () => {
    expect(initials('  sample  person example ')).toBe('SP');
    expect(initials('Sample')).toBe('S');
    expect(initials('   ')).toBe('?');
  });

  it('shows the photo, and the initials again if it cannot be decoded', () => {
    const { container } = render(<UserAvatar name="Sample Person" src="blob:photo" />);
    const avatar = container.firstElementChild as HTMLElement;
    const image = avatar.querySelector('img') as HTMLImageElement;
    expect(avatar.getAttribute('aria-hidden')).toBe('true');
    expect(image.getAttribute('alt')).toBe('');

    fireEvent.error(image);

    expect(avatar.querySelector('img')).toBeNull();
    expect(avatar.textContent).toBe('SP');
  });

  it('shows the initials while there is no photo', () => {
    const { container } = render(<UserAvatar name="Sample Person" src={null} />);
    expect(container.textContent).toBe('SP');
    expect(container.querySelector('img')).toBeNull();
  });
});
