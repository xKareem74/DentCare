import React, { useEffect, useState, useCallback } from 'react';
import { currencySymbol, formatCurrency } from '../../utils/currency';
import { useStatusStyles } from '../../theme/statusTokens';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Menu,
  MenuItem,
  Snackbar,
  Stack,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import { format, parseISO, isValid } from 'date-fns';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  getTreatmentPlansAsync,
  addTreatmentPlan,
  updateTreatmentPlan,
  deleteTreatmentPlan,
  addBillingItemAsync,
  getBillingForTreatmentAsync,
  getDentalChartAsync,
  getProcedureTemplatesAsync,
  getPatientByIdAsync,
} from '../../services/database';
import { loadPriceLists, priceForProcedure } from '../Settings/PriceListManagement';
import { syncChartCondition as syncChartConditionShared } from '../../services/chartSync';
import { getChartCondition } from '../../data/procedures';
import { downloadPDF } from '../../utils/pdfUtils';
import ConfirmDialog from '../Common/ConfirmDialog';
import { niceDate } from '../../utils/niceDate';
import PlanStep, { teethText } from './PlanStep';
import Section from './Section';
import TreatmentEditor from './TreatmentEditor';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import { pdfFileName } from '../../utils/documentName';

// What each status is called. The colours used to live here too, as literal
// hexes — a fourth copy of a status palette, which stayed light-mode blue and
// green whatever theme the rest of the screen was in. They come from
// statusTokens now; only the words are local.
const statusConfig = {
  pending: { label: 'Not started' },
  in_progress: { label: 'Started' },
  completed: { label: 'Finished' },
  cancelled: { label: 'Cancelled' },
};

// Status order for auto-sorting (in_progress first, then pending, then completed/cancelled)
const statusOrder = { in_progress: 0, pending: 1, completed: 2, cancelled: 3 };

/**
 * The date to print against a plan step.
 *
 * Work that has been done is dated by when it was done; work still to come is
 * dated by when it is planned for. The printed plan used to show the planned
 * date on every row, so a sheet handed to a patient said a crown was due in
 * January when it had been fitted in March.
 */
export function planRowDate(step) {
  const done = step.status === 'completed' || step.status === 'in_progress';
  const value = (done && step.date_performed) || step.planned_date;
  if (!value) return '-';
  const parsed = parseISO(value);
  return isValid(parsed) ? format(parsed, 'dd/MM/yyyy') : value;
}

// Per-tooth completion selector sub-component
function TeethCompleteSelector({ pendingTeeth, onComplete, onCancel }) {
  const [checkedTeeth, setCheckedTeeth] = React.useState(new Set());

  const handleToggle = (tooth) => {
    const newChecked = new Set(checkedTeeth);
    if (newChecked.has(tooth)) {
      newChecked.delete(tooth);
    } else {
      newChecked.add(tooth);
    }
    setCheckedTeeth(newChecked);
  };

  const handleSelectAll = () => {
    setCheckedTeeth(new Set(pendingTeeth));
  };

  return (
    <Box>
      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        {pendingTeeth.map((tooth) => (
          <Chip
            key={tooth}
            label={`Tooth ${tooth}`}
            size="small"
            onClick={() => handleToggle(tooth)}
            sx={{
              cursor: 'pointer',
              fontWeight: 600,
              bgcolor: checkedTeeth.has(tooth) ? 'success.main' : 'action.hover',
              color: checkedTeeth.has(tooth) ? 'success.contrastText' : 'text.primary',
              border: '1px solid',
              borderColor: checkedTeeth.has(tooth) ? 'success.main' : 'divider',
              transition: 'all 0.15s',
              '&:hover': {
                bgcolor: checkedTeeth.has(tooth) ? 'success.dark' : 'divider',
              },
            }}
          />
        ))}
      </Stack>
      <Stack direction="row" spacing={1} justifyContent="flex-end">
        <Button size="small" variant="text" onClick={handleSelectAll}>
          Select All
        </Button>
        <Button size="small" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          size="small"
          variant="contained"
          color="success"
          disabled={checkedTeeth.size === 0}
          onClick={() => onComplete(Array.from(checkedTeeth))}
        >
          Complete {checkedTeeth.size > 0 ? `(${checkedTeeth.size})` : ''}
        </Button>
      </Stack>
    </Box>
  );
}

// Enough to see the recent work without scrolling past years of it.
const HISTORY_SHOWN = 5;

function TreatmentPlan({ patientId, patientName, onAddNote }) {
  // One shared definition — see src/theme/statusTokens.js.
  const getTreatmentStyles = useStatusStyles().treatment;
  const { clinicInfo } = useClinicInfoContext();
  const [planSteps, setPlanSteps] = useState([]);
  const [procedureHistory, setProcedureHistory] = useState([]);
  const [dentalChart, setDentalChart] = useState({});
  // The patient's tags decide which price list applies. Held here rather than
  // fetched inside the picker's onChange: the list of procedures has to show
  // the price this patient will actually be charged, and it cannot wait until
  // after they have chosen. Showing the standard price and then changing it on
  // click is how the wrong figure got quoted over the phone.
  const [patientTags, setPatientTags] = useState([]);
  // The clinic's price lists, loaded once. They come from the database now, so
  // a list made at the desk applies on every device instead of only that one.
  const [priceLists, setPriceLists] = useState([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const patient = await getPatientByIdAsync(patientId);
      if (cancelled) return;
      const raw = patient?.tags;
      const tags = Array.isArray(raw) ? raw : JSON.parse(raw || '[]');
      setPatientTags(Array.isArray(tags) ? tags : []);
    })().catch(() => setPatientTags([]));
    return () => {
      cancelled = true;
    };
  }, [patientId]);

  useEffect(() => {
    loadPriceLists()
      .then(setPriceLists)
      .catch(() => setPriceLists([]));
  }, []);

  const priceFor = useCallback(
    (procedure) => {
      if (!procedure) return 0;
      const override = priceForProcedure(priceLists, procedure.code, patientTags);
      return override !== null ? override : procedure.cost || 0;
    },
    [priceLists, patientTags]
  );

  // One dialog, opened in whichever mode the button meant.
  const [editor, setEditor] = useState({ open: false, mode: 'planned', step: null });
  const [deleteDialog, setDeleteDialog] = useState({ open: false, id: null, type: null });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [showHistory, setShowHistory] = useState(false);
  const [planMenu, setPlanMenu] = useState(null);
  const [procedures, setProcedures] = useState([]);

  // The component already holds every procedure template in state, so looking
  // one up does not need a database round trip.
  const templateForCode = (code) => procedures.find((p) => p.code === code) || null;

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Per-tooth completion dialog
  const [teethCompleteDialog, setTeethCompleteDialog] = useState({ open: false, step: null });

  const loadData = useCallback(async () => {
    const allPlans = await getTreatmentPlansAsync(patientId);
    // Separate active plan steps from completed procedures (history)
    const steps = allPlans.filter((p) => p.type === 'step' || !p.type);
    const history = allPlans.filter((p) => p.type === 'procedure');

    // Sort steps by order
    steps.sort((a, b) => (a.step_order || 0) - (b.step_order || 0));
    // Sort history by date
    history.sort(
      (a, b) =>
        new Date(b.date_performed || b.created_at) - new Date(a.date_performed || a.created_at)
    );

    setPlanSteps(steps);
    setProcedureHistory(history);

    // Load dental chart for tooth references
    const chart = await getDentalChartAsync(patientId);
    setDentalChart(chart || {});

    // Load procedure templates from database
    const procs = await getProcedureTemplatesAsync();
    setProcedures(procs);
  }, [patientId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handle drag end for reordering steps
  const handleDragEnd = (event) => {
    const { active, over } = event;

    if (active.id !== over?.id) {
      const oldIndex = planSteps.findIndex((step) => step.id === active.id);
      const newIndex = planSteps.findIndex((step) => step.id === over.id);

      const newSteps = arrayMove(planSteps, oldIndex, newIndex);
      setPlanSteps(newSteps);

      // Update step_order in database
      newSteps.forEach((step, index) => {
        updateTreatmentPlan(step.id, { ...step, step_order: index });
      });

      setSnackbar({ open: true, message: 'Steps reordered', severity: 'success' });
    }
  };

  // Auto-sort steps by status
  const handleAutoSort = () => {
    const sortedSteps = [...planSteps].sort((a, b) => {
      const orderA = statusOrder[a.status] ?? 1;
      const orderB = statusOrder[b.status] ?? 1;
      return orderA - orderB;
    });

    setPlanSteps(sortedSteps);

    // Update step_order in database
    sortedSteps.forEach((step, index) => {
      updateTreatmentPlan(step.id, { ...step, step_order: index });
    });

    setSnackbar({ open: true, message: 'Steps sorted by status', severity: 'success' });
  };

  const syncChartCondition = (condition, teeth) =>
    syncChartConditionShared(patientId, condition, teeth);

  const openEditor = (mode = 'planned', step = null) => setEditor({ open: true, mode, step });

  /**
   * Save treatment, planned or already done.
   *
   * One handler where there were two, because the difference between them was
   * never really about saving — it was about what the date means and whether
   * anything gets charged. Both of those now arrive as arguments.
   *
   * The charge is whatever was typed in the dialog, and only if it was asked
   * for. Logging completed work used to bill automatically, with no tick box
   * and no confirmation: the first anyone knew of it was a snackbar saying the
   * patient had been charged.
   */
  const handleSaveTreatment = async (data, { addCharge, chargeAmount } = {}) => {
    const isDone = data.type === 'procedure';
    const editing = editor.step;

    const record = {
      ...data,
      status: isDone ? 'completed' : data.status || 'pending',
      step_order: editing ? editing.step_order : planSteps.length,
    };

    let treatmentPlanId = editing?.id || null;
    if (editing) {
      updateTreatmentPlan(editing.id, record);
    } else {
      // Awaited for its id, so the charge below records which treatment it came
      // from — that link is what lets Reports total production from what was
      // actually billed rather than from an estimate.
      treatmentPlanId = await addTreatmentPlan(patientId, record);
    }

    if (addCharge && chargeAmount > 0) {
      const codePart = data.procedure_code ? `${data.procedure_code} - ` : '';
      const teethPart = data.teeth ? ` (Teeth: ${data.teeth})` : '';
      await addBillingItemAsync(patientId, {
        description: `${codePart}${data.procedure_name || 'Treatment'}${teethPart}`,
        amount: chargeAmount,
        treatment_plan_id: treatmentPlanId || null,
        service_date: data.date_performed || data.planned_date || null,
      });
    }

    const template = templateForCode(data.procedure_code);
    await syncChartCondition(
      getChartCondition(data.procedure_code, template?.chart_condition),
      data.teeth
    );

    setEditor({ open: false, mode: 'planned', step: null });
    setSnackbar({
      open: true,
      message: editing
        ? 'Treatment updated'
        : isDone
          ? addCharge && chargeAmount > 0
            ? 'Work logged and charged'
            : 'Work logged'
          : 'Added to the treatment plan',
      severity: 'success',
    });
    loadData();
  };

  const handleCompleteStep = async (step) => {
    // Check if step has multiple teeth for per-tooth completion
    const teethList = step.teeth
      ? step.teeth
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];
    if (teethList.length > 1) {
      // Open per-tooth completion dialog
      setTeethCompleteDialog({ open: true, step });
      return;
    }

    // Single tooth or no teeth - complete normally.
    //
    // Pressing Complete is the moment the work was done, so that is the date
    // it gets. Nothing used to set one: a planned step carries a planned_date
    // and no date_performed, and completing it left that empty. The step then
    // fell back to created_at — the day it was added to the plan — so a crown
    // planned in January and fitted in March counted as January's production,
    // and its charge reached billing with no service date at all.
    //
    // A date already on the step wins: work logged for a specific day, or a
    // date corrected by hand, is not overwritten by when the button was
    // pressed.
    const performedOn = step.date_performed || format(new Date(), 'yyyy-MM-dd');
    updateTreatmentPlan(step.id, {
      ...step,
      status: 'completed',
      date_performed: performedOn,
    });

    // Has this step already been charged for?
    //
    // Nothing used to ask. Completing a step raised a charge every time, so a
    // step completed twice — reopened to correct a note, marked done again —
    // billed the patient twice for one crown, with nothing on screen saying
    // why. An empty list can also mean the database was unreachable, so this
    // only ever suppresses a charge on a positive answer.
    let alreadyBilled = [];
    if (step.cost) {
      alreadyBilled = await getBillingForTreatmentAsync(step.id);
    }

    if (step.cost && alreadyBilled.length === 0) {
      await addBillingItemAsync(patientId, {
        description: `${step.procedure_code || ''} - ${step.procedure_name || 'Treatment'}${step.teeth ? ` (Teeth: ${step.teeth})` : ''}`,
        amount: step.cost,
        treatment_plan_id: step.id,
        service_date: performedOn,
      });
    }

    const completedTemplate = templateForCode(step.procedure_code);
    const chartCondition = getChartCondition(
      step.procedure_code,
      completedTemplate?.chart_condition
    );
    await syncChartCondition(chartCondition, step.teeth);

    setSnackbar({
      open: true,
      message: !step.cost
        ? 'Step completed'
        : alreadyBilled.length > 0
          ? 'Step completed — it was already charged for, so no new charge was added'
          : 'Step completed and added to billing',
      severity: 'success',
    });
    loadData();
  };

  // Handle completing individual teeth
  const handleCompleteTeeth = async (step, teethToComplete) => {
    const teethList = step.teeth
      ? step.teeth
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];
    const existingStatus = step.teeth_status
      ? typeof step.teeth_status === 'string'
        ? JSON.parse(step.teeth_status)
        : step.teeth_status
      : {};

    // Mark selected teeth as completed
    const newStatus = { ...existingStatus };
    teethToComplete.forEach((t) => {
      newStatus[t] = 'completed';
    });

    const completedTeeth = teethList.filter((t) => newStatus[t] === 'completed');
    const allDone = completedTeeth.length >= teethList.length;

    // Calculate per-tooth cost for billing
    const unitCost = teethList.length > 0 ? (parseFloat(step.cost) || 0) / teethList.length : 0;
    const billingAmount = unitCost * teethToComplete.length;

    // The day these teeth were done. Same reasoning as completing a step
    // outright, with one difference: a step done over several visits keeps the
    // first date, because that is when the step started and each visit's charge
    // is dated separately below.
    const performedOn = step.date_performed || format(new Date(), 'yyyy-MM-dd');
    const chargedOn = format(new Date(), 'yyyy-MM-dd');

    // Add billing for completed teeth.
    //
    // Several charges against one step is correct here, unlike completing a
    // step outright: each covers a different tooth. They all carry the step's
    // id, so production still adds up to the work it came from.
    if (billingAmount > 0) {
      await addBillingItemAsync(patientId, {
        description: `${step.procedure_code || ''} - ${step.procedure_name || 'Treatment'} (Teeth: ${teethToComplete.join(', ')})`,
        amount: billingAmount,
        treatment_plan_id: step.id,
        service_date: chargedOn,
      });
    }

    // Update chart condition for completed teeth
    const completedTemplate = templateForCode(step.procedure_code);
    const chartCondition = getChartCondition(
      step.procedure_code,
      completedTemplate?.chart_condition
    );
    await syncChartCondition(chartCondition, teethToComplete.join(', '));

    // Update step
    updateTreatmentPlan(step.id, {
      ...step,
      teeth_status: JSON.stringify(newStatus),
      status: allDone ? 'completed' : 'in_progress',
      date_performed: performedOn,
    });

    setTeethCompleteDialog({ open: false, step: null });
    setSnackbar({
      open: true,
      message: allDone
        ? 'All teeth completed! Step marked as done.'
        : `${teethToComplete.length} teeth completed (${completedTeeth.length}/${teethList.length})`,
      severity: 'success',
    });
    loadData();
  };

  const handleStartStep = async (step) => {
    await updateTreatmentPlan(step.id, { ...step, status: 'in_progress' });
    setSnackbar({ open: true, message: 'Step started', severity: 'info' });
    loadData();
  };

  const handleDeleteConfirm = async () => {
    if (deleteDialog.id) {
      // Capture what it charted before it goes, so the condition can be
      // cleared if nothing else plans it.
      const removed = planSteps.find((i) => i.id === deleteDialog.id);
      const removedCondition = removed
        ? getChartCondition(
            removed.procedure_code,
            templateForCode(removed.procedure_code)?.chart_condition
          )
        : null;

      deleteTreatmentPlan(deleteDialog.id);

      if (removedCondition && removed?.teeth) {
        await syncChartCondition(removedCondition, removed.teeth);
      }
      setSnackbar({
        open: true,
        message: `${deleteDialog.type === 'step' ? 'Step' : 'Procedure'} deleted`,
        severity: 'info',
      });
    }
    setDeleteDialog({ open: false, id: null, type: null });
    loadData();
  };

  // Generate Treatment Plan PDF
  const generateTreatmentPlanPDF = async () => {
    const totalCost = planSteps
      .filter((item) => item.status !== 'cancelled')
      .reduce((sum, item) => sum + parseFloat(item.cost || 0), 0);
    const completedCount = planSteps.filter((i) => i.status === 'completed').length;
    const pendingCount = planSteps.filter(
      (i) => i.status === 'pending' || i.status === 'in_progress'
    ).length;

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; padding: 20px; color: #333; }
          .header { text-align: center; margin-bottom: 20px; border-bottom: 2px solid #4338CA; padding-bottom: 15px; }
          .header h1 { color: #4338CA; margin: 0; font-size: 24px; }
          .header p { margin: 5px 0; color: #666; font-size: 12px; }
          .patient-info { background: #F6F6F8; padding: 15px; border-radius: 8px; margin-bottom: 20px; }
          .patient-info h3 { margin: 0 0 10px 0; color: #1F2229; }
          .summary { display: flex; justify-content: space-between; margin-bottom: 20px; }
          .summary-item { text-align: center; padding: 10px; background: #E4E5E9; border-radius: 8px; flex: 1; margin: 0 5px; }
          .summary-item .value { font-size: 20px; font-weight: bold; color: #4338CA; }
          .summary-item .label { font-size: 11px; color: #5B616E; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; }
          th { background: #4338CA; color: white; padding: 10px; text-align: left; font-size: 12px; }
          td { padding: 10px; border-bottom: 1px solid #E4E5E9; font-size: 12px; }
          tr:nth-child(even) { background: #F6F6F8; }
          .status { padding: 3px 8px; border-radius: 12px; font-size: 10px; font-weight: 600; }
          .status-completed { background: #dcfce7; color: #16a34a; }
          .status-pending { background: #f1f5f9; color: #5B616E; }
          .status-in_progress { background: #dbeafe; color: #2563eb; }
          .status-cancelled { background: #fee2e2; color: #dc2626; }
          .footer { margin-top: 30px; text-align: center; font-size: 10px; color: #8A909C; border-top: 1px solid #E4E5E9; padding-top: 15px; }
          .total-row { font-weight: bold; background: #EEECFB !important; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicInfo.name || 'Dental Clinic'}</h1>
          <p>${clinicInfo.address || ''}</p>
          <p>${clinicInfo.phone || ''} ${clinicInfo.email ? '• ' + clinicInfo.email : ''}</p>
        </div>

        <div class="patient-info">
          <h3>Treatment Plan for: ${patientName}</h3>
          <p>Generated: ${format(new Date(), 'd MMMM yyyy')}</p>
        </div>

        <div class="summary">
          <div class="summary-item">
            <div class="value">${planSteps.length}</div>
            <div class="label">Total Steps</div>
          </div>
          <div class="summary-item">
            <div class="value">${completedCount}</div>
            <div class="label">Completed</div>
          </div>
          <div class="summary-item">
            <div class="value">${pendingCount}</div>
            <div class="label">Pending</div>
          </div>
          <div class="summary-item">
            <div class="value">${formatCurrency(totalCost)}</div>
            <div class="label">Total Cost</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Procedure</th>
              <th>Teeth</th>
              <th>Status</th>
              <th>Date</th>
              <th style="text-align: right;">Cost</th>
            </tr>
          </thead>
          <tbody>
            ${planSteps
              .map(
                (step, index) => `
              <tr>
                <td>${index + 1}</td>
                <td>
                  <strong>${step.procedure_name || 'Treatment'}</strong>
                  ${step.procedure_code ? `<br><small style="color: #5B616E;">${step.procedure_code}</small>` : ''}
                </td>
                <td>${step.teeth || '-'}</td>
                <td>
                  <span class="status status-${step.status}">
                    ${statusConfig[step.status]?.label || step.status}
                  </span>
                </td>
                <td>${planRowDate(step)}</td>
                <td style="text-align: right;">${step.cost ? currencySymbol() + parseFloat(step.cost).toFixed(2) : '-'}</td>
              </tr>
            `
              )
              .join('')}
            <tr class="total-row">
              <td colspan="5" style="text-align: right;"><strong>Total Estimated Cost:</strong></td>
              <td style="text-align: right;"><strong>${formatCurrency(totalCost)}</strong></td>
            </tr>
          </tbody>
        </table>

        <div class="footer">
          <p>This treatment plan is an estimate and may change based on clinical findings.</p>
          <p>Generated by DentCare</p>
        </div>
      </body>
      </html>
    `;

    try {
      const filename = pdfFileName('Treatment Plan', patientName);
      await downloadPDF(html, filename);
      setSnackbar({ open: true, message: 'Treatment plan exported to PDF', severity: 'success' });
    } catch (error) {
      setSnackbar({ open: true, message: 'Failed to export PDF', severity: 'error' });
    }
  };

  // Calculate stats
  const completedSteps = planSteps.filter((s) => s.status === 'completed').length;
  // Cancelled work is neither left to do nor going to be paid for.
  const activeSteps = planSteps.filter((s) => s.status !== 'cancelled');
  const totalCost = activeSteps.reduce((sum, s) => sum + (parseFloat(s.cost) || 0), 0);

  return (
    <Box>
      <Stack spacing={3}>
        <Section
          title="Treatment plan"
          hint={
            planSteps.length > 0
              ? `${completedSteps} of ${activeSteps.length} finished, ${formatCurrency(totalCost)} in all`
              : undefined
          }
          actions={
            <>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => openEditor('planned')}
              >
                Add treatment
              </Button>
              <Button variant="outlined" onClick={() => openEditor('done')}>
                Record finished work
              </Button>
              {planSteps.length > 0 && (
                <IconButton
                  aria-label="More for this plan"
                  aria-haspopup="menu"
                  onClick={(e) => setPlanMenu(e.currentTarget)}
                >
                  <MoreVertIcon />
                </IconButton>
              )}
            </>
          }
        >
          {planSteps.length === 0 ? (
            <Typography color="text.secondary">Nothing is planned yet.</Typography>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={planSteps.map((s) => s.id)}
                strategy={verticalListSortingStrategy}
              >
                <Stack spacing={1.25}>
                  {planSteps.map((step, index) => (
                    <PlanStep
                      key={step.id}
                      step={step}
                      number={index + 1}
                      status={{
                        ...(statusConfig[step.status] || statusConfig.pending),
                        ...getTreatmentStyles(step.status),
                      }}
                      // The same rule the printed plan uses, so the card and the
                      // sheet never disagree about a date.
                      date={planRowDate(step) === '-' ? '' : planRowDate(step)}
                      onEdit={() =>
                        openEditor(step.type === 'procedure' ? 'done' : 'planned', step)
                      }
                      onDelete={() => setDeleteDialog({ open: true, id: step.id, type: 'step' })}
                      onStart={() => handleStartStep(step)}
                      onComplete={() => handleCompleteStep(step)}
                      onCancel={async () => {
                        await updateTreatmentPlan(step.id, { ...step, status: 'cancelled' });
                        setSnackbar({
                          open: true,
                          message: 'Treatment cancelled',
                          severity: 'info',
                        });
                        loadData();
                      }}
                      onAddNote={onAddNote}
                    />
                  ))}
                </Stack>
              </SortableContext>
            </DndContext>
          )}
        </Section>

        {procedureHistory.length > 0 && (
          <Section title="Other finished work" hint="Recorded without being planned first.">
            {(showHistory ? procedureHistory : procedureHistory.slice(0, HISTORY_SHOWN)).map(
              (proc) => (
                <Stack
                  key={proc.id}
                  direction="row"
                  spacing={1.5}
                  alignItems="center"
                  sx={{ py: 1.25, borderTop: '1px solid', borderColor: 'divider' }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography dir="auto" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                      {proc.procedure_name}
                    </Typography>
                    <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
                      {[
                        niceDate(proc.date_performed),
                        teethText(proc),
                        proc.cost ? formatCurrency(proc.cost) : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Typography>
                    {proc.notes && (
                      <Typography dir="auto" sx={{ fontSize: 14 }}>
                        {proc.notes}
                      </Typography>
                    )}
                  </Box>
                  <IconButton
                    aria-label={`Delete ${proc.procedure_name || 'treatment'}`}
                    onClick={() => setDeleteDialog({ open: true, id: proc.id, type: 'procedure' })}
                  >
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Stack>
              )
            )}
            {procedureHistory.length > HISTORY_SHOWN && (
              <Button onClick={() => setShowHistory(!showHistory)} aria-expanded={showHistory}>
                {showHistory ? 'Show fewer' : `Show all ${procedureHistory.length}`}
              </Button>
            )}
          </Section>
        )}
      </Stack>
      <Menu anchorEl={planMenu} open={Boolean(planMenu)} onClose={() => setPlanMenu(null)}>
        <MenuItem
          onClick={() => {
            setPlanMenu(null);
            handleAutoSort();
          }}
        >
          Put unfinished work first
        </MenuItem>
        <MenuItem
          onClick={() => {
            setPlanMenu(null);
            generateTreatmentPlanPDF();
          }}
        >
          Save as PDF
        </MenuItem>
      </Menu>

      {/* One dialog for treatment, planned or already done. There were two,
          asking for the same six things and doing opposite things with money. */}
      <TreatmentEditor
        open={editor.open}
        initialMode={editor.mode}
        step={editor.step}
        procedures={procedures}
        priceFor={priceFor}
        priceLists={priceLists}
        patientTags={patientTags}
        dentalChart={dentalChart}
        pendingSteps={planSteps}
        onClose={() => setEditor({ open: false, mode: 'planned', step: null })}
        onSave={handleSaveTreatment}
        onCompleteStepInstead={(step) => {
          setEditor({ open: false, mode: 'planned', step: null });
          handleCompleteStep(step);
        }}
      />

      {/* The tooth picker moved inside TreatmentEditor with the form it
          belongs to. It used to be steered by a `target` flag naming which of
          the two dialogs had opened it. */}

      {/* Per-Tooth Completion Dialog */}
      <Dialog
        open={teethCompleteDialog.open}
        onClose={() => setTeethCompleteDialog({ open: false, step: null })}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          <Stack direction="row" spacing={1} alignItems="center">
            <CheckCircleIcon sx={{ color: 'success.dark' }} />
            <span>Complete Teeth</span>
          </Stack>
        </DialogTitle>
        <DialogContent>
          {teethCompleteDialog.step &&
            (() => {
              const step = teethCompleteDialog.step;
              const teethList = step.teeth
                ? step.teeth
                    .split(',')
                    .map((t) => t.trim())
                    .filter(Boolean)
                : [];
              const existingStatus = step.teeth_status
                ? typeof step.teeth_status === 'string'
                  ? JSON.parse(step.teeth_status)
                  : step.teeth_status
                : {};
              const completedCount = teethList.filter(
                (t) => existingStatus[t] === 'completed'
              ).length;
              const pendingTeeth = teethList.filter((t) => existingStatus[t] !== 'completed');

              return (
                <Stack spacing={2} sx={{ mt: 1 }}>
                  <Alert severity="info" sx={{ fontSize: 13 }}>
                    {step.procedure_name} - Select teeth to mark as completed
                  </Alert>

                  <Box>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ mb: 1, display: 'block' }}
                    >
                      Progress: {completedCount}/{teethList.length} teeth completed
                    </Typography>
                    <LinearProgress
                      variant="determinate"
                      value={teethList.length > 0 ? (completedCount / teethList.length) * 100 : 0}
                      sx={{
                        height: 8,
                        borderRadius: 4,
                        bgcolor: 'action.hover',
                        '& .MuiLinearProgress-bar': { bgcolor: 'success.dark', borderRadius: 4 },
                      }}
                    />
                  </Box>

                  <Typography variant="subtitle2" fontWeight={600}>
                    Already Completed:
                  </Typography>
                  <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                    {teethList
                      .filter((t) => existingStatus[t] === 'completed')
                      .map((tooth) => (
                        <Chip
                          key={tooth}
                          label={`Tooth ${tooth}`}
                          size="small"
                          icon={<CheckCircleIcon sx={{ fontSize: 14 }} />}
                          sx={{
                            bgcolor: 'success.softBorder',
                            color: 'success.dark',
                            fontWeight: 600,
                          }}
                        />
                      ))}
                    {completedCount === 0 && (
                      <Typography variant="caption" color="text.secondary">
                        None yet
                      </Typography>
                    )}
                  </Stack>

                  {pendingTeeth.length > 0 && (
                    <>
                      <Typography variant="subtitle2" fontWeight={600}>
                        Select teeth to complete:
                      </Typography>
                      <TeethCompleteSelector
                        pendingTeeth={pendingTeeth}
                        onComplete={(selectedTeeth) => handleCompleteTeeth(step, selectedTeeth)}
                        onCancel={() => setTeethCompleteDialog({ open: false, step: null })}
                      />
                    </>
                  )}

                  {pendingTeeth.length === 0 && (
                    <Alert severity="success">All teeth have been completed!</Alert>
                  )}
                </Stack>
              );
            })()}
        </DialogContent>
        {teethCompleteDialog.step &&
          (() => {
            const step = teethCompleteDialog.step;
            const teethList = step.teeth
              ? step.teeth
                  .split(',')
                  .map((t) => t.trim())
                  .filter(Boolean)
              : [];
            const existingStatus = step.teeth_status
              ? typeof step.teeth_status === 'string'
                ? JSON.parse(step.teeth_status)
                : step.teeth_status
              : {};
            const pendingTeeth = teethList.filter((t) => existingStatus[t] !== 'completed');
            if (pendingTeeth.length === 0) {
              return (
                <DialogActions sx={{ p: 2 }}>
                  <Button onClick={() => setTeethCompleteDialog({ open: false, step: null })}>
                    Close
                  </Button>
                </DialogActions>
              );
            }
            return null;
          })()}
      </Dialog>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, id: null, type: null })}
        onConfirm={handleDeleteConfirm}
        title={`Delete ${deleteDialog.type === 'step' ? 'Step' : 'Procedure'}`}
        message={`Are you sure you want to delete this ${deleteDialog.type}? This action cannot be undone.`}
        confirmText="Delete"
        variant="danger"
      />

      {/* Snackbar */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setSnackbar({ ...snackbar, open: false })}
          severity={snackbar.severity}
          variant="filled"
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default TreatmentPlan;
