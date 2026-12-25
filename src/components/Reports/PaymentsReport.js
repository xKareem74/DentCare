import React from 'react';
import { Stack, Typography } from '@mui/material';
import { formatCurrency } from '../../utils/currency';
import { niceDate } from '../../utils/niceDate';
import Section from '../PatientDetail/Section';
import { Bars, Figures, ReportTable } from './ReportParts';
import { METHOD_LABELS } from './methods';

const money = (key) => (row) => formatCurrency(Number(row[key] || 0));

/** Money that arrived in this period, by the day it arrived. */
function PaymentsReport({ data }) {
  const { collectionTotals: total, billingStats, insurerTotals, paymentBreakdown } = data;
  // Most clinics take no insurance. Two columns of zeros tell them nothing.
  const insured = total.fromInsurance !== 0;
  return (
    <Stack spacing={3}>
      <Section title="Money received" hint="By the day it arrived.">
        <Figures
          items={[
            {
              label: 'Received',
              value: formatCurrency(total.collected),
              note: insured
                ? `${formatCurrency(total.fromPatients)} patients, ${formatCurrency(total.fromInsurance)} insurers`
                : undefined,
            },
            {
              label: 'Patients still owe',
              value: formatCurrency(billingStats.totalOutstanding),
              note: 'for work in this period',
            },
            billingStats.insuranceOutstanding > 0 && {
              label: 'Insurers still owe',
              value: formatCurrency(billingStats.insuranceOutstanding),
              note: 'for work in this period',
            },
          ]}
        />
      </Section>
      {paymentBreakdown.byMethod.length > 0 && (
        <Section title="How people paid">
          <Bars
            rows={paymentBreakdown.byMethod.map((m) => ({
              label: METHOD_LABELS[m.method] || m.method,
              value: Math.max(0, Number(m.total)),
              text: formatCurrency(Number(m.total)),
            }))}
          />
        </Section>
      )}
      {insurerTotals.length > 0 && (
        <Section title="Insurance companies" hint="For work in this period.">
          <ReportTable
            rows={insurerTotals}
            rowKey={(row) => row.insurer_id || 'none'}
            total={
              insurerTotals.length > 1 && {
                insurer_name: 'Total',
                claims: insurerTotals.reduce((sum, r) => sum + r.claims, 0),
                billed: insurerTotals.reduce((sum, r) => sum + Number(r.billed), 0),
                paid: insurerTotals.reduce((sum, r) => sum + Number(r.paid), 0),
                outstanding: insurerTotals.reduce((sum, r) => sum + Number(r.outstanding), 0),
              }
            }
            columns={[
              { label: 'Company', value: (row) => row.insurer_name },
              { label: 'Claims', number: true, value: (row) => row.claims },
              { label: 'Billed', number: true, value: money('billed') },
              { label: 'Paid', number: true, value: money('paid') },
              { label: 'Still owed', number: true, value: money('outstanding') },
            ]}
          />
        </Section>
      )}
      <Section
        title="Day by day"
        hint={
          data.collectionTruncated
            ? `The latest ${data.collectionReport.length} days. The totals above cover them all.`
            : undefined
        }
      >
        {data.collectionReport.length === 0 ? (
          <Typography color="text.secondary">No money came in during this period.</Typography>
        ) : (
          <ReportTable
            rows={data.collectionReport}
            rowKey={(row) => row.date}
            columns={[
              { label: 'Date', value: (row) => niceDate(row.date) || 'No date' },
              { label: 'Payments', number: true, value: (row) => row.count },
              ...(insured
                ? [
                    { label: 'Patients', number: true, value: money('fromPatients') },
                    { label: 'Insurers', number: true, value: money('fromInsurance') },
                  ]
                : []),
              { label: 'Received', number: true, value: money('collected') },
            ]}
          />
        )}
      </Section>
    </Stack>
  );
}

export default PaymentsReport;
