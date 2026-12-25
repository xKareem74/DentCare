import React from 'react';
import { render, screen } from '@testing-library/react';
import MedicalAlertBanner, {
  hasMedicalAlerts,
  hasUnstructuredAllergy,
  parseAlertList,
} from '../MedicalAlertBanner';

describe('parseAlertList', () => {
  it('splits on commas and newlines', () => {
    expect(parseAlertList('Penicillin, Latex')).toEqual(['Penicillin', 'Latex']);
    expect(parseAlertList('Penicillin\nLatex')).toEqual(['Penicillin', 'Latex']);
  });

  it('drops empties and whitespace', () => {
    expect(parseAlertList('  Penicillin ,, , Latex  ')).toEqual(['Penicillin', 'Latex']);
  });

  it('treats nothing as an empty list', () => {
    expect(parseAlertList(null)).toEqual([]);
    expect(parseAlertList('')).toEqual([]);
    expect(parseAlertList('   ')).toEqual([]);
  });
});

describe('hasMedicalAlerts', () => {
  it('is true when either field carries something', () => {
    expect(hasMedicalAlerts({ allergies: 'Penicillin' })).toBe(true);
    expect(hasMedicalAlerts({ medical_alerts: 'Pregnancy' })).toBe(true);
  });

  it('is false for an empty or missing patient', () => {
    expect(hasMedicalAlerts({ allergies: '', medical_alerts: '' })).toBe(false);
    expect(hasMedicalAlerts(undefined)).toBe(false);
  });
});

describe('hasUnstructuredAllergy', () => {
  // The gap this exists to make visible: an allergy recorded only in the
  // free-text history, where nothing will surface it before prescribing.
  it('flags an allergy mentioned only in the history', () => {
    expect(
      hasUnstructuredAllergy({ medical_history: 'Allergic to penicillin', allergies: '' })
    ).toBe(true);
  });

  it('stays quiet once the allergy is recorded properly', () => {
    expect(
      hasUnstructuredAllergy({
        medical_history: 'Allergic to penicillin',
        allergies: 'Penicillin',
      })
    ).toBe(false);
  });

  it('stays quiet when the history says nothing about allergies', () => {
    expect(hasUnstructuredAllergy({ medical_history: 'Diabetic', allergies: '' })).toBe(false);
  });
});

describe('<MedicalAlertBanner />', () => {
  it('renders nothing for a patient with no alerts', () => {
    const { container } = render(<MedicalAlertBanner patient={{ first_name: 'A' }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows each allergy as its own chip', () => {
    render(<MedicalAlertBanner patient={{ allergies: 'Penicillin, Latex' }} />);
    expect(screen.getByText('Penicillin')).toBeInTheDocument();
    expect(screen.getByText('Latex')).toBeInTheDocument();
    expect(screen.getByText('ALLERGIES')).toBeInTheDocument();
  });

  it('separates medical alerts from allergies', () => {
    render(
      <MedicalAlertBanner patient={{ allergies: 'Penicillin', medical_alerts: 'Pregnancy' }} />
    );
    expect(screen.getByText('ALLERGIES')).toBeInTheDocument();
    expect(screen.getByText('MEDICAL ALERTS')).toBeInTheDocument();
    expect(screen.getByText('Pregnancy')).toBeInTheDocument();
  });

  it('shows only the alerts heading when there are no allergies', () => {
    render(<MedicalAlertBanner patient={{ medical_alerts: 'Hypertension' }} />);
    expect(screen.queryByText('ALLERGIES')).not.toBeInTheDocument();
    expect(screen.getByText('MEDICAL ALERTS')).toBeInTheDocument();
  });

  it('nudges when an allergy is only in the free-text history', () => {
    render(
      <MedicalAlertBanner patient={{ medical_history: 'Allergic to penicillin', allergies: '' }} />
    );
    expect(screen.getByText(/Allergies field is\s+empty/i)).toBeInTheDocument();
  });

  it('drops the title in dense mode but still names the allergy', () => {
    render(<MedicalAlertBanner patient={{ allergies: 'Penicillin' }} dense />);
    expect(screen.queryByText('Medical alert')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Allergies: Penicillin');
  });
});
