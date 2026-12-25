import React, { useState, useRef, useEffect } from 'react';
import { usePatientTags } from '../../hooks/usePatientTags';
import { CURRENCY_PRESETS, DEFAULT_CURRENCY_SYMBOL } from '../../utils/currency';
import {
  FormControlLabel,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import BackupIcon from '@mui/icons-material/Backup';
import DevicesIcon from '@mui/icons-material/Devices';
import RestoreIcon from '@mui/icons-material/Restore';
import SaveIcon from '@mui/icons-material/Save';
import SettingsIcon from '@mui/icons-material/Settings';
import BusinessIcon from '@mui/icons-material/Business';
import StorageIcon from '@mui/icons-material/Storage';
import InfoIcon from '@mui/icons-material/Info';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import PaletteIcon from '@mui/icons-material/Palette';
import FolderIcon from '@mui/icons-material/Folder';
import NotificationsIcon from '@mui/icons-material/Notifications';
import EmailIcon from '@mui/icons-material/Email';
import SendIcon from '@mui/icons-material/Send';
import WarningIcon from '@mui/icons-material/Warning';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import SearchIcon from '@mui/icons-material/Search';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import LabelIcon from '@mui/icons-material/Label';
import PeopleIcon from '@mui/icons-material/People';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety';
import SecurityIcon from '@mui/icons-material/Security';
import WifiIcon from '@mui/icons-material/Wifi';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import LockResetIcon from '@mui/icons-material/LockReset';
import TimerIcon from '@mui/icons-material/Timer';
import { motion } from 'framer-motion';
import { currencySymbol, formatCurrency } from '../../utils/currency';
import { format, parseISO, differenceInDays } from 'date-fns';
import { useLocation } from 'react-router-dom';
import { gradients, colors, animations } from '../../theme';
import { useThemeMode } from '../../contexts/ThemeContext';
import {
  downloadBackup,
  getLastBackupDate,
  readBackupFile,
  importExportedData,
  getLastRestoreDate,
} from '../../services/backup';
import {
  getDatabasePathAsync,
  isDatabaseAvailable,
  getProcedureTemplatesAsync,
  addProcedureTemplate,
  updateProcedureTemplate,
  deleteProcedureTemplate,
} from '../../services/database';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import { procedureCategories, getCategoryColor } from '../../data/procedures';
import UserManagement from './UserManagement';
import AuditLogCard from './AuditLogCard';
import ProviderManagement from './ProviderManagement';
import InsurerManagement from './InsurerManagement';
import PriceListManagement from './PriceListManagement';
import NetworkAccessCard from './NetworkAccessCard';
import ListAltIcon from '@mui/icons-material/ListAlt';
import { useAuth } from '../../contexts/AuthContext';

// Use enhanced animations from theme
const containerVariants = animations.container;
const itemVariants = animations.item;
// Blocks gated on loaded data or a tab click mount after the container's
// entrance run, so they must animate themselves in. See theme.js.
const itemOnMount = animations.itemOnMount;

// Backup reminder interval options (in days)
const REMINDER_OPTIONS = [
  { value: 0, label: 'Never' },
  { value: 1, label: 'Daily' },
  { value: 7, label: 'Weekly' },
  { value: 14, label: 'Every 2 weeks' },
  { value: 30, label: 'Monthly' },
];

function Settings() {
  const fileInputRef = useRef(null);
  const { mode, toggleTheme } = useThemeMode();
  const { hasPermission, changePassword, user } = useAuth();
  const { clinicInfo, setClinicInfo, saveClinicInfo } = useClinicInfoContext();
  // A caller can ask for a particular section — the Dashboard setup checklist
  // sends people straight to the one its step is about, rather than dropping
  // them on General and leaving them to find "Providers" themselves.
  const requestedSection = useLocation().state?.section;
  const [activeTab, setActiveTab] = useState(
    Number.isInteger(requestedSection) ? requestedSection : 0
  );
  const [backupStats, setBackupStats] = useState(null);
  const [pendingBackup, setPendingBackup] = useState(null);
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  // The full backup folder someone has chosen, waiting for them to confirm.
  const [fullRestore, setFullRestore] = useState(null);
  const [message, setMessage] = useState(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [backupReminderDays, setBackupReminderDays] = useState(7);
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [dataPath, setDataPath] = useState('');

  // Procedure Templates state
  const [procedures, setProcedures] = useState([]);
  const [procedureSearch, setProcedureSearch] = useState('');
  const [procedureCategory, setProcedureCategory] = useState('all');
  const [procedureDialogOpen, setProcedureDialogOpen] = useState(false);
  const [editingProcedure, setEditingProcedure] = useState(null);
  const [procedureForm, setProcedureForm] = useState({
    code: '',
    name: '',
    category: '',
    cost: '',
    chart_condition: '',
  });

  // Custom Patient Tags, kept in the database so every device sees the same
  // list. They used to be written to this machine's localStorage, which is why
  // they appeared on the desk computer and nowhere else.
  const {
    tags: customTags,
    newTag,
    setNewTag,
    addTag: addPatientTag,
    deleteTag: deletePatientTag,
  } = usePatientTags();
  // Saving now crosses to the database, so it can fail - a receptionist
  // without manage_settings, or the network device losing the desk machine.
  const [tagError, setTagError] = useState('');

  // Appointment Reminder settings state
  const [reminderSettings, setReminderSettings] = useState({
    enabled: true,
    reminderMinutes: 15,
  });
  const [loadingReminders, setLoadingReminders] = useState(true);

  // SMTP Email settings state
  const [smtpConfig, setSmtpConfig] = useState({
    enabled: false,
    host: '',
    port: 587,
    secure: false,
    user: '',
    pass: '',
    from: '',
  });
  const [loadingSmtp, setLoadingSmtp] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailAddress, setTestEmailAddress] = useState('');

  // Security tab state
  const TIMEOUT_OPTIONS = [
    { value: 0, label: 'Never — stay signed in' },
    { value: 5, label: '5 minutes' },
    { value: 10, label: '10 minutes' },
    { value: 15, label: '15 minutes' },
    { value: 30, label: '30 minutes' },
    { value: 60, label: '1 hour' },
  ];
  const [sessionTimeout, setSessionTimeout] = useState(30);
  const [recallMonths, setRecallMonths] = useState(6);
  const [rememberedDevices, setRememberedDevices] = useState([]);

  const loadRememberedDevices = async () => {
    try {
      const list = await window.electronAPI?.database?.getRememberedDevices?.();
      setRememberedDevices(list || []);
    } catch {
      setRememberedDevices([]);
    }
  };

  useEffect(() => {
    if (hasPermission('manage_users')) loadRememberedDevices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleForgetDevice = async (device) => {
    try {
      await window.electronAPI?.database?.forgetDeviceByHash?.(device.token_hash);
      loadRememberedDevices();
      setMessage({
        type: 'success',
        text: `${device.name || device.username}'s device will be asked for a password next time.`,
      });
    } catch (error) {
      setMessage({ type: 'error', text: 'Could not sign that device out: ' + error.message });
    }
  };
  const [savingTimeout, setSavingTimeout] = useState(false);
  const [secPwdCurrent, setSecPwdCurrent] = useState('');
  const [secPwdNew, setSecPwdNew] = useState('');
  const [secPwdConfirm, setSecPwdConfirm] = useState('');
  const [secPwdShowCurrent, setSecPwdShowCurrent] = useState(false);
  const [secPwdShowNew, setSecPwdShowNew] = useState(false);
  const [secPwdError, setSecPwdError] = useState('');
  const [secPwdSuccess, setSecPwdSuccess] = useState('');
  const [secPwdLoading, setSecPwdLoading] = useState(false);

  const handleAddTag = async () => {
    setTagError('');
    try {
      await addPatientTag();
    } catch (e) {
      setTagError('Could not save the tag. You may not have permission to change settings.');
    }
  };

  const handleDeleteTag = async (tagToDelete) => {
    setTagError('');
    try {
      await deletePatientTag(tagToDelete);
    } catch (e) {
      setTagError('Could not remove the tag. You may not have permission to change settings.');
    }
  };

  const lastBackup = getLastBackupDate();
  const lastRestore = getLastRestoreDate();

  // Calculate days since last backup
  const daysSinceBackup = lastBackup ? differenceInDays(new Date(), parseISO(lastBackup)) : null;

  // Check if backup reminder should be shown
  const showBackupWarning =
    backupReminderDays > 0 && (daysSinceBackup === null || daysSinceBackup >= backupReminderDays);

  // Get app info on mount
  useEffect(() => {
    // Get database path asynchronously
    const fetchDbPath = async () => {
      try {
        const path = await getDatabasePathAsync();
        setDataPath(path);
      } catch {
        setDataPath('Unknown');
      }
    };
    fetchDbPath();

    // Get app version from Electron API if available
    if (window.electronAPI?.getAppVersion) {
      window.electronAPI
        .getAppVersion()
        .then((version) => {
          if (version) setAppVersion(version);
        })
        .catch(() => {});
    }

    // Load procedures
    loadProcedures();

    // Load reminder settings
    loadReminderSettings();

    // Load SMTP settings
    loadSmtpConfig();

    // Load session timeout + backup reminder settings
    const loadSettings = async () => {
      try {
        const ipc = window.electronAPI?.database;
        if (!ipc) return;
        const [timeoutVal, reminderVal, recallVal] = await Promise.all([
          ipc.getSetting('session_timeout_minutes'),
          ipc.getSetting('backup_reminder_days'),
          ipc.getSetting('default_recall_months'),
        ]);
        if (timeoutVal !== null && timeoutVal !== undefined) setSessionTimeout(Number(timeoutVal));
        if (reminderVal !== null && reminderVal !== undefined)
          setBackupReminderDays(Number(reminderVal));
        if (recallVal !== null && recallVal !== undefined) setRecallMonths(Number(recallVal));
      } catch {
        /* keep defaults */
      }
    };
    loadSettings();
  }, []);

  const handleSaveTimeout = async (minutes) => {
    setSavingTimeout(true);
    try {
      await window.electronAPI?.database?.setSetting?.('session_timeout_minutes', String(minutes));
      setSessionTimeout(minutes);
      window.dispatchEvent(new CustomEvent('session-timeout-changed', { detail: minutes }));
    } catch {
      /* ignore */
    }
    setSavingTimeout(false);
  };

  // Patients without their own interval follow this one, so changing it here
  // moves everyone who was never given a specific schedule.
  const handleRecallMonthsChange = async (months) => {
    setRecallMonths(months);
    try {
      await window.electronAPI?.database?.setSetting?.('default_recall_months', String(months));
    } catch {
      /* the select shows the attempted value; next load re-reads the stored one */
    }
  };

  const handleSecurityPasswordChange = async (e) => {
    e.preventDefault();
    setSecPwdError('');
    setSecPwdSuccess('');
    if (!secPwdCurrent || !secPwdNew || !secPwdConfirm) {
      setSecPwdError('All fields are required.');
      return;
    }
    if (secPwdNew.length < 8) {
      setSecPwdError('New password must be at least 8 characters.');
      return;
    }
    if (secPwdNew === secPwdCurrent) {
      setSecPwdError('New password must be different from the current password.');
      return;
    }
    if (secPwdNew !== secPwdConfirm) {
      setSecPwdError('Passwords do not match.');
      return;
    }
    setSecPwdLoading(true);
    const result = await changePassword(secPwdCurrent, secPwdNew);
    setSecPwdLoading(false);
    if (result.success) {
      setSecPwdSuccess('Password changed successfully.');
      setSecPwdCurrent('');
      setSecPwdNew('');
      setSecPwdConfirm('');
    } else {
      setSecPwdError(result.error || 'Failed to change password.');
    }
  };

  const loadReminderSettings = async () => {
    try {
      if (window.electronAPI?.reminders?.getSettings) {
        const settings = await window.electronAPI.reminders.getSettings();
        setReminderSettings(settings);
      }
    } catch (error) {
      console.error('Failed to load reminder settings:', error);
    } finally {
      setLoadingReminders(false);
    }
  };

  const loadSmtpConfig = async () => {
    try {
      if (window.electronAPI?.email?.getSmtpSettings) {
        const config = await window.electronAPI.email.getSmtpSettings();
        if (config) setSmtpConfig((prev) => ({ ...prev, ...config, pass: '' }));
      }
    } catch (error) {
      console.error('Failed to load SMTP config:', error);
    }
  };

  const handleSmtpSave = async () => {
    setLoadingSmtp(true);
    try {
      if (window.electronAPI?.email?.setSmtpSettings) {
        await window.electronAPI.email.setSmtpSettings(smtpConfig);
        setMessage({ text: 'Email settings saved successfully', severity: 'success' });
      }
    } catch (error) {
      setMessage({ text: 'Failed to save email settings', severity: 'error' });
    } finally {
      setLoadingSmtp(false);
    }
  };

  const handleTestEmail = async () => {
    if (!testEmailAddress) {
      setMessage({ text: 'Enter a test email address', severity: 'warning' });
      return;
    }
    setTestingEmail(true);
    try {
      if (window.electronAPI?.email?.testEmail) {
        const result = await window.electronAPI.email.testEmail(testEmailAddress);
        if (result.success) {
          setMessage({ text: `Test email sent to ${testEmailAddress}`, severity: 'success' });
        } else {
          setMessage({ text: result.error || 'Failed to send test email', severity: 'error' });
        }
      }
    } catch (error) {
      setMessage({ text: 'Failed to send test email', severity: 'error' });
    } finally {
      setTestingEmail(false);
    }
  };

  const handleReminderSettingsChange = async (key, value) => {
    const newSettings = { ...reminderSettings, [key]: value };
    setReminderSettings(newSettings);

    try {
      if (window.electronAPI?.reminders?.setSettings) {
        await window.electronAPI.reminders.setSettings(newSettings);
        setMessage({ text: 'Reminder settings saved', severity: 'success' });
      }
    } catch (error) {
      console.error('Failed to save reminder settings:', error);
      setMessage({ text: 'Failed to save reminder settings', severity: 'error' });
    }
  };

  const handleTestNotification = async () => {
    try {
      if (window.electronAPI?.reminders?.testNotification) {
        const result = await window.electronAPI.reminders.testNotification();
        if (result.success) {
          setMessage({ text: 'Test notification sent!', severity: 'success' });
        } else {
          setMessage({ text: result.message, severity: 'warning' });
        }
      }
    } catch (error) {
      setMessage({ text: 'Failed to send test notification', severity: 'error' });
    }
  };

  const loadProcedures = async () => {
    const procs = await getProcedureTemplatesAsync();
    setProcedures(procs);
  };

  // Filter procedures
  const filteredProcedures = procedures.filter((proc) => {
    const matchesSearch =
      procedureSearch === '' ||
      proc.code.toLowerCase().includes(procedureSearch.toLowerCase()) ||
      proc.name.toLowerCase().includes(procedureSearch.toLowerCase());
    const matchesCategory = procedureCategory === 'all' || proc.category === procedureCategory;
    return matchesSearch && matchesCategory;
  });

  // The table shows fifty at a time; "select all" must mean the fifty on screen
  // and not silently include rows nobody can see.
  const visibleProcedures = filteredProcedures.slice(0, 50);

  // Generate a unique procedure code for custom procedures (D9XXX format)
  const generateProcedureCode = () => {
    let maxNum = 900; // Start from D9901
    procedures.forEach((proc) => {
      if (proc.code) {
        const match = proc.code.match(/D9(\d{3})/);
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }
    });
    return `D9${(maxNum + 1).toString().padStart(3, '0')}`;
  };

  const handleOpenProcedureDialog = (procedure = null) => {
    if (procedure) {
      setEditingProcedure(procedure);
      setProcedureForm({
        code: procedure.code,
        name: procedure.name,
        category: procedure.category || '',
        cost: procedure.cost || '',
        chart_condition: procedure.chart_condition || '',
      });
    } else {
      setEditingProcedure(null);
      // Auto-generate code for new procedures
      const newCode = generateProcedureCode();
      setProcedureForm({ code: newCode, name: '', category: '', cost: '', chart_condition: '' });
    }
    setProcedureDialogOpen(true);
  };

  const handleSaveProcedure = async () => {
    if (!procedureForm.code || !procedureForm.name) {
      setMessage({ type: 'error', text: 'Code and name are required' });
      return;
    }

    try {
      if (editingProcedure) {
        await updateProcedureTemplate(editingProcedure.id, procedureForm);
        setMessage({ type: 'success', text: 'Procedure updated successfully' });
      } else {
        await addProcedureTemplate({ ...procedureForm, is_custom: 1 });
        setMessage({ type: 'success', text: 'Procedure added successfully' });
      }
      setProcedureDialogOpen(false);
      loadProcedures();
    } catch (error) {
      setMessage({ type: 'error', text: 'Failed to save procedure: ' + error.message });
    }
  };

  // Selecting rows, so a clinic that does not do orthodontics can clear the
  // orthodontic block in one go instead of confirming forty dialogs.
  const [selectedProcedures, setSelectedProcedures] = useState([]);
  const [bulkProcedureDialog, setBulkProcedureDialog] = useState(null);

  const toggleProcedure = (id) =>
    setSelectedProcedures((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );

  const toggleAllProcedures = () =>
    setSelectedProcedures((prev) =>
      prev.length === visibleProcedures.length ? [] : visibleProcedures.map((p) => p.id)
    );

  const deleteSelectedProcedures = async () => {
    const ids = selectedProcedures;
    setBulkProcedureDialog(null);
    setSelectedProcedures([]);
    await Promise.all(ids.map((id) => deleteProcedureTemplate(id)));
    setMessage({
      type: 'success',
      text: `${ids.length} procedure${ids.length === 1 ? '' : 's'} removed`,
    });
    loadProcedures();
  };

  const handleDeleteProcedure = async (procedure) => {
    if (window.confirm(`Delete procedure "${procedure.name}"?`)) {
      await deleteProcedureTemplate(procedure.id);
      setMessage({ type: 'success', text: 'Procedure deleted' });
      loadProcedures();
    }
  };

  const handleBackupReminderChange = (event) => {
    const value = Number(event.target.value);
    setBackupReminderDays(value);
    window.electronAPI?.database?.setSetting?.('backup_reminder_days', String(value));
  };

  // Full backup: the database plus the image folders. The JSON export below
  // covers only eight of the twenty-one tables, so it cannot be the thing
  // people rely on to not lose records.
  // Automatic backup schedule
  const [backupSchedule, setBackupSchedule] = useState({
    folder: '',
    enabled: false,
    everyDays: 1,
    keep: 7,
    lastAt: null,
  });

  useEffect(() => {
    window.electronAPI
      ?.getBackupSchedule?.()
      .then(setBackupSchedule)
      .catch(() => {});
  }, []);

  const saveBackupSchedule = async (next) => {
    setBackupSchedule(next);
    try {
      await window.electronAPI?.setBackupSchedule?.(next);
    } catch (error) {
      setMessage({ type: 'error', text: 'Could not save the backup schedule: ' + error.message });
    }
  };

  const handleChooseBackupFolder = async () => {
    const result = await window.electronAPI?.chooseBackupFolder?.();
    if (!result || result.canceled) return;
    // Choosing a folder is the only setup step, so turn it on at the same time.
    saveBackupSchedule({ ...backupSchedule, folder: result.path, enabled: true });
    setMessage({
      type: 'success',
      text: `Automatic backups are on. The first one will be taken shortly, into ${result.path}.`,
    });
  };

  const handleFullBackup = async () => {
    if (!window.electronAPI?.backupDatabase) {
      setMessage({
        type: 'warning',
        text: 'Full backup is only available in the desktop app. Use Export Data (JSON) here.',
      });
      return;
    }
    try {
      const result = await window.electronAPI.backupDatabase();
      if (result.canceled) return;
      if (!result.success) {
        setMessage({ type: 'error', text: 'Backup failed: ' + (result.error || 'unknown error') });
        return;
      }
      const rows = Object.values(result.tables || {}).reduce((sum, n) => sum + n, 0);
      setMessage({
        type: 'success',
        text: `Backup saved to ${result.path} (${rows} records and ${result.photoFiles || 0} photos).`,
      });
      localStorage.setItem('lastBackupDate', new Date().toISOString());
    } catch (error) {
      setMessage({ type: 'error', text: 'Backup failed: ' + error.message });
    }
  };

  const handleBackup = async () => {
    try {
      await downloadBackup();
      setMessage({
        type: 'success',
        text: 'Data exported. This file leaves out photos, notes, expenses, stock, lab work, payment plans and settings. Use Back Up Everything for a complete copy.',
      });
    } catch (error) {
      setMessage({ type: 'error', text: 'Failed to export data: ' + error.message });
    }
  };

  const handleChooseFullRestore = async () => {
    if (!window.electronAPI?.chooseBackupToRestore) {
      setMessage({
        type: 'warning',
        text: 'A full backup can only be restored on the main clinic computer.',
      });
      return;
    }
    try {
      const chosen = await window.electronAPI.chooseBackupToRestore();
      if (chosen.canceled) return;
      if (!chosen.success) {
        setMessage({ type: 'error', text: chosen.error });
        return;
      }
      setFullRestore(chosen);
    } catch (error) {
      setMessage({ type: 'error', text: 'Could not open that backup: ' + error.message });
    }
  };

  const handleFullRestoreConfirm = async () => {
    setIsRestoring(true);
    try {
      const result = await window.electronAPI.restoreChosenBackup();
      if (!result.success) {
        setMessage({ type: 'error', text: 'Restore failed: ' + result.error });
        return;
      }
      localStorage.setItem('lastRestoreDate', new Date().toISOString());
      // Every screen is holding the old records. Start again from sign-in.
      window.location.reload();
    } catch (error) {
      setMessage({ type: 'error', text: 'Restore failed: ' + error.message });
    } finally {
      setIsRestoring(false);
      setFullRestore(null);
    }
  };

  const handleRestoreClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelect = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const { backup, stats } = await readBackupFile(file);
      setBackupStats(stats);
      setPendingBackup(backup);
      setRestoreDialogOpen(true);
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    }

    event.target.value = '';
  };

  const handleRestoreConfirm = async () => {
    if (!pendingBackup) return;

    setIsRestoring(true);
    try {
      const results = await importExportedData(pendingBackup);
      setMessage({
        type: 'success',
        text: `Import finished. Added ${results.patients.added} patients, ${results.appointments.added} appointments and ${results.billing.added} charges. Anything already here was skipped.`,
      });
    } catch (error) {
      setMessage({
        type: 'error',
        text: 'Import failed, and nothing was changed: ' + error.message,
      });
    } finally {
      setIsRestoring(false);
      setRestoreDialogOpen(false);
      setPendingBackup(null);
      setBackupStats(null);
    }
  };

  const handleRestoreCancel = () => {
    setRestoreDialogOpen(false);
    setPendingBackup(null);
    setBackupStats(null);
  };

  const handleSaveClinicInfo = async () => {
    try {
      await saveClinicInfo(clinicInfo);
      setMessage({ type: 'success', text: 'Clinic information saved!' });
    } catch {
      setMessage({ type: 'error', text: 'Failed to save clinic information' });
    }
  };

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
            background: '#1E293B',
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
                'radial-gradient(circle at 30% 50%, rgba(99, 102, 241, 0.2) 0%, transparent 50%)',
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
              background: 'rgba(255,255,255,0.05)',
              pointerEvents: 'none',
            },
          }}
        >
          <Stack
            direction="row"
            spacing={2}
            alignItems="center"
            sx={{ position: 'relative', zIndex: 1 }}
          >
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
                  background: 'rgba(255,255,255,0.1)',
                  backdropFilter: 'blur(10px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 15px rgba(0,0,0,0.2)',
                }}
              >
                <SettingsIcon sx={{ fontSize: 28 }} />
              </Box>
            </motion.div>
            <Box>
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0, duration: 0.2 }}
              >
                <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: '-0.02em' }}>
                  Settings
                </Typography>
              </motion.div>
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.03, duration: 0.2 }}
              >
                <Typography variant="body2" sx={{ opacity: 0.9 }}>
                  Manage clinic settings and data backup
                </Typography>
              </motion.div>
            </Box>
          </Stack>
        </Paper>
      </motion.div>
      {/* Sidebar + Content layout */}
      {/* Side by side on a desktop; stacked on a phone, where a fixed 220px
          navigation column beside the content left the settings themselves
          about a hundred pixels wide. */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          gap: 3,
          alignItems: { xs: 'stretch', md: 'flex-start' },
        }}
      >
        {/* Left sidebar navigation */}
        <motion.div variants={itemVariants} style={{ flexShrink: 0 }} className="settings-nav">
          <Paper
            elevation={0}
            sx={{
              borderRadius: 3,
              border: `1px solid ${colors.neutral[200]}`,
              overflow: 'hidden',
              width: { xs: '100%', md: 220 },
              // Sticky only where there is a column for it to sit in; on a
              // phone it is simply the first thing on the page.
              position: { xs: 'static', md: 'sticky' },
              top: 24,
            }}
          >
            <Box sx={{ px: 2, pt: 2, pb: 1 }}>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  fontSize: 11,
                }}
              >
                Settings
              </Typography>
            </Box>
            {/* Nine settings stacked vertically is most of a phone screen
                before the first setting appears, so on narrow screens the same
                list runs across as a scrolling row instead. */}
            <List
              disablePadding
              sx={{
                px: 1,
                pb: 1,
                display: { xs: 'flex', md: 'block' },
                overflowX: { xs: 'auto', md: 'visible' },
                gap: { xs: 0.5, md: 0 },
                '& .MuiListItemButton-root': {
                  flexShrink: { xs: 0, md: 1 },
                  width: { xs: 'auto', md: '100%' },
                },
              }}
            >
              {[
                { label: 'General', icon: <SettingsIcon sx={{ fontSize: 20 }} /> },
                { label: 'Procedures', icon: <MedicalServicesIcon sx={{ fontSize: 20 }} /> },
                { label: 'Providers', icon: <PersonAddIcon sx={{ fontSize: 20 }} /> },
                { label: 'Insurers', icon: <HealthAndSafetyIcon sx={{ fontSize: 20 }} /> },
                { label: 'Price Lists', icon: <ListAltIcon sx={{ fontSize: 20 }} /> },
                { label: 'Reminders', icon: <NotificationsIcon sx={{ fontSize: 20 }} /> },
                { label: 'Security', icon: <SecurityIcon sx={{ fontSize: 20 }} /> },
                { label: 'Network', icon: <WifiIcon sx={{ fontSize: 20 }} /> },
                ...(hasPermission('all')
                  ? [{ label: 'Users', icon: <PeopleIcon sx={{ fontSize: 20 }} /> }]
                  : []),
              ].map((item, idx) => (
                <ListItemButton
                  key={item.label}
                  selected={activeTab === idx}
                  onClick={() => setActiveTab(idx)}
                  sx={{
                    borderRadius: 2,
                    mb: 0.5,
                    px: 1.5,
                    py: 0.9,
                    '&.Mui-selected': {
                      bgcolor: 'primary.soft',
                      color: 'primary.dark',
                      '& .MuiListItemIcon-root': { color: 'primary.dark' },
                    },
                    '&.Mui-selected:hover': { bgcolor: 'primary.soft' },
                    '&:hover': {
                      bgcolor: 'background.paper',
                      border: '1px solid',
                      borderColor: 'divider',
                    },
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 34, color: 'text.secondary' }}>
                    {item.icon}
                  </ListItemIcon>
                  <ListItemText
                    primary={item.label}
                    primaryTypographyProps={{
                      fontSize: 13.5,
                      fontWeight: activeTab === idx ? 700 : 500,
                      // In the horizontal row, a wrapped label would make every
                      // item a different height.
                      whiteSpace: 'nowrap',
                    }}
                  />
                </ListItemButton>
              ))}
            </List>
          </Paper>
        </motion.div>
        {/* Right content area */}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <motion.div
            key={activeTab}
            variants={containerVariants}
            initial="hidden"
            animate="visible"
          >
            {/* General Settings Tab */}
            {activeTab === 0 && (
              <>
                {/* Backup Warning Alert */}
                {showBackupWarning && (
                  <motion.div {...itemOnMount}>
                    <Alert
                      severity="warning"
                      icon={<WarningIcon />}
                      action={
                        <Button color="inherit" size="small" onClick={handleBackup}>
                          Backup Now
                        </Button>
                      }
                      sx={{ mb: 3, borderRadius: 2 }}
                    >
                      {daysSinceBackup === null
                        ? "You haven't created a backup yet. It's recommended to backup your data regularly."
                        : `It's been ${daysSinceBackup} day${daysSinceBackup !== 1 ? 's' : ''} since your last backup.`}
                    </Alert>
                  </motion.div>
                )}

                {message && (
                  <motion.div {...itemOnMount}>
                    <Alert
                      severity={message.type}
                      onClose={() => setMessage(null)}
                      sx={{ mb: 3, borderRadius: 2 }}
                    >
                      {message.text}
                    </Alert>
                  </motion.div>
                )}

                <Grid container spacing={3}>
                  {/* Clinic Information */}
                  <Grid size={{ xs: 12, md: 6 }}>
                    <motion.div
                      {...itemOnMount}
                      // Let the card fill its grid cell, so a shorter card in a row does
                      // not leave a gap beneath it.
                      style={{ height: '100%' }}
                    >
                      <Card sx={{ borderRadius: 3, height: '100%' }}>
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
                                <BusinessIcon sx={{ color: '#64748B', fontSize: 18 }} />
                              </Box>
                              <Box>
                                <Typography variant="subtitle1" fontWeight={700}>
                                  Clinic Information
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  Appears on invoices and prescriptions
                                </Typography>
                              </Box>
                            </Stack>
                          </Box>

                          <Box sx={{ p: 2.5 }}>
                            <Stack spacing={2}>
                              <TextField
                                label="Clinic Name"
                                value={clinicInfo.name}
                                onChange={(e) =>
                                  setClinicInfo({ ...clinicInfo, name: e.target.value })
                                }
                                fullWidth
                                size="small"
                              />
                              <TextField
                                label="Doctor Name"
                                value={clinicInfo.doctorName}
                                onChange={(e) =>
                                  setClinicInfo({ ...clinicInfo, doctorName: e.target.value })
                                }
                                fullWidth
                                size="small"
                                placeholder="Dr. John Smith"
                                helperText="Shown on prescriptions and appointments"
                              />
                              <TextField
                                label="Currency Symbol"
                                value={clinicInfo.currency ?? DEFAULT_CURRENCY_SYMBOL}
                                onChange={(e) =>
                                  setClinicInfo({ ...clinicInfo, currency: e.target.value })
                                }
                                select
                                SelectProps={{ native: true }}
                                fullWidth
                                size="small"
                                helperText="Used everywhere an amount is shown"
                              >
                                {CURRENCY_PRESETS.map((c) => (
                                  <option key={c.symbol} value={c.symbol}>
                                    {c.label}
                                  </option>
                                ))}
                              </TextField>
                              <TextField
                                label="Address"
                                value={clinicInfo.address}
                                onChange={(e) =>
                                  setClinicInfo({ ...clinicInfo, address: e.target.value })
                                }
                                fullWidth
                                size="small"
                              />
                              <Stack direction="row" spacing={2}>
                                <TextField
                                  label="Phone"
                                  value={clinicInfo.phone}
                                  onChange={(e) =>
                                    setClinicInfo({ ...clinicInfo, phone: e.target.value })
                                  }
                                  fullWidth
                                  size="small"
                                />
                                <TextField
                                  label="Email"
                                  value={clinicInfo.email}
                                  onChange={(e) =>
                                    setClinicInfo({ ...clinicInfo, email: e.target.value })
                                  }
                                  fullWidth
                                  size="small"
                                />
                              </Stack>
                              <TextField
                                label="Country code"
                                value={clinicInfo.countryCode ?? ''}
                                onChange={(e) =>
                                  setClinicInfo({ ...clinicInfo, countryCode: e.target.value })
                                }
                                placeholder="20"
                                helperText="Used to turn a local patient number into a WhatsApp one. Digits only, no plus."
                                fullWidth
                                size="small"
                              />
                              <Button
                                variant="contained"
                                startIcon={<SaveIcon />}
                                onClick={handleSaveClinicInfo}
                                sx={{ mt: 1 }}
                              >
                                Save Changes
                              </Button>
                            </Stack>
                          </Box>
                        </CardContent>
                      </Card>
                    </motion.div>
                  </Grid>

                  {/* Data Backup */}
                  <Grid size={{ xs: 12, md: 6 }}>
                    <motion.div
                      {...itemOnMount}
                      // Let the card fill its grid cell, so a shorter card in a row does
                      // not leave a gap beneath it.
                      style={{ height: '100%' }}
                    >
                      <Card sx={{ borderRadius: 3, height: '100%' }}>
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
                                <StorageIcon sx={{ color: '#64748B', fontSize: 18 }} />
                              </Box>
                              <Box>
                                <Typography variant="subtitle1" fontWeight={700}>
                                  Data Backup
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  Export and restore your data
                                </Typography>
                              </Box>
                            </Stack>
                          </Box>

                          <Box sx={{ p: 2.5 }}>
                            <Stack spacing={1.5} sx={{ mb: 2 }}>
                              {lastBackup && (
                                <Alert
                                  severity="info"
                                  sx={{ borderRadius: 2, py: 0.5 }}
                                  icon={false}
                                >
                                  <Typography variant="body2">
                                    <strong>Last backup:</strong>{' '}
                                    {format(parseISO(lastBackup), 'MMM d, yyyy h:mm a')}
                                  </Typography>
                                </Alert>
                              )}
                              {lastRestore && (
                                <Alert
                                  severity="success"
                                  sx={{ borderRadius: 2, py: 0.5 }}
                                  icon={false}
                                >
                                  <Typography variant="body2">
                                    <strong>Last restore:</strong>{' '}
                                    {format(parseISO(lastRestore), 'MMM d, yyyy h:mm a')}
                                  </Typography>
                                </Alert>
                              )}
                            </Stack>

                            <Stack spacing={2}>
                              <Button
                                variant="contained"
                                startIcon={<BackupIcon />}
                                onClick={handleFullBackup}
                                fullWidth
                                sx={{
                                  background: gradients.secondary,
                                  '&:hover': { background: gradients.secondary },
                                }}
                              >
                                Back Up Everything
                              </Button>
                              <Button
                                variant="outlined"
                                startIcon={<RestoreIcon />}
                                onClick={handleChooseFullRestore}
                                fullWidth
                              >
                                Restore a Full Backup
                              </Button>
                              <Divider sx={{ my: 1 }} />

                              <Box>
                                <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                                  Automatic backups
                                </Typography>
                                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                                  {backupSchedule.folder
                                    ? `Saving to ${backupSchedule.folder}`
                                    : 'Choose a folder and DentCare will back itself up without being asked. A USB stick or a synced folder works well.'}
                                </Typography>

                                <Stack spacing={2}>
                                  <Button
                                    variant="outlined"
                                    onClick={handleChooseBackupFolder}
                                    fullWidth
                                  >
                                    {backupSchedule.folder
                                      ? 'Change Folder'
                                      : 'Choose Backup Folder'}
                                  </Button>

                                  {backupSchedule.folder && (
                                    <>
                                      <FormControlLabel
                                        control={
                                          <Switch
                                            checked={backupSchedule.enabled}
                                            onChange={(e) =>
                                              saveBackupSchedule({
                                                ...backupSchedule,
                                                enabled: e.target.checked,
                                              })
                                            }
                                          />
                                        }
                                        label="Back up automatically"
                                      />
                                      <TextField
                                        label="How often"
                                        value={backupSchedule.everyDays}
                                        onChange={(e) =>
                                          saveBackupSchedule({
                                            ...backupSchedule,
                                            everyDays: Number(e.target.value),
                                          })
                                        }
                                        select
                                        SelectProps={{ native: true }}
                                        size="small"
                                        fullWidth
                                      >
                                        <option value={1}>Every day</option>
                                        <option value={3}>Every 3 days</option>
                                        <option value={7}>Every week</option>
                                      </TextField>
                                      <TextField
                                        label="Backups to keep"
                                        value={backupSchedule.keep}
                                        onChange={(e) =>
                                          saveBackupSchedule({
                                            ...backupSchedule,
                                            keep: Number(e.target.value),
                                          })
                                        }
                                        select
                                        SelectProps={{ native: true }}
                                        size="small"
                                        fullWidth
                                        helperText="Older ones are deleted so the disk cannot fill up"
                                      >
                                        <option value={3}>Keep the last 3</option>
                                        <option value={7}>Keep the last 7</option>
                                        <option value={14}>Keep the last 14</option>
                                        <option value={30}>Keep the last 30</option>
                                      </TextField>
                                      <Typography variant="caption" color="text.secondary">
                                        {backupSchedule.lastAt
                                          ? `Last automatic backup: ${new Date(backupSchedule.lastAt).toLocaleString()}`
                                          : 'No automatic backup taken yet.'}
                                      </Typography>
                                    </>
                                  )}
                                </Stack>
                              </Box>

                              <Divider sx={{ '&::before, &::after': { borderColor: 'divider' } }}>
                                <Typography variant="caption" color="text.secondary">
                                  Partial copy, for moving records
                                </Typography>
                              </Divider>

                              <Button variant="text" onClick={handleBackup} fullWidth>
                                Export Data (JSON)
                              </Button>

                              <Button variant="text" onClick={handleRestoreClick} fullWidth>
                                Import Data File (JSON)
                              </Button>
                              <input
                                ref={fileInputRef}
                                type="file"
                                accept=".json"
                                hidden
                                onChange={handleFileSelect}
                              />

                              <Divider sx={{ my: 2 }} />

                              {/* Backup Reminder Setting */}
                              <Stack direction="row" spacing={2} alignItems="center">
                                <NotificationsIcon sx={{ color: 'text.secondary', fontSize: 20 }} />
                                <FormControl size="small" sx={{ minWidth: 160 }}>
                                  <InputLabel>Remind me</InputLabel>
                                  <Select
                                    value={backupReminderDays}
                                    label="Remind me"
                                    onChange={handleBackupReminderChange}
                                  >
                                    {REMINDER_OPTIONS.map((option) => (
                                      <MenuItem key={option.value} value={option.value}>
                                        {option.label}
                                      </MenuItem>
                                    ))}
                                  </Select>
                                </FormControl>
                              </Stack>

                              <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ lineHeight: 1.5, mt: 2, display: 'block' }}
                              >
                                Backup includes all patients, appointments, billing records,
                                treatment plans, prescriptions, and dental charts.
                              </Typography>
                            </Stack>
                          </Box>
                        </CardContent>
                      </Card>
                    </motion.div>
                  </Grid>

                  {/* Recall interval */}
                  <Grid size={{ xs: 12, md: 6 }}>
                    <motion.div
                      {...itemOnMount}
                      // Let the card fill its grid cell, so a shorter card in a row does
                      // not leave a gap beneath it.
                      style={{ height: '100%' }}
                    >
                      <Card elevation={0} sx={{ height: '100%', borderRadius: 3 }}>
                        <CardContent>
                          <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>
                            Recall Interval
                          </Typography>
                          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                            How long after a visit a patient is due for a check-up. Patients with
                            their own interval set are unaffected.
                          </Typography>
                          <FormControl size="small" sx={{ minWidth: 200 }}>
                            <InputLabel>Due after</InputLabel>
                            <Select
                              value={recallMonths}
                              label="Due after"
                              onChange={(e) => handleRecallMonthsChange(Number(e.target.value))}
                            >
                              {[3, 4, 6, 9, 12, 18, 24].map((m) => (
                                <MenuItem key={m} value={m}>
                                  {m} months
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ lineHeight: 1.5, mt: 2, display: 'block' }}
                          >
                            Patients who pass this mark with nothing booked appear on the Reminders
                            page, where they can be turned into follow-up reminders in one click.
                          </Typography>
                        </CardContent>
                      </Card>
                    </motion.div>
                  </Grid>

                  {/* Appearance */}
                  <Grid size={{ xs: 12, md: 6 }}>
                    <motion.div
                      {...itemOnMount}
                      // Let the card fill its grid cell, so a shorter card in a row does
                      // not leave a gap beneath it.
                      style={{ height: '100%' }}
                    >
                      <Card sx={{ borderRadius: 3, height: '100%' }}>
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
                                <PaletteIcon sx={{ color: '#64748B', fontSize: 18 }} />
                              </Box>
                              <Box>
                                <Typography variant="subtitle1" fontWeight={700}>
                                  Appearance
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  Customize the look and feel
                                </Typography>
                              </Box>
                            </Stack>
                          </Box>

                          <Box sx={{ p: 2.5 }}>
                            <Stack spacing={2}>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                                sx={{
                                  p: 2,
                                  bgcolor:
                                    mode === 'dark' ? 'rgba(139, 92, 246, 0.1)' : 'action.hover',
                                  borderRadius: 2,
                                  border: '1px solid',
                                  borderColor:
                                    mode === 'dark' ? 'rgba(139, 92, 246, 0.3)' : 'divider',
                                }}
                              >
                                <Stack direction="row" spacing={2} alignItems="center">
                                  <Box
                                    sx={{
                                      width: 40,
                                      height: 40,
                                      borderRadius: 2,
                                      bgcolor: mode === 'dark' ? 'text.primary' : 'action.hover',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                    }}
                                  >
                                    {mode === 'dark' ? (
                                      <DarkModeIcon sx={{ color: 'primary.main' }} />
                                    ) : (
                                      <LightModeIcon sx={{ color: 'warning.main' }} />
                                    )}
                                  </Box>
                                  <Box>
                                    <Typography variant="subtitle2" fontWeight={600}>
                                      Dark Mode
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary">
                                      {mode === 'dark'
                                        ? 'Currently using dark theme'
                                        : 'Currently using light theme'}
                                    </Typography>
                                  </Box>
                                </Stack>
                                <Switch
                                  checked={mode === 'dark'}
                                  onChange={toggleTheme}
                                  color="secondary"
                                />
                              </Stack>

                              <Typography variant="caption" color="text.secondary">
                                Your theme preference is automatically saved and will be applied on
                                next visit.
                              </Typography>
                            </Stack>
                          </Box>
                        </CardContent>
                      </Card>
                    </motion.div>
                  </Grid>

                  {/* Keyboard Shortcuts */}
                  <Grid size={{ xs: 12, md: 6 }}>
                    <motion.div
                      {...itemOnMount}
                      // Let the card fill its grid cell, so a shorter card in a row does
                      // not leave a gap beneath it.
                      style={{ height: '100%' }}
                    >
                      <Card sx={{ borderRadius: 3, height: '100%' }}>
                        <CardContent sx={{ p: 0 }}>
                          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
                            <Stack direction="row" spacing={1.5} alignItems="center">
                              <Box
                                sx={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: 2,
                                  background: gradients.secondary,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Typography sx={{ color: 'white', fontSize: 14, fontWeight: 700 }}>
                                  ⌘
                                </Typography>
                              </Box>
                              <Box>
                                <Typography variant="subtitle1" fontWeight={700}>
                                  Keyboard Shortcuts
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  Quick navigation and actions
                                </Typography>
                              </Box>
                            </Stack>
                          </Box>

                          <Box sx={{ p: 2.5 }}>
                            <Stack spacing={1}>
                              {[
                                { keys: 'Ctrl + N', action: 'New Patient' },
                                { keys: 'Ctrl + Shift + A', action: 'New Appointment' },
                                { keys: 'Ctrl + D', action: 'Go to Dashboard' },
                                { keys: 'Ctrl + B', action: 'Go to Billing' },
                                { keys: 'Ctrl + R', action: 'Go to Reports' },
                                { keys: 'Ctrl + ,', action: 'Open Settings' },
                                { keys: 'Escape', action: 'Close Dialog' },
                              ].map((shortcut) => (
                                <Stack
                                  key={shortcut.keys}
                                  direction="row"
                                  justifyContent="space-between"
                                  alignItems="center"
                                  sx={{ py: 0.75 }}
                                >
                                  <Typography variant="body2" color="text.secondary">
                                    {shortcut.action}
                                  </Typography>
                                  <Stack direction="row" spacing={0.5}>
                                    {shortcut.keys.split(' + ').map((key, idx) => (
                                      <React.Fragment key={key}>
                                        {idx > 0 && (
                                          <Typography variant="caption" color="text.secondary">
                                            +
                                          </Typography>
                                        )}
                                        <Box
                                          sx={{
                                            px: 1,
                                            py: 0.25,
                                            bgcolor:
                                              mode === 'dark'
                                                ? 'rgba(255,255,255,0.1)'
                                                : 'action.hover',
                                            borderRadius: 1,
                                            border: '1px solid',
                                            borderColor:
                                              mode === 'dark' ? 'rgba(255,255,255,0.2)' : 'divider',
                                            fontSize: 11,
                                            fontWeight: 600,
                                            fontFamily: 'monospace',
                                          }}
                                        >
                                          {key}
                                        </Box>
                                      </React.Fragment>
                                    ))}
                                  </Stack>
                                </Stack>
                              ))}
                            </Stack>
                          </Box>
                        </CardContent>
                      </Card>
                    </motion.div>
                  </Grid>

                  {/* About */}
                  <Grid size={{ xs: 12, md: 6 }}>
                    <motion.div
                      {...itemOnMount}
                      // Let the card fill its grid cell, so a shorter card in a row does
                      // not leave a gap beneath it.
                      style={{ height: '100%' }}
                    >
                      <Card sx={{ borderRadius: 3, height: '100%' }}>
                        <CardContent sx={{ p: 0 }}>
                          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
                            <Stack direction="row" spacing={1.5} alignItems="center">
                              <Box
                                sx={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: 2,
                                  bgcolor: 'action.hover',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <InfoIcon sx={{ color: 'text.secondary', fontSize: 18 }} />
                              </Box>
                              <Typography variant="subtitle1" fontWeight={700}>
                                About DentCare
                              </Typography>
                            </Stack>
                          </Box>

                          <Box sx={{ p: 2.5 }}>
                            <Stack spacing={2.5}>
                              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={4}>
                                <Box>
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
                                  >
                                    Version
                                  </Typography>
                                  <Typography variant="body1" fontWeight={600}>
                                    {appVersion}
                                  </Typography>
                                </Box>
                                <Box>
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
                                  >
                                    Built With
                                  </Typography>
                                  <Typography variant="body1" fontWeight={600}>
                                    React, Material-UI, Electron
                                  </Typography>
                                </Box>
                                <Box>
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
                                  >
                                    Data Storage
                                  </Typography>
                                  <Typography variant="body1" fontWeight={600}>
                                    {isDatabaseAvailable()
                                      ? 'SQLite (Local)'
                                      : 'In-Memory (Temporary)'}
                                  </Typography>
                                </Box>
                              </Stack>

                              {/* Data Location */}
                              <Box
                                sx={{
                                  p: 1.5,
                                  bgcolor:
                                    mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'action.hover',
                                  borderRadius: 2,
                                  border: '1px solid',
                                  borderColor:
                                    mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'divider',
                                }}
                              >
                                <Stack direction="row" spacing={1} alignItems="flex-start">
                                  <FolderIcon
                                    sx={{ color: 'text.secondary', fontSize: 18, mt: 0.25 }}
                                  />
                                  <Box sx={{ flex: 1, minWidth: 0 }}>
                                    <Typography
                                      variant="caption"
                                      color="text.secondary"
                                      sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
                                    >
                                      Data Location
                                    </Typography>
                                    <Tooltip title={dataPath} placement="bottom-start">
                                      <Typography
                                        variant="body2"
                                        sx={{
                                          fontFamily: 'monospace',
                                          fontSize: 11,
                                          wordBreak: 'break-all',
                                          color: 'text.secondary',
                                        }}
                                      >
                                        {dataPath}
                                      </Typography>
                                    </Tooltip>
                                  </Box>
                                </Stack>
                              </Box>
                            </Stack>
                          </Box>
                        </CardContent>
                      </Card>
                    </motion.div>
                  </Grid>

                  {/* Patient Tags Management */}
                  <Grid size={{ xs: 12, md: 6 }}>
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
                                <LabelIcon sx={{ color: '#64748B', fontSize: 18 }} />
                              </Box>
                              <Box>
                                <Typography variant="subtitle1" fontWeight={700}>
                                  Patient Tags
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {customTags.length} tag{customTags.length !== 1 ? 's' : ''} •
                                  Manage patient categories
                                </Typography>
                              </Box>
                            </Stack>
                          </Box>
                          <Box sx={{ p: 2.5 }}>
                            <Stack
                              direction="row"
                              spacing={0.5}
                              flexWrap="wrap"
                              sx={{ mb: 2, gap: 0.5 }}
                            >
                              {customTags.length === 0 ? (
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                  sx={{ fontStyle: 'italic' }}
                                >
                                  No tags added yet — add your first tag below
                                </Typography>
                              ) : (
                                customTags.map((tag) => (
                                  <Chip
                                    key={tag}
                                    label={tag}
                                    size="small"
                                    onDelete={() => handleDeleteTag(tag)}
                                    sx={{
                                      bgcolor: 'primary.softBorder',
                                      color: 'primary.dark',
                                      fontWeight: 500,
                                    }}
                                  />
                                ))
                              )}
                            </Stack>

                            {tagError && (
                              <Alert severity="error" sx={{ mb: 1.5, borderRadius: 2 }}>
                                {tagError}
                              </Alert>
                            )}

                            <Stack direction="row" spacing={1}>
                              <TextField
                                size="small"
                                placeholder="New tag name..."
                                value={newTag}
                                onChange={(e) => setNewTag(e.target.value)}
                                onKeyPress={(e) => e.key === 'Enter' && handleAddTag()}
                                fullWidth
                              />
                              <Button
                                variant="contained"
                                size="small"
                                onClick={handleAddTag}
                                disabled={!newTag.trim()}
                                sx={{ minWidth: 80 }}
                              >
                                Add
                              </Button>
                            </Stack>
                          </Box>
                        </CardContent>
                      </Card>
                    </motion.div>
                  </Grid>
                </Grid>
              </>
            )}

            {/* Procedures Tab */}
            {activeTab === 1 && (
              <Grid container spacing={3}>
                {/* Procedure Templates */}
                <Grid size={12}>
                  <motion.div variants={itemVariants} initial="hidden" animate="visible">
                    <Card sx={{ borderRadius: 3 }}>
                      <CardContent sx={{ p: 0 }}>
                        <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="center">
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
                                  Procedure Templates
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {procedures.length} procedures • Manage treatment templates
                                </Typography>
                              </Box>
                            </Stack>
                            <Stack direction="row" spacing={1}>
                              {selectedProcedures.length > 0 && (
                                <Button
                                  variant="outlined"
                                  size="small"
                                  color="error"
                                  startIcon={<DeleteIcon />}
                                  onClick={() => setBulkProcedureDialog('selected')}
                                >
                                  Remove {selectedProcedures.length}
                                </Button>
                              )}
                              <Button
                                variant="contained"
                                size="small"
                                startIcon={<AddIcon />}
                                onClick={() => handleOpenProcedureDialog()}
                              >
                                Add Procedure
                              </Button>
                            </Stack>
                          </Stack>
                        </Box>

                        <Box sx={{ p: 2.5 }}>
                          {/* Search and Filter */}
                          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
                            <TextField
                              placeholder="Search procedures..."
                              value={procedureSearch}
                              onChange={(e) => setProcedureSearch(e.target.value)}
                              size="small"
                              sx={{ flex: 1 }}
                              InputProps={{
                                startAdornment: (
                                  <InputAdornment position="start">
                                    <SearchIcon fontSize="small" />
                                  </InputAdornment>
                                ),
                              }}
                            />
                            <FormControl size="small" sx={{ minWidth: 180 }}>
                              <InputLabel>Category</InputLabel>
                              <Select
                                value={procedureCategory}
                                label="Category"
                                onChange={(e) => setProcedureCategory(e.target.value)}
                              >
                                <MenuItem value="all">All Categories</MenuItem>
                                {procedureCategories.map((cat) => (
                                  <MenuItem key={cat.name} value={cat.name}>
                                    {cat.name}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </Stack>

                          {/* Procedures Table */}
                          <TableContainer
                            component={Paper}
                            variant="outlined"
                            sx={{ maxHeight: 400, borderRadius: 2 }}
                          >
                            <Table stickyHeader size="small">
                              <TableHead>
                                <TableRow>
                                  <TableCell padding="checkbox">
                                    <Checkbox
                                      size="small"
                                      indeterminate={
                                        selectedProcedures.length > 0 &&
                                        selectedProcedures.length < visibleProcedures.length
                                      }
                                      checked={
                                        visibleProcedures.length > 0 &&
                                        selectedProcedures.length === visibleProcedures.length
                                      }
                                      onChange={toggleAllProcedures}
                                    />
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 600 }}>Code</TableCell>
                                  <TableCell sx={{ fontWeight: 600 }}>Name</TableCell>
                                  <TableCell sx={{ fontWeight: 600 }}>Category</TableCell>
                                  <TableCell sx={{ fontWeight: 600 }} align="right">
                                    Cost
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 600 }} align="right">
                                    Actions
                                  </TableCell>
                                </TableRow>
                              </TableHead>
                              <TableBody>
                                {visibleProcedures.map((proc) => (
                                  <TableRow
                                    key={proc.id}
                                    hover
                                    selected={selectedProcedures.includes(proc.id)}
                                  >
                                    <TableCell padding="checkbox">
                                      <Checkbox
                                        size="small"
                                        checked={selectedProcedures.includes(proc.id)}
                                        onChange={() => toggleProcedure(proc.id)}
                                      />
                                    </TableCell>
                                    <TableCell>
                                      <Typography
                                        variant="body2"
                                        fontWeight={600}
                                        sx={{ fontFamily: 'monospace' }}
                                      >
                                        {proc.code}
                                      </Typography>
                                    </TableCell>
                                    <TableCell>
                                      <Typography variant="body2">{proc.name}</Typography>
                                    </TableCell>
                                    <TableCell>
                                      {proc.category && (
                                        <Chip
                                          label={proc.category}
                                          size="small"
                                          sx={{
                                            height: 22,
                                            fontSize: 11,
                                            bgcolor: getCategoryColor(proc.category),
                                            color: 'white',
                                          }}
                                        />
                                      )}
                                    </TableCell>
                                    <TableCell align="right">
                                      <Typography variant="body2">
                                        {formatCurrency(proc.cost || 0)}
                                      </Typography>
                                    </TableCell>
                                    <TableCell align="right">
                                      <IconButton
                                        aria-label="Edit procedure"
                                        size="small"
                                        onClick={() => handleOpenProcedureDialog(proc)}
                                      >
                                        <EditIcon fontSize="small" />
                                      </IconButton>
                                      <IconButton
                                        aria-label="Delete procedure"
                                        size="small"
                                        color="error"
                                        onClick={() => handleDeleteProcedure(proc)}
                                      >
                                        <DeleteIcon fontSize="small" />
                                      </IconButton>
                                    </TableCell>
                                  </TableRow>
                                ))}
                                {filteredProcedures.length === 0 && (
                                  <TableRow>
                                    <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                                      <Typography variant="body2" color="text.secondary">
                                        No procedures found
                                      </Typography>
                                    </TableCell>
                                  </TableRow>
                                )}
                              </TableBody>
                            </Table>
                          </TableContainer>
                          {filteredProcedures.length > 50 && (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ mt: 1, display: 'block' }}
                            >
                              Showing 50 of {filteredProcedures.length} procedures. Use search to
                              find specific ones.
                            </Typography>
                          )}
                        </Box>
                      </CardContent>
                    </Card>
                  </motion.div>
                </Grid>
              </Grid>
            )}

            {/* Providers Tab */}
            {activeTab === 2 && <ProviderManagement />}

            {/* Insurers Tab */}
            {activeTab === 3 && <InsurerManagement />}

            {/* Price Lists Tab */}
            {activeTab === 4 && <PriceListManagement />}

            {/* Reminders Tab */}
            {activeTab === 5 && (
              <motion.div {...itemOnMount}>
                <Paper
                  elevation={0}
                  sx={{
                    p: 3,
                    borderRadius: 3,
                    border: `1px solid ${colors.neutral[200]}`,
                    bgcolor: 'background.paper',
                  }}
                >
                  <Stack spacing={3}>
                    <Box>
                      <Typography variant="h6" fontWeight={700} gutterBottom>
                        Appointment Reminders
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Configure desktop notifications for upcoming appointments.
                      </Typography>
                    </Box>

                    <Divider />

                    <Stack spacing={3}>
                      {/* Enable/Disable Reminders */}
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Box>
                          <Typography variant="subtitle1" fontWeight={600}>
                            Enable Reminders
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Receive desktop notifications before appointments
                          </Typography>
                        </Box>
                        <Switch
                          checked={reminderSettings.enabled}
                          onChange={(e) =>
                            handleReminderSettingsChange('enabled', e.target.checked)
                          }
                          disabled={loadingReminders}
                        />
                      </Stack>

                      {/* Reminder Time */}
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Box>
                          <Typography variant="subtitle1" fontWeight={600}>
                            Reminder Time
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            How many minutes before the appointment to notify
                          </Typography>
                        </Box>
                        <FormControl size="small" sx={{ minWidth: 150 }}>
                          <Select
                            value={reminderSettings.reminderMinutes}
                            onChange={(e) =>
                              handleReminderSettingsChange('reminderMinutes', e.target.value)
                            }
                            disabled={!reminderSettings.enabled || loadingReminders}
                          >
                            <MenuItem value={5}>5 minutes</MenuItem>
                            <MenuItem value={10}>10 minutes</MenuItem>
                            <MenuItem value={15}>15 minutes</MenuItem>
                            <MenuItem value={30}>30 minutes</MenuItem>
                            <MenuItem value={60}>1 hour</MenuItem>
                          </Select>
                        </FormControl>
                      </Stack>

                      {/* Test Notification */}
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Box>
                          <Typography variant="subtitle1" fontWeight={600}>
                            Test Notification
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Send a test notification to verify it&apos;s working
                          </Typography>
                        </Box>
                        <Button
                          variant="outlined"
                          startIcon={<NotificationsIcon />}
                          onClick={handleTestNotification}
                          disabled={loadingReminders}
                        >
                          Send Test
                        </Button>
                      </Stack>
                    </Stack>

                    <Divider />

                    <Alert severity="info" sx={{ borderRadius: 2 }}>
                      <Typography variant="body2">
                        Reminders will appear as desktop notifications. Make sure system
                        notifications are enabled for DentCare in your operating system settings.
                      </Typography>
                    </Alert>

                    <Divider />

                    {/* Email Reminders Section */}
                    <Box>
                      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 0.5 }}>
                        <EmailIcon sx={{ color: colors.primary.main }} />
                        <Typography variant="h6" fontWeight={700}>
                          Email Reminders (SMTP)
                        </Typography>
                      </Stack>
                      <Typography variant="body2" color="text.secondary">
                        Send appointment reminder emails to patients automatically.
                      </Typography>
                    </Box>

                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Box>
                        <Typography variant="subtitle1" fontWeight={600}>
                          Enable Email Reminders
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          Send emails using the SMTP settings below
                        </Typography>
                      </Box>
                      <Switch
                        checked={smtpConfig.enabled}
                        onChange={(e) =>
                          setSmtpConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                        }
                      />
                    </Stack>

                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 8 }}>
                        <TextField
                          label="SMTP Host"
                          value={smtpConfig.host}
                          onChange={(e) =>
                            setSmtpConfig((prev) => ({ ...prev, host: e.target.value }))
                          }
                          fullWidth
                          size="small"
                          placeholder="smtp.gmail.com"
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <TextField
                          label="Port"
                          type="number"
                          value={smtpConfig.port}
                          onChange={(e) =>
                            setSmtpConfig((prev) => ({
                              ...prev,
                              port: parseInt(e.target.value, 10) || 587,
                            }))
                          }
                          fullWidth
                          size="small"
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          label="Username / Email"
                          value={smtpConfig.user}
                          onChange={(e) =>
                            setSmtpConfig((prev) => ({ ...prev, user: e.target.value }))
                          }
                          fullWidth
                          size="small"
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          label="Password / App Password"
                          type="password"
                          value={smtpConfig.pass}
                          onChange={(e) =>
                            setSmtpConfig((prev) => ({ ...prev, pass: e.target.value }))
                          }
                          fullWidth
                          size="small"
                          placeholder="Leave blank to keep saved password"
                        />
                      </Grid>
                      <Grid size={12}>
                        <TextField
                          label="From Address"
                          value={smtpConfig.from}
                          onChange={(e) =>
                            setSmtpConfig((prev) => ({ ...prev, from: e.target.value }))
                          }
                          fullWidth
                          size="small"
                          placeholder="DentCare Clinic <noreply@clinic.com>"
                        />
                      </Grid>
                    </Grid>

                    <Stack direction="row" spacing={2} alignItems="center">
                      <TextField
                        label="Test Email Address"
                        value={testEmailAddress}
                        onChange={(e) => setTestEmailAddress(e.target.value)}
                        size="small"
                        sx={{ flex: 1 }}
                        placeholder="you@example.com"
                      />
                      <Button
                        variant="outlined"
                        startIcon={<SendIcon />}
                        onClick={handleTestEmail}
                        disabled={testingEmail}
                      >
                        {testingEmail ? 'Sending…' : 'Test Email'}
                      </Button>
                      <Button
                        variant="contained"
                        startIcon={<SaveIcon />}
                        onClick={handleSmtpSave}
                        disabled={loadingSmtp}
                      >
                        {loadingSmtp ? 'Saving…' : 'Save SMTP'}
                      </Button>
                    </Stack>
                  </Stack>
                </Paper>
              </motion.div>
            )}

            {/* Security Tab */}
            {activeTab === 6 && (
              <motion.div {...itemOnMount}>
                <Stack spacing={3}>
                  {/* Session Timeout */}
                  <Paper sx={{ p: 3, borderRadius: 2 }}>
                    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
                      <TimerIcon sx={{ color: 'primary.main' }} />
                      <Typography variant="h6" fontWeight={600}>
                        Session Timeout
                      </Typography>
                    </Stack>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
                      Automatically sign out after a period of inactivity. Set it to Never if the
                      same staff use the same machines all day — but then protect the machine itself
                      with a Windows password or a tablet passcode, because anyone who picks it up
                      will have every patient record.
                    </Typography>
                    <Stack direction="row" spacing={2} alignItems="center">
                      <FormControl size="small" sx={{ minWidth: 180 }}>
                        <InputLabel>Auto-lock after</InputLabel>
                        <Select
                          value={sessionTimeout}
                          label="Auto-lock after"
                          onChange={(e) => handleSaveTimeout(Number(e.target.value))}
                          disabled={savingTimeout}
                        >
                          {TIMEOUT_OPTIONS.map((opt) => (
                            <MenuItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                      {savingTimeout && (
                        <Typography variant="caption" color="text.secondary">
                          Saving…
                        </Typography>
                      )}
                    </Stack>
                  </Paper>

                  {/* Devices staying signed in */}
                  {hasPermission('manage_users') && (
                    <Paper sx={{ p: 3, borderRadius: 2 }}>
                      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
                        <DevicesIcon sx={{ color: 'primary.main' }} />
                        <Typography variant="h6" fontWeight={600}>
                          Devices Staying Signed In
                        </Typography>
                      </Stack>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
                        Devices that skip the login screen. No password is stored — each holds a
                        pass that only works here. Sign one out if it is lost or no longer used, and
                        it will ask for a password again.
                      </Typography>
                      {rememberedDevices.length === 0 ? (
                        <Typography variant="body2" color="text.secondary">
                          No devices are staying signed in.
                        </Typography>
                      ) : (
                        <Stack spacing={1}>
                          {rememberedDevices.map((d) => (
                            <Stack
                              key={d.token_hash}
                              direction="row"
                              alignItems="center"
                              justifyContent="space-between"
                              sx={{ p: 1.5, borderRadius: 1, bgcolor: 'action.hover' }}
                            >
                              <Box sx={{ minWidth: 0, mr: 2 }}>
                                <Typography variant="body2" fontWeight={600}>
                                  {d.name || d.username}
                                </Typography>
                                <Typography variant="caption" color="text.secondary" noWrap>
                                  {d.label || 'Unknown device'} · last used{' '}
                                  {d.last_used_at ? new Date(d.last_used_at).toLocaleString() : '—'}
                                </Typography>
                              </Box>
                              <Button
                                size="small"
                                color="error"
                                onClick={() => handleForgetDevice(d)}
                              >
                                Sign Out
                              </Button>
                            </Stack>
                          ))}
                        </Stack>
                      )}
                    </Paper>
                  )}

                  {/* Change Password */}
                  <Paper sx={{ p: 3, borderRadius: 2 }}>
                    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
                      <LockResetIcon sx={{ color: 'primary.main' }} />
                      <Box>
                        <Typography variant="h6" fontWeight={600}>
                          Change Password
                        </Typography>
                        {user?.username && (
                          <Typography variant="caption" color="text.secondary">
                            Signed in as <strong>{user.username}</strong>
                          </Typography>
                        )}
                      </Box>
                    </Stack>
                    <Box component="form" onSubmit={handleSecurityPasswordChange}>
                      <Stack spacing={2} sx={{ maxWidth: 400 }}>
                        {secPwdError && (
                          <Alert severity="error" sx={{ borderRadius: 2 }}>
                            {secPwdError}
                          </Alert>
                        )}
                        {secPwdSuccess && (
                          <Alert severity="success" sx={{ borderRadius: 2 }}>
                            {secPwdSuccess}
                          </Alert>
                        )}
                        <TextField
                          fullWidth
                          label="Current Password"
                          size="small"
                          type={secPwdShowCurrent ? 'text' : 'password'}
                          value={secPwdCurrent}
                          onChange={(e) => setSecPwdCurrent(e.target.value)}
                          autoComplete="current-password"
                          disabled={secPwdLoading}
                          InputProps={{
                            endAdornment: (
                              <InputAdornment position="end">
                                <IconButton
                                  aria-label="Show password"
                                  size="small"
                                  onClick={() => setSecPwdShowCurrent((s) => !s)}
                                  edge="end"
                                >
                                  {secPwdShowCurrent ? (
                                    <VisibilityOffIcon fontSize="small" />
                                  ) : (
                                    <VisibilityIcon fontSize="small" />
                                  )}
                                </IconButton>
                              </InputAdornment>
                            ),
                          }}
                        />
                        <TextField
                          fullWidth
                          label="New Password"
                          size="small"
                          type={secPwdShowNew ? 'text' : 'password'}
                          value={secPwdNew}
                          onChange={(e) => setSecPwdNew(e.target.value)}
                          autoComplete="new-password"
                          disabled={secPwdLoading}
                          helperText="Minimum 8 characters"
                          InputProps={{
                            endAdornment: (
                              <InputAdornment position="end">
                                <IconButton
                                  aria-label="Show password"
                                  size="small"
                                  onClick={() => setSecPwdShowNew((s) => !s)}
                                  edge="end"
                                >
                                  {secPwdShowNew ? (
                                    <VisibilityOffIcon fontSize="small" />
                                  ) : (
                                    <VisibilityIcon fontSize="small" />
                                  )}
                                </IconButton>
                              </InputAdornment>
                            ),
                          }}
                        />
                        <TextField
                          fullWidth
                          label="Confirm New Password"
                          size="small"
                          type="password"
                          value={secPwdConfirm}
                          onChange={(e) => setSecPwdConfirm(e.target.value)}
                          autoComplete="new-password"
                          disabled={secPwdLoading}
                        />
                        <Button
                          type="submit"
                          variant="contained"
                          disabled={secPwdLoading}
                          sx={{ alignSelf: 'flex-start', borderRadius: 2, fontWeight: 600 }}
                        >
                          {secPwdLoading ? 'Saving…' : 'Change Password'}
                        </Button>
                      </Stack>
                    </Box>
                  </Paper>

                  {/* Audit log — extracted to its own component */}
                  {hasPermission('all') && <AuditLogCard />}
                </Stack>
              </motion.div>
            )}

            {/* Users Tab */}
            {activeTab === 7 && <NetworkAccessCard />}

            {activeTab === 8 && hasPermission('all') && <UserManagement />}
          </motion.div>
        </Box>{' '}
        {/* end right content */}
      </Box>{' '}
      {/* end sidebar + content flex */}
      {/* Procedure Template Dialog */}
      <Dialog
        open={procedureDialogOpen}
        onClose={() => setProcedureDialogOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>{editingProcedure ? 'Edit Procedure' : 'Add New Procedure'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Procedure Code"
              value={procedureForm.code}
              fullWidth
              size="small"
              required
              InputProps={{ readOnly: true }}
              helperText="Auto-generated"
            />
            <TextField
              label="Procedure Name"
              value={procedureForm.name}
              onChange={(e) => setProcedureForm({ ...procedureForm, name: e.target.value })}
              placeholder="e.g., Custom Procedure"
              fullWidth
              size="small"
              required
            />
            <FormControl size="small" fullWidth>
              <InputLabel>Category</InputLabel>
              <Select
                value={procedureForm.category}
                label="Category"
                onChange={(e) => setProcedureForm({ ...procedureForm, category: e.target.value })}
              >
                <MenuItem value="">None</MenuItem>
                {procedureCategories.map((cat) => (
                  <MenuItem key={cat.name} value={cat.name}>
                    {cat.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small" fullWidth>
              <InputLabel>Chart Condition</InputLabel>
              <Select
                value={procedureForm.chart_condition}
                label="Chart Condition"
                onChange={(e) =>
                  setProcedureForm({ ...procedureForm, chart_condition: e.target.value })
                }
              >
                <MenuItem value="">None (auto-detect from code)</MenuItem>
                <MenuItem value="filling">Filling</MenuItem>
                <MenuItem value="crown">Crown</MenuItem>
                <MenuItem value="rootCanal">Root Canal</MenuItem>
                <MenuItem value="implant">Implant</MenuItem>
                <MenuItem value="extraction">Extraction</MenuItem>
              </Select>
            </FormControl>
            <TextField
              label={`Default Cost (${currencySymbol()})`}
              type="number"
              value={procedureForm.cost}
              onChange={(e) => setProcedureForm({ ...procedureForm, cost: e.target.value })}
              fullWidth
              size="small"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 0 }}>
          <Button onClick={() => setProcedureDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSaveProcedure}
            disabled={!procedureForm.code || !procedureForm.name}
          >
            {editingProcedure ? 'Save Changes' : 'Add Procedure'}
          </Button>
        </DialogActions>
      </Dialog>
      {/* Full restore: replaces everything, so say what goes and what comes back */}
      <Dialog
        open={Boolean(fullRestore)}
        onClose={() => !isRestoring && setFullRestore(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Restore this backup?</DialogTitle>
        <DialogContent>
          {fullRestore && (
            <>
              <Typography sx={{ mb: 2 }}>
                Backup from{' '}
                <strong>{format(parseISO(fullRestore.createdAt), 'd MMMM yyyy, h:mm a')}</strong>:{' '}
                {fullRestore.patients} patients, {fullRestore.appointments} appointments,{' '}
                {fullRestore.billing} charges, {fullRestore.payments} payments and{' '}
                {fullRestore.photoFiles} photos.
              </Typography>
              <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
                Everything in DentCare now will be replaced, including anything added since this
                backup. A copy of the current data is saved first. Everyone will need to sign in
                again, with the passwords from the backup.
              </Alert>
              {fullRestore.photoFiles < fullRestore.photos && (
                <Alert severity="error" sx={{ borderRadius: 2 }}>
                  This backup is missing {fullRestore.photos - fullRestore.photoFiles} of its{' '}
                  {fullRestore.photos} photos. Backups made before version 1.5.1 did not include
                  them.
                </Alert>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 0 }}>
          <Button onClick={() => setFullRestore(null)} disabled={isRestoring}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={handleFullRestoreConfirm}
            disabled={isRestoring}
          >
            {isRestoring ? 'Restoring...' : 'Replace and Restore'}
          </Button>
        </DialogActions>
      </Dialog>
      {/* Import Confirmation Dialog */}
      <Dialog open={restoreDialogOpen} onClose={handleRestoreCancel} maxWidth="sm" fullWidth>
        <DialogTitle>
          <Stack direction="row" spacing={1} alignItems="center">
            <RestoreIcon sx={{ color: 'primary.main' }} />
            <span>Import Data File</span>
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
            This adds the records in the file to what is already here. Anything already in DentCare
            is skipped.
          </Alert>

          {backupStats && (
            <Card variant="outlined" sx={{ borderRadius: 2 }}>
              <CardContent>
                <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 2 }}>
                  In this file:
                </Typography>
                <Grid container spacing={2}>
                  <Grid size={6}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <CheckCircleIcon sx={{ fontSize: 16, color: 'success.main' }} />
                      <Typography variant="body2">{backupStats.patients} Patients</Typography>
                    </Stack>
                  </Grid>
                  <Grid size={6}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <CheckCircleIcon sx={{ fontSize: 16, color: 'success.main' }} />
                      <Typography variant="body2">
                        {backupStats.appointments} Appointments
                      </Typography>
                    </Stack>
                  </Grid>
                  <Grid size={6}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <CheckCircleIcon sx={{ fontSize: 16, color: 'success.main' }} />
                      <Typography variant="body2">{backupStats.billing} Billing Items</Typography>
                    </Stack>
                  </Grid>
                  <Grid size={6}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <CheckCircleIcon sx={{ fontSize: 16, color: 'success.main' }} />
                      <Typography variant="body2">
                        {backupStats.treatmentPlans} Treatment Plans
                      </Typography>
                    </Stack>
                  </Grid>
                  <Grid size={6}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <CheckCircleIcon sx={{ fontSize: 16, color: 'success.main' }} />
                      <Typography variant="body2">
                        {backupStats.prescriptions} Prescriptions
                      </Typography>
                    </Stack>
                  </Grid>
                </Grid>
              </CardContent>
            </Card>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 0 }}>
          <Button onClick={handleRestoreCancel} disabled={isRestoring}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleRestoreConfirm}
            disabled={isRestoring}
            startIcon={<RestoreIcon />}
          >
            {isRestoring ? 'Importing...' : 'Import'}
          </Button>
        </DialogActions>
      </Dialog>
      {/* Removing procedures wholesale is worth a sentence about what goes and
          what stays — treatments already recorded against them are untouched. */}
      <Dialog
        open={Boolean(bulkProcedureDialog)}
        onClose={() => setBulkProcedureDialog(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700 }}>
          {`Remove ${selectedProcedures.length} procedure${
            selectedProcedures.length === 1 ? '' : 's'
          }?`}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            These are removed from the list of procedures you can pick from.
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            Treatments already recorded against them are not affected — this only changes what is
            offered from now on.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setBulkProcedureDialog(null)} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={deleteSelectedProcedures}
            sx={{ textTransform: 'none' }}
          >
            Remove
          </Button>
        </DialogActions>
      </Dialog>
    </motion.div>
  );
}

export default Settings;
