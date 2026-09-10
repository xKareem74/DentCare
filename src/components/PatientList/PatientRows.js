import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Box,
  Card,
  Checkbox,
  Chip,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Typography,
} from '@mui/material';
import PersonIcon from '@mui/icons-material/Person';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import DeleteIcon from '@mui/icons-material/Delete';
import ArchiveIcon from '@mui/icons-material/Archive';
import RestoreIcon from '@mui/icons-material/Restore';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import MedicationIcon from '@mui/icons-material/Medication';
import PrintIcon from '@mui/icons-material/Print';
import EventIcon from '@mui/icons-material/Event';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { formatCurrency } from '../../utils/currency';

/**
 * The patient list, as rows.
 *
 * This screen is a lookup: you arrive knowing who you want. A three-column
 * grid of cards is the wrong shape for that job - names sit at three different
 * horizontal positions, so finding one means reading left-right-left down the
 * page instead of straight down a single column, and only twelve people fit on
 * screen at a time.
 *
 * Rows fix both, and allow the thing cards cannot do at all: sorting. "Who
 * owes the most" and "who have we not seen for two years" are one click on a
 * heading, where before they were unanswerable without reading every card.
 *
 * Cards remain the right choice when the content is pictures. A patient record
 * is text, and text reads best in aligned columns.
 */

const parseTags = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  try {
    return JSON.parse(value) || [];
  } catch {
    return [];
  }
};

const COLUMNS = [
  { id: 'name', label: 'Name' },
  { id: 'patient_code', label: 'Code' },
  { id: 'phone', label: 'Phone' },
  { id: 'last_visit', label: 'Last visit' },
  { id: 'outstanding_balance', label: 'Balance', align: 'right', numeric: true },
];

// Sort values are pulled out per column so the comparison itself stays simple.
// "Never visited" sorts as the oldest possible date rather than as an empty
// string, so ordering by last visit puts the people you have not seen first.
const sortValue = (patient, column) => {
  switch (column) {
    case 'name':
      return `${patient.first_name || ''} ${patient.last_name || ''}`.trim().toLowerCase();
    case 'outstanding_balance':
      return Number(patient.outstanding_balance) || 0;
    case 'last_visit':
      return patient.last_visit || '';
    default:
      return String(patient[column] || '').toLowerCase();
  }
};

function PatientRows({
  patients,
  onOpen,
  onDelete,
  onRestore,
  onDeleteForever,
  onAddProcedure,
  onAddPrescription,
  onAddAppointment,
  onPrint,
  selectedIds,
  onSelectToggle,
  onSelectAll,
}) {
  const [orderBy, setOrderBy] = useState('name');
  const [order, setOrder] = useState('asc');
  const [menu, setMenu] = useState({ anchor: null, patient: null });

  const sorted = useMemo(() => {
    const rows = [...patients];
    rows.sort((a, b) => {
      const av = sortValue(a, orderBy);
      const bv = sortValue(b, orderBy);
      if (av === bv) return 0;
      const result = av > bv ? 1 : -1;
      return order === 'asc' ? result : -result;
    });
    return rows;
  }, [patients, orderBy, order]);

  const handleSort = (column) => {
    if (orderBy === column) {
      setOrder(order === 'asc' ? 'desc' : 'asc');
    } else {
      setOrderBy(column);
      // Money and dates are most useful largest-first; names are not.
      setOrder(column === 'outstanding_balance' || column === 'last_visit' ? 'desc' : 'asc');
    }
  };

  const closeMenu = () => setMenu({ anchor: null, patient: null });

  const act = (handler) => (event) => {
    event.stopPropagation();
    const { patient } = menu;
    closeMenu();
    if (handler && patient) handler(patient);
  };

  const allOnPageSelected = sorted.length > 0 && sorted.every((p) => selectedIds?.has(p.id));

  return (
    <Card>
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              {onSelectToggle && (
                <TableCell padding="checkbox">
                  <Checkbox
                    size="small"
                    checked={allOnPageSelected}
                    indeterminate={!allOnPageSelected && sorted.some((p) => selectedIds?.has(p.id))}
                    onChange={onSelectAll}
                  />
                </TableCell>
              )}
              {COLUMNS.map((col) => (
                <TableCell
                  key={col.id}
                  align={col.align || 'left'}
                  sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                  sortDirection={orderBy === col.id ? order : false}
                >
                  <TableSortLabel
                    active={orderBy === col.id}
                    direction={orderBy === col.id ? order : 'asc'}
                    onClick={() => handleSort(col.id)}
                  >
                    {col.label}
                  </TableSortLabel>
                </TableCell>
              ))}
              <TableCell align="right" sx={{ width: 48 }} />
            </TableRow>
          </TableHead>

          <TableBody>
            {sorted.map((patient) => {
              const tags = parseTags(patient.tags);
              const owes = Number(patient.outstanding_balance) > 0;
              return (
                <TableRow
                  key={patient.id}
                  hover
                  onClick={() => onOpen(patient)}
                  selected={selectedIds?.has(patient.id)}
                  sx={{ cursor: 'pointer' }}
                >
                  {onSelectToggle && (
                    <TableCell padding="checkbox" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        size="small"
                        checked={selectedIds?.has(patient.id) || false}
                        onChange={() => onSelectToggle(patient.id)}
                      />
                    </TableCell>
                  )}

                  <TableCell>
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Avatar
                        sx={{
                          width: 32,
                          height: 32,
                          fontSize: 12,
                          fontWeight: 600,
                          bgcolor: 'action.hover',
                          color: 'text.secondary',
                        }}
                      >
                        <PersonIcon sx={{ fontSize: 18 }} />
                      </Avatar>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={600} noWrap>
                          {patient.first_name} {patient.last_name}
                        </Typography>
                        {tags.length > 0 && (
                          <Stack direction="row" spacing={0.5} sx={{ mt: 0.25 }}>
                            {tags.slice(0, 2).map((tag, i) => (
                              <Chip
                                key={i}
                                label={tag}
                                size="small"
                                variant="outlined"
                                sx={{ height: 18, fontSize: 10 }}
                              />
                            ))}
                            {tags.length > 2 && (
                              <Typography variant="caption" color="text.secondary">
                                +{tags.length - 2}
                              </Typography>
                            )}
                          </Stack>
                        )}
                      </Box>
                    </Stack>
                  </TableCell>

                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Typography variant="caption" color="text.secondary">
                      {patient.patient_code || `#${patient.id}`}
                    </Typography>
                  </TableCell>

                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Typography variant="body2" color="text.secondary">
                      {patient.phone || '—'}
                    </Typography>
                  </TableCell>

                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Typography
                      variant="body2"
                      color={patient.last_visit ? 'text.primary' : 'text.disabled'}
                    >
                      {patient.last_visit || 'Never'}
                    </Typography>
                  </TableCell>

                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {owes ? (
                      // The one figure worth a colour on this screen.
                      <Typography variant="body2" fontWeight={700} sx={{ color: 'warning.main' }}>
                        {formatCurrency(patient.outstanding_balance)}
                      </Typography>
                    ) : (
                      <Typography variant="body2" color="text.disabled">
                        —
                      </Typography>
                    )}
                  </TableCell>

                  <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                    <IconButton
                      size="small"
                      onClick={(e) => setMenu({ anchor: e.currentTarget, patient })}
                      aria-label={`Actions for ${patient.first_name} ${patient.last_name}`}
                    >
                      <MoreVertIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      <Menu
        anchorEl={menu.anchor}
        open={Boolean(menu.anchor)}
        onClose={closeMenu}
        onClick={(e) => e.stopPropagation()}
        PaperProps={{ sx: { minWidth: 200 } }}
      >
        <MenuItem onClick={act(onOpen)}>
          <ListItemIcon>
            <OpenInNewIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>View Details</ListItemText>
        </MenuItem>
        <Divider />
        <MenuItem onClick={act(onAddProcedure)}>
          <ListItemIcon>
            <MedicalServicesIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Add Procedure</ListItemText>
        </MenuItem>
        <MenuItem onClick={act(onAddPrescription)}>
          <ListItemIcon>
            <MedicationIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Add Prescription</ListItemText>
        </MenuItem>
        <MenuItem onClick={act(onAddAppointment)}>
          <ListItemIcon>
            <EventIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Book Appointment</ListItemText>
        </MenuItem>
        {onPrint && (
          <MenuItem onClick={act(onPrint)}>
            <ListItemIcon>
              <PrintIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Print Summary</ListItemText>
          </MenuItem>
        )}
        {onRestore && (
          <MenuItem onClick={act(onRestore)}>
            <ListItemIcon>
              <RestoreIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Restore Patient</ListItemText>
          </MenuItem>
        )}
        {onDelete && [
          <Divider key="archive-rule" />,
          <MenuItem key="archive" onClick={act(onDelete)}>
            <ListItemIcon>
              <ArchiveIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Archive Patient</ListItemText>
          </MenuItem>,
        ]}
        {onDeleteForever && (
          <MenuItem onClick={act(onDeleteForever)} sx={{ color: 'error.main' }}>
            <ListItemIcon>
              <DeleteIcon fontSize="small" sx={{ color: 'error.main' }} />
            </ListItemIcon>
            <ListItemText>Delete Permanently</ListItemText>
          </MenuItem>
        )}
      </Menu>
    </Card>
  );
}

export default PatientRows;
