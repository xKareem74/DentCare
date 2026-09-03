import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import ClaimStatusControl from '../ClaimStatusControl';

const mockUpdateClaimStatus = jest.fn();

jest.mock('../../../services/database', () => ({
  updateClaimStatusAsync: (...a) => mockUpdateClaimStatus(...a),
}));

const bill = (over = {}) => ({
  id: 7,
  description: 'Crown',
  amount: 500,
  insurance_portion: 400,
  patient_portion: 100,
  claim_status: 'none',
  claim_paid_amount: 0,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockUpdateClaimStatus.mockResolvedValue({});
});

describe('<ClaimStatusControl />', () => {
  // A self-funded treatment for an insured patient is not a claim.
  it('renders nothing when the insurer owes nothing', () => {
    const { container } = render(<ClaimStatusControl item={bill({ insurance_portion: 0 })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the outstanding insurer share on the chip', () => {
    render(<ClaimStatusControl item={bill()} />);
    expect(screen.getByText(/No claim/)).toBeInTheDocument();
    expect(screen.getByText(/400\.00/)).toBeInTheDocument();
  });

  it('drops the amount once the claim is settled', () => {
    render(<ClaimStatusControl item={bill({ claim_status: 'paid', claim_paid_amount: 400 })} />);
    expect(screen.getByText('Paid')).toBeInTheDocument();
    expect(screen.queryByText(/400\.00/)).not.toBeInTheDocument();
  });

  it('still shows a balance on a part-paid claim', () => {
    render(
      <ClaimStatusControl item={bill({ claim_status: 'approved', claim_paid_amount: 250 })} />
    );
    expect(screen.getByText(/150\.00/)).toBeInTheDocument();
  });

  it('opens the dialog and saves a status change', async () => {
    const onChanged = jest.fn();
    render(<ClaimStatusControl item={bill()} onChanged={onChanged} />);
    fireEvent.click(screen.getByText(/No claim/));
    await waitFor(() => expect(screen.getByText('Insurance claim')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(mockUpdateClaimStatus).toHaveBeenCalled());
    expect(mockUpdateClaimStatus.mock.calls[0][0]).toBe(7);
    expect(onChanged).toHaveBeenCalled();
  });

  // Part payment is normal; a claim marked paid with the field left alone
  // should record the whole insurer share rather than zero.
  it('defaults a paid claim to the full insurer share', async () => {
    render(<ClaimStatusControl item={bill({ claim_status: 'paid' })} />);
    fireEvent.click(screen.getByText('Paid'));
    await waitFor(() => expect(screen.getByText('Insurance claim')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(mockUpdateClaimStatus).toHaveBeenCalled());
    const [, status, extra] = mockUpdateClaimStatus.mock.calls[0];
    expect(status).toBe('paid');
    expect(extra.claim_paid_amount).toBe(400);
  });

  it('does not open the dialog when disabled', () => {
    render(<ClaimStatusControl item={bill()} disabled />);
    fireEvent.click(screen.getByText(/No claim/));
    expect(screen.queryByText('Insurance claim')).not.toBeInTheDocument();
  });
});
