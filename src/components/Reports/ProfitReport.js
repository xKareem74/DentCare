import React from 'react';
import { Alert, Box, Stack, Typography } from '@mui/material';
import { format, parseISO } from 'date-fns';
import { formatCurrency } from '../../utils/currency';
import { round2 } from '../../../public/billing-math';
import Section from '../PatientDetail/Section';
import { Figures, ReportTable } from './ReportParts';
import TrendChart from './TrendChart';

const sum = (rows, key) => round2(rows.reduce((total, row) => total + (row[key] || 0), 0));

/** What came in, what went out, and what was left. */
function ProfitReport({ data }) {
  const months = data.monthlyFinancials;
  // Added up from the months, so these cannot disagree with the table.
  const total = {
    month: null,
    collected: sum(months, 'collected'),
    expenses: sum(months, 'expenses'),
    labCosts: sum(months, 'labCosts'),
    net: sum(months, 'net'),
  };
  const twice = data.labExpenseOverlap;

  return (
    <Stack spacing={3}>
      {/* Counting a lab bill twice turns a profit into a loss, so it is said. */}
      {twice.count > 0 && total.labCosts > 0 && (
        <Alert severity="warning">
          Lab costs may be counted twice. {formatCurrency(twice.total)} is in Expenses under a lab
          category, and lab requests have costs of their own. Record each bill in one place only.
        </Alert>
      )}
      <Section title="Profit" hint="Money in, less expenses and lab costs.">
        {months.length === 0 ? (
          <Typography color="text.secondary">
            No money came in or went out during this period.
          </Typography>
        ) : (
          <Stack spacing={3}>
            <Figures
              items={[
                { label: 'Money in', value: formatCurrency(total.collected) },
                { label: 'Money out', value: formatCurrency(total.expenses + total.labCosts) },
                {
                  label: 'Left over',
                  value: formatCurrency(total.net),
                  bad: total.net < 0,
                  note:
                    total.collected > 0
                      ? `${Math.round((total.net / total.collected) * 100)}% of what came in`
                      : undefined,
                },
              ]}
            />
            {/* One month is a single dot, which is not a trend. */}
            {months.length > 1 && (
              <Box>
                <TrendChart rows={months} />
              </Box>
            )}
            <ReportTable
              rows={[...months].reverse()}
              rowKey={(row) => row.month}
              total={months.length > 1 && total}
              columns={[
                {
                  label: 'Month',
                  value: (row) =>
                    row.month ? format(parseISO(`${row.month}-01`), 'MMMM yyyy') : 'Total',
                },
                { label: 'Money in', number: true, value: (row) => formatCurrency(row.collected) },
                { label: 'Expenses', number: true, value: (row) => formatCurrency(row.expenses) },
                { label: 'Lab costs', number: true, value: (row) => formatCurrency(row.labCosts) },
                {
                  label: 'Left over',
                  number: true,
                  value: (row) => formatCurrency(row.net),
                  bad: (row) => row.net < 0,
                },
              ]}
            />
          </Stack>
        )}
      </Section>
    </Stack>
  );
}

export default ProfitReport;
