import React, { useState } from 'react';
import { Alert, Button, Collapse, Stack, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '../../utils/currency';
import { niceDate } from '../../utils/niceDate';
import Section from '../PatientDetail/Section';
import { Figures, ReportTable } from './ReportParts';

const SHOWN = 25;

/** What was charged, by the treatment it was for. */
function WorkReport({ data }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const rows = data.productionByProcedure;
  const total = rows.reduce(
    (sum, row) => ({ count: sum.count + row.count, revenue: sum.revenue + row.revenue }),
    { count: 0, revenue: 0 }
  );
  const missed = data.unbilledTreatments;
  const missedTotal = missed.reduce((sum, t) => sum + (parseFloat(t.cost) || 0), 0);

  return (
    <Stack spacing={3}>
      {/* Finished work nobody charged for is money the clinic never asks for. */}
      {missed.length > 0 && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" onClick={() => setOpen(!open)} aria-expanded={open}>
              {open ? 'Hide' : 'Show'}
            </Button>
          }
          sx={{ '& .MuiAlert-message': { flex: 1, minWidth: 0 } }}
        >
          {missed.length === 1
            ? 'One finished treatment was never charged for'
            : `${missed.length} finished treatments were never charged for`}
          , worth {formatCurrency(missedTotal)}.
          <Collapse in={open} unmountOnExit>
            <ReportTable
              rows={missed.slice(0, SHOWN)}
              rowKey={(t) => t.id}
              onRow={(t) => navigate(`/patients/${t.patient_id}`)}
              columns={[
                { label: 'Patient', value: (t) => t.patient_name || 'Unknown patient' },
                { label: 'Treatment', value: (t) => t.procedure_name || 'Treatment' },
                { label: 'Done on', value: (t) => niceDate(t.performed_on) },
                {
                  label: 'Price',
                  number: true,
                  value: (t) => formatCurrency(parseFloat(t.cost) || 0),
                },
              ]}
            />
            {missed.length > SHOWN && (
              <Typography sx={{ fontSize: 14, mt: 1 }}>and {missed.length - SHOWN} more</Typography>
            )}
          </Collapse>
        </Alert>
      )}
      <Section title="Work charged" hint="By the date of the work, paid or not.">
        {rows.length === 0 ? (
          <Typography color="text.secondary">Nothing was charged in this period.</Typography>
        ) : (
          <Stack spacing={3}>
            <Figures
              items={[
                { label: 'Total charged', value: formatCurrency(total.revenue) },
                { label: 'Charges', value: total.count },
                {
                  label: 'Average',
                  value: formatCurrency(total.count ? total.revenue / total.count : 0),
                },
              ]}
            />
            <ReportTable
              rows={rows}
              rowKey={(row) => row.name}
              columns={[
                { label: 'Treatment', value: (row) => row.name },
                { label: 'Times', number: true, value: (row) => row.count },
                { label: 'Charged', number: true, value: (row) => formatCurrency(row.revenue) },
                {
                  label: 'Share',
                  number: true,
                  value: (row) =>
                    total.revenue ? `${Math.round((row.revenue / total.revenue) * 100)}%` : '',
                },
              ]}
            />
          </Stack>
        )}
      </Section>
    </Stack>
  );
}

export default WorkReport;
