import React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '../../utils/currency';
import Section from '../PatientDetail/Section';
import { Bars, Figures, ReportTable } from './ReportParts';

/** How the clinic did in this period, on one screen. */
function OverviewReport({ data }) {
  const navigate = useNavigate();
  const { appointmentStats: visits, billingStats: money } = data;
  return (
    <Stack spacing={3}>
      <Section title="At a glance">
        <Figures
          items={[
            {
              label: 'Money received',
              value: formatCurrency(data.collectionTotals.collected),
            },
            {
              label: 'Patients still owe',
              value: formatCurrency(money.totalOutstanding),
              note: 'for work in this period',
            },
            {
              label: 'Visits',
              value: visits.total,
              note: visits.patients ? `${visits.patients} patients` : undefined,
            },
            {
              label: 'New patients',
              value: data.newPatients,
              note: `${data.patientCount} in all`,
            },
          ]}
        />
      </Section>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
          gap: 3,
        }}
      >
        <Section title="Visits">
          <Bars
            empty="No visits in this period."
            rows={
              visits.total === 0
                ? []
                : [
                    { label: 'Completed', value: visits.completed },
                    { label: 'Not finished yet', value: visits.open },
                    { label: 'Cancelled', value: visits.cancelled },
                    { label: 'Did not come', value: visits.missed },
                  ]
            }
          />
        </Section>
        <Section title="Most common treatments">
          <Bars
            empty="No treatments in this period."
            rows={data.treatmentStats.map((t) => ({ label: t.name, value: t.count }))}
          />
        </Section>
      </Box>
      <Section title="Who owes the most" hint="Everything they owe, from any date.">
        {data.patientBalances.length === 0 ? (
          <Typography color="text.secondary">Nobody owes anything.</Typography>
        ) : (
          <ReportTable
            rows={data.patientBalances}
            rowKey={(p) => p.id}
            onRow={(p) => navigate(`/patients/${p.id}`)}
            columns={[
              { label: 'Patient', value: (p) => p.name },
              { label: 'Owes', number: true, value: (p) => formatCurrency(p.balance) },
            ]}
          />
        )}
      </Section>
    </Stack>
  );
}

export default OverviewReport;
