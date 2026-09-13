/**
 * Leaving a tab and coming back must not blank the page.
 *
 * Billing's content animated in through the page's stagger: each block
 * declared `variants={itemVariants}` and no animation of its own, so the
 * parent container told it when to appear. That works exactly once. Switch to
 * Monthly Breakdown and back, and those blocks mount fresh into a container
 * that finished animating long ago — nobody tells them to become visible, so
 * they sit at the `hidden` variant's opacity: 0.
 *
 * The screen was still there, fully rendered, and completely invisible. Which
 * is worse than an error, because nothing reports it.
 *
 * theme.js has carried `itemOnMount` for precisely this case since before this
 * test; the fix is to use it for anything that mounts conditionally.
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import GlobalBilling from '../GlobalBilling';

jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true, user: { id: 1, role: 'admin' } }),
}));

const CHARGES = [
  {
    id: 1,
    patient_id: 7,
    patient_name: 'Sara Ahmed',
    patient_code: 'PT-0007',
    description: 'Crown',
    amount: 320,
    discount: 40,
    insurance_portion: 0,
    paid_amount: 50,
    status: 'partial',
    service_date: '2026-09-04',
    created_at: '2026-09-04T09:00:00Z',
  },
];

beforeEach(() => {
  window.electronAPI.database.getAllBillingItems = jest.fn().mockResolvedValue(CHARGES);
  window.electronAPI.database.getInsuranceClaimSummary = jest
    .fn()
    .mockResolvedValue({ count: 0, outstanding: 0 });
});

const renderBilling = () =>
  render(
    <MemoryRouter>
      <GlobalBilling />
    </MemoryRouter>
  );

/**
 * Framer Motion writes its current values as inline styles, so a block stuck
 * at the `hidden` variant reports opacity 0 even though its markup is present.
 * That invisible-but-rendered state is exactly the bug.
 */
const isVisible = (element) => {
  let node = element;
  while (node && node !== document.body) {
    if (node.style && node.style.opacity !== '' && Number(node.style.opacity) === 0) return false;
    node = node.parentElement;
  }
  return true;
};

/** Billing opens on Today; these tests are about the transactions ledger. */
const openAllTransactions = async (user) => {
  await user.click(await screen.findByRole('tab', { name: /all transactions/i }));
};

describe('switching between Billing tabs', () => {
  it('opens on Today', async () => {
    renderBilling();
    // The desk's landing view: what has come in and gone out so far today.
    const today = await screen.findByRole('tab', { name: /^today$/i });
    await waitFor(() => expect(today).toHaveAttribute('aria-selected', 'true'));
  });

  it('shows the transactions table when asked for it', async () => {
    const user = userEvent.setup();
    renderBilling();
    await openAllTransactions(user);
    // waitFor, not a single assertion: itemOnMount starts at opacity 0 and
    // animates to 1, so checking one instant can catch it mid-fade. What
    // matters is that it *becomes* visible — the bug was that it never did.
    const row = await screen.findByText('Crown', {}, { timeout: 5000 });
    await waitFor(() => expect(isVisible(row)).toBe(true));
  });

  it('still shows it after visiting Monthly Breakdown and coming back', async () => {
    const user = userEvent.setup();
    renderBilling();
    await openAllTransactions(user);
    await screen.findByText('Crown', {}, { timeout: 5000 });

    const monthly = screen.getByRole('tab', { name: /monthly/i });
    await user.click(monthly);
    // The monthly view lists charges too, so presence of the description proves
    // nothing here — the tab's own selected state does.
    await waitFor(() => expect(monthly).toHaveAttribute('aria-selected', 'true'));

    await openAllTransactions(user);

    // Present is not enough: the blank page had every row in the DOM.
    const row = await screen.findByText('Crown', {}, { timeout: 5000 });
    await waitFor(() => expect(isVisible(row)).toBe(true));
  });

  it('brings the filters back visible too', async () => {
    const user = userEvent.setup();
    renderBilling();
    await openAllTransactions(user);
    await screen.findByText('Crown', {}, { timeout: 5000 });

    await user.click(screen.getByRole('tab', { name: /monthly/i }));
    await openAllTransactions(user);

    const search = await screen.findByPlaceholderText(/search/i, {}, { timeout: 5000 });
    await waitFor(() => expect(isVisible(search)).toBe(true));
  });
});

/**
 * The same trap, wherever a screen hides content behind a tab.
 *
 * Billing was the one that got reported, but Reports and Settings had it too —
 * four blocks on the Reports overview and seven on the Settings general page,
 * every one of which would have come back invisible after a visit to another
 * tab. A source check rather than eleven more renders: the rule is simple and
 * stated in theme.js, and this is the cheapest way to keep it.
 */
describe('content behind a tab animates itself in', () => {
  const fs = require('fs');
  const path = require('path');
  const SCREENS = ['GlobalBilling/GlobalBilling.js', 'Reports/Reports.js', 'Settings/Settings.js'];

  SCREENS.forEach((file) => {
    it(`${file} has no inherited animation inside a tab`, () => {
      const source = fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8');

      // Where the conditional tab rendering starts. Anything after it that
      // relies on the parent's stagger will be stuck at opacity 0 the second
      // time it mounts.
      const firstTabBranch = source.search(/\{\s*(?:active)?[Tt]ab === /);
      expect(firstTabBranch).toBeGreaterThan(-1);

      const behindATab = source.slice(firstTabBranch);

      // Every motion.div after that point, with its whole opening tag, so the
      // check can tell the two forms apart.
      const blocks = behindATab.match(/<motion\.div[\s\S]*?>/g) || [];
      const inherited = blocks.filter(
        (tag) =>
          /variants=\{itemVariants\}/.test(tag) &&
          // An explicit initial/animate pair animates itself and is fine. Only
          // the bare form waits to be told, and is never told a second time.
          !/initial=/.test(tag)
      );

      expect(inherited).toEqual([]);
    });
  });
});

/**
 * The Dashboard's Pending Payments card, and its overdue-balance alert, both
 * ask for a particular tab. Before that, they simply opened Billing — which
 * lands on Today, a day sheet that says nothing about a debt from March.
 */
describe('arriving from another screen', () => {
  const renderAt = (state) =>
    render(
      <MemoryRouter initialEntries={[{ pathname: '/billing', state }]}>
        <GlobalBilling />
      </MemoryRouter>
    );

  it('opens on Pending when asked for it', async () => {
    renderAt({ tab: 'pending' });
    expect(await screen.findByText('Still owed')).toBeInTheDocument();
  });

  it('still opens on Today when nobody asked for anything', async () => {
    renderAt(undefined);
    await waitFor(() => expect(screen.queryByText('Still owed')).not.toBeInTheDocument());
    expect(screen.getByRole('tab', { name: /today/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('ignores a tab name it does not recognise rather than showing a blank page', async () => {
    renderAt({ tab: 'nonsense' });
    expect(await screen.findByRole('tab', { name: /today/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });
});
