import React, { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { formatCurrency } from '../../utils/currency';

const listTeeth = (teeth) =>
  String(teeth || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

const readStatus = (value) => {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value) || {};
  } catch {
    return {};
  }
};

/** "Teeth 14, 15", and how many are done once some are. */
export function teethText(step) {
  const teeth = listTeeth(step.teeth);
  if (teeth.length === 0) return '';
  const status = readStatus(step.teeth_status);
  const done = teeth.filter((t) => status[t] === 'completed').length;
  const progress = done > 0 && done < teeth.length ? ` (${done} of ${teeth.length} done)` : '';
  return `${teeth.length === 1 ? 'Tooth' : 'Teeth'} ${teeth.join(', ')}${progress}`;
}

/**
 * One treatment on the plan: what it is, and the one thing to do next.
 *
 * Everything else is in the menu. Five small icons in a row meant the button
 * that finishes a treatment sat a few pixels from the one that deletes it.
 */
function PlanStep({
  step,
  number,
  status,
  date,
  onStart,
  onComplete,
  onEdit,
  onCancel,
  onDelete,
  onAddNote,
}) {
  const [menu, setMenu] = useState(null);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: step.id,
  });
  const done = step.status === 'completed';
  const open = step.status === 'pending' || step.status === 'in_progress';
  const name = step.procedure_name || 'Treatment';
  const details = [teethText(step), step.cost ? formatCurrency(step.cost) : '', date]
    .filter(Boolean)
    .join(' · ');
  const choose = (action) => () => {
    setMenu(null);
    action();
  };

  return (
    <Paper
      ref={setNodeRef}
      elevation={isDragging ? 8 : 0}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      sx={{
        position: 'relative',
        zIndex: isDragging ? 1 : 'auto',
        p: 1.5,
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <IconButton
          size="small"
          aria-label={`Move ${name}`}
          {...attributes}
          {...listeners}
          sx={{ cursor: 'grab', touchAction: 'none', color: 'text.disabled' }}
        >
          <DragIndicatorIcon fontSize="small" />
        </IconButton>
        <Box
          sx={{
            width: 28,
            height: 28,
            mt: 0.25,
            flexShrink: 0,
            borderRadius: '50%',
            // On a phone the name needs the room more than the number does.
            display: done ? 'grid' : { xs: 'none', sm: 'grid' },
            placeItems: 'center',
            fontSize: 14,
            fontWeight: 700,
            bgcolor: done ? 'success.soft' : 'action.hover',
            color: done ? 'success.dark' : 'text.secondary',
          }}
        >
          {done ? <CheckIcon sx={{ fontSize: 18 }} /> : number}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography dir="auto" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
              {name}
            </Typography>
            {/* A finished step has its tick, and one not started needs nothing. */}
            {(step.status === 'in_progress' || step.status === 'cancelled') && (
              <Chip
                size="small"
                label={status.label}
                sx={{ bgcolor: status.bg, color: status.color }}
              />
            )}
          </Stack>
          {details && (
            <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{details}</Typography>
          )}
          {step.notes && (
            <Typography dir="auto" sx={{ fontSize: 14, mt: 0.5 }}>
              {step.notes}
            </Typography>
          )}
        </Box>
        {step.status === 'pending' && (
          <Button variant="outlined" onClick={onStart}>
            Start
          </Button>
        )}
        {step.status === 'in_progress' && (
          <Button variant="contained" onClick={onComplete}>
            Finish
          </Button>
        )}
        <IconButton
          aria-label={`More for ${name}`}
          aria-haspopup="menu"
          onClick={(e) => setMenu(e.currentTarget)}
        >
          <MoreVertIcon fontSize="small" />
        </IconButton>
      </Stack>
      <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
        {step.status === 'pending' && (
          <MenuItem onClick={choose(onComplete)}>Mark as finished</MenuItem>
        )}
        <MenuItem onClick={choose(onEdit)}>Edit</MenuItem>
        {done && step.procedure_code && onAddNote && (
          <MenuItem onClick={choose(() => onAddNote(step.procedure_code))}>
            Write clinical note
          </MenuItem>
        )}
        {open && <MenuItem onClick={choose(onCancel)}>Cancel this treatment</MenuItem>}
        <MenuItem onClick={choose(onDelete)} sx={{ color: 'error.main' }}>
          Delete
        </MenuItem>
      </Menu>
    </Paper>
  );
}

export default PlanStep;
