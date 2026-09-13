import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { formatCurrency } from '../../utils/currency';
import { downloadCsv } from '../../utils/csv';
import { clickable } from '../../utils/clickable';
import { useNavigate } from 'react-router-dom';
import {
  resolveRange,
  isInRange as isInDateRange,
  procedureDate,
  chargeDate,
  recentMonths,
} from '../../utils/dateRange';
import { printHtml } from '../../utils/printHtml';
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
  insurerCollected as insurerCollectedFor,
} from '../../../public/billing-math';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Grid,
  IconButton,
  Paper,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import PeopleAltIcon from '@mui/icons-material/PeopleAlt';
import EventIcon from '@mui/icons-material/Event';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import AssessmentIcon from '@mui/icons-material/Assessment';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import SavingsIcon from '@mui/icons-material/Savings';
import {
  format,
  subDays,
  subMonths,
  addMonths,
  startOfMonth,
  endOfMonth,
  isWithinInterval,
  parseISO,
} from 'date-fns';
import { motion } from 'framer-motion';
import { colors, animations } from '../../theme';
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
import ChartCard from './ChartCard';
import TrendChart from './TrendChart';
import EmptyState from '../Common/EmptyState';
import { useDataSync } from '../../hooks/useDataSync';
import DateField from '../Common/DateField';
import PatientAvatar from '../Common/PatientAvatar';

/**
 * 'YYYY-MM' as 'March 2026'. Built by hand rather than through a Date: a bare
 * month has no day or timezone, and parsing one as a date shifts it backwards
 * for anyone east of UTC.
 */
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const monthName = (key) => {
  const [year, month] = String(key || '').split('-');
  return MONTH_NAMES[Number(month) - 1] ? `${MONTH_NAMES[Number(month) - 1]} ${year}` : key;
};

/**
 * The tabs, by name.
 *
 * These were bare numbers compared in seven places, so inserting a tab meant
 * finding every `activeTab === 3` and deciding which of them had shifted.
 */
const TAB = {
  OVERVIEW: 0,
  PRODUCTION: 1,
  COLLECTIONS: 2,
  PROFITABILITY: 3,
  SUMMARY: 4,
};

// Date range presets
const METHOD_LABELS = {
  cash: 'Cash',
  card: 'Card',
  transfer: 'Bank transfer',
  cheque: 'Cheque',
  insurance: 'Insurance',
  other: 'Other',
  unrecorded: 'Not recorded',
};

const datePresets = [
  { label: 'Last 7 Days', value: '7d' },
  { label: 'Last 30 Days', value: '30d' },
  { label: 'This Month', value: 'month' },
  { label: 'Last 3 Months', value: '3m' },
  { label: 'All Time', value: 'all' },
];

// Use enhanced animations from theme
const containerVariants = animations.container;
const itemVariants = animations.item;
// Panels revealed by a tab click mount after the page's entrance animation
// has run, so they must animate themselves in. See theme.js.
const itemOnMount = animations.itemOnMount;

function Reports() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(TAB.OVERVIEW);

  // Collapsed by default: it is a prompt to go and bill something, not a list
  // anyone needs open while reading the rest of the report.
  const [unbilledOpen, setUnbilledOpen] = useState(false);
  const [datePreset, setDatePreset] = useState('30d');
  // Computed once: the list is only the last year of months and does not change
  // while the page is open.
  const monthOptions = React.useMemo(() => recentMonths(12), []);
  const [customDateRange, setCustomDateRange] = useState({
    start: format(subDays(new Date(), 30), 'yyyy-MM-dd'),
    end: format(new Date(), 'yyyy-MM-dd'),
  });
  const [summaryMonth, setSummaryMonth] = useState(new Date().getMonth());
  const [summaryYear, setSummaryYear] = useState(new Date().getFullYear());
  const [summaryMode, setSummaryMode] = useState('month');
  const [summaryCustomRange, setSummaryCustomRange] = useState({
    start: format(startOfMonth(new Date()), 'yyyy-MM-dd'),
    end: format(endOfMonth(new Date()), 'yyyy-MM-dd'),
  });
  const [summaryData, setSummaryData] = useState({
    newPatients: 0,
    totalVisits: 0,
    visitsPerPatient: 0,
    totalProcedures: 0,
    procedureRevenue: 0,
    avgPerProcedure: 0,
    procedureBreakdown: [],
    topProceduresChart: [],
    totalBilled: 0,
    totalCollected: 0,
    patientCollected: 0,
    insuranceBilled: 0,
    insuranceCollected: 0,
    insuranceOutstanding: 0,
    outstanding: 0,
    collectionRate: 0,
    collectionByDate: [],
  });
  const [data, setData] = useState({
    patientCount: 0,
    appointmentStats: { total: 0, completed: 0, cancelled: 0 },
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

  // Totals for the whole period, added up from the months rather than asked
  // for separately, so the tiles cannot disagree with the table beneath them.
  const profit = useMemo(() => {
    const months = data.monthlyFinancials || [];
    const collected = months.reduce((sum, m) => sum + (m.collected || 0), 0);
    const spent = months.reduce((sum, m) => sum + (m.expenses || 0) + (m.labCosts || 0), 0);
    return {
      months: months.length,
      collected: round2(collected),
      spent: round2(spent),
      net: round2(collected - spent),
    };
  }, [data.monthlyFinancials]);

  const exportProfitability = () => {
    downloadCsv(
      documentName('Profitability', null),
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
    const appointmentStats = {
      total: appointments.length,
      completed: appointments.filter((apt) => apt.status === 'completed').length,
      cancelled: appointments.filter((apt) => apt.status === 'cancelled').length,
    };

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

    const productionByProcedure = productionRows.slice(0, 10);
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

  // Monthly Summary data computation
  useEffect(() => {
    if (activeTab !== TAB.SUMMARY) return;
    const loadSummary = async () => {
      let rangeStart, rangeEnd;
      if (summaryMode === 'month') {
        const monthDate = new Date(summaryYear, summaryMonth, 1);
        rangeStart = startOfMonth(monthDate);
        rangeEnd = endOfMonth(monthDate);
      } else {
        rangeStart = parseISO(summaryCustomRange.start);
        rangeEnd = parseISO(summaryCustomRange.end);
      }

      const inSummaryRange = (dateStr) => {
        if (!dateStr) return false;
        try {
          return isWithinInterval(parseISO(dateStr), { start: rangeStart, end: rangeEnd });
        } catch {
          return false;
        }
      };

      // Together, for the same reason as loadData above: over the LAN these are
      // three HTTP round trips, not three function calls.
      const [patients, allBilling, allAppointments] = await Promise.all([
        getPatientsAsync(),
        getAllBillingItemsAsync(),
        getAppointmentsAsync(),
      ]);

      // Patients section
      // Patients who joined in the period. This used to count anyone whose last
      // visit fell in it — every returning patient — and also checked a
      // created_at column that patients never had, so that half never fired.
      const newPatients = patients.filter((p) => inSummaryRange(p.registered_at)).length;
      const periodAppointments = allAppointments.filter((a) => inSummaryRange(a.appointment_date));
      const totalVisits = periodAppointments.length;
      const uniquePatientVisits = new Set(periodAppointments.map((a) => a.patient_id)).size;
      const visitsPerPatient = uniquePatientVisits > 0 ? totalVisits / uniquePatientVisits : 0;

      // Procedures section
      // One query, as on the other tabs.
      const allTreatments = (await getAllTreatmentPlansAsync()).filter(
        (t) =>
          (t.status === 'completed' || t.status === 'Completed') &&
          (inSummaryRange(t.date_performed) || inSummaryRange(t.created_at))
      );
      const totalProcedures = allTreatments.length;
      const procedureRevenue = allTreatments.reduce((sum, t) => sum + (parseFloat(t.cost) || 0), 0);
      const avgPerProcedure = totalProcedures > 0 ? procedureRevenue / totalProcedures : 0;

      const procMap = {};
      allTreatments.forEach((t) => {
        const name = t.procedure_name || 'Unknown';
        if (!procMap[name]) procMap[name] = { name, count: 0, revenue: 0 };
        procMap[name].count++;
        procMap[name].revenue += parseFloat(t.cost) || 0;
      });
      const procedureBreakdown = Object.values(procMap).sort((a, b) => b.revenue - a.revenue);
      const topProceduresChart = procedureBreakdown.slice(0, 5).map((p, i) => ({
        label: p.name,
        value: p.count,
        color: ['#0ea5e9', '#14b8a6', '#10b981', '#f59e0b', '#8b5cf6'][i % 5],
      }));

      // Payments section
      const periodBilling = allBilling.filter((item) => inSummaryRange(item.created_at));
      // Collected previously counted only fully-paid rows, at their full
      // amount, so a 90%-paid invoice contributed nothing at all.
      const totalBilled = sumBilled(periodBilling);
      const patientCollected = sumCollected(periodBilling);
      const insuranceCollected = sumInsurerCollected(periodBilling);
      const totalCollected = round2(patientCollected + insuranceCollected);
      const outstanding = sumOutstanding(periodBilling);
      const insuranceOutstanding = sumInsurerOutstanding(periodBilling);
      const insuranceBilled = round2(
        periodBilling.reduce((sum, item) => sum + (parseFloat(item.insurance_portion) || 0), 0)
      );
      const collectionRate = totalBilled > 0 ? (totalCollected / totalBilled) * 100 : 0;

      // Bucketed by charge date, not payment date — the schema records no
      // payment date, so this is "collected against charges raised on X",
      // not "money received on X". A payments table would fix that.
      const collDateMap = {};
      periodBilling.forEach((item) => {
        const fromPatient = collectedFor(item);
        const fromInsurer = insurerCollectedFor(item);
        const received = fromPatient + fromInsurer;
        if (received <= 0) return;
        const date = item.service_date || item.created_at?.split('T')[0] || 'Unknown';
        if (!collDateMap[date]) {
          collDateMap[date] = { date, collected: 0, fromPatients: 0, fromInsurance: 0, count: 0 };
        }
        collDateMap[date].collected += received;
        collDateMap[date].fromPatients += fromPatient;
        collDateMap[date].fromInsurance += fromInsurer;
        collDateMap[date].count++;
      });
      const collectionByDate = Object.values(collDateMap).sort((a, b) =>
        b.date.localeCompare(a.date)
      );

      setSummaryData({
        newPatients,
        totalVisits,
        visitsPerPatient,
        totalProcedures,
        procedureRevenue,
        avgPerProcedure,
        procedureBreakdown,
        topProceduresChart,
        totalBilled,
        totalCollected,
        patientCollected,
        insuranceBilled,
        insuranceCollected,
        insuranceOutstanding,
        outstanding,
        collectionRate,
        collectionByDate,
      });
    };
    loadSummary();
  }, [activeTab, summaryMonth, summaryYear, summaryMode, summaryCustomRange]);

  // The period the Monthly Summary tab is showing, which is picked separately
  // from the range at the top of the page.
  const summaryLabel = () =>
    summaryMode === 'month'
      ? format(new Date(summaryYear, summaryMonth, 1), 'MMMM yyyy')
      : `${summaryCustomRange.start} to ${summaryCustomRange.end}`;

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

    if (activeTab === TAB.PRODUCTION) {
      downloadCsv(
        `production_${periodLabel}.csv`,
        ['Procedure', 'Count', 'Revenue'],
        data.productionByProcedure.map((p) => [p.name, p.count, p.revenue.toFixed(2)])
      );
      return;
    }

    if (activeTab === TAB.COLLECTIONS) {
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

    if (activeTab === TAB.SUMMARY) {
      downloadCsv(
        `monthly_summary_${summaryLabel().replace(/\s+/g, '_')}.csv`,
        ['Procedure', 'Count', 'Revenue'],
        [
          ...summaryData.procedureBreakdown.map((p) => [p.name, p.count, p.revenue.toFixed(2)]),
          [],
          ['Money', '', 'Amount'],
          ['Billed', '', summaryData.totalBilled.toFixed(2)],
          ['Collected from patients', '', summaryData.patientCollected.toFixed(2)],
          ['Collected from insurance', '', summaryData.insuranceCollected.toFixed(2)],
          ['Billed to insurance', '', summaryData.insuranceBilled.toFixed(2)],
          ['Still owed by patients', '', summaryData.outstanding.toFixed(2)],
          ['Still owed by insurance', '', summaryData.insuranceOutstanding.toFixed(2)],
        ]
      );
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
      'Custom';

    const __html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>${documentName('DentCare Report')}</title>
          <style>
            @page { size: letter; margin: 0.75in; }
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #333; max-width: 800px; margin: 0 auto; padding: 20px; }
            .header { border-bottom: 3px solid #4F46E5; padding-bottom: 20px; margin-bottom: 30px; }
            .header h1 { color: #4F46E5; margin: 0 0 5px 0; font-size: 28px; }
            .header p { margin: 0; color: #666; }
            .date-range { background: #EEF2FF; padding: 10px 15px; border-radius: 8px; margin-bottom: 25px; font-size: 14px; }
            .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 15px; margin-bottom: 30px; }
            .stat-card { background: #f8fafc; padding: 15px; border-radius: 8px; text-align: center; }
            .stat-value { font-size: 24px; font-weight: 700; color: #4F46E5; }
            .stat-label { font-size: 12px; color: #64748b; margin-top: 5px; }
            .section { margin-bottom: 30px; }
            .section h2 { font-size: 18px; color: #334155; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 13px; }
            th { background: #4F46E5; color: white; padding: 10px; text-align: left; }
            td { border: 1px solid #e2e8f0; padding: 8px 10px; }
            tr:nth-child(even) { background: #f8fafc; }
            .footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 11px; text-align: center; }
            .chart-section { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 30px; }
            .chart-card { background: #f8fafc; padding: 15px; border-radius: 8px; }
            .chart-card h3 { margin: 0 0 10px 0; font-size: 14px; color: #1E293B; }
            .chart-item { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px solid #e2e8f0; }
            .chart-item:last-child { border-bottom: none; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>DentCare Clinic Report</h1>
            <p>Generated on ${format(new Date(), "MMMM d, yyyy 'at' h:mm a")}</p>
          </div>
          
          <div class="date-range">
            <strong>Report Period:</strong> ${dateRangeLabel}
          </div>
          
          <div class="stats-grid">
            <div class="stat-card">
              <div class="stat-value">${data.patientCount}</div>
              <div class="stat-label">Total Patients</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${data.appointmentStats.total}</div>
              <div class="stat-label">Appointments</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${formatCurrency(data.billingStats.totalRevenue || 0)}</div>
              <div class="stat-label">Revenue</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${formatCurrency(data.billingStats.totalOutstanding || 0)}</div>
              <div class="stat-label">Outstanding</div>
            </div>
          </div>
          
          <div class="chart-section">
            <div class="chart-card">
              <h3>Appointment Status</h3>
              <div class="chart-item"><span>Completed</span><span>${data.appointmentStats.completed}</span></div>
              <div class="chart-item"><span>Cancelled</span><span>${data.appointmentStats.cancelled}</span></div>
              <div class="chart-item"><span>Scheduled</span><span>${data.appointmentStats.total - data.appointmentStats.completed - data.appointmentStats.cancelled}</span></div>
            </div>
            <div class="chart-card">
              <h3>Top Procedures</h3>
              ${
                data.treatmentStats.length > 0
                  ? data.treatmentStats
                      .map(
                        (t) =>
                          `<div class="chart-item"><span>${t.name}</span><span>${t.count}</span></div>`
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
              <h2>Outstanding Balances</h2>
              <table>
                <thead>
                  <tr><th>Patient</th><th style="text-align: right">Balance</th></tr>
                </thead>
                <tbody>
                  ${data.patientBalances
                    .map(
                      (p) => `
                    <tr><td>${p.name}</td><td style="text-align: right; font-weight: 600; color: #dc2626;">${formatCurrency(p.balance)}</td></tr>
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

  const appointmentChartData = [
    { label: 'Completed', value: data.appointmentStats.completed, color: '#059669' },
    { label: 'Cancelled', value: data.appointmentStats.cancelled, color: '#DC2626' },
    {
      label: 'Scheduled',
      value:
        data.appointmentStats.total -
        data.appointmentStats.completed -
        data.appointmentStats.cancelled,
      color: '#4F46E5',
    },
  ];

  const treatmentChartData = data.treatmentStats.map((item, index) => ({
    label: item.name || 'Unknown',
    value: item.count,
    color: ['#0ea5e9', '#14b8a6', '#10b981', '#f59e0b', '#8b5cf6'][index % 5],
  }));

  const completionRate =
    data.appointmentStats.total > 0
      ? ((data.appointmentStats.completed / data.appointmentStats.total) * 100).toFixed(1)
      : 0;

  // Flat tones, matching the Dashboard and Global Billing.
  const statCards = [
    {
      title: 'Total Patients',
      value: data.patientCount,
      icon: <PeopleAltIcon />,
      tone: 'info.main',
    },
    {
      title: 'Appointments',
      value: data.appointmentStats.total,
      subtitle: `${data.appointmentStats.completed} completed (${completionRate}%)`,
      icon: <EventIcon />,
      tone: 'primary.main',
    },
    {
      title: 'Revenue',
      value: `${formatCurrency(data.billingStats.totalRevenue || 0)}`,
      subtitle: 'paid in period',
      icon: <TrendingUpIcon />,
      tone: 'success.main',
    },
    {
      title: 'Outstanding',
      value: `${formatCurrency(data.billingStats.totalOutstanding || 0)}`,
      subtitle: 'unpaid balance',
      icon: <AttachMoneyIcon />,
      tone: 'warning.main',
    },
  ];

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible">
      {/* Enhanced Header */}
      <motion.div variants={animations.header}>
        <Paper
          elevation={0}
          sx={{
            p: 3,
            mb: 3,
            borderRadius: 4,
            background: '#4F46E5',
            color: 'white',
            position: 'relative',
            overflow: 'hidden',
            '&::before': {
              content: '""',
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background:
                'radial-gradient(circle at 30% 50%, rgba(255,255,255,0.15) 0%, transparent 50%)',
              pointerEvents: 'none',
            },
            '&::after': {
              content: '""',
              position: 'absolute',
              top: -50,
              right: -50,
              width: 150,
              height: 150,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.08)',
              pointerEvents: 'none',
            },
          }}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={2}
            sx={{ position: 'relative', zIndex: 1 }}
          >
            <Stack direction="row" spacing={2} alignItems="center">
              <motion.div
                initial={{ scale: 0, rotate: -180 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ delay: 0, duration: 0.25, type: 'tween', ease: 'easeOut' }}
              >
                <Box
                  sx={{
                    width: 52,
                    height: 52,
                    borderRadius: 3,
                    background: 'rgba(255,255,255,0.2)',
                    backdropFilter: 'blur(10px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 15px rgba(0,0,0,0.1)',
                  }}
                >
                  <AssessmentIcon sx={{ fontSize: 28 }} />
                </Box>
              </motion.div>
              <Box>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0, duration: 0.2 }}
                >
                  <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: '-0.02em' }}>
                    Reports
                  </Typography>
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.03, duration: 0.2 }}
                >
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Analytics and insights for your clinic
                  </Typography>
                </motion.div>
              </Box>
            </Stack>
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.4, duration: 0.3 }}
            >
              <Stack direction="row" spacing={1}>
                <Button
                  component={motion.button}
                  whileHover={{ scale: 1.03, y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  variant="contained"
                  startIcon={<PictureAsPdfIcon />}
                  onClick={exportToPDF}
                  sx={{
                    backgroundColor: 'rgba(255,255,255,0.2) !important',
                    backdropFilter: 'blur(10px)',
                    color: '#ffffff !important',
                    fontWeight: 600,
                    px: 2,
                    py: 1,
                    borderRadius: 2,
                    textTransform: 'none',
                    border: '1px solid rgba(255,255,255,0.3)',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                    '&:hover': {
                      backgroundColor: 'rgba(255,255,255,0.3) !important',
                    },
                  }}
                >
                  Export PDF
                </Button>
                <Button
                  component={motion.button}
                  whileHover={{ scale: 1.03, y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  variant="outlined"
                  startIcon={<DownloadIcon />}
                  onClick={exportToCSV}
                  sx={{
                    backgroundColor: 'transparent !important',
                    color: '#ffffff !important',
                    fontWeight: 600,
                    px: 2,
                    py: 1,
                    borderRadius: 2,
                    textTransform: 'none',
                    border: '1px solid rgba(255,255,255,0.5) !important',
                    '&:hover': {
                      backgroundColor: 'rgba(255,255,255,0.1) !important',
                      border: '1px solid rgba(255,255,255,0.8) !important',
                    },
                  }}
                >
                  Export CSV
                </Button>
              </Stack>
            </motion.div>
          </Stack>
        </Paper>
      </motion.div>

      {/* Date Filter */}
      <motion.div variants={itemVariants}>
        <Paper
          elevation={0}
          sx={{
            p: 2,
            mb: 3,
            borderRadius: 3,
            border: '1px solid',
            borderColor: 'divider',
            bgcolor: 'background.paper',
          }}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            alignItems={{ xs: 'stretch', sm: 'center' }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <CalendarMonthIcon sx={{ color: 'text.secondary' }} />
              <Typography variant="subtitle2" fontWeight={600}>
                Date Range:
              </Typography>
            </Stack>

            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
              {/* A named month is the question people actually ask — "how did
                  September go" — and unlike "last 30 days" it does not move
                  under them a week later. */}
              <TextField
                select
                size="small"
                value={datePreset.startsWith('month:') ? datePreset : ''}
                onChange={(e) => e.target.value && setDatePreset(e.target.value)}
                SelectProps={{ displayEmpty: true }}
                sx={{ minWidth: 160, '& .MuiInputBase-root': { borderRadius: 5, height: 32 } }}
              >
                <MenuItem value="" disabled>
                  Pick a month
                </MenuItem>
                {monthOptions.map((month) => (
                  <MenuItem key={month.value} value={month.value}>
                    {month.label}
                  </MenuItem>
                ))}
              </TextField>
              {datePresets.map((preset) => (
                <Chip
                  key={preset.value}
                  label={preset.label}
                  size="small"
                  onClick={() => setDatePreset(preset.value)}
                  sx={{
                    fontWeight: 500,
                    bgcolor: datePreset === preset.value ? '#4F46E5' : 'action.hover',
                    color: datePreset === preset.value ? 'white' : 'text.primary',
                    '&:hover': {
                      bgcolor: datePreset === preset.value ? '#4F46E5' : 'divider',
                    },
                  }}
                />
              ))}
              <Chip
                label="Custom"
                size="small"
                onClick={() => setDatePreset('custom')}
                sx={{
                  fontWeight: 500,
                  bgcolor: datePreset === 'custom' ? '#4F46E5' : 'action.hover',
                  color: datePreset === 'custom' ? 'white' : 'text.primary',
                  '&:hover': {
                    bgcolor: datePreset === 'custom' ? '#4F46E5' : 'divider',
                  },
                }}
              />
            </Stack>

            {datePreset === 'custom' && (
              <Stack direction="row" spacing={1} alignItems="center">
                <DateField
                  size="small"
                  value={customDateRange.start}
                  onChange={(e) =>
                    setCustomDateRange({ ...customDateRange, start: e.target.value })
                  }
                  sx={{ width: 140 }}
                  InputProps={{ sx: { fontSize: 13 } }}
                />
                <Typography variant="body2" color="text.secondary">
                  to
                </Typography>
                <DateField
                  size="small"
                  value={customDateRange.end}
                  onChange={(e) => setCustomDateRange({ ...customDateRange, end: e.target.value })}
                  sx={{ width: 140 }}
                  InputProps={{ sx: { fontSize: 13 } }}
                />
              </Stack>
            )}
          </Stack>
        </Paper>
      </motion.div>

      {/* Report Type Tabs */}
      <motion.div variants={itemVariants}>
        <Paper
          elevation={0}
          sx={{
            mb: 3,
            borderRadius: 3,
            border: `1px solid ${colors.neutral[200]}`,
            bgcolor: 'background.paper',
            overflow: 'hidden',
          }}
        >
          <Tabs
            value={activeTab}
            onChange={(e, newValue) => setActiveTab(newValue)}
            variant="fullWidth"
            sx={{
              '& .MuiTab-root': {
                py: 2,
                fontWeight: 600,
              },
            }}
          >
            <Tab icon={<AssessmentIcon />} label="Overview" iconPosition="start" />
            <Tab icon={<MedicalServicesIcon />} label="Production" iconPosition="start" />
            <Tab icon={<AccountBalanceIcon />} label="Collections" iconPosition="start" />
            <Tab icon={<SavingsIcon />} label="Profitability" iconPosition="start" />
            <Tab icon={<CalendarMonthIcon />} label="Monthly Summary" iconPosition="start" />
          </Tabs>
        </Paper>
      </motion.div>

      {/* Overview Tab */}
      {activeTab === TAB.OVERVIEW && (
        <>
          {/* Summary Stats */}
          <Grid container spacing={2.5} sx={{ mb: 3 }}>
            {statCards.map((card) => (
              <Grid key={card.title} size={{ xs: 6, md: 3 }}>
                <motion.div {...itemOnMount}>
                  <Card
                    sx={{
                      borderRadius: 3,
                      bgcolor: card.tone,
                      color: 'white',
                      border: 'none',
                      '&:hover': { transform: 'translateY(-2px)' },
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                        <Box>
                          <Typography
                            variant="body2"
                            sx={{ opacity: 0.9, fontWeight: 500, mb: 0.5, fontSize: 12 }}
                          >
                            {card.title}
                          </Typography>
                          <Typography variant="h4" fontWeight={700}>
                            {card.value}
                          </Typography>
                          {card.subtitle && (
                            <Typography variant="caption" sx={{ opacity: 0.8, fontSize: 11 }}>
                              {card.subtitle}
                            </Typography>
                          )}
                        </Box>
                        <Box
                          sx={{
                            width: 40,
                            height: 40,
                            borderRadius: 2,
                            bgcolor: 'rgba(255,255,255,0.2)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {card.icon}
                        </Box>
                      </Stack>
                    </CardContent>
                  </Card>
                </motion.div>
              </Grid>
            ))}
          </Grid>

          <Grid container spacing={3}>
            {/* Appointment Statistics */}
            <Grid size={{ xs: 12, md: 6 }}>
              <motion.div {...itemOnMount}>
                <ChartCard
                  title="Appointment Status"
                  subtitle="Breakdown by completion status"
                  data={appointmentChartData}
                />
              </motion.div>
            </Grid>

            {/* Treatment Procedures */}
            <Grid size={{ xs: 12, md: 6 }}>
              <motion.div {...itemOnMount}>
                <ChartCard
                  title="Common Procedures"
                  subtitle="Most frequent treatment plans"
                  data={treatmentChartData}
                />
              </motion.div>
            </Grid>

            {/* Outstanding Balances */}
            <Grid size={12}>
              <motion.div {...itemOnMount}>
                <Card sx={{ borderRadius: 3 }}>
                  <CardContent sx={{ p: 0 }}>
                    <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Box
                          sx={{
                            width: 36,
                            height: 36,
                            borderRadius: 2,
                            background: 'transparent',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <AttachMoneyIcon sx={{ color: '#64748B', fontSize: 18 }} />
                        </Box>
                        <Box>
                          <Typography variant="subtitle1" fontWeight={700}>
                            Patients with Outstanding Balances
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            Top 5 by balance amount
                          </Typography>
                        </Box>
                      </Stack>
                    </Box>

                    <Box sx={{ p: 2 }}>
                      {data.patientBalances.length === 0 ? (
                        <Box sx={{ py: 4, textAlign: 'center' }}>
                          <Typography color="text.secondary">No outstanding balances</Typography>
                        </Box>
                      ) : (
                        <TableContainer>
                          <Table size="small">
                            <TableHead>
                              <TableRow>
                                <TableCell
                                  sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}
                                >
                                  Patient
                                </TableCell>
                                <TableCell
                                  align="right"
                                  sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}
                                >
                                  Balance
                                </TableCell>
                              </TableRow>
                            </TableHead>
                            <TableBody>
                              {data.patientBalances.map((patient, index) => (
                                <TableRow key={index}>
                                  <TableCell>
                                    <Stack direction="row" spacing={1.5} alignItems="center">
                                      <PatientAvatar size={32} iconSize={18} />
                                      <Typography variant="body2" fontWeight={600}>
                                        {patient.name}
                                      </Typography>
                                    </Stack>
                                  </TableCell>
                                  <TableCell align="right">
                                    <Typography fontWeight={700} sx={{ color: 'error.main' }}>
                                      {formatCurrency(patient.balance)}
                                    </Typography>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </TableContainer>
                      )}
                    </Box>
                  </CardContent>
                </Card>
              </motion.div>
            </Grid>
          </Grid>
        </>
      )}

      {/* Production Report Tab */}
      {activeTab === TAB.PRODUCTION && (
        <motion.div {...itemOnMount}>
          <Card sx={{ borderRadius: 3 }}>
            <CardContent sx={{ p: 0 }}>
              <Box sx={{ p: 2.5, borderBottom: `1px solid ${colors.neutral[200]}` }}>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Box
                    sx={{
                      width: 36,
                      height: 36,
                      borderRadius: 2,
                      background: 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <MedicalServicesIcon sx={{ color: '#64748B', fontSize: 18 }} />
                  </Box>
                  <Box>
                    <Typography variant="subtitle1" fontWeight={700}>
                      Production Report
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      What was charged, by the procedure it came from
                    </Typography>
                  </Box>
                </Stack>
              </Box>

              {/* Work that was done and never charged for.
                  Production used to be totalled from treatment-plan estimates,
                  so work that was completed and never billed simply made two
                  figures disagree. Now it has somewhere to show up. */}
              {data.unbilledTreatments.length > 0 && (
                <Alert
                  severity="warning"
                  sx={{ mx: 2, mt: 2, borderRadius: 2 }}
                  action={
                    <Button
                      size="small"
                      color="inherit"
                      onClick={() => setUnbilledOpen((open) => !open)}
                    >
                      {unbilledOpen ? 'Hide' : 'Show'}
                    </Button>
                  }
                >
                  <Typography variant="body2" fontWeight={600}>
                    {data.unbilledTreatments.length} completed treatment
                    {data.unbilledTreatments.length === 1 ? ' has' : 's have'} no charge against
                    {data.unbilledTreatments.length === 1 ? ' it' : ' them'} —{' '}
                    {formatCurrency(
                      data.unbilledTreatments.reduce((sum, t) => sum + (parseFloat(t.cost) || 0), 0)
                    )}{' '}
                    of work
                  </Typography>
                  <Collapse in={unbilledOpen}>
                    <Stack spacing={0.5} sx={{ mt: 1.5 }}>
                      {data.unbilledTreatments.slice(0, 25).map((t) => (
                        <Stack
                          key={t.id}
                          direction="row"
                          spacing={1}
                          alignItems="center"
                          {...clickable(() => navigate(`/patients/${t.patient_id}`))}
                          sx={{
                            py: 0.5,
                            px: 1,
                            borderRadius: 1,
                            cursor: 'pointer',
                            '&:hover': { bgcolor: 'action.hover' },
                          }}
                        >
                          <Typography variant="caption" sx={{ minWidth: 90 }}>
                            {t.performed_on || '—'}
                          </Typography>
                          <Typography variant="caption" fontWeight={600} sx={{ flex: 1 }} noWrap>
                            {t.patient_name || 'Unknown patient'}
                          </Typography>
                          <Typography variant="caption" sx={{ flex: 1 }} noWrap>
                            {t.procedure_name || 'Treatment'}
                          </Typography>
                          <Typography variant="caption" fontWeight={700}>
                            {formatCurrency(parseFloat(t.cost) || 0)}
                          </Typography>
                        </Stack>
                      ))}
                      {data.unbilledTreatments.length > 25 && (
                        <Typography variant="caption" color="text.secondary" sx={{ px: 1 }}>
                          …and {data.unbilledTreatments.length - 25} more
                        </Typography>
                      )}
                    </Stack>
                  </Collapse>
                </Alert>
              )}

              <Box sx={{ p: 2 }}>
                {data.productionByProcedure.length === 0 ? (
                  <EmptyState
                    type="treatments"
                    title="Nothing billed in this period"
                    description="Production is worked out from the charges raised. Widen the date range, or record some treatment."
                  />
                ) : (
                  <>
                    {/* Summary Cards */}
                    <Grid container spacing={2} sx={{ mb: 3 }}>
                      <Grid size={{ xs: 6, md: 3 }}>
                        <Card
                          elevation={0}
                          sx={{
                            p: 2,
                            bgcolor: 'background.paper',
                            border: '1px solid',
                            borderColor: 'divider',
                            borderRadius: 2,
                          }}
                        >
                          <Typography variant="caption" color="text.secondary">
                            Total Production
                          </Typography>
                          <Typography variant="h5" fontWeight={700} color="primary.main">
                            {formatCurrency(
                              data.productionByProcedure.reduce((sum, p) => sum + p.revenue, 0)
                            )}
                          </Typography>
                        </Card>
                      </Grid>
                      <Grid size={{ xs: 6, md: 3 }}>
                        <Card
                          elevation={0}
                          sx={{
                            p: 2,
                            bgcolor: 'background.paper',
                            border: '1px solid',
                            borderColor: 'divider',
                            borderRadius: 2,
                          }}
                        >
                          <Typography variant="caption" color="text.secondary">
                            Procedures Performed
                          </Typography>
                          <Typography variant="h5" fontWeight={700} color="secondary.main">
                            {data.productionByProcedure.reduce((sum, p) => sum + p.count, 0)}
                          </Typography>
                        </Card>
                      </Grid>
                      <Grid size={{ xs: 6, md: 3 }}>
                        <Card
                          elevation={0}
                          sx={{
                            p: 2,
                            bgcolor: 'background.paper',
                            border: '1px solid',
                            borderColor: 'divider',
                            borderRadius: 2,
                          }}
                        >
                          <Typography variant="caption" color="text.secondary">
                            Avg per Procedure
                          </Typography>
                          <Typography variant="h5" fontWeight={700} color="success.main">
                            $
                            {(
                              data.productionByProcedure.reduce((sum, p) => sum + p.revenue, 0) /
                              Math.max(
                                data.productionByProcedure.reduce((sum, p) => sum + p.count, 0),
                                1
                              )
                            ).toFixed(0)}
                          </Typography>
                        </Card>
                      </Grid>
                      <Grid size={{ xs: 6, md: 3 }}>
                        <Card
                          elevation={0}
                          sx={{
                            p: 2,
                            bgcolor: 'background.paper',
                            border: '1px solid',
                            borderColor: 'divider',
                            borderRadius: 2,
                          }}
                        >
                          <Typography variant="caption" color="text.secondary">
                            Procedure Types
                          </Typography>
                          <Typography variant="h5" fontWeight={700} color="info.main">
                            {data.productionByProcedure.length}
                          </Typography>
                        </Card>
                      </Grid>
                    </Grid>

                    <TableContainer>
                      <Table>
                        <TableHead>
                          <TableRow>
                            <TableCell sx={{ fontWeight: 700 }}>Procedure</TableCell>
                            <TableCell align="center" sx={{ fontWeight: 700 }}>
                              Count
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>
                              Revenue
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>
                              Avg. Price
                            </TableCell>
                            <TableCell sx={{ fontWeight: 700, width: 200 }}>% of Total</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {data.productionByProcedure.map((procedure, index) => {
                            const totalRevenue = data.productionByProcedure.reduce(
                              (sum, p) => sum + p.revenue,
                              0
                            );
                            const percentage =
                              totalRevenue > 0 ? (procedure.revenue / totalRevenue) * 100 : 0;
                            return (
                              <TableRow key={index}>
                                <TableCell>
                                  <Typography variant="body2" fontWeight={600}>
                                    {procedure.name}
                                  </Typography>
                                </TableCell>
                                <TableCell align="center">
                                  <Chip label={procedure.count} size="small" />
                                </TableCell>
                                <TableCell align="right">
                                  <Typography fontWeight={600} color="success.main">
                                    {formatCurrency(procedure.revenue)}
                                  </Typography>
                                </TableCell>
                                <TableCell align="right">
                                  {formatCurrency(procedure.revenue / procedure.count)}
                                </TableCell>
                                <TableCell>
                                  <Stack direction="row" alignItems="center" spacing={1}>
                                    <Box
                                      sx={{
                                        flex: 1,
                                        height: 8,
                                        bgcolor: colors.neutral[200],
                                        borderRadius: 1,
                                      }}
                                    >
                                      <Box
                                        sx={{
                                          width: `${percentage}%`,
                                          height: '100%',
                                          bgcolor: colors.primary.main,
                                          borderRadius: 1,
                                        }}
                                      />
                                    </Box>
                                    <Typography variant="caption" sx={{ minWidth: 40 }}>
                                      {percentage.toFixed(1)}%
                                    </Typography>
                                  </Stack>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </>
                )}
              </Box>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Collections Report Tab */}
      {activeTab === TAB.COLLECTIONS && (
        <motion.div {...itemOnMount}>
          <Card sx={{ borderRadius: 3 }}>
            <CardContent sx={{ p: 0 }}>
              <Box sx={{ p: 2.5, borderBottom: `1px solid ${colors.neutral[200]}` }}>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Box
                    sx={{
                      width: 36,
                      height: 36,
                      borderRadius: 2,
                      background: 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <AccountBalanceIcon sx={{ color: '#64748B', fontSize: 18 }} />
                  </Box>
                  <Box>
                    <Typography variant="subtitle1" fontWeight={700}>
                      Collection Report
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Payments received vs outstanding
                    </Typography>
                  </Box>
                </Stack>
              </Box>

              <Box sx={{ p: 2 }}>
                {/* Summary Cards */}
                <Grid container spacing={2} sx={{ mb: 3 }}>
                  <Grid size={{ xs: 6, md: 3 }}>
                    <Card
                      elevation={0}
                      sx={{
                        p: 2,
                        bgcolor: 'background.paper',
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: 2,
                      }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        Total Collected
                      </Typography>
                      <Typography variant="h5" fontWeight={700} color="success.main">
                        {formatCurrency(data.billingStats.totalRevenue)}
                      </Typography>
                      {/* The insurers' share used to be left out of this figure
                          entirely, so it read low on every insured charge. */}
                      <Typography variant="caption" color="text.secondary">
                        {formatCurrency(data.billingStats.patientCollected)} from patients ·{' '}
                        {formatCurrency(data.billingStats.insuranceCollected)} from insurance
                      </Typography>
                    </Card>
                  </Grid>
                  <Grid size={{ xs: 6, md: 3 }}>
                    <Card
                      elevation={0}
                      sx={{
                        p: 2,
                        bgcolor: 'background.paper',
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: 2,
                      }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        Outstanding
                      </Typography>
                      <Typography variant="h5" fontWeight={700} color="error.main">
                        {formatCurrency(data.billingStats.totalOutstanding)}
                      </Typography>
                      {/* What the insurers still owe, said out loud.
                          The figure was computed and then shown only on the
                          Monthly Summary tab, so on the screen most people read
                          the only insurance number was "collected from
                          insurance" — which reads zero until a claim is
                          settled, and so looks like nothing is tracked at all.
                          Kept out of the total above: that is what patients
                          owe, and adding a claim to it is how reception ends up
                          chasing the wrong person. */}
                      {data.billingStats.insuranceOutstanding > 0 && (
                        <Typography variant="caption" color="text.secondary">
                          plus {formatCurrency(data.billingStats.insuranceOutstanding)} owed by
                          insurers
                        </Typography>
                      )}
                    </Card>
                  </Grid>
                  <Grid size={{ xs: 6, md: 3 }}>
                    <Card
                      elevation={0}
                      sx={{
                        p: 2,
                        bgcolor: 'background.paper',
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: 2,
                      }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        Total Billed
                      </Typography>
                      <Typography variant="h5" fontWeight={700} color="primary.main">
                        {formatCurrency(
                          data.billingStats.totalRevenue + data.billingStats.totalOutstanding
                        )}
                      </Typography>
                    </Card>
                  </Grid>
                  <Grid size={{ xs: 6, md: 3 }}>
                    <Card
                      elevation={0}
                      sx={{
                        p: 2,
                        bgcolor: 'background.paper',
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: 2,
                      }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        Collection Rate
                      </Typography>
                      <Typography variant="h5" fontWeight={700} color="info.main">
                        {(
                          (data.billingStats.totalRevenue /
                            Math.max(
                              data.billingStats.totalRevenue + data.billingStats.totalOutstanding,
                              1
                            )) *
                          100
                        ).toFixed(1)}
                        %
                      </Typography>
                    </Card>
                  </Grid>
                </Grid>

                {data.collectionReport.length === 0 ? (
                  <Box sx={{ py: 4, textAlign: 'center' }}>
                    <Typography color="text.secondary">
                      No collection data for selected period
                    </Typography>
                  </Box>
                ) : (
                  <TableContainer>
                    <Table>
                      <TableHead>
                        <TableRow>
                          <TableCell sx={{ fontWeight: 700 }}>Date Received</TableCell>
                          <TableCell align="center" sx={{ fontWeight: 700 }}>
                            Payments
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700 }}>
                            From patients
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700 }}>
                            From insurance
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700 }}>
                            Amount Collected
                          </TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {data.collectionReport.map((day, index) => (
                          <TableRow key={index}>
                            <TableCell>
                              <Typography variant="body2" fontWeight={500}>
                                {day.date !== 'Unknown'
                                  ? format(parseISO(day.date), 'dd/MM/yyyy')
                                  : 'Unknown'}
                              </Typography>
                            </TableCell>
                            <TableCell align="center">
                              <Chip label={day.count} size="small" color="primary" />
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2" color="text.secondary">
                                {formatCurrency(Number(day.fromPatients || 0))}
                              </Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2" color="primary.main">
                                {formatCurrency(Number(day.fromInsurance || 0))}
                              </Typography>
                            </TableCell>{' '}
                            <TableCell align="right">
                              <Typography fontWeight={600} color="success.main">
                                {formatCurrency(day.collected)}
                              </Typography>
                            </TableCell>
                          </TableRow>
                        ))}
                        {/* Totals Row */}
                        <TableRow
                          sx={{
                            bgcolor: 'background.paper',
                            border: '1px solid',
                            borderColor: 'divider',
                          }}
                        >
                          <TableCell>
                            <Typography variant="body2" fontWeight={700}>
                              Total
                            </Typography>
                          </TableCell>
                          <TableCell align="center">
                            <Typography fontWeight={700}>{data.collectionTotals.count}</Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Typography fontWeight={700} color="text.secondary">
                              {formatCurrency(data.collectionTotals.fromPatients)}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Typography fontWeight={700} color="primary.main">
                              {formatCurrency(data.collectionTotals.fromInsurance)}
                            </Typography>
                          </TableCell>{' '}
                          <TableCell align="right">
                            <Typography fontWeight={700} color="success.main">
                              {formatCurrency(data.collectionTotals.collected)}
                            </Typography>
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </Box>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Where the money came from, and how it was taken. Both were recorded on
          every payment and reported nowhere: the method could be typed but
          never counted, and insurer money was folded into one total with the
          patients' so neither could be checked on its own. */}
      {activeTab === TAB.COLLECTIONS && data.paymentBreakdown.total !== 0 && (
        <motion.div {...itemOnMount}>
          <Card sx={{ borderRadius: 3, mt: 3 }}>
            <CardContent sx={{ p: 0 }}>
              <Box sx={{ p: 2.5, borderBottom: `1px solid ${colors.neutral[200]}` }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  How payments came in
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Money received in this period, by who paid it and how
                </Typography>
              </Box>

              <Box sx={{ p: 2 }}>
                <Grid container spacing={2} sx={{ mb: 2 }}>
                  <Grid size={{ xs: 6, md: 4 }}>
                    <Card
                      elevation={0}
                      sx={{
                        p: 2,
                        bgcolor: 'background.paper',
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: 2,
                      }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        From patients
                      </Typography>
                      <Typography variant="h5" fontWeight={700} color="success.main">
                        {formatCurrency(data.paymentBreakdown.byPayer.patient)}
                      </Typography>
                    </Card>
                  </Grid>
                  <Grid size={{ xs: 6, md: 4 }}>
                    <Card
                      elevation={0}
                      sx={{
                        p: 2,
                        bgcolor: 'background.paper',
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: 2,
                      }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        From insurers
                      </Typography>
                      <Typography variant="h5" fontWeight={700} color="primary.main">
                        {formatCurrency(data.paymentBreakdown.byPayer.insurer)}
                      </Typography>
                    </Card>
                  </Grid>
                  <Grid size={{ xs: 12, md: 4 }}>
                    <Card
                      elevation={0}
                      sx={{
                        p: 2,
                        bgcolor: 'background.paper',
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: 2,
                      }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        Total received
                      </Typography>
                      <Typography variant="h5" fontWeight={700}>
                        {formatCurrency(data.paymentBreakdown.total)}
                      </Typography>
                    </Card>
                  </Grid>
                </Grid>

                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ fontWeight: 700 }}>Method</TableCell>
                        <TableCell sx={{ fontWeight: 700 }} align="center">
                          Payments
                        </TableCell>
                        <TableCell sx={{ fontWeight: 700 }} align="right">
                          Amount
                        </TableCell>
                        <TableCell sx={{ fontWeight: 700 }} align="right">
                          Share
                        </TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {data.paymentBreakdown.byMethod.map((row) => (
                        <TableRow key={row.method}>
                          <TableCell>
                            <Typography variant="body2" fontWeight={600}>
                              {METHOD_LABELS[row.method] || row.method}
                            </Typography>
                          </TableCell>
                          <TableCell align="center">
                            <Chip label={row.count} size="small" />
                          </TableCell>
                          <TableCell align="right">{formatCurrency(Number(row.total))}</TableCell>
                          <TableCell align="right">
                            <Typography variant="body2" color="text.secondary">
                              {data.paymentBreakdown.total
                                ? `${((Number(row.total) / data.paymentBreakdown.total) * 100).toFixed(0)}%`
                                : '—'}
                            </Typography>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Box>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Insurance, on the Collections tab: an insurer's unpaid claim is money
          the clinic has earned and not yet received, which is the same question
          the rest of this tab answers for patients. */}
      {activeTab === TAB.COLLECTIONS && data.insurerTotals.length > 0 && (
        <motion.div {...itemOnMount}>
          <Card sx={{ borderRadius: 3, mt: 3 }}>
            <CardContent sx={{ p: 0 }}>
              <Box sx={{ p: 2.5, borderBottom: `1px solid ${colors.neutral[200]}` }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  Insurance companies
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Billed to each insurer in this period, and what they still owe
                </Typography>
              </Box>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>Company</TableCell>
                      <TableCell sx={{ fontWeight: 700 }} align="center">
                        Claims
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700 }} align="right">
                        Billed
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700 }} align="right">
                        Paid
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700 }} align="right">
                        Still owed
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.insurerTotals.map((row) => (
                      <TableRow key={row.insurer_id || 'none'}>
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>
                            {row.insurer_name}
                          </Typography>
                        </TableCell>
                        <TableCell align="center">
                          <Chip label={row.claims} size="small" />
                        </TableCell>
                        <TableCell align="right">{formatCurrency(Number(row.billed))}</TableCell>
                        <TableCell align="right">
                          <Typography variant="body2" color="success.main" fontWeight={600}>
                            {formatCurrency(Number(row.paid))}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography
                            variant="body2"
                            fontWeight={700}
                            color={Number(row.outstanding) > 0 ? 'error.main' : 'text.disabled'}
                          >
                            {formatCurrency(Number(row.outstanding))}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow
                      sx={{
                        bgcolor: 'background.paper',
                        border: '1px solid',
                        borderColor: 'divider',
                      }}
                    >
                      <TableCell sx={{ fontWeight: 700 }}>Total</TableCell>
                      <TableCell align="center" sx={{ fontWeight: 700 }}>
                        {data.insurerTotals.reduce((sum, r) => sum + r.claims, 0)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
                        {formatCurrency(
                          data.insurerTotals.reduce((sum, r) => sum + Number(r.billed), 0)
                        )}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, color: 'success.main' }}>
                        {formatCurrency(
                          data.insurerTotals.reduce((sum, r) => sum + Number(r.paid), 0)
                        )}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, color: 'error.main' }}>
                        {formatCurrency(
                          data.insurerTotals.reduce((sum, r) => sum + Number(r.outstanding), 0)
                        )}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableContainer>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Profitability Tab.
          The question the person who bought this software actually asks, and
          the one the app could not answer: revenue lived here, expenses lived
          on their own screen, lab costs lived on the requests, and nothing put
          the three together. */}
      {activeTab === TAB.PROFITABILITY && (
        <motion.div variants={itemOnMount} initial="hidden" animate="visible">
          <Card sx={{ borderRadius: 3, mb: 3 }}>
            <CardContent sx={{ p: 3 }}>
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="flex-start"
                sx={{ mb: 2 }}
                flexWrap="wrap"
                gap={1}
              >
                <Box>
                  <Typography variant="subtitle1" fontWeight={700}>
                    Did the clinic make money?
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    What arrived, what went out, and what was left — by the month it happened
                  </Typography>
                </Box>
                {profit.months > 0 && (
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<DownloadIcon sx={{ fontSize: 16 }} />}
                    onClick={exportProfitability}
                  >
                    Export CSV
                  </Button>
                )}
              </Stack>

              {/* Counting the same lab bill twice would quietly turn a profit
                  into a loss, so it is named rather than guessed at. */}
              {data.labExpenseOverlap.count > 0 &&
                data.monthlyFinancials.some((m) => m.labCosts > 0) && (
                  <Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>
                    <Typography variant="body2">
                      {data.labExpenseOverlap.count} expense
                      {data.labExpenseOverlap.count === 1 ? '' : 's'} filed under a lab category (
                      {formatCurrency(data.labExpenseOverlap.total)}) sit alongside lab costs
                      recorded on the requests themselves. If those are the same bills, this page is
                      counting them twice — record lab costs in one place or the other.
                    </Typography>
                  </Alert>
                )}

              {data.monthlyFinancials.length === 0 ? (
                <EmptyState
                  type="billing"
                  title="Nothing to measure yet"
                  description="Once payments are taken and expenses recorded, this is where you will see whether the clinic is ahead."
                />
              ) : (
                <>
                  <TrendChart rows={data.monthlyFinancials} />

                  <Grid container spacing={2} sx={{ mt: 2 }}>
                    {[
                      { label: 'Money in', value: profit.collected, tone: 'primary.main' },
                      { label: 'Money out', value: profit.spent, tone: 'warning.dark' },
                      {
                        label: 'Left over',
                        value: profit.net,
                        tone: profit.net < 0 ? 'error.main' : 'success.main',
                      },
                    ].map((tile) => (
                      <Grid size={{ xs: 12, sm: 4 }} key={tile.label}>
                        <Card
                          elevation={0}
                          sx={{
                            p: 2,
                            border: '1px solid',
                            borderColor: 'divider',
                            borderRadius: 2,
                            height: '100%',
                          }}
                        >
                          <Typography variant="caption" color="text.secondary">
                            {tile.label}
                          </Typography>
                          <Typography
                            variant="h5"
                            fontWeight={700}
                            sx={{ color: tile.tone, fontVariantNumeric: 'tabular-nums' }}
                          >
                            {formatCurrency(tile.value)}
                          </Typography>
                          {tile.label === 'Left over' && profit.collected > 0 && (
                            <Typography variant="caption" color="text.secondary">
                              {((profit.net / profit.collected) * 100).toFixed(0)}% of what came in
                            </Typography>
                          )}
                        </Card>
                      </Grid>
                    ))}
                  </Grid>

                  <TableContainer sx={{ mt: 3 }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Month</TableCell>
                          <TableCell align="right">From patients</TableCell>
                          <TableCell align="right">From insurers</TableCell>
                          <TableCell align="right">Expenses</TableCell>
                          <TableCell align="right">Lab costs</TableCell>
                          <TableCell align="right">Left over</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {[...data.monthlyFinancials].reverse().map((row) => (
                          <TableRow key={row.month} hover>
                            <TableCell sx={{ fontWeight: 600 }}>{monthName(row.month)}</TableCell>
                            <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatCurrency(row.fromPatients)}
                            </TableCell>
                            <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatCurrency(row.fromInsurance)}
                            </TableCell>
                            <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatCurrency(row.expenses)}
                            </TableCell>
                            <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatCurrency(row.labCosts)}
                            </TableCell>
                            <TableCell
                              align="right"
                              sx={{
                                fontWeight: 700,
                                fontVariantNumeric: 'tabular-nums',
                                color: row.net < 0 ? 'error.main' : 'success.main',
                              }}
                            >
                              {formatCurrency(row.net)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Monthly Summary Tab */}
      {activeTab === TAB.SUMMARY && (
        <motion.div {...itemOnMount}>
          {/* Month Picker */}
          <Paper
            elevation={0}
            sx={{
              p: 2,
              mb: 3,
              borderRadius: 3,
              border: '1px solid',
              borderColor: 'divider',
              bgcolor: 'background.paper',
            }}
          >
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              alignItems={{ xs: 'stretch', sm: 'center' }}
              justifyContent="space-between"
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <IconButton
                  aria-label="Previous month"
                  size="small"
                  onClick={() => {
                    const d = new Date(summaryYear, summaryMonth, 1);
                    const prev = subMonths(d, 1);
                    setSummaryMonth(prev.getMonth());
                    setSummaryYear(prev.getFullYear());
                  }}
                  sx={{ bgcolor: 'action.hover', '&:hover': { bgcolor: 'divider' } }}
                >
                  <ChevronLeftIcon />
                </IconButton>
                <Typography
                  variant="h6"
                  fontWeight={700}
                  sx={{ minWidth: 180, textAlign: 'center' }}
                >
                  {summaryMode === 'month'
                    ? format(new Date(summaryYear, summaryMonth, 1), 'MMMM yyyy')
                    : 'Custom Range'}
                </Typography>
                <IconButton
                  aria-label="Next month"
                  size="small"
                  onClick={() => {
                    const d = new Date(summaryYear, summaryMonth, 1);
                    const next = addMonths(d, 1);
                    setSummaryMonth(next.getMonth());
                    setSummaryYear(next.getFullYear());
                  }}
                  disabled={summaryMode === 'custom'}
                  sx={{ bgcolor: 'action.hover', '&:hover': { bgcolor: 'divider' } }}
                >
                  <ChevronRightIcon />
                </IconButton>
              </Stack>

              <Stack direction="row" spacing={1} alignItems="center">
                <Chip
                  label="Month"
                  size="small"
                  onClick={() => setSummaryMode('month')}
                  sx={{
                    fontWeight: 500,
                    bgcolor: summaryMode === 'month' ? '#4F46E5' : 'action.hover',
                    color: summaryMode === 'month' ? 'white' : 'text.primary',
                    '&:hover': { bgcolor: summaryMode === 'month' ? '#4F46E5' : 'divider' },
                  }}
                />
                <Chip
                  label="Custom Range"
                  size="small"
                  onClick={() => setSummaryMode('custom')}
                  sx={{
                    fontWeight: 500,
                    bgcolor: summaryMode === 'custom' ? '#4F46E5' : 'action.hover',
                    color: summaryMode === 'custom' ? 'white' : 'text.primary',
                    '&:hover': { bgcolor: summaryMode === 'custom' ? '#4F46E5' : 'divider' },
                  }}
                />
              </Stack>

              {summaryMode === 'custom' && (
                <Stack direction="row" spacing={1} alignItems="center">
                  <DateField
                    size="small"
                    value={summaryCustomRange.start}
                    onChange={(e) =>
                      setSummaryCustomRange({ ...summaryCustomRange, start: e.target.value })
                    }
                    sx={{ width: 140 }}
                    InputProps={{ sx: { fontSize: 13 } }}
                  />
                  <Typography variant="body2" color="text.secondary">
                    to
                  </Typography>
                  <DateField
                    size="small"
                    value={summaryCustomRange.end}
                    onChange={(e) =>
                      setSummaryCustomRange({ ...summaryCustomRange, end: e.target.value })
                    }
                    sx={{ width: 140 }}
                    InputProps={{ sx: { fontSize: 13 } }}
                  />
                </Stack>
              )}
            </Stack>
          </Paper>

          {/* Patients Section */}
          <Typography
            variant="h6"
            fontWeight={700}
            sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}
          >
            <PeopleAltIcon sx={{ color: 'info.main' }} /> Patients
          </Typography>
          <Grid container spacing={2} sx={{ mb: 4 }}>
            <Grid size={{ xs: 12, md: 4 }}>
              <Card
                elevation={0}
                sx={{
                  p: 2.5,
                  borderRadius: 3,
                  background: '#4F46E5',
                  color: 'white',
                }}
              >
                <Typography variant="body2" sx={{ opacity: 0.9, fontWeight: 500, fontSize: 12 }}>
                  New Patients
                </Typography>
                <Typography variant="h4" fontWeight={700}>
                  {summaryData.newPatients}
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.8 }}>
                  registered in period
                </Typography>
              </Card>
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Card
                elevation={0}
                sx={{
                  p: 2.5,
                  borderRadius: 3,
                  background: '#4F46E5',
                  color: 'white',
                }}
              >
                <Typography variant="body2" sx={{ opacity: 0.9, fontWeight: 500, fontSize: 12 }}>
                  Total Visits
                </Typography>
                <Typography variant="h4" fontWeight={700}>
                  {summaryData.totalVisits}
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.8 }}>
                  appointments in period
                </Typography>
              </Card>
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Card
                elevation={0}
                sx={{
                  p: 2.5,
                  borderRadius: 3,
                  background: '#4F46E5',
                  color: 'white',
                }}
              >
                <Typography variant="body2" sx={{ opacity: 0.9, fontWeight: 500, fontSize: 12 }}>
                  Visits per Patient
                </Typography>
                <Typography variant="h4" fontWeight={700}>
                  {summaryData.visitsPerPatient.toFixed(1)}
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.8 }}>
                  average
                </Typography>
              </Card>
            </Grid>
          </Grid>

          {/* Procedures Section */}
          <Typography
            variant="h6"
            fontWeight={700}
            sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}
          >
            <MedicalServicesIcon sx={{ color: 'primary.main' }} /> Procedures
          </Typography>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid size={{ xs: 12, md: 4 }}>
              <Card
                elevation={0}
                sx={{
                  p: 2,
                  bgcolor: 'background.paper',
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 2,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  Total Procedures
                </Typography>
                <Typography variant="h5" fontWeight={700} color="primary.main">
                  {summaryData.totalProcedures}
                </Typography>
              </Card>
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Card
                elevation={0}
                sx={{
                  p: 2,
                  bgcolor: 'background.paper',
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 2,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  Procedure Revenue
                </Typography>
                <Typography variant="h5" fontWeight={700} color="success.main">
                  {formatCurrency(summaryData.procedureRevenue)}
                </Typography>
              </Card>
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Card
                elevation={0}
                sx={{
                  p: 2,
                  bgcolor: 'background.paper',
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 2,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  Avg per Procedure
                </Typography>
                <Typography variant="h5" fontWeight={700} color="info.main">
                  {formatCurrency(summaryData.avgPerProcedure)}
                </Typography>
              </Card>
            </Grid>
          </Grid>

          <Grid container spacing={3} sx={{ mb: 4 }}>
            {/* Top Procedures Chart */}
            <Grid size={{ xs: 12, md: 6 }}>
              <ChartCard
                title="Top 5 Procedures"
                subtitle="Most performed procedures in period"
                data={summaryData.topProceduresChart}
              />
            </Grid>
            {/* Procedure Breakdown Table */}
            <Grid size={{ xs: 12, md: 6 }}>
              <Card sx={{ borderRadius: 3 }}>
                <CardContent sx={{ p: 0 }}>
                  <Box sx={{ p: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
                    <Typography variant="subtitle1" fontWeight={700}>
                      Procedure Breakdown
                    </Typography>
                  </Box>
                  <Box sx={{ p: 2 }}>
                    {summaryData.procedureBreakdown.length === 0 ? (
                      <Box sx={{ py: 3, textAlign: 'center' }}>
                        <Typography color="text.secondary">No procedures in this period</Typography>
                      </Box>
                    ) : (
                      <TableContainer sx={{ maxHeight: 300 }}>
                        <Table size="small">
                          <TableHead>
                            <TableRow>
                              <TableCell
                                sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}
                              >
                                Procedure
                              </TableCell>
                              <TableCell
                                align="center"
                                sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}
                              >
                                Count
                              </TableCell>
                              <TableCell
                                align="right"
                                sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}
                              >
                                Revenue
                              </TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {summaryData.procedureBreakdown.map((proc, index) => (
                              <TableRow key={index}>
                                <TableCell>
                                  <Typography variant="body2" fontWeight={500}>
                                    {proc.name}
                                  </Typography>
                                </TableCell>
                                <TableCell align="center">
                                  <Chip label={proc.count} size="small" />
                                </TableCell>
                                <TableCell align="right">
                                  <Typography fontWeight={600} color="success.main">
                                    {formatCurrency(proc.revenue)}
                                  </Typography>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    )}
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          </Grid>

          {/* Payments Section */}
          <Typography
            variant="h6"
            fontWeight={700}
            sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}
          >
            <AccountBalanceIcon sx={{ color: 'success.main' }} /> Payments
          </Typography>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid size={{ xs: 6, md: 3 }}>
              <Card
                elevation={0}
                sx={{
                  p: 2,
                  bgcolor: 'background.paper',
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 2,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  Total Billed
                </Typography>
                <Typography variant="h5" fontWeight={700} color="primary.main">
                  {formatCurrency(summaryData.totalBilled)}
                </Typography>
              </Card>
            </Grid>
            <Grid size={{ xs: 6, md: 3 }}>
              <Card
                elevation={0}
                sx={{
                  p: 2,
                  bgcolor: 'background.paper',
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 2,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  Total Collected
                </Typography>
                <Typography variant="h5" fontWeight={700} color="success.main">
                  {formatCurrency(summaryData.totalCollected)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatCurrency(summaryData.patientCollected)} patients ·{' '}
                  {formatCurrency(summaryData.insuranceCollected)} insurance
                </Typography>
              </Card>
            </Grid>
            <Grid size={{ xs: 6, md: 3 }}>
              <Card
                elevation={0}
                sx={{
                  p: 2,
                  bgcolor: 'background.paper',
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 2,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  Outstanding
                </Typography>
                <Typography variant="h5" fontWeight={700} color="error.main">
                  {formatCurrency(summaryData.outstanding)}
                </Typography>
              </Card>
            </Grid>
            <Grid size={{ xs: 6, md: 3 }}>
              <Card
                elevation={0}
                sx={{
                  p: 2,
                  bgcolor: 'background.paper',
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 2,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  Collection Rate
                </Typography>
                <Typography variant="h5" fontWeight={700} color="info.main">
                  {summaryData.collectionRate.toFixed(1)}%
                </Typography>
              </Card>
            </Grid>
          </Grid>

          {/* Insurance had no place in the monthly summary at all, so a clinic
              billing insurers could not see in one place what it had claimed,
              been paid, or was still waiting on. */}
          {summaryData.insuranceBilled > 0 && (
            <Grid container spacing={2} sx={{ mb: 2 }}>
              <Grid size={{ xs: 6, md: 4 }}>
                <Card
                  elevation={0}
                  sx={{
                    p: 2,
                    bgcolor: 'background.paper',
                    border: '1px solid',
                    borderColor: 'divider',
                    borderRadius: 2,
                  }}
                >
                  <Typography variant="caption" color="text.secondary">
                    Billed to insurance
                  </Typography>
                  <Typography variant="h5" fontWeight={700} color="primary.main">
                    {formatCurrency(summaryData.insuranceBilled)}
                  </Typography>
                </Card>
              </Grid>
              <Grid size={{ xs: 6, md: 4 }}>
                <Card
                  elevation={0}
                  sx={{
                    p: 2,
                    bgcolor: 'background.paper',
                    border: '1px solid',
                    borderColor: 'divider',
                    borderRadius: 2,
                  }}
                >
                  <Typography variant="caption" color="text.secondary">
                    Paid by insurance
                  </Typography>
                  <Typography variant="h5" fontWeight={700} color="success.main">
                    {formatCurrency(summaryData.insuranceCollected)}
                  </Typography>
                </Card>
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <Card
                  elevation={0}
                  sx={{
                    p: 2,
                    bgcolor: 'background.paper',
                    border: '1px solid',
                    borderColor: 'divider',
                    borderRadius: 2,
                  }}
                >
                  <Typography variant="caption" color="text.secondary">
                    Still owed by insurance
                  </Typography>
                  <Typography variant="h5" fontWeight={700} color="error.main">
                    {formatCurrency(summaryData.insuranceOutstanding)}
                  </Typography>
                </Card>
              </Grid>
            </Grid>
          )}

          {/* Collection by Date Table */}
          <Card sx={{ borderRadius: 3 }}>
            <CardContent sx={{ p: 0 }}>
              <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  Collections by Date
                </Typography>
              </Box>
              <Box sx={{ p: 2 }}>
                {summaryData.collectionByDate.length === 0 ? (
                  <Box sx={{ py: 4, textAlign: 'center' }}>
                    <Typography color="text.secondary">No collections in this period</Typography>
                  </Box>
                ) : (
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>
                          <TableCell align="center" sx={{ fontWeight: 700 }}>
                            Payments
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700 }}>
                            From patients
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700 }}>
                            From insurance
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700 }}>
                            Amount
                          </TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {summaryData.collectionByDate.map((day, index) => (
                          <TableRow key={index}>
                            <TableCell>
                              <Typography variant="body2" fontWeight={500}>
                                {day.date !== 'Unknown'
                                  ? format(parseISO(day.date), 'dd/MM/yyyy')
                                  : 'Unknown'}
                              </Typography>
                            </TableCell>
                            <TableCell align="center">
                              <Chip label={day.count} size="small" color="primary" />
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2" color="text.secondary">
                                {formatCurrency(Number(day.fromPatients || 0))}
                              </Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2" color="primary.main">
                                {formatCurrency(Number(day.fromInsurance || 0))}
                              </Typography>
                            </TableCell>{' '}
                            <TableCell align="right">
                              <Typography fontWeight={600} color="success.main">
                                {formatCurrency(day.collected)}
                              </Typography>
                            </TableCell>
                          </TableRow>
                        ))}
                        <TableRow
                          sx={{
                            bgcolor: 'background.paper',
                            border: '1px solid',
                            borderColor: 'divider',
                          }}
                        >
                          <TableCell>
                            <Typography variant="body2" fontWeight={700}>
                              Total
                            </Typography>
                          </TableCell>
                          <TableCell align="center">
                            <Typography fontWeight={700}>
                              {summaryData.collectionByDate.reduce((sum, d) => sum + d.count, 0)}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Typography fontWeight={700} color="text.secondary">
                              {formatCurrency(
                                summaryData.collectionByDate.reduce(
                                  (sum, d) => sum + (d.fromPatients || 0),
                                  0
                                )
                              )}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Typography fontWeight={700} color="primary.main">
                              {formatCurrency(
                                summaryData.collectionByDate.reduce(
                                  (sum, d) => sum + (d.fromInsurance || 0),
                                  0
                                )
                              )}
                            </Typography>
                          </TableCell>{' '}
                          <TableCell align="right">
                            <Typography fontWeight={700} color="success.main">
                              {formatCurrency(
                                summaryData.collectionByDate.reduce(
                                  (sum, d) => sum + d.collected,
                                  0
                                )
                              )}
                            </Typography>
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </Box>
            </CardContent>
          </Card>
        </motion.div>
      )}
    </motion.div>
  );
}

export default Reports;
