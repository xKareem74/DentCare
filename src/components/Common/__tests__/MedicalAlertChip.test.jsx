import React from 'react';
import { render, screen } from '@testing-library/react';
import MedicalAlertChip from '../MedicalAlertChip';

describe('MedicalAlertChip', () => {
  it('renders nothing for a patient with no alerts', () => {
    const { container } = render(<MedicalAlertChip patient={{ first_name: 'Clear' }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when there is no patient at all', () => {
    const { container } = render(<MedicalAlertChip patient={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('names a single allergy outright', () => {
    render(<MedicalAlertChip patient={{ allergies: 'Penicillin' }} />);
    expect(screen.getByText('Penicillin')).toBeInTheDocument();
  });

  it('counts them once there are several, to keep the card readable', () => {
    render(<MedicalAlertChip patient={{ allergies: 'Penicillin, Latex' }} />);
    expect(screen.getByText('2 alerts')).toBeInTheDocument();
  });

  it('counts allergies and medical alerts together', () => {
    render(
      <MedicalAlertChip patient={{ allergies: 'Latex', medical_alerts: 'Pregnant, Diabetic' }} />
    );
    expect(screen.getByText('3 alerts')).toBeInTheDocument();
  });

  it('treats a medical alert on its own as worth naming', () => {
    render(<MedicalAlertChip patient={{ medical_alerts: 'Anticoagulants' }} />);
    expect(screen.getByText('Anticoagulants')).toBeInTheDocument();
  });

  it('ignores blank entries left by trailing commas', () => {
    render(<MedicalAlertChip patient={{ allergies: 'Latex, , ' }} />);
    expect(screen.getByText('Latex')).toBeInTheDocument();
  });
});
