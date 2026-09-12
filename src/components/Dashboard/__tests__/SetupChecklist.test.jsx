/**
 * The setup card exists for exactly one situation — a clinic that has not been
 * set up — and must be invisible in every other. A prompt that keeps appearing
 * after the job is done is worse than no prompt at all, so most of these check
 * that it stays away.
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import SetupChecklist from '../SetupChecklist';

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

// The placeholders that ship in the code, which is what "not set up" means.
const PLACEHOLDER_CLINIC = { name: 'DentCare Clinic', address: '123 Main Street' };
const REAL_CLINIC = { name: 'Nile Dental', address: '12 Corniche Road' };

let mockClinicInfo = PLACEHOLDER_CLINIC;
jest.mock('../../../contexts/ClinicInfoContext', () => ({
  useClinicInfoContext: () => ({ clinicInfo: mockClinicInfo }),
}));

const db = () => window.electronAPI.database;

/** Put the clinic in a given state of completeness. */
function givenClinic({
  clinic = PLACEHOLDER_CLINIC,
  providers = 0,
  procedures = 0,
  patients = 0,
  hidden = false,
} = {}) {
  mockClinicInfo = clinic;
  db().getProviders = jest
    .fn()
    .mockResolvedValue(Array.from({ length: providers }, (_, i) => ({ id: i + 1 })));
  db().getProcedureTemplateCount = jest.fn().mockResolvedValue(procedures);
  db().getPatientCount = jest.fn().mockResolvedValue(patients);
  db().getSetting = jest.fn().mockResolvedValue(hidden ? 'true' : null);
  db().setSetting = jest.fn().mockResolvedValue(undefined);
}

const renderCard = () =>
  render(
    <MemoryRouter>
      <SetupChecklist />
    </MemoryRouter>
  );

beforeEach(() => {
  jest.clearAllMocks();
  givenClinic();
});

describe('a brand new install', () => {
  it('says what still needs doing', async () => {
    renderCard();
    expect(await screen.findByText('Finish setting up DentCare')).toBeInTheDocument();
    expect(screen.getByText('4 left')).toBeInTheDocument();
  });

  it('names every step', async () => {
    renderCard();
    expect(await screen.findByText('Name your clinic')).toBeInTheDocument();
    expect(screen.getByText('Add a dentist')).toBeInTheDocument();
    expect(screen.getByText('Set your prices')).toBeInTheDocument();
    expect(screen.getByText('Add your first patient')).toBeInTheDocument();
  });

  it('sends each step to the section it is about, not to Settings in general', async () => {
    const user = userEvent.setup();
    renderCard();
    await screen.findByText('Add a dentist');

    // Second step's button — the Providers section.
    const buttons = screen.getAllByRole('button', { name: /set up/i });
    await user.click(buttons[1]);
    expect(mockNavigate).toHaveBeenCalledWith('/settings', { state: { section: 2 } });
  });
});

describe('a clinic part-way through', () => {
  it('counts the steps that are done', async () => {
    givenClinic({ clinic: REAL_CLINIC, providers: 1 });
    renderCard();
    expect(await screen.findByText('2 left')).toBeInTheDocument();
  });

  it('points at the next thing rather than the first thing', async () => {
    givenClinic({ clinic: REAL_CLINIC, providers: 1 });
    renderCard();
    expect(await screen.findByText(/next up: set your prices/i)).toBeInTheDocument();
  });

  it('treats a half-edited clinic as still needing attention', async () => {
    // Named, but the address is still the one from the source code — which is
    // what would print on every invoice.
    givenClinic({ clinic: { name: 'Nile Dental', address: '123 Main Street' } });
    renderCard();
    expect(await screen.findByText(/next up: name your clinic/i)).toBeInTheDocument();
  });
});

describe('a clinic that is set up', () => {
  it('shows nothing at all', async () => {
    givenClinic({ clinic: REAL_CLINIC, providers: 2, procedures: 30, patients: 140 });
    const { container } = renderCard();
    await waitFor(() => expect(db().getPatientCount).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe('hiding it', () => {
  it('stays hidden once it has been dismissed', async () => {
    givenClinic({ hidden: true });
    const { container } = renderCard();
    await waitFor(() => expect(db().getSetting).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('remembers the dismissal rather than only hiding for this visit', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(await screen.findByRole('button', { name: /hide/i }));
    expect(db().setSetting).toHaveBeenCalledWith('setup_checklist_dismissed', 'true');
    await waitFor(() =>
      expect(screen.queryByText('Finish setting up DentCare')).not.toBeInTheDocument()
    );
  });
});
