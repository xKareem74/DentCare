import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { currencySymbol } from '../../utils/currency';
import {
  Avatar,
  Box,
  Chip,
  CircularProgress,
  Dialog,
  Divider,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  ListItemAvatar,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { motion, AnimatePresence } from 'framer-motion';
import SearchIcon from '@mui/icons-material/Search';
import PersonIcon from '@mui/icons-material/Person';
import EventIcon from '@mui/icons-material/Event';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import CloseIcon from '@mui/icons-material/Close';
import TrendingFlatIcon from '@mui/icons-material/TrendingFlat';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import PhoneIcon from '@mui/icons-material/Phone';
import EmailIcon from '@mui/icons-material/Email';
import TagIcon from '@mui/icons-material/Tag';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import { useNavigate } from 'react-router-dom';
import { format, parseISO, isValid } from 'date-fns';
import { colors } from '../../theme';

// Check for IPC availability
const hasIPC = typeof window !== 'undefined' && window.electronAPI?.database;

// Result type configurations
const resultTypeConfig = {
  patient: {
    icon: PersonIcon,
    color: colors.primary.main,
    bgColor: colors.primary[50],
    gradient: colors.primary.main,
    label: 'Patient',
  },
  appointment: {
    icon: EventIcon,
    color: colors.secondary.main,
    bgColor: colors.secondary[50],
    gradient: colors.secondary.main,
    label: 'Appointment',
  },
  billing: {
    icon: ReceiptLongIcon,
    color: colors.warning.main,
    bgColor: colors.warning[50],
    gradient: colors.warning.main,
    label: 'Billing',
  },
};

// Keyboard shortcut hints
const shortcuts = [
  { key: 'Ctrl+N', label: 'New Patient', icon: PersonIcon, color: colors.primary.main },
  { key: 'Ctrl+Shift+A', label: 'New Appointment', icon: EventIcon, color: colors.secondary.main },
  { key: 'Ctrl+D', label: 'Dashboard', icon: null, color: colors.neutral[500] },
  { key: 'Ctrl+B', label: 'Billing', icon: ReceiptLongIcon, color: colors.warning.main },
  { key: 'Ctrl+R', label: 'Reports', icon: null, color: colors.neutral[500] },
  { key: 'Ctrl+,', label: 'Settings', icon: null, color: colors.neutral[500] },
];

// Quick actions shown when search is empty
const quickActions = [
  {
    label: 'Find a patient',
    query: '',
    icon: PersonIcon,
    hint: 'Type a name, phone, or patient code',
  },
  {
    label: "Today's appointments",
    query: 'today',
    icon: EventIcon,
    hint: 'View schedule for today',
  },
  {
    label: 'Recent invoices',
    query: 'invoice',
    icon: ReceiptLongIcon,
    hint: 'Browse billing records',
  },
];

// ---- Highlight matching text ----
function HighlightMatch({ text, query }) {
  if (!query || query.length < 2 || !text) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <Box
        component="span"
        sx={{
          color: colors.primary.main,
          fontWeight: 700,
          bgcolor: `${colors.primary.main}12`,
          borderRadius: 0.5,
          px: '1px',
        }}
      >
        {text.slice(idx, idx + query.length)}
      </Box>
      {text.slice(idx + query.length)}
    </>
  );
}

// ---- SearchResult ----
function SearchResult({ result, type, onClick, selected, query }) {
  const config = resultTypeConfig[type];
  const IconComponent = config.icon;

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    try {
      const date = parseISO(dateStr);
      return isValid(date) ? format(date, 'dd/MM/yyyy') : '';
    } catch {
      return '';
    }
  };

  const formatTime = (timeStr) => {
    if (!timeStr) return '';
    try {
      const [hours, minutes] = timeStr.split(':');
      const date = new Date();
      date.setHours(parseInt(hours), parseInt(minutes));
      return format(date, 'h:mm a');
    } catch {
      return timeStr;
    }
  };

  const getTitle = () => {
    switch (type) {
      case 'patient':
        return `${result.first_name} ${result.last_name}`;
      case 'appointment':
        return result.patient_name || result.type || 'Appointment';
      case 'billing':
        return result.description || 'Invoice';
      default:
        return '';
    }
  };

  const getDetailChips = () => {
    switch (type) {
      case 'patient':
        return [
          result.patient_code && { icon: TagIcon, text: result.patient_code },
          result.phone && { icon: PhoneIcon, text: result.phone },
          result.email && { icon: EmailIcon, text: result.email },
        ].filter(Boolean);
      case 'appointment':
        return [
          result.appointment_date && { icon: EventIcon, text: formatDate(result.appointment_date) },
          result.appointment_time && {
            icon: AccessTimeIcon,
            text: formatTime(result.appointment_time),
          },
        ].filter(Boolean);
      case 'billing':
        return [
          result.patient_name && { icon: PersonIcon, text: result.patient_name },
          result.amount && {
            icon: AttachMoneyIcon,
            text: `${currencySymbol()}${parseFloat(result.amount || 0).toFixed(2)}`,
          },
        ].filter(Boolean);
      default:
        return [];
    }
  };

  const title = getTitle();
  const detailChips = getDetailChips();

  return (
    <ListItemButton
      onClick={onClick}
      selected={selected}
      sx={{
        borderRadius: 2.5,
        mx: 1,
        mb: 0.5,
        py: 1.25,
        transition: 'all 0.15s ease',
        '&.Mui-selected': {
          bgcolor: `${config.color}08`,
          border: `1px solid ${config.color}25`,
          '&:hover': { bgcolor: `${config.color}12` },
        },
        '&:not(.Mui-selected)': {
          border: '1px solid transparent',
          '&:hover': {
            bgcolor: 'background.paper',
            border: `1px solid ${colors.neutral[200]}`,
          },
        },
      }}
    >
      <ListItemAvatar sx={{ minWidth: 48 }}>
        <Avatar
          sx={{
            background: selected ? config.gradient : config.bgColor,
            color: selected ? '#fff' : config.color,
            width: 38,
            height: 38,
            transition: 'all 0.2s ease',
            boxShadow: selected ? `0 4px 12px ${config.color}30` : 'none',
          }}
        >
          <IconComponent sx={{ fontSize: 18 }} />
        </Avatar>
      </ListItemAvatar>
      <ListItemText
        primary={
          <Typography
            variant="subtitle2"
            fontWeight={700}
            noWrap
            sx={{ fontSize: 13.5, color: colors.neutral[900] }}
          >
            <HighlightMatch text={title} query={query} />
          </Typography>
        }
        secondary={
          detailChips.length > 0 && (
            <Stack direction="row" spacing={1.5} sx={{ mt: 0.5 }} flexWrap="wrap">
              {detailChips.map((chip, i) => (
                <Stack
                  key={i}
                  direction="row"
                  alignItems="center"
                  spacing={0.4}
                  sx={{ color: colors.neutral[500] }}
                >
                  <chip.icon sx={{ fontSize: 12 }} />
                  <Typography variant="caption" sx={{ fontSize: 11, fontWeight: 500 }}>
                    <HighlightMatch text={chip.text} query={query} />
                  </Typography>
                </Stack>
              ))}
            </Stack>
          )
        }
      />
      {selected && (
        <ArrowForwardIcon sx={{ fontSize: 16, color: config.color, ml: 1, opacity: 0.7 }} />
      )}
    </ListItemButton>
  );
}

// ---- Section header for result groups ----
function SectionHeader({ icon: Icon, label, count, color }) {
  return (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 2.5, pt: 1.5, pb: 0.75 }}>
      <Icon sx={{ fontSize: 14, color }} />
      <Typography
        sx={{
          fontSize: 11,
          fontWeight: 700,
          color: colors.neutral[500],
          textTransform: 'uppercase',
          letterSpacing: 0.8,
        }}
      >
        {label}
      </Typography>
      <Chip
        label={count}
        size="small"
        sx={{
          height: 18,
          minWidth: 18,
          fontSize: 10,
          fontWeight: 700,
          bgcolor: `${color}15`,
          color,
          '& .MuiChip-label': { px: 0.75 },
        }}
      />
    </Stack>
  );
}

// ============================================================================
// CommandPalette
// ============================================================================

function CommandPalette({ open, onClose }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState({ patients: [], appointments: [], billing: [] });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [activeFilter, setActiveFilter] = useState('all');

  // Flatten results for keyboard navigation
  const flatResults = useMemo(() => {
    const all = [
      ...results.patients.map((r) => ({ ...r, type: 'patient' })),
      ...results.appointments.map((r) => ({ ...r, type: 'appointment' })),
      ...results.billing.map((r) => ({ ...r, type: 'billing' })),
    ];
    if (activeFilter === 'all') return all;
    return all.filter((r) => r.type === activeFilter);
  }, [results, activeFilter]);

  const totalResults = flatResults.length;

  // Filtered results by section
  const filteredResults = useMemo(
    () => ({
      patients: activeFilter === 'all' || activeFilter === 'patient' ? results.patients : [],
      appointments:
        activeFilter === 'all' || activeFilter === 'appointment' ? results.appointments : [],
      billing: activeFilter === 'all' || activeFilter === 'billing' ? results.billing : [],
    }),
    [results, activeFilter]
  );

  // Search function
  const performSearch = useCallback(async (searchQuery) => {
    if (!searchQuery || searchQuery.length < 2) {
      setResults({ patients: [], appointments: [], billing: [] });
      return;
    }

    setLoading(true);
    try {
      if (hasIPC) {
        const searchResults = await window.electronAPI.database.globalSearch(searchQuery, 10);
        setResults(searchResults || { patients: [], appointments: [], billing: [] });
      } else {
        setResults({ patients: [], appointments: [], billing: [] });
      }
    } catch (error) {
      console.error('Search failed:', error);
      setResults({ patients: [], appointments: [], billing: [] });
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      performSearch(query);
    }, 250);
    return () => clearTimeout(timer);
  }, [query, performSearch]);

  // Focus input when opened
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 100);
    } else {
      setQuery('');
      setResults({ patients: [], appointments: [], billing: [] });
      setSelectedIndex(0);
      setActiveFilter('all');
    }
  }, [open]);

  // Scroll selected item into view
  useEffect(() => {
    if (!listRef.current) return;
    const items = listRef.current.querySelectorAll('[role="button"]');
    if (items[selectedIndex]) {
      items[selectedIndex].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [selectedIndex]);

  // Handle keyboard navigation
  const handleKeyDown = (e) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setSelectedIndex((prev) => Math.min(prev + 1, flatResults.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (flatResults[selectedIndex]) {
          handleResultClick(flatResults[selectedIndex]);
        }
        break;
      case 'Escape':
        onClose();
        break;
      default:
        break;
    }
  };

  // Handle result click
  const handleResultClick = (result) => {
    switch (result.type) {
      case 'patient':
        navigate(`/patients/${result.id}`);
        break;
      case 'appointment':
        navigate('/appointments');
        break;
      case 'billing':
        if (result.patient_id) {
          navigate(`/patients/${result.patient_id}`);
        } else {
          navigate('/billing');
        }
        break;
      default:
        break;
    }
    onClose();
  };

  // Filter tabs data
  const filterTabs = useMemo(
    () => [
      {
        id: 'all',
        label: 'All',
        count: results.patients.length + results.appointments.length + results.billing.length,
      },
      {
        id: 'patient',
        label: 'Patients',
        count: results.patients.length,
        color: colors.primary.main,
      },
      {
        id: 'appointment',
        label: 'Appointments',
        count: results.appointments.length,
        color: colors.secondary.main,
      },
      {
        id: 'billing',
        label: 'Billing',
        count: results.billing.length,
        color: colors.warning.main,
      },
    ],
    [results]
  );

  const hasResults = query.length >= 2 && totalResults > 0;
  const hasAnyResults =
    query.length >= 2 &&
    results.patients.length + results.appointments.length + results.billing.length > 0;
  const noResults =
    query.length >= 2 &&
    !loading &&
    results.patients.length + results.appointments.length + results.billing.length === 0;

  // Track running index for selection across sections
  let runningIndex = 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 4,
          bgcolor: 'background.paper',
          overflow: 'hidden',
          maxHeight: '75vh',
          boxShadow: '0 25px 65px rgba(0,0,0,0.15), 0 0 1px rgba(0,0,0,0.1)',
        },
      }}
      sx={{
        '& .MuiBackdrop-root': {
          backdropFilter: 'blur(8px)',
          bgcolor: 'rgba(15, 23, 42, 0.45)',
        },
        '& .MuiDialog-container': {
          alignItems: 'flex-start',
          pt: '12vh',
        },
      }}
    >
      {/* ---- Search Header ---- */}
      <Box
        sx={{
          p: 2.5,
          pb: 1.5,
          background: 'transparent',
        }}
      >
        <TextField
          inputRef={inputRef}
          fullWidth
          placeholder="Search patients, appointments, billing..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIndex(0);
          }}
          onKeyDown={handleKeyDown}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Box
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: 2,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: loading ? `${colors.primary.main}12` : colors.neutral[100],
                    transition: 'all 0.2s',
                  }}
                >
                  {loading ? (
                    <CircularProgress size={16} sx={{ color: colors.primary.main }} />
                  ) : (
                    <SearchIcon sx={{ color: colors.neutral[400], fontSize: 18 }} />
                  )}
                </Box>
              </InputAdornment>
            ),
            endAdornment: query && (
              <InputAdornment position="end">
                <IconButton
                  aria-label="Close search"
                  size="small"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  sx={{ color: colors.neutral[400], '&:hover': { color: colors.neutral[600] } }}
                >
                  <CloseIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </InputAdornment>
            ),
          }}
          sx={{
            '& .MuiOutlinedInput-root': {
              borderRadius: 3,
              bgcolor: 'background.paper',
              fontSize: 14,
              fontWeight: 500,
              border: `1.5px solid ${colors.neutral[200]}`,
              boxShadow: `0 2px 8px ${colors.neutral[200]}50`,
              transition: 'all 0.2s ease',
              '& fieldset': { border: 'none' },
              '&:hover': {
                borderColor: colors.primary[300],
              },
              '&.Mui-focused': {
                borderColor: colors.primary.main,
                boxShadow: `0 0 0 3px ${colors.primary.main}15, 0 2px 8px ${colors.neutral[200]}50`,
              },
            },
          }}
        />

        {/* ---- Filter Tabs (shown when results exist) ---- */}
        {hasAnyResults && (
          <Stack direction="row" spacing={0.5} sx={{ mt: 1.5 }}>
            {filterTabs.map((tab) =>
              tab.count > 0 || tab.id === 'all' ? (
                <Box
                  key={tab.id}
                  component="button"
                  onClick={() => {
                    setActiveFilter(tab.id);
                    setSelectedIndex(0);
                  }}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.5,
                    px: 1.5,
                    py: 0.5,
                    border: '1px solid',
                    borderColor:
                      activeFilter === tab.id
                        ? (tab.color || colors.primary.main) + '40'
                        : 'transparent',
                    borderRadius: 2,
                    cursor: 'pointer',
                    outline: 'none',
                    bgcolor:
                      activeFilter === tab.id
                        ? (tab.color || colors.primary.main) + '10'
                        : 'transparent',
                    color:
                      activeFilter === tab.id
                        ? tab.color || colors.primary.main
                        : colors.neutral[500],
                    fontSize: 12,
                    fontWeight: activeFilter === tab.id ? 700 : 500,
                    transition: 'all 0.15s ease',
                    '&:hover': {
                      bgcolor: (tab.color || colors.neutral[400]) + '08',
                    },
                  }}
                >
                  {tab.label}
                  {tab.count > 0 && (
                    <Box
                      component="span"
                      sx={{
                        fontSize: 10,
                        fontWeight: 700,
                        bgcolor:
                          activeFilter === tab.id
                            ? (tab.color || colors.primary.main) + '20'
                            : colors.neutral[100],
                        color:
                          activeFilter === tab.id
                            ? tab.color || colors.primary.main
                            : colors.neutral[500],
                        borderRadius: 1,
                        px: 0.6,
                        py: 0.1,
                        minWidth: 16,
                        textAlign: 'center',
                      }}
                    >
                      {tab.count}
                    </Box>
                  )}
                </Box>
              ) : null
            )}
          </Stack>
        )}
      </Box>

      <Divider sx={{ opacity: 0.6 }} />

      {/* ---- Results Area ---- */}
      <Box
        ref={listRef}
        sx={{
          maxHeight: 380,
          overflow: 'auto',
          '&::-webkit-scrollbar': { width: 5 },
          '&::-webkit-scrollbar-thumb': { bgcolor: colors.neutral[200], borderRadius: 3 },
          '&::-webkit-scrollbar-thumb:hover': { bgcolor: colors.neutral[300] },
        }}
      >
        {/* Results list */}
        {hasResults && (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeFilter}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
            >
              {/* Patients */}
              {filteredResults.patients.length > 0 && (
                <Box sx={{ pb: 0.5 }}>
                  <SectionHeader
                    icon={PersonIcon}
                    label="Patients"
                    count={filteredResults.patients.length}
                    color={colors.primary.main}
                  />
                  <List dense sx={{ py: 0 }}>
                    {filteredResults.patients.map((patient) => {
                      const idx = runningIndex++;
                      return (
                        <SearchResult
                          key={`patient-${patient.id}`}
                          result={patient}
                          type="patient"
                          selected={selectedIndex === idx}
                          query={query}
                          onClick={() => handleResultClick({ ...patient, type: 'patient' })}
                        />
                      );
                    })}
                  </List>
                </Box>
              )}

              {/* Appointments */}
              {filteredResults.appointments.length > 0 && (
                <Box sx={{ pb: 0.5 }}>
                  <SectionHeader
                    icon={EventIcon}
                    label="Appointments"
                    count={filteredResults.appointments.length}
                    color={colors.secondary.main}
                  />
                  <List dense sx={{ py: 0 }}>
                    {filteredResults.appointments.map((apt) => {
                      const idx = runningIndex++;
                      return (
                        <SearchResult
                          key={`apt-${apt.id}`}
                          result={apt}
                          type="appointment"
                          selected={selectedIndex === idx}
                          query={query}
                          onClick={() => handleResultClick({ ...apt, type: 'appointment' })}
                        />
                      );
                    })}
                  </List>
                </Box>
              )}

              {/* Billing */}
              {filteredResults.billing.length > 0 && (
                <Box sx={{ pb: 0.5 }}>
                  <SectionHeader
                    icon={ReceiptLongIcon}
                    label="Billing"
                    count={filteredResults.billing.length}
                    color={colors.warning.main}
                  />
                  <List dense sx={{ py: 0 }}>
                    {filteredResults.billing.map((bill) => {
                      const idx = runningIndex++;
                      return (
                        <SearchResult
                          key={`bill-${bill.id}`}
                          result={bill}
                          type="billing"
                          selected={selectedIndex === idx}
                          query={query}
                          onClick={() => handleResultClick({ ...bill, type: 'billing' })}
                        />
                      );
                    })}
                  </List>
                </Box>
              )}
            </motion.div>
          </AnimatePresence>
        )}

        {/* No results */}
        {noResults && (
          <Box sx={{ py: 5, textAlign: 'center' }}>
            <Box
              sx={{
                width: 56,
                height: 56,
                borderRadius: 3,
                mx: 'auto',
                mb: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: colors.neutral[100],
              }}
            >
              <SearchIcon sx={{ fontSize: 28, color: colors.neutral[300] }} />
            </Box>
            <Typography sx={{ fontWeight: 600, color: colors.neutral[700], fontSize: 14, mb: 0.5 }}>
              No results found
            </Typography>
            <Typography sx={{ color: colors.neutral[400], fontSize: 12.5 }}>
              No matches for &quot;
              <Box component="span" sx={{ fontWeight: 600, color: colors.neutral[600] }}>
                {query}
              </Box>
              &quot;
            </Typography>
            <Typography sx={{ color: colors.neutral[400], fontSize: 11.5, mt: 1 }}>
              Try a different search term or check the spelling
            </Typography>
          </Box>
        )}

        {/* Initial state - quick actions + shortcuts */}
        {query.length < 2 && (
          <Box sx={{ p: 2.5 }}>
            {/* Quick Actions */}
            <Typography
              sx={{
                fontSize: 11,
                fontWeight: 700,
                color: colors.neutral[400],
                textTransform: 'uppercase',
                letterSpacing: 0.8,
                mb: 1.5,
                px: 0.5,
              }}
            >
              Quick Actions
            </Typography>
            <Stack spacing={0.5} sx={{ mb: 3 }}>
              {quickActions.map((action) => (
                <Box
                  key={action.label}
                  component="button"
                  onClick={() => {
                    setQuery(action.query);
                  }}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    px: 1.5,
                    py: 1.25,
                    border: '1px solid transparent',
                    borderRadius: 2.5,
                    cursor: 'pointer',
                    outline: 'none',
                    bgcolor: 'transparent',
                    transition: 'all 0.15s ease',
                    textAlign: 'left',
                    '&:hover': {
                      bgcolor: 'background.paper',
                      border: `1px solid ${colors.neutral[200]}`,
                    },
                  }}
                >
                  <Avatar
                    sx={{
                      width: 32,
                      height: 32,
                      bgcolor: 'background.paper',
                      border: '1px solid',
                      borderColor: 'divider',
                      color: colors.primary.main,
                    }}
                  >
                    <action.icon sx={{ fontSize: 16 }} />
                  </Avatar>
                  <Box sx={{ flex: 1 }}>
                    <Typography sx={{ fontSize: 13, fontWeight: 600, color: colors.neutral[800] }}>
                      {action.label}
                    </Typography>
                    <Typography sx={{ fontSize: 11, color: colors.neutral[400] }}>
                      {action.hint}
                    </Typography>
                  </Box>
                  <TrendingFlatIcon sx={{ fontSize: 16, color: colors.neutral[300] }} />
                </Box>
              ))}
            </Stack>

            {/* Keyboard Shortcuts */}
            <Typography
              sx={{
                fontSize: 11,
                fontWeight: 700,
                color: colors.neutral[400],
                textTransform: 'uppercase',
                letterSpacing: 0.8,
                mb: 1.5,
                px: 0.5,
              }}
            >
              Keyboard Shortcuts
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1 }}>
              {shortcuts.map((shortcut) => (
                <Stack
                  key={shortcut.key}
                  direction="row"
                  alignItems="center"
                  spacing={1.25}
                  sx={{ py: 0.5, px: 0.5 }}
                >
                  <Box
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      px: 1,
                      py: 0.4,
                      borderRadius: 1.5,
                      bgcolor: colors.neutral[100],
                      border: `1px solid ${colors.neutral[200]}`,
                      minWidth: 75,
                      boxShadow: `0 1px 2px ${colors.neutral[200]}80`,
                    }}
                  >
                    <Typography
                      sx={{
                        fontFamily: 'monospace',
                        fontSize: 10.5,
                        fontWeight: 700,
                        color: colors.neutral[600],
                      }}
                    >
                      {shortcut.key}
                    </Typography>
                  </Box>
                  <Typography sx={{ fontSize: 12, color: colors.neutral[500], fontWeight: 500 }}>
                    {shortcut.label}
                  </Typography>
                </Stack>
              ))}
            </Box>
          </Box>
        )}
      </Box>

      {/* ---- Footer ---- */}
      <Divider sx={{ opacity: 0.5 }} />
      <Box
        sx={{
          px: 2.5,
          py: 1.25,
          bgcolor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Stack direction="row" spacing={2.5} justifyContent="center" alignItems="center">
          {[
            { keys: '↑↓', label: 'Navigate' },
            { keys: '↵', label: 'Open' },
            { keys: 'Esc', label: 'Close' },
          ].map((hint) => (
            <Stack key={hint.keys} direction="row" alignItems="center" spacing={0.5}>
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  px: 0.75,
                  py: 0.25,
                  borderRadius: 1,
                  bgcolor: colors.neutral[100],
                  border: `1px solid ${colors.neutral[200]}`,
                  boxShadow: `0 1px 1px ${colors.neutral[200]}60`,
                }}
              >
                <Typography
                  sx={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: colors.neutral[500],
                    lineHeight: 1.2,
                  }}
                >
                  {hint.keys}
                </Typography>
              </Box>
              <Typography sx={{ fontSize: 11, color: colors.neutral[400], fontWeight: 500 }}>
                {hint.label}
              </Typography>
            </Stack>
          ))}
        </Stack>
      </Box>
    </Dialog>
  );
}

export default CommandPalette;
