import React, { useEffect, useState, useCallback } from 'react';
import { formatCurrency } from '../../utils/currency';
import { downloadCsv } from '../../utils/csv';
import {
  resolveRange,
  isInRange as isInDateRange,
  procedureDate,
  chargeDate,
  recentMonths,
} from '../../utils/dateRange';
import { escapeHtml, printHtml } from '../../utils/printHtml';
import { documentName } from '../../utils/documentName';
import {
  round2,
  totalBilled as sumBilled,
  totalCollected as sumCollected,
  totalOutstanding as sumOutstanding,
  totalInsurerCollected as sumInsurerCollected,
  totalInsurerOutstanding as sumInsurerOutstanding,
  outstanding as outstandingFor,
  collected as collectedFor,
} from '../../../public/billing-math';
import { Button, Divider, MenuItem, Stack, Tab, Tabs, TextField } from '@mui/material';
import { format, subDays } from 'date-fns';
import { motion } from 'framer-motion';
import { animations } from '../../theme';
import {
  getPatientCountAsync,
  getAppointmentsAsync,
  getAllBillingItemsAsync,
  getPatientsAsync,
  getAllTreatmentPlansAsync,
  getRevenueByDateAsync,
  getInsurerTotalsAsync,
  getPaymentBreakdownAsync,
  getProductionByProcedureAsync,
  getUnbilledTreatmentsAsync,
  getMonthlyFinancialsAsync,
  getLabExpenseOverlapAsync,
} from '../../services/database';
import OverviewReport from './OverviewReport';
import PaymentsReport from './PaymentsReport';
import ProfitReport from './ProfitReport';
import WorkReport from './WorkReport';
import { METHOD_LABELS } from './methods';
import { useDataSync } from '../../hooks/useDataSync';
import DateField from '../Common/DateField';
import { useAuth } from '../../contexts/AuthContext';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import DentistPay from './DentistPay';
import PageBar from '../Layout/PageBar';

/**
 * The tabs, by name.
 *
 * These were bare numbers compared in seven places, so inserting a tab meant
 * finding every `activeTab === 3` and deciding which of them had shifted.
 */
const TAB = {
  OVERVIEW: 0,
  WORK: 1,
  PAYMENTS: 2,
  PROFIT: 3,
  PAY: 4,
};

const datePresets = [
  { label: 'Last 7 days', value: '7d' },
  { label: 'Last 30 days', value: '30d' },
  { label: 'This month', value: 'month' },
  { label: 'Last 3 months', value: '3m' },
  { label: 'All time', value: 'all' },
];

// Use enhanced animations from theme
const containerVariants = animations.container;
function Reports() {
  const [activeTab, setActiveTab] = useState(TAB.OVERVIEW);
  const onPay = activeTab === TAB.PAY;
  // What each dentist earns is between them and whoever runs the clinic.
  const { clinicInfo } = useClinicInfoContext();
  const canSeePay = useAuth().hasPermission('manage_expenses');

  const [datePreset, setDatePreset] = useState('30d');
  // Computed once: the list is only the last year of months and does not change
  // while the page is open.
  const monthOptions = React.useMemo(() => recentMonths(12), []);
  const [customDateRange, setCustomDateRange] = useState({
    start: format(subDays(new Date(), 30), 'yyyy-MM-dd'),
    end: format(new Date(), 'yyyy-MM-dd'),
  });
  const [data, setData] = useState({
    patientCount: 0,
    newPatients: 0,
    appointmentStats: { total: 0, patients: 0, completed: 0, cancelled: 0, missed: 0, open: 0 },
    billingStats: {
      totalOutstanding: 0,
      paidThisMonth: 0,
      totalRevenue: 0,
      totalBilled: 0,
      patientCollected: 0,
      insuranceCollected: 0,
      insuranceOutstanding: 0,
    },
    treatmentStats: [],
    patientBalances: [],
    productionByProcedure: [],
    unbilledTreatments: [],
    monthlyFinancials: [],
    labExpenseOverlap: { count: 0, total: 0 },
    collectionReport: [],
    insurerTotals: [],
    paymentBreakdown: { byMethod: [], byPayer: { patient: 0, insurer: 0 }, total: 0 },
    collectionTotals: { collected: 0, fromPatients: 0, fromInsurance: 0, count: 0 },
    collectionTruncated: false,
  });

  const exportProfitability = (periodLabel) => {
    downloadCsv(
      `profit_${periodLabel}.csv`,
      [
        'Month',
        'From patients',
        'From insurers',
        'Collected',
        'Expenses',
        'Lab costs',
        'Left over',
      ],
      data.monthlyFinancials.map((m) => [
        m.month,
        m.fromPatients.toFixed(2),
        m.fromInsurance.toFixed(2),
        m.collected.toFixed(2),
        m.expenses.toFixed(2),
        m.labCosts.toFixed(2),
        m.net.toFixed(2),
      ])
    );
  };

  // Period filtering lives in src/utils/dateRange.js, where it can be tested —
  // it was inline here, and the bug that let every un-dated record into every
  // report sat in it unnoticed.
  const getDateRange = useCallback(
    () => resolveRange(datePreset, customDateRange),
    [datePreset, customDateRange]
  );

  const isInRange = useCallback(
    (dateStr) => (datePreset === 'all' ? true : isInDateRange(dateStr, getDateRange())),
    [datePreset, getDateRange]
  );

  const loadData = useCallback(async () => {
    // Together. On the desktop these three are in-process and the difference is
    // invisible; over the LAN each one is its own HTTP request, so asking for
    // them in turn makes a tablet wait three round trips instead of one.
    const [patients, allBillingItems, allAppointments] = await Promise.all([
      getPatientsAsync(),
      getAllBillingItemsAsync(),
      getAppointmentsAsync(),
    ]);

    // Filter data by date range
    const billingItems = allBillingItems.filter((item) => isInRange(chargeDate(item)));
    const appointments = allAppointments.filter((apt) => isInRange(apt.appointment_date));

    // Calculate patient balances
    // Seeded from patients.balance and then added full amounts on top, which
    // double-counted the seeded rows and ignored payments and discounts. The
    // balance now comes straight from the shared definition.
    const balanceMap = {};
    patients.forEach((p) => {
      balanceMap[p.id] = {
        id: p.id,
        name: `${p.first_name} ${p.last_name}`,
        initials: `${p.first_name?.[0] || ''}${p.last_name?.[0] || ''}`,
        balance: 0,
      };
    });

    allBillingItems.forEach((item) => {
      if (balanceMap[item.patient_id]) {
        balanceMap[item.patient_id].balance += outstandingFor(item);
      }
    });

    const patientBalances = Object.values(balanceMap)
      .filter((p) => p.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 5);

    // Calculate appointment stats from filtered data
    const withStatus = (status) => appointments.filter((apt) => apt.status === status).length;
    const appointmentStats = {
      total: appointments.length,
      patients: new Set(appointments.map((apt) => apt.patient_id)).size,
      completed: withStatus('completed'),
      cancelled: withStatus('cancelled'),
      // Counted as still to come, until now.
      missed: withStatus('no-show'),
    };
    appointmentStats.open =
      appointmentStats.total -
      appointmentStats.completed -
      appointmentStats.cancelled -
      appointmentStats.missed;

    // The shared definitions, the same ones the Monthly Summary and the patient
    // billing tab use. Counting only fully-paid rows at their full amount made
    // a 90%-paid invoice contribute nothing to revenue while showing its whole
    // value as outstanding, and ignored discounts on both sides.
    const totalBilled = sumBilled(billingItems);
    // Collected from patients and collected from insurers, kept apart. Adding
    // only the patient side and calling it "total collected" understated every
    // insured clinic's takings by exactly the insurers' contribution.
    const patientCollected = sumCollected(billingItems);
    const insuranceCollected = sumInsurerCollected(billingItems);
    const totalRevenue = round2(patientCollected + insuranceCollected);
    const totalOutstanding = sumOutstanding(billingItems);
    const insuranceOutstanding = sumInsurerOutstanding(billingItems);

    // One query for the lot. This used to ask for one patient's treatment plans
    // at a time, in sequence, on every load and again on every data change —
    // so a clinic with several hundred patients paid for several hundred round
    // trips to draw one chart.
    const allTreatments = (await getAllTreatmentPlansAsync()).filter((t) =>
      isInRange(procedureDate(t))
    );

    const procedureCounts = {};
    allTreatments.forEach((t) => {
      const name = t.procedure_name || 'Unknown';
      procedureCounts[name] = (procedureCounts[name] || 0) + 1;
    });

    const treatmentStats = Object.entries(procedureCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // Production by procedure: what was actually charged, grouped by the
    // treatment behind each charge.
    //
    // This used to total `treatment_plans.cost` — the estimate written when the
    // step was planned — while every other screen totalled the billing table.
    // The two were never reconciled, so a discount, a correction or a cancelled
    // charge moved one figure and not the other, and "we produced 40,000 and
    // billed 36,500" had no explanation available anywhere in the app.
    //
    // Aggregated in SQL, so this no longer costs a pass over every treatment
    // row in the clinic either.
    const reportRange = getDateRange();
    const rangeArgs = reportRange
      ? {
          start: format(reportRange.start, 'yyyy-MM-dd'),
          end: format(reportRange.end, 'yyyy-MM-dd'),
        }
      : {};

    // Five independent queries over the same period, asked for together. Taken
    // in turn they were five HTTP round trips to anyone using the app from a
    // tablet, on the slowest screen in the app.
    const [
      productionRows,
      // Work that was completed and never charged for. Previously this simply
      // made the two production figures disagree by an amount nobody could see.
      unbilledTreatments,
      // Money in against money out, month by month. The app recorded both and
      // never once put them beside each other.
      monthlyFinancials,
      labExpenseOverlap,
      // Money by the day it actually arrived, read from the payments table.
      // This used to bucket fully-paid invoices by the day the charge was
      // raised, so a March invoice settled in September was reported as March
      // income — and part payments never appeared at all.
      revenueByDate,
    ] = await Promise.all([
      getProductionByProcedureAsync(rangeArgs),
      getUnbilledTreatmentsAsync(rangeArgs),
      getMonthlyFinancialsAsync(rangeArgs),
      getLabExpenseOverlapAsync(rangeArgs),
      getRevenueByDateAsync(rangeArgs),
    ]);

    // All of them: the totals are added up from this list, and cutting it to ten
    // left the rest of the clinic's work out of its own total.
    const productionByProcedure = productionRows;
    const collectionDays = revenueByDate.map((row) => ({
      date: row.date,
      collected: row.total,
      fromPatients: row.patient,
      fromInsurance: row.insurer,
      count: row.count,
    }));

    // Totals come from every day in the period, not just the ones the table has
    // room for, so the footer cannot disagree with the card above it.
    const collectionTotals = collectionDays.reduce(
      (acc, day) => ({
        collected: acc.collected + day.collected,
        fromPatients: acc.fromPatients + day.fromPatients,
        fromInsurance: acc.fromInsurance + day.fromInsurance,
        count: acc.count + day.count,
      }),
      { collected: 0, fromPatients: 0, fromInsurance: 0, count: 0 }
    );
    const collectionReport = collectionDays.slice(0, 180);

    // What each insurer has been billed, has paid and still owes in this period.
    // Reports had nothing about insurance at all, so "how much did the insurers
    // pay us in September" had no answer anywhere in the app.
    const insurerTotals = await getInsurerTotalsAsync(rangeArgs);

    // How the money came in: cash, card, transfer, and how much of it was the
    // insurers rather than the patients. The method was recorded on every
    // payment and totalled nowhere, so a day-end cash count had nothing to
    // check itself against.
    const paymentBreakdown = await getPaymentBreakdownAsync(rangeArgs);

    setData({
      insurerTotals,
      paymentBreakdown,
      patientCount: await getPatientCountAsync(),
      newPatients: patients.filter((p) => p.registered_at && isInRange(p.registered_at)).length,
      appointmentStats,
      billingStats: {
        totalOutstanding,
        paidThisMonth: totalRevenue,
        totalRevenue,
        totalBilled,
        patientCollected,
        insuranceCollected,
        insuranceOutstanding,
      },
      treatmentStats,
      patientBalances,
      productionByProcedure,
      unbilledTreatments,
      monthlyFinancials,
      labExpenseOverlap,
      collectionReport,
      collectionTotals,
      collectionTruncated: collectionDays.length > collectionReport.length,
    });
  }, [isInRange, getDateRange]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useDataSync(loadData);

  /**
   * Export what is on screen, for the period on screen.
   *
   * This used to re-fetch every billing row and write the lot, ignoring the
   * date picker entirely — and it wrote billing whichever tab you were on, so
   * exporting from Production or Collections handed you all-time invoices.
   */
  const exportToCSV = async () => {
    const range = getDateRange();
    const periodLabel = range
      ? `${format(range.start, 'yyyy-MM-dd')}_to_${format(range.end, 'yyyy-MM-dd')}`
      : 'all-time';

    if (activeTab === TAB.WORK) {
      downloadCsv(
        `production_${periodLabel}.csv`,
        ['Procedure', 'Count', 'Revenue'],
        data.productionByProcedure.map((p) => [p.name, p.count, p.revenue.toFixed(2)])
      );
      return;
    }

    if (activeTab === TAB.PAYMENTS) {
      // The day-by-day takings, then how those takings split - by payer and by
      // method. Exporting the days alone left the reconciliation the accountant
      // actually wants stuck on screen.
      downloadCsv(
        `collections_${periodLabel}.csv`,
        ['Date received', 'Payments', 'From patients', 'From insurance', 'Collected'],
        [
          ...data.collectionReport.map((r) => [
            r.date,
            r.count,
            Number(r.fromPatients || 0).toFixed(2),
            Number(r.fromInsurance || 0).toFixed(2),
            Number(r.collected).toFixed(2),
          ]),
          [],
          ['Received from', '', 'Amount'],
          ['Patients', '', data.paymentBreakdown.byPayer.patient.toFixed(2)],
          ['Insurers', '', data.paymentBreakdown.byPayer.insurer.toFixed(2)],
          [],
          ['Method', 'Payments', 'Amount'],
          ...data.paymentBreakdown.byMethod.map((m) => [
            METHOD_LABELS[m.method] || m.method,
            m.count,
            Number(m.total).toFixed(2),
          ]),
        ]
      );
      return;
    }

    if (activeTab === TAB.PROFIT) {
      exportProfitability(periodLabel);
      return;
    }

    // Overview: the invoices behind the figures, filtered to the same period.
    const billingItems = (await getAllBillingItemsAsync()).filter((item) =>
      isInRange(chargeDate(item))
    );
    downloadCsv(
      `billing_report_${periodLabel}.csv`,
      [
        'Date',
        'Patient',
        'Description',
        'Amount',
        'Discount',
        'Collected',
        'Outstanding',
        'Status',
      ],
      billingItems.map((item) => [
        chargeDate(item) || '',
        item.patient_name || '',
        item.description || '',
        Number(item.amount || 0).toFixed(2),
        Number(item.discount || 0).toFixed(2),
        collectedFor(item).toFixed(2),
        outstandingFor(item).toFixed(2),
        item.status || '',
      ])
    );
  };

  const exportToPDF = () => {
    // A printed report has to name its own period, or it is a page of numbers
    // with no way to tell what they cover.
    const dateRangeLabel =
      monthOptions.find((m) => m.value === datePreset)?.label ||
      datePresets.find((p) => p.value === datePreset)?.label ||
      `${customDateRange.start} to ${customDateRange.end}`;

    const __html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>${documentName('DentCare Report')}</title>
          <style>
            @page { size: letter; margin: 0.75in; }
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #333; max-width: 800px; margin: 0 auto; padding: 20px; }
            .header { border-bottom: 3px solid #4338CA; padding-bottom: 20px; margin-bottom: 30px; }
            .header h1 { color: #4338CA; margin: 0 0 5px 0; font-size: 28px; }
            .header p { margin: 0; color: #666; }
            .date-range { background: #EEECFB; padding: 10px 15px; border-radius: 8px; margin-bottom: 25px; font-size: 14px; }
            .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 15px; margin-bottom: 30px; }
            .stat-card { background: #F6F6F8; padding: 15px; border-radius: 8px; text-align: center; }
            .stat-value { font-size: 24px; font-weight: 700; color: #4338CA; }
            .stat-label { font-size: 12px; color: #5B616E; margin-top: 5px; }
            .section { margin-bottom: 30px; }
            .section h2 { font-size: 18px; color: #334155; border-bottom: 1px solid #E4E5E9; padding-bottom: 10px; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 13px; }
            th { background: #4338CA; color: white; padding: 10px; text-align: left; }
            td { border: 1px solid #E4E5E9; padding: 8px 10px; }
            tr:nth-child(even) { background: #F6F6F8; }
            .footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid #E4E5E9; color: #8A909C; font-size: 11px; text-align: center; }
            .chart-section { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 30px; }
            .chart-card { background: #F6F6F8; padding: 15px; border-radius: 8px; }
            .chart-card h3 { margin: 0 0 10px 0; font-size: 14px; color: #1F2229; }
            .chart-item { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px solid #E4E5E9; }
            .chart-item:last-child { border-bottom: none; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>${escapeHtml(clinicInfo.name || 'Clinic')} report</h1>
            <p>Generated on ${format(new Date(), "MMMM d, yyyy 'at' h:mm a")}</p>
          </div>
          
          <div class="date-range">
            <strong>Report Period:</strong> ${dateRangeLabel}
          </div>
          
          <div class="stats-grid">
            <div class="stat-card">
              <div class="stat-value">${data.patientCount}</div>
              <div class="stat-label">Patients</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${data.appointmentStats.total}</div>
              <div class="stat-label">Visits</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${formatCurrency(data.collectionTotals.collected)}</div>
              <div class="stat-label">Money received</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${formatCurrency(data.billingStats.totalOutstanding || 0)}</div>
              <div class="stat-label">Patients still owe</div>
            </div>
          </div>
          
          <div class="chart-section">
            <div class="chart-card">
              <h3>Visits</h3>
              <div class="chart-item"><span>Completed</span><span>${data.appointmentStats.completed}</span></div>
              <div class="chart-item"><span>Cancelled</span><span>${data.appointmentStats.cancelled}</span></div>
              <div class="chart-item"><span>Did not come</span><span>${data.appointmentStats.missed}</span></div>
              <div class="chart-item"><span>Not finished yet</span><span>${data.appointmentStats.open}</span></div>
            </div>
            <div class="chart-card">
              <h3>Most common treatments</h3>
              ${
                data.treatmentStats.length > 0
                  ? data.treatmentStats
                      .map(
                        (t) =>
                          `<div class="chart-item"><span>${escapeHtml(t.name)}</span><span>${t.count}</span></div>`
                      )
                      .join('')
                  : '<div class="chart-item"><span>No procedures recorded</span></div>'
              }
            </div>
          </div>
          
          ${
            data.patientBalances.length > 0
              ? `
            <div class="section">
              <h2>Who owes the most</h2>
              <table>
                <thead>
                  <tr><th>Patient</th><th style="text-align: right">Balance</th></tr>
                </thead>
                <tbody>
                  ${data.patientBalances
                    .map(
                      (p) => `
                    <tr><td>${escapeHtml(p.name)}</td><td style="text-align: right; font-weight: 600; color: #dc2626;">${formatCurrency(p.balance)}</td></tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          `
              : ''
          }
          
          <div class="footer">
            DentCare Dental Management System &bull; Report generated automatically
          </div>
        </body>
      </html>
    `;
    printHtml(__html, { filename: documentName('DentCare Report') });
  };

  const pickPeriod = (value) => {
    // Start from the dates already on screen rather than from nothing.
    if (value === 'custom') {
      const range = getDateRange();
      if (range) {
        setCustomDateRange({
          start: format(range.start, 'yyyy-MM-dd'),
          end: format(range.end, 'yyyy-MM-dd'),
        });
      }
    }
    setDatePreset(value);
  };

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible">
      <PageBar title="Reports">
        {/* Pay is worked out by whole months and picks its own. */}
        {!onPay && (
          <>
            <TextField
              select
              size="small"
              label="Period"
              value={datePreset}
              onChange={(e) => pickPeriod(e.target.value)}
              sx={{ minWidth: 170 }}
            >
              {datePresets.map((preset) => (
                <MenuItem key={preset.value} value={preset.value}>
                  {preset.label}
                </MenuItem>
              ))}
              <MenuItem value="custom">Choose dates</MenuItem>
              <Divider />
              {monthOptions.map((month) => (
                <MenuItem key={month.value} value={month.value}>
                  {month.label}
                </MenuItem>
              ))}
            </TextField>
            <Button variant="outlined" onClick={exportToCSV}>
              Export
            </Button>
            {activeTab === TAB.OVERVIEW && (
              <Button variant="outlined" onClick={exportToPDF}>
                Print
              </Button>
            )}
          </>
        )}
      </PageBar>

      <Tabs
        value={activeTab}
        onChange={(e, value) => setActiveTab(value)}
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        sx={{ mb: 3, borderBottom: '1px solid', borderColor: 'divider' }}
      >
        <Tab label="Overview" />
        <Tab label="Work charged" />
        <Tab label="Payments" />
        <Tab label="Profit" />
        {canSeePay && <Tab label="Dentist pay" />}
      </Tabs>

      {datePreset === 'custom' && !onPay && (
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 3 }}>
          <DateField
            size="small"
            label="From"
            value={customDateRange.start}
            onChange={(e) => setCustomDateRange({ ...customDateRange, start: e.target.value })}
            sx={{ width: 170 }}
          />
          <DateField
            size="small"
            label="To"
            value={customDateRange.end}
            onChange={(e) => setCustomDateRange({ ...customDateRange, end: e.target.value })}
            sx={{ width: 170 }}
          />
        </Stack>
      )}

      {activeTab === TAB.OVERVIEW && <OverviewReport data={data} />}
      {activeTab === TAB.WORK && <WorkReport data={data} />}
      {activeTab === TAB.PAYMENTS && <PaymentsReport data={data} />}
      {activeTab === TAB.PROFIT && <ProfitReport data={data} />}
      {activeTab === TAB.PAY && canSeePay && <DentistPay />}
    </motion.div>
  );
}

export default Reports;
