import React, { useState } from 'react';
import { clickable } from '../../utils/clickable';
import RestoreIcon from '@mui/icons-material/Restore';
import ArchiveIcon from '@mui/icons-material/Archive';
import {
  Avatar,
  Box,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Typography,
} from '@mui/material';
import PersonIcon from '@mui/icons-material/Person';
import PhoneIcon from '@mui/icons-material/Phone';
import EmailIcon from '@mui/icons-material/Email';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import DeleteIcon from '@mui/icons-material/Delete';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import MedicationIcon from '@mui/icons-material/Medication';
import PrintIcon from '@mui/icons-material/Print';
import EventIcon from '@mui/icons-material/Event';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { formatCurrency } from '../../utils/currency';

// Generate consistent color based on name
const avatarColors = [
  { bg: '#0ea5e9', shadow: 'rgba(14, 165, 233, 0.3)' },
  { bg: '#8b5cf6', shadow: 'rgba(139, 92, 246, 0.3)' },
  { bg: '#10b981', shadow: 'rgba(16, 185, 129, 0.3)' },
  { bg: '#f59e0b', shadow: 'rgba(245, 158, 11, 0.3)' },
  { bg: '#ec4899', shadow: 'rgba(236, 72, 153, 0.3)' },
  { bg: '#14b8a6', shadow: 'rgba(20, 184, 166, 0.3)' },
];

const getAvatarColor = (name) => {
  const index = name ? name.charCodeAt(0) % avatarColors.length : 0;
  return avatarColors[index];
};

function PatientCard({
  patient,
  onClick,
  onDelete,
  onRestore,
  onDeleteForever,
  onAddProcedure,
  onAddPrescription,
  onAddAppointment,
  onPrint,
  isSelected,
  onSelectToggle,
}) {
  const [anchorEl, setAnchorEl] = useState(null);
  const menuOpen = Boolean(anchorEl);

  const initials = `${patient.first_name?.[0] || ''}${patient.last_name?.[0] || ''}`.toUpperCase();
  const avatarColor = getAvatarColor(patient.first_name);

  const handleMenuClick = (event) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = (event) => {
    if (event) event.stopPropagation();
    setAnchorEl(null);
  };

  const handleAction = (action) => (event) => {
    event.stopPropagation();
    handleMenuClose();
    if (action) action(patient);
  };

  return (
    <Card
      {...clickable(onClick, `Open ${patient.first_name} ${patient.last_name}`)}
      sx={{
        cursor: 'pointer',
        height: '100%',
        borderRadius: 3,
        position: 'relative',
        overflow: 'hidden',
        transition: 'all 0.25s ease',
        border: isSelected ? '2px solid #6366f1' : '1px solid transparent',
        boxShadow: isSelected ? '0 0 0 3px rgba(99,102,241,0.15)' : undefined,
        '&:hover': {
          transform: 'translateY(-4px)',
          boxShadow: isSelected
            ? '0 0 0 3px rgba(99,102,241,0.15), 0 12px 24px -8px rgba(0,0,0,0.12)'
            : '0 12px 24px -8px rgba(0, 0, 0, 0.12)',
          borderColor: isSelected ? '#6366f1' : 'divider',
          '& .patient-select-checkbox': { opacity: 1 },
        },
      }}
    >
      {/* Selection checkbox */}
      {onSelectToggle && (
        <Box
          className="patient-select-checkbox"
          sx={{
            position: 'absolute',
            top: 8,
            left: 8,
            zIndex: 2,
            opacity: isSelected ? 1 : 0,
            transition: 'opacity 0.15s',
          }}
          {...clickable((e) => {
            e.stopPropagation();
            onSelectToggle(patient.id);
          })}
        >
          <Checkbox
            checked={!!isSelected}
            size="small"
            sx={{ p: 0.25, bgcolor: 'background.paper', borderRadius: 1, boxShadow: 1 }}
          />
        </Box>
      )}

      {/* Top accent line */}
      <Box
        sx={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          background: `linear-gradient(90deg, ${avatarColor.bg} 0%, ${avatarColor.bg}88 100%)`,
        }}
      />

      <CardContent sx={{ p: 2.5, pt: 3 }}>
        <Stack spacing={2}>
          {/* Header with avatar and name */}
          <Stack direction="row" spacing={2} alignItems="center">
            <Avatar
              sx={{
                bgcolor: avatarColor.bg,
                width: 50,
                height: 50,
                fontSize: 17,
                fontWeight: 700,
                boxShadow: `0 4px 12px ${avatarColor.shadow}`,
              }}
            >
              {initials || <PersonIcon />}
            </Avatar>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                variant="subtitle1"
                sx={{
                  lineHeight: 1.3,
                  fontWeight: 700,
                  color: 'text.primary',
                }}
                noWrap
              >
                {patient.first_name} {patient.last_name}
              </Typography>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Chip
                  label={patient.patient_code || `#${patient.id}`}
                  size="small"
                  sx={{
                    height: 20,
                    fontSize: 10,
                    fontWeight: 700,
                    bgcolor: 'primary.softBorder',
                    color: 'primary.dark',
                    fontFamily: 'monospace',
                  }}
                />
                <Typography variant="caption" color="text.secondary">
                  Last visit: {patient.last_visit || 'Never'}
                </Typography>
              </Stack>
            </Box>
            <IconButton
              size="small"
              onClick={handleMenuClick}
              sx={{
                color: 'text.disabled',
                transition: 'all 0.2s',
                '&:hover': { color: avatarColor.bg, bgcolor: `${avatarColor.bg}15` },
              }}
            >
              <MoreVertIcon sx={{ fontSize: 20 }} />
            </IconButton>

            {/* Quick Actions Menu */}
            <Menu
              anchorEl={anchorEl}
              open={menuOpen}
              onClose={handleMenuClose}
              onClick={(e) => e.stopPropagation()}
              transformOrigin={{ horizontal: 'right', vertical: 'top' }}
              anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
              PaperProps={{
                sx: {
                  minWidth: 200,
                  borderRadius: 2,
                  boxShadow: '0 10px 40px rgba(0,0,0,0.15)',
                  mt: 0.5,
                },
              }}
            >
              <MenuItem onClick={handleAction(onClick)} sx={{ py: 1.25 }}>
                <ListItemIcon>
                  <OpenInNewIcon fontSize="small" sx={{ color: 'info.main' }} />
                </ListItemIcon>
                <ListItemText>View Details</ListItemText>
              </MenuItem>
              <Divider sx={{ my: 0.5 }} />
              <MenuItem onClick={handleAction(onAddProcedure)} sx={{ py: 1.25 }}>
                <ListItemIcon>
                  <MedicalServicesIcon fontSize="small" sx={{ color: 'success.main' }} />
                </ListItemIcon>
                <ListItemText>Add Procedure</ListItemText>
              </MenuItem>
              <MenuItem onClick={handleAction(onAddPrescription)} sx={{ py: 1.25 }}>
                <ListItemIcon>
                  <MedicationIcon fontSize="small" sx={{ color: 'primary.main' }} />
                </ListItemIcon>
                <ListItemText>Add Prescription</ListItemText>
              </MenuItem>
              <MenuItem onClick={handleAction(onAddAppointment)} sx={{ py: 1.25 }}>
                <ListItemIcon>
                  <EventIcon fontSize="small" sx={{ color: 'warning.main' }} />
                </ListItemIcon>
                <ListItemText>Book Appointment</ListItemText>
              </MenuItem>
              <MenuItem onClick={handleAction(onPrint)} sx={{ py: 1.25 }}>
                <ListItemIcon>
                  <PrintIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                </ListItemIcon>
                <ListItemText>Print Summary</ListItemText>
              </MenuItem>
              <Divider sx={{ my: 0.5 }} />
              {onRestore && (
                <MenuItem onClick={handleAction(onRestore)} sx={{ py: 1.25 }}>
                  <ListItemIcon>
                    <RestoreIcon fontSize="small" sx={{ color: 'success.main' }} />
                  </ListItemIcon>
                  <ListItemText>Restore Patient</ListItemText>
                </MenuItem>
              )}
              {onDelete && (
                <MenuItem onClick={handleAction(onDelete)} sx={{ py: 1.25, color: 'warning.main' }}>
                  <ListItemIcon>
                    <ArchiveIcon fontSize="small" sx={{ color: 'warning.main' }} />
                  </ListItemIcon>
                  <ListItemText>Archive Patient</ListItemText>
                </MenuItem>
              )}
              {onDeleteForever && (
                <MenuItem
                  onClick={handleAction(onDeleteForever)}
                  sx={{ py: 1.25, color: 'error.main' }}
                >
                  <ListItemIcon>
                    <DeleteIcon fontSize="small" color="error" />
                  </ListItemIcon>
                  <ListItemText>Delete Permanently</ListItemText>
                </MenuItem>
              )}
            </Menu>
          </Stack>

          {/* Contact info and status chips */}
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {patient.outstanding_balance > 0 && (
              <Chip
                label={`${formatCurrency(patient.outstanding_balance)} due`}
                size="small"
                sx={{
                  backgroundColor: 'warning.softBorder',
                  color: 'warning.dark',
                  fontWeight: 600,
                  fontSize: 11,
                  height: 24,
                }}
              />
            )}
            {patient.phone && (
              <Chip
                icon={<PhoneIcon sx={{ fontSize: 13 }} />}
                label={patient.phone}
                variant="outlined"
                size="small"
                sx={{
                  height: 24,
                  fontSize: 11,
                  borderColor: 'divider',
                  color: 'text.secondary',
                  '& .MuiChip-icon': { color: 'text.disabled' },
                }}
              />
            )}
            {patient.email && !patient.phone && (
              <Chip
                icon={<EmailIcon sx={{ fontSize: 13 }} />}
                label={patient.email}
                variant="outlined"
                size="small"
                sx={{
                  height: 24,
                  fontSize: 11,
                  borderColor: 'divider',
                  color: 'text.secondary',
                  maxWidth: 160,
                  '& .MuiChip-icon': { color: 'text.disabled' },
                  '& .MuiChip-label': { overflow: 'hidden', textOverflow: 'ellipsis' },
                }}
              />
            )}
          </Stack>

          {/* Patient Tags */}
          {(() => {
            const tags = patient.tags
              ? Array.isArray(patient.tags)
                ? patient.tags
                : JSON.parse(patient.tags || '[]')
              : [];
            return tags.length > 0 ? (
              <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                {tags.slice(0, 3).map((tag, index) => (
                  <Chip
                    key={index}
                    label={tag}
                    size="small"
                    sx={{
                      height: 22,
                      fontSize: 10,
                      fontWeight: 600,
                      bgcolor: 'primary.softBorder',
                      color: 'primary.dark',
                    }}
                  />
                ))}
                {tags.length > 3 && (
                  <Chip
                    label={`+${tags.length - 3}`}
                    size="small"
                    sx={{
                      height: 22,
                      fontSize: 10,
                      fontWeight: 600,
                      bgcolor: 'action.hover',
                      color: 'text.secondary',
                    }}
                  />
                )}
              </Stack>
            ) : null;
          })()}
        </Stack>
      </CardContent>
    </Card>
  );
}

export default PatientCard;
