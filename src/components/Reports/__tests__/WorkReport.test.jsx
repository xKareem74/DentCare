import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { setCurrencySymbol } from '../../../utils/currency';
import WorkReport from '../WorkReport';

const show = (data) =>
  render(
    <MemoryRouter>
      <WorkReport data={{ productionByProcedure: [], unbilledTreatments: [], ...data }} />
    </MemoryRouter>
  );

afterEach(() => setCurrencySymbol('$'));

test('the total covers every treatment, and the average is in the clinic currency', () => {
  setCurrencySymbol('£');
  show({
    productionByProcedure: Array.from({ length: 14 }, (_, i) => ({
      name: `Treatment ${i}`,
      count: 1,
      revenue: 100,
    })),
  });
  expect(screen.getByText('£1,400.00')).toBeInTheDocument();
  expect(screen.getByText('Average').nextSibling).toHaveTextContent('£100.00');
});

test('finished work nobody charged for is pointed out', async () => {
  show({
    unbilledTreatments: [
      { id: 1, patient_id: 7, patient_name: 'Mona A', procedure_name: 'Crown', cost: 500 },
    ],
  });
  expect(screen.getByRole('alert')).toHaveTextContent(/never charged for, worth .500/);
  await userEvent.click(screen.getByRole('button', { name: 'Show' }));
  expect(screen.getByText('Mona A')).toBeInTheDocument();
});
