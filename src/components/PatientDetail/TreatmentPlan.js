import React, { useEffect, useState, useCallback } from 'react';
import { currencySymbol, formatCurrency } from '../../utils/currency';
import { useStatusStyles } from '../../theme/statusTokens';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  LinearProgress,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import HistoryIcon from '@mui/icons-material/History';
import EventIcon from '@mui/icons-material/Event';
import LinkIcon from '@mui/icons-material/Link';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import NoteAltIcon from '@mui/icons-material/NoteAlt';
import SortIcon from '@mui/icons-material/Sort';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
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
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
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
import EmptyState from '../Common/EmptyState';
import TeethPickerDialog from '../Common/TeethPickerDialog';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import DateField from '../Common/DateField';
import { pdfFileName } from '../../utils/documentName';

// What each status is called. The colours used to live here too, as literal
// hexes — a fourth copy of a status palette, which stayed light-mode blue and
// green whatever theme the rest of the screen was in. They come from
// statusTokens now; only the words are local.
const statusConfig = {
  pending: { label: 'Pending' },
  in_progress: { label: 'In Progress' },
  completed: { label: 'Completed' },
  cancelled: { label: 'Cancelled' },
};

// Status order for auto-sorting (in_progress first, then pending, then completed/cancelled)
const statusOrder = { in_progress: 0, pending: 1, completed: 2, cancelled: 3 };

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

// Sortable Step Item component
function SortableStepItem({
  step,
  index,
  status,
  teeth,
  isCompleted,
  isInProgress,
  onEdit,
  onDelete,
  onStart,
  onComplete,
  onCancel,
  onAddNote,
  formatDate,
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: step.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 1000 : 'auto',
  };

  return (
    <Paper
      ref={setNodeRef}
      style={style}
      elevation={isDragging ? 8 : 0}
      sx={{
        p: 2,
        borderRadius: 2,
        border: '1px solid',
        // Tinted by state through the palette, so a completed step reads green
        // on a white page and on a dark one. These were fixed pastel hexes,
        // which is a pale card glowing out of a dark screen.
        borderColor: isCompleted
          ? 'success.softBorder'
          : isInProgress
            ? 'info.softBorder'
            : 'divider',
        bgcolor: isCompleted ? 'success.soft' : isInProgress ? 'info.soft' : 'action.hover',
        position: 'relative',
        transition: 'all 0.2s ease',
      }}
    >
      {/* Drag Handle */}
      <Box
        {...attributes}
        {...listeners}
        sx={{
          position: 'absolute',
          left: -28,
          top: '50%',
          transform: 'translateY(-50%)',
          cursor: 'grab',
          color: 'text.disabled',
          '&:hover': { color: 'text.secondary' },
          '&:active': { cursor: 'grabbing' },
        }}
      >
        <DragIndicatorIcon fontSize="small" />
      </Box>

      {/* Step Number Badge */}
      <Box
        sx={{
          position: 'absolute',
          left: -12,
          top: '50%',
          transform: 'translateY(-50%)',
          width: 24,
          height: 24,
          borderRadius: '50%',
          bgcolor: isCompleted ? 'success.main' : isInProgress ? 'info.main' : 'text.disabled',
          color: 'white',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 12,
          fontWeight: 700,
          boxShadow: 1,
        }}
      >
        {isCompleted ? <CheckCircleIcon sx={{ fontSize: 16 }} /> : index + 1}
      </Box>

      <Box sx={{ ml: 2 }}>
        {/* Header Row */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="flex-start"
          sx={{ mb: 1 }}
        >
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
              <Typography variant="subtitle1" fontWeight={600}>
                {step.procedure_name || 'Treatment Step'}
              </Typography>
              {step.procedure_code && (
                <Chip
                  label={step.procedure_code}
                  size="small"
                  sx={{ fontSize: 10, height: 20, bgcolor: 'divider' }}
                />
              )}
            </Stack>
          </Box>

          {/* Action Buttons - Always Visible */}
          <Stack direction="row" spacing={0.5} alignItems="center">
            {/* Status Action Buttons */}
            {step.status === 'pending' && (
              <Tooltip title="Start">
                <IconButton size="small" onClick={onStart} sx={{ color: 'info.main' }}>
                  <PlayArrowIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
            {(step.status === 'pending' || step.status === 'in_progress') && (
              <Tooltip title="Complete">
                <IconButton size="small" onClick={onComplete} sx={{ color: 'success.dark' }}>
                  <CheckCircleIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
            {step.status !== 'cancelled' && step.status !== 'completed' && (
              <Tooltip title="Cancel">
                <IconButton size="small" onClick={onCancel} sx={{ color: 'error.dark' }}>
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
            <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
            <Tooltip title="Edit">
              <IconButton size="small" onClick={onEdit}>
                <EditIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Delete">
              <IconButton size="small" color="error" onClick={onDelete}>
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            {isCompleted && step.procedure_code && onAddNote && (
              <>
                <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
                <Tooltip title="Add Clinical Note">
                  <IconButton
                    size="small"
                    onClick={() => onAddNote(step.procedure_code)}
                    sx={{ color: 'primary.main' }}
                  >
                    <NoteAltIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </>
            )}
          </Stack>
        </Stack>

        {/* Info Chips Row */}
        <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ mb: 1.5, gap: 0.5 }}>
          <Chip
            label={status.label}
            size="small"
            sx={{
              bgcolor: status.bg,
              color: status.color,
              fontSize: 11,
              height: 22,
              fontWeight: 600,
            }}
          />
          {step.cost && (
            <Chip
              label={`${formatCurrency(step.cost)}`}
              size="small"
              sx={{ bgcolor: 'success.soft', color: 'success.dark', fontSize: 11, height: 22 }}
            />
          )}
          {step.planned_date && (
            <Chip
              icon={<EventIcon sx={{ fontSize: 12 }} />}
              label={formatDate(step.planned_date)}
              size="small"
              sx={{ fontSize: 11, height: 22 }}
              variant="outlined"
            />
          )}
        </Stack>

        {/* Linked Teeth */}
        {teeth.length > 0 && (
          <Stack
            direction="row"
            spacing={0.5}
            alignItems="center"
            flexWrap="wrap"
            sx={{ mb: 1, gap: 0.5 }}
          >
            <LinkIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
            <Typography variant="caption" color="text.secondary">
              Teeth:
            </Typography>
            {teeth.map((t, i) => {
              const teethStatus = step.teeth_status
                ? typeof step.teeth_status === 'string'
                  ? JSON.parse(step.teeth_status)
                  : step.teeth_status
                : {};
              const isDone = teethStatus[t.number] === 'completed';
              return (
                <Chip
                  key={i}
                  label={t.number}
                  size="small"
                  icon={isDone ? <CheckCircleIcon sx={{ fontSize: 12 }} /> : undefined}
                  sx={{
                    height: 22,
                    fontSize: 11,
                    bgcolor: isDone
                      ? 'success.soft'
                      : t.condition !== 'healthy'
                        ? 'warning.soft'
                        : 'action.hover',
                    color: isDone
                      ? 'success.dark'
                      : t.condition !== 'healthy'
                        ? 'warning.dark'
                        : 'text.primary',
                  }}
                />
              );
            })}
            {/* Per-tooth progress */}
            {(() => {
              const teethList = step.teeth
                ? step.teeth
                    .split(',')
                    .map((t) => t.trim())
                    .filter(Boolean)
                : [];
              if (teethList.length <= 1) return null;
              const teethStatus = step.teeth_status
                ? typeof step.teeth_status === 'string'
                  ? JSON.parse(step.teeth_status)
                  : step.teeth_status
                : {};
              const doneCount = teethList.filter((t) => teethStatus[t] === 'completed').length;
              if (doneCount === 0 && step.status !== 'in_progress') return null;
              return (
                <Chip
                  label={`${doneCount}/${teethList.length}`}
                  size="small"
                  sx={{
                    height: 22,
                    fontSize: 10,
                    fontWeight: 700,
                    bgcolor: doneCount === teethList.length ? 'success.soft' : 'info.soft',
                    color: doneCount === teethList.length ? 'success.dark' : 'info.dark',
                  }}
                />
              );
            })()}
          </Stack>
        )}

        {/* Notes */}
        {step.notes && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1, fontStyle: 'italic' }}>
            {step.notes}
          </Typography>
        )}
      </Box>
    </Paper>
  );
}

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

  const [stepDialog, setStepDialog] = useState({ open: false, step: null, isEdit: false });
  const [procedureDialog, setProcedureDialog] = useState({ open: false });
  const [deleteDialog, setDeleteDialog] = useState({ open: false, id: null, type: null });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [showHistory, setShowHistory] = useState(true);
  const [, setActiveStep] = useState(0);
  const [teethPicker, setTeethPicker] = useState({ open: false, target: null });
  const [procedures, setProcedures] = useState([]);

  // The component already holds every procedure template in state, so looking
  // one up does not need a database round trip.
  const templateForCode = (code) => procedures.find((p) => p.code === code) || null;

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Step form state
  const [stepForm, setStepForm] = useState({
    procedure_code: '',
    procedure_name: '',
    teeth: '',
    planned_date: '',
    cost: '',
    unit_cost: '',
    notes: '',
    status: 'pending',
  });

  // Per-tooth completion dialog
  const [teethCompleteDialog, setTeethCompleteDialog] = useState({ open: false, step: null });

  // Procedure form state
  const [procedureForm, setProcedureForm] = useState({
    procedure_code: '',
    procedure_name: '',
    teeth: '',
    date_performed: format(new Date(), 'yyyy-MM-dd'),
    cost: '',
    notes: '',
  });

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

    // Find first non-completed step
    const firstPending = steps.findIndex((s) => s.status !== 'completed');
    setActiveStep(firstPending >= 0 ? firstPending : steps.length);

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

  const handleOpenStepDialog = (step = null) => {
    if (step) {
      const teethCount = step.teeth ? step.teeth.split(',').filter((t) => t.trim()).length : 1;
      const totalCostVal = parseFloat(step.cost) || 0;
      const unitCostVal = teethCount > 1 ? totalCostVal / teethCount : totalCostVal;
      setStepForm({
        procedure_code: step.procedure_code || '',
        procedure_name: step.procedure_name || '',
        teeth: step.teeth || step.tooth || '',
        planned_date: step.planned_date || '',
        cost: step.cost || '',
        unit_cost: unitCostVal || '',
        notes: step.notes || '',
        status: step.status || 'pending',
      });
      setStepDialog({ open: true, step, isEdit: true });
    } else {
      setStepForm({
        procedure_code: '',
        procedure_name: '',
        teeth: '',
        planned_date: '',
        cost: '',
        unit_cost: '',
        notes: '',
        status: 'pending',
      });
      setStepDialog({ open: true, step: null, isEdit: false });
    }
  };

  // Shared with the quick-action path, and it now also clears a condition when
  // the last plan needing it is deleted. See services/chartSync.js.
  const syncChartCondition = (condition, teeth) =>
    syncChartConditionShared(patientId, condition, teeth);

  const handleSaveStep = async () => {
    const stepData = {
      ...stepForm,
      type: 'step',
      step_order: stepDialog.isEdit ? stepDialog.step.step_order : planSteps.length,
    };

    if (stepDialog.isEdit) {
      updateTreatmentPlan(stepDialog.step.id, stepData);

      if (stepForm.teeth) {
        const editTemplate = templateForCode(stepForm.procedure_code);
        const editCondition = getChartCondition(
          stepForm.procedure_code,
          editTemplate?.chart_condition
        );
        await syncChartCondition(editCondition, stepForm.teeth);
      }

      setSnackbar({ open: true, message: 'Step updated', severity: 'success' });
    } else {
      addTreatmentPlan(patientId, stepData);

      const stepTemplate = templateForCode(stepForm.procedure_code);
      const chartCondition = getChartCondition(
        stepForm.procedure_code,
        stepTemplate?.chart_condition
      );
      await syncChartCondition(chartCondition, stepForm.teeth);

      setSnackbar({ open: true, message: 'Step added to treatment plan', severity: 'success' });
    }

    setStepDialog({ open: false, step: null, isEdit: false });
    loadData();
  };

  const handleOpenProcedureDialog = () => {
    setProcedureForm({
      procedure_code: '',
      procedure_name: '',
      teeth: '',
      date_performed: format(new Date(), 'yyyy-MM-dd'),
      cost: '',
      notes: '',
    });
    setProcedureDialog({ open: true });
  };

  const handleSaveProcedure = async () => {
    const procData = {
      ...procedureForm,
      type: 'procedure',
      status: 'completed',
    };

    // Awaited for its id: the charge below records which procedure it came
    // from, which is what lets Reports total production from what was actually
    // billed instead of from the estimate written here.
    const treatmentPlanId = await addTreatmentPlan(patientId, procData);

    // Also add to billing
    if (procedureForm.cost) {
      await addBillingItemAsync(patientId, {
        description: `${procedureForm.procedure_code} - ${procedureForm.procedure_name}${procedureForm.teeth ? ` (Teeth: ${procedureForm.teeth})` : ''}`,
        amount: procedureForm.cost,
        treatment_plan_id: treatmentPlanId || null,
        service_date: procedureForm.date_performed || null,
      });
    }

    const procTemplate = templateForCode(procedureForm.procedure_code);
    const chartCondition = getChartCondition(
      procedureForm.procedure_code,
      procTemplate?.chart_condition
    );
    await syncChartCondition(chartCondition, procedureForm.teeth);

    setProcedureDialog({ open: false });
    setSnackbar({
      open: true,
      message: 'Procedure recorded and added to billing',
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

    // Single tooth or no teeth - complete normally
    updateTreatmentPlan(step.id, { ...step, status: 'completed' });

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
        service_date: step.date_performed || null,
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
        service_date: step.date_performed || null,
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
    const totalCost = planSteps.reduce((sum, item) => sum + parseFloat(item.cost || 0), 0);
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
          .header { text-align: center; margin-bottom: 20px; border-bottom: 2px solid #4F46E5; padding-bottom: 15px; }
          .header h1 { color: #4F46E5; margin: 0; font-size: 24px; }
          .header p { margin: 5px 0; color: #666; font-size: 12px; }
          .patient-info { background: #f8fafc; padding: 15px; border-radius: 8px; margin-bottom: 20px; }
          .patient-info h3 { margin: 0 0 10px 0; color: #1e293b; }
          .summary { display: flex; justify-content: space-between; margin-bottom: 20px; }
          .summary-item { text-align: center; padding: 10px; background: #E2E8F0; border-radius: 8px; flex: 1; margin: 0 5px; }
          .summary-item .value { font-size: 20px; font-weight: bold; color: #4F46E5; }
          .summary-item .label { font-size: 11px; color: #64748b; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; }
          th { background: #4F46E5; color: white; padding: 10px; text-align: left; font-size: 12px; }
          td { padding: 10px; border-bottom: 1px solid #e2e8f0; font-size: 12px; }
          tr:nth-child(even) { background: #f8fafc; }
          .status { padding: 3px 8px; border-radius: 12px; font-size: 10px; font-weight: 600; }
          .status-completed { background: #dcfce7; color: #16a34a; }
          .status-pending { background: #f1f5f9; color: #64748b; }
          .status-in_progress { background: #dbeafe; color: #2563eb; }
          .status-cancelled { background: #fee2e2; color: #dc2626; }
          .footer { margin-top: 30px; text-align: center; font-size: 10px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 15px; }
          .total-row { font-weight: bold; background: #EEF2FF !important; }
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
              <th>Planned Date</th>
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
                  ${step.procedure_code ? `<br><small style="color: #64748b;">${step.procedure_code}</small>` : ''}
                </td>
                <td>${step.teeth || '-'}</td>
                <td>
                  <span class="status status-${step.status}">
                    ${statusConfig[step.status]?.label || step.status}
                  </span>
                </td>
                <td>${step.planned_date ? format(parseISO(step.planned_date), 'dd/MM/yyyy') : '-'}</td>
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

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      const date = parseISO(dateStr);
      return isValid(date) ? format(date, 'dd/MM/yyyy') : dateStr;
    } catch {
      return dateStr;
    }
  };

  const getTeethWithConditions = (teethStr) => {
    if (!teethStr) return [];
    const teethNums = teethStr.split(',').map((t) => t.trim());
    return teethNums.map((tooth) => ({
      number: tooth,
      condition: dentalChart[tooth]?.status || 'healthy',
    }));
  };

  // Calculate stats
  const completedSteps = planSteps.filter((s) => s.status === 'completed').length;
  const totalSteps = planSteps.length;
  const progressPercent = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
  const totalCost = planSteps.reduce((sum, s) => sum + (parseFloat(s.cost) || 0), 0);

  return (
    <Box>
      {/* Treatment Plan Header */}
      <Card
        sx={{
          borderRadius: 3,
          mb: 3,
          background: '#4F46E5',
        }}
      >
        <CardContent sx={{ color: 'white' }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'stretch', md: 'center' }}
            spacing={2}
          >
            <Box>
              <Typography variant="h6" fontWeight={700}>
                Treatment Plan
              </Typography>
              <Typography variant="body2" sx={{ opacity: 0.9 }}>
                {totalSteps} steps • {completedSteps} completed • {formatCurrency(totalCost)}{' '}
                estimated
              </Typography>
            </Box>
            <Stack direction="row" spacing={1}>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => handleOpenStepDialog()}
                sx={{
                  background: 'rgba(255,255,255,0.2) !important',
                  backdropFilter: 'blur(10px)',
                  color: '#ffffff !important',
                  fontWeight: 600,
                  border: '2px solid rgba(255,255,255,0.4)',
                  '& .MuiSvgIcon-root': { color: '#ffffff !important' },
                  '&:hover': {
                    background: 'rgba(255,255,255,0.3) !important',
                    borderColor: 'rgba(255,255,255,0.6)',
                  },
                }}
              >
                Add Step
              </Button>
              <Button
                variant="contained"
                startIcon={<HistoryIcon />}
                onClick={handleOpenProcedureDialog}
                sx={{
                  background: 'rgba(255,255,255,0.2) !important',
                  backdropFilter: 'blur(10px)',
                  color: '#ffffff !important',
                  fontWeight: 600,
                  border: '2px solid rgba(255,255,255,0.4)',
                  '& .MuiSvgIcon-root': { color: '#ffffff !important' },
                  '&:hover': {
                    background: 'rgba(255,255,255,0.3) !important',
                    borderColor: 'rgba(255,255,255,0.6)',
                  },
                }}
              >
                Record Procedure
              </Button>
              {planSteps.length > 0 && (
                <Button
                  variant="contained"
                  startIcon={<PictureAsPdfIcon />}
                  onClick={generateTreatmentPlanPDF}
                  sx={{
                    background: 'rgba(255,255,255,0.2) !important',
                    backdropFilter: 'blur(10px)',
                    color: '#ffffff !important',
                    fontWeight: 600,
                    border: '2px solid rgba(255,255,255,0.4)',
                    '& .MuiSvgIcon-root': { color: '#ffffff !important' },
                    '&:hover': {
                      background: 'rgba(255,255,255,0.3) !important',
                      borderColor: 'rgba(255,255,255,0.6)',
                    },
                  }}
                >
                  Export PDF
                </Button>
              )}
            </Stack>
          </Stack>
          {totalSteps > 0 && (
            <Box sx={{ mt: 2 }}>
              <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                <Typography variant="caption" sx={{ opacity: 0.9 }}>
                  Progress
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.9 }}>
                  {progressPercent}%
                </Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={progressPercent}
                sx={{
                  height: 8,
                  borderRadius: 4,
                  bgcolor: 'rgba(255,255,255,0.2)',
                  '& .MuiLinearProgress-bar': { bgcolor: '#4ade80', borderRadius: 4 },
                }}
              />
            </Box>
          )}
        </CardContent>
      </Card>

      {/* Treatment Steps (Card List View) */}
      {planSteps.length > 0 ? (
        <Card sx={{ borderRadius: 3, mb: 3 }}>
          <CardContent>
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              sx={{ mb: 2 }}
            >
              <Typography variant="h6" fontWeight={600}>
                Treatment Steps
              </Typography>
              <Tooltip title="Auto-sort by status (In Progress → Pending → Completed)">
                <Button
                  size="small"
                  startIcon={<SortIcon />}
                  onClick={handleAutoSort}
                  variant="outlined"
                  sx={{ textTransform: 'none' }}
                >
                  Auto-sort
                </Button>
              </Tooltip>
            </Stack>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={planSteps.map((s) => s.id)}
                strategy={verticalListSortingStrategy}
              >
                <Stack spacing={2}>
                  {planSteps.map((step, index) => {
                    const status = {
                      ...(statusConfig[step.status] || statusConfig.pending),
                      ...getTreatmentStyles(step.status),
                    };
                    const teeth = getTeethWithConditions(step.teeth);
                    const isCompleted = step.status === 'completed';
                    const isInProgress = step.status === 'in_progress';

                    return (
                      <SortableStepItem
                        key={step.id}
                        step={step}
                        index={index}
                        status={status}
                        teeth={teeth}
                        isCompleted={isCompleted}
                        isInProgress={isInProgress}
                        onEdit={() => handleOpenStepDialog(step)}
                        onDelete={() => setDeleteDialog({ open: true, id: step.id, type: 'step' })}
                        onStart={() => handleStartStep(step)}
                        onComplete={() => handleCompleteStep(step)}
                        onCancel={async () => {
                          await updateTreatmentPlan(step.id, { ...step, status: 'cancelled' });
                          setSnackbar({ open: true, message: 'Step cancelled', severity: 'info' });
                          loadData();
                        }}
                        onAddNote={onAddNote}
                        formatDate={formatDate}
                      />
                    );
                  })}
                </Stack>
              </SortableContext>
            </DndContext>
          </CardContent>
        </Card>
      ) : (
        <Card sx={{ borderRadius: 3, mb: 3 }}>
          <CardContent>
            <EmptyState
              type="treatments"
              actionLabel="Add First Step"
              onAction={() => handleOpenStepDialog()}
            />
          </CardContent>
        </Card>
      )}

      {/* Procedure History */}
      <Card sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <HistoryIcon color="action" />
              <Typography variant="h6" fontWeight={600}>
                Procedure History
              </Typography>
              <Chip label={procedureHistory.length} size="small" />
            </Stack>
            <IconButton
              size="small"
              onClick={() => setShowHistory(!showHistory)}
              aria-label={showHistory ? 'Hide procedure history' : 'Show procedure history'}
              aria-expanded={showHistory}
            >
              {showHistory ? <ExpandLessIcon /> : <ExpandMoreIcon />}
            </IconButton>
          </Stack>

          <Collapse in={showHistory}>
            {procedureHistory.length > 0 ? (
              <Stack spacing={1.5}>
                {procedureHistory.map((proc) => (
                  <Paper
                    key={proc.id}
                    elevation={0}
                    sx={{ p: 2, bgcolor: 'background.default', borderRadius: 2 }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                      <Box>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography variant="subtitle2" fontWeight={600}>
                            {proc.procedure_code && `${proc.procedure_code} - `}
                            {proc.procedure_name}
                          </Typography>
                          <Chip
                            label="Completed"
                            size="small"
                            sx={{
                              bgcolor: 'success.softBorder',
                              color: 'success.dark',
                              fontSize: 10,
                              height: 20,
                            }}
                          />
                        </Stack>
                        <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                          {proc.teeth && (
                            <Chip
                              icon={<LinkIcon sx={{ fontSize: 12 }} />}
                              label={`Teeth: ${proc.teeth}`}
                              size="small"
                              variant="outlined"
                              sx={{ fontSize: 11, height: 22 }}
                            />
                          )}
                          <Chip
                            label={formatDate(proc.date_performed)}
                            size="small"
                            variant="outlined"
                            sx={{ fontSize: 11, height: 22 }}
                          />
                          {proc.cost && (
                            <Chip
                              label={`${currencySymbol()}${proc.cost}`}
                              size="small"
                              sx={{
                                bgcolor: 'success.soft',
                                color: 'success.dark',
                                fontSize: 11,
                                height: 22,
                              }}
                            />
                          )}
                        </Stack>
                        {proc.notes && (
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ display: 'block', mt: 0.5 }}
                          >
                            {proc.notes}
                          </Typography>
                        )}
                      </Box>
                      <IconButton
                        aria-label="Delete step"
                        size="small"
                        color="error"
                        onClick={() =>
                          setDeleteDialog({ open: true, id: proc.id, type: 'procedure' })
                        }
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            ) : (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ textAlign: 'center', py: 3 }}
              >
                No procedures recorded yet. Use &quot;Record Procedure&quot; to log completed work.
              </Typography>
            )}
          </Collapse>
        </CardContent>
      </Card>

      {/* Step Dialog */}
      <Dialog
        open={stepDialog.open}
        onClose={() => setStepDialog({ open: false, step: null, isEdit: false })}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>{stepDialog.isEdit ? 'Edit Step' : 'Add Treatment Step'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Autocomplete
              options={procedures}
              getOptionLabel={(option) => (option.code ? `${option.code} - ${option.name}` : '')}
              value={procedures.find((p) => p.code === stepForm.procedure_code) || null}
              onChange={(event, newValue) => {
                if (newValue) {
                  const uc = priceFor(newValue);
                  const teethCount = stepForm.teeth
                    ? stepForm.teeth.split(',').filter((t) => t.trim()).length
                    : 1;
                  setStepForm({
                    ...stepForm,
                    procedure_code: newValue.code,
                    procedure_name: newValue.name,
                    unit_cost: uc,
                    cost: teethCount > 1 ? uc * teethCount : uc,
                  });
                } else {
                  setStepForm({
                    ...stepForm,
                    procedure_code: '',
                    procedure_name: '',
                    unit_cost: '',
                    cost: '',
                  });
                }
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Procedure"
                  placeholder="Search procedures..."
                  size="small"
                />
              )}
              renderOption={(props, option) => (
                <li {...props} key={option.id}>
                  <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                    <Typography variant="body2" fontWeight={600}>
                      {option.code} - {option.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {option.category} • {currencySymbol()}
                      {priceFor(option)}
                      {priceForProcedure(priceLists, option.code, patientTags) !== null && (
                        <Box component="span" sx={{ ml: 0.5, color: 'primary.main' }}>
                          (price list)
                        </Box>
                      )}
                    </Typography>
                  </Box>
                </li>
              )}
              isOptionEqualToValue={(option, value) => option.code === value?.code}
              fullWidth
              freeSolo
              onInputChange={(event, newInputValue, reason) => {
                if (reason === 'input') {
                  setStepForm({ ...stepForm, procedure_name: newInputValue });
                }
              }}
            />

            <Grid container spacing={2}>
              <Grid size={6}>
                <TextField
                  label="Procedure Code"
                  value={stepForm.procedure_code}
                  fullWidth
                  size="small"
                  placeholder="Selected from above"
                  InputProps={{ readOnly: true }}
                />
              </Grid>
              <Grid size={6}>
                <TextField
                  label="Teeth (FDI)"
                  value={stepForm.teeth}
                  onChange={(e) => setStepForm({ ...stepForm, teeth: e.target.value })}
                  placeholder="Click to select teeth"
                  fullWidth
                  size="small"
                  onClick={() => setTeethPicker({ open: true, target: 'step' })}
                  InputProps={{
                    readOnly: true,
                    sx: { cursor: 'pointer' },
                  }}
                />
              </Grid>
            </Grid>

            <Grid container spacing={2}>
              <Grid size={6}>
                <DateField
                  label="Planned Date"
                  InputLabelProps={{ shrink: true }}
                  value={stepForm.planned_date}
                  onChange={(e) => setStepForm({ ...stepForm, planned_date: e.target.value })}
                  fullWidth
                  size="small"
                />
              </Grid>
              <Grid size={6}>
                <TextField
                  label="Estimated Cost ($)"
                  type="number"
                  value={stepForm.cost}
                  onChange={(e) => setStepForm({ ...stepForm, cost: e.target.value })}
                  fullWidth
                  size="small"
                />
                {(() => {
                  const teethCount = stepForm.teeth
                    ? stepForm.teeth.split(',').filter((t) => t.trim()).length
                    : 0;
                  const uc = parseFloat(stepForm.unit_cost) || 0;
                  if (teethCount > 1 && uc > 0) {
                    return (
                      <Typography
                        variant="caption"
                        sx={{ color: 'text.secondary', mt: 0.5, display: 'block' }}
                      >
                        ${uc} x {teethCount} teeth = ${uc * teethCount}
                      </Typography>
                    );
                  }
                  return null;
                })()}
              </Grid>
            </Grid>

            {stepDialog.isEdit && (
              <TextField
                label="Status"
                select
                value={stepForm.status}
                onChange={(e) => setStepForm({ ...stepForm, status: e.target.value })}
                fullWidth
                size="small"
              >
                <MenuItem value="pending">Pending</MenuItem>
                <MenuItem value="in_progress">In Progress</MenuItem>
                <MenuItem value="completed">Completed</MenuItem>
              </TextField>
            )}

            <TextField
              label="Notes"
              value={stepForm.notes}
              onChange={(e) => setStepForm({ ...stepForm, notes: e.target.value })}
              multiline
              rows={2}
              fullWidth
              size="small"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setStepDialog({ open: false, step: null, isEdit: false })}>
            Cancel
          </Button>
          <Button variant="contained" onClick={handleSaveStep}>
            {stepDialog.isEdit ? 'Save Changes' : 'Add Step'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Procedure Dialog */}
      <Dialog
        open={procedureDialog.open}
        onClose={() => setProcedureDialog({ open: false })}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Record Completed Procedure</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info" sx={{ fontSize: 13 }}>
              Record a procedure that was performed today or in the past. This will be added to the
              procedure history and billing.
            </Alert>

            <Autocomplete
              options={procedures}
              getOptionLabel={(option) => (option.code ? `${option.code} - ${option.name}` : '')}
              value={procedures.find((p) => p.code === procedureForm.procedure_code) || null}
              onChange={(event, newValue) => {
                if (newValue) {
                  setProcedureForm({
                    ...procedureForm,
                    procedure_code: newValue.code,
                    procedure_name: newValue.name,
                    cost: priceFor(newValue),
                  });
                } else {
                  setProcedureForm({
                    ...procedureForm,
                    procedure_code: '',
                    procedure_name: '',
                    cost: '',
                  });
                }
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Procedure"
                  placeholder="Search procedures..."
                  size="small"
                />
              )}
              renderOption={(props, option) => (
                <li {...props} key={option.id}>
                  <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                    <Typography variant="body2" fontWeight={600}>
                      {option.code} - {option.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {option.category} • {currencySymbol()}
                      {priceFor(option)}
                      {priceForProcedure(priceLists, option.code, patientTags) !== null && (
                        <Box component="span" sx={{ ml: 0.5, color: 'primary.main' }}>
                          (price list)
                        </Box>
                      )}
                    </Typography>
                  </Box>
                </li>
              )}
              isOptionEqualToValue={(option, value) => option.code === value?.code}
              fullWidth
              freeSolo
              onInputChange={(event, newInputValue, reason) => {
                if (reason === 'input') {
                  setProcedureForm({ ...procedureForm, procedure_name: newInputValue });
                }
              }}
            />

            <Grid container spacing={2}>
              <Grid size={6}>
                <TextField
                  label="Procedure Code"
                  value={procedureForm.procedure_code}
                  fullWidth
                  size="small"
                  placeholder="Selected from above"
                  InputProps={{ readOnly: true }}
                />
              </Grid>
              <Grid size={6}>
                <TextField
                  label="Teeth (FDI)"
                  value={procedureForm.teeth}
                  onChange={(e) => setProcedureForm({ ...procedureForm, teeth: e.target.value })}
                  placeholder="Click to select teeth"
                  fullWidth
                  size="small"
                  onClick={() => setTeethPicker({ open: true, target: 'procedure' })}
                  InputProps={{
                    readOnly: true,
                    sx: { cursor: 'pointer' },
                  }}
                />
              </Grid>
            </Grid>

            <Grid container spacing={2}>
              <Grid size={6}>
                <DateField
                  label="Date Performed"
                  InputLabelProps={{ shrink: true }}
                  value={procedureForm.date_performed}
                  onChange={(e) =>
                    setProcedureForm({ ...procedureForm, date_performed: e.target.value })
                  }
                  fullWidth
                  size="small"
                />
              </Grid>
              <Grid size={6}>
                <TextField
                  label="Cost ($)"
                  type="number"
                  value={procedureForm.cost}
                  onChange={(e) => setProcedureForm({ ...procedureForm, cost: e.target.value })}
                  fullWidth
                  size="small"
                />
              </Grid>
            </Grid>

            <TextField
              label="Notes"
              value={procedureForm.notes}
              onChange={(e) => setProcedureForm({ ...procedureForm, notes: e.target.value })}
              multiline
              rows={2}
              fullWidth
              size="small"
              placeholder="Any notes about the procedure..."
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setProcedureDialog({ open: false })}>Cancel</Button>
          <Button
            variant="contained"
            color="success"
            onClick={handleSaveProcedure}
            disabled={!procedureForm.procedure_name}
          >
            Record Procedure
          </Button>
        </DialogActions>
      </Dialog>

      {/* Teeth Picker Dialog */}
      <TeethPickerDialog
        open={teethPicker.open}
        onClose={() => setTeethPicker({ open: false, target: null })}
        selectedTeeth={teethPicker.target === 'step' ? stepForm.teeth : procedureForm.teeth}
        onSelect={(teeth) => {
          if (teethPicker.target === 'step') {
            const teethCount = teeth ? teeth.split(',').filter((t) => t.trim()).length : 1;
            const uc = stepForm.unit_cost || stepForm.cost || 0;
            setStepForm((prev) => ({
              ...prev,
              teeth,
              unit_cost: uc,
              cost: teethCount > 1 ? parseFloat(uc) * teethCount : uc,
            }));
          } else if (teethPicker.target === 'procedure') {
            setProcedureForm({ ...procedureForm, teeth });
          }
        }}
        dentalChart={dentalChart}
      />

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
