// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderWithLocale } from '@/test/render';
import { AgendaToolbar } from '../AgendaToolbar';

afterEach(cleanup);

const counts = {
  all: { count: 10000, capped: true },
  pending: { count: 10000, capped: true },
  confirmed: { count: 1234, capped: false },
  cancelled: { count: 0, capped: false },
};

const noop = () => {};

describe('AgendaToolbar', () => {
  it('shows a count that stopped at 10,000 as "more than", never as the number', () => {
    renderWithLocale(
      <AgendaToolbar
        scope="upcoming"
        onScopeChange={noop}
        status="all"
        onStatusChange={noop}
        counts={counts}
        showFilters
      />,
      'es'
    );

    expect(screen.getByRole('button', { name: /^Pendientes\s*más de 10\.000$/ })).toBeTruthy();
    // Spanish groups thousands only from five digits.
    expect(screen.getByRole('button', { name: /^Confirmadas\s*1234$/ })).toBeTruthy();
  });

  it('shows the filters without numbers while they are not known', () => {
    renderWithLocale(
      <AgendaToolbar scope="past" onScopeChange={noop} status="all" onStatusChange={noop} counts={null} showFilters />
    );

    expect(screen.getByRole('button', { name: 'Pending' })).toBeTruthy();
  });
});
