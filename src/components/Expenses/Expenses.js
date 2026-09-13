import React, { useEffect, useState, useCallback } from 'react';
import { formatCurrency } from '../../utils/currency';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControl,
  Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import CalendarTodayIcon from '@mui/icons-material/CalendarToday';
import { motion } from 'framer-motion';
import { format, parseISO, subDays, startOfMonth, endOfMonth, isValid } from 'date-fns';
import {
  getExpensesAsync,
  addExpense,
  updateExpense,
  deleteExpense,
  getExpenseCategoriesAsync,
  getExpenseSummaryAsync,
  getTotalExpensesAsync,
} from '../../services/database';
import ExpenseEditor from './ExpenseEditor';
import { useDataSync } from '../../hooks/useDataSync';
import ExpenseChart from './ExpenseChart';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';
import { animations } from '../../theme';

const datePresets = [
  { label: 'Today', value: 'today' },
  { label: 'Last 7 Days', value: '7d' },
  { label: 'This Month', value: 'month' },
  { label: 'Last 30 Days', value: '30d' },
  { label: 'All Time', value: 'all' },
];

function Expenses() {
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [summary, setSummary] = useState([]);
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [datePreset, setDatePreset] = useState('month');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, expense: null });

  const getDateRange = () => {
    const now = new Date();
    switch (datePreset) {
      case 'today': {
        const today = format(now, 'yyyy-MM-dd');
        return { start: today, end: today };
      }
      case '7d':
        return { start: format(subDays(now, 7), 'yyyy-MM-dd'), end: format(now, 'yyyy-MM-dd') };
      case 'month':
        return {
          start: format(startOfMonth(now), 'yyyy-MM-dd'),
          end: format(endOfMonth(now), 'yyyy-MM-dd'),
        };
      case '30d':
        return { start: format(subDays(now, 30), 'yyyy-MM-dd'), end: format(now, 'yyyy-MM-dd') };
      default:
        return null;
    }
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const dateRange = getDateRange();
      const [expensesData, categoriesData, summaryData, total] = await Promise.all([
        getExpensesAsync(dateRange),
        getExpenseCategoriesAsync(),
        getExpenseSummaryAsync(dateRange),
        getTotalExpensesAsync(dateRange),
      ]);
      setExpenses(expensesData);
      setCategories(categoriesData);
      setSummary(summaryData);
      setTotalExpenses(total);
    } finally {
      // A spinner that never stops reports no error and never finishes.
      setLoading(false);
    }
  }, [datePreset]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useDataSync(loadData);

  const handleAddNew = () => {
    setEditingExpense(null);
    setEditorOpen(true);
  };

  const handleEdit = (expense) => {
    setEditingExpense(expense);
    setEditorOpen(true);
  };

  const handleSave = async (expense) => {
    if (editingExpense) {
      await updateExpense(editingExpense.id, expense);
    } else {
      await addExpense(expense);
    }
    setEditorOpen(false);
    setEditingExpense(null);
    loadData();
  };

  const handleDelete = (expense) => {
    setDeleteDialog({ open: true, expense });
  };

  const confirmDelete = async () => {
    if (deleteDialog.expense) {
      await deleteExpense(deleteDialog.expense.id);
      loadData();
    }
    setDeleteDialog({ open: false, expense: null });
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

  const getCategoryColor = (categoryName) => {
    const cat = categories.find((c) => c.name === categoryName);
    return cat?.color || '#64748b';
  };

  const filteredExpenses = expenses.filter((exp) => {
    const matchesSearch =
      !search ||
      exp.description?.toLowerCase().includes(search.toLowerCase()) ||
      exp.category?.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = categoryFilter === 'all' || exp.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  if (loading) {
    return (
      <Box sx={{ p: 3 }}>
        <LinearProgress />
      </Box>
    );
  }

  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={animations.container}
      style={{ padding: 24 }}
    >
      {/* Enhanced Header */}
      <motion.div variants={animations.header}>
        <Paper
          elevation={0}
          sx={{
            p: 3,
            mb: 3,
            borderRadius: 4,
            background: '#059669',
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
            direction="row"
            justifyContent="space-between"
            alignItems="center"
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
                  <AccountBalanceWalletIcon sx={{ fontSize: 28 }} />
                </Box>
              </motion.div>
              <Box>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0, duration: 0.2 }}
                >
                  <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: '-0.02em' }}>
                    Expenses
                  </Typography>
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.03, duration: 0.2 }}
                >
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Track and manage clinic expenses
                  </Typography>
                </motion.div>
              </Box>
            </Stack>
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.4, duration: 0.3 }}
            >
              <Button
                component={motion.button}
                whileHover={{ scale: 1.03, y: -2 }}
                whileTap={{ scale: 0.97 }}
                variant="contained"
                startIcon={<AddIcon />}
                onClick={handleAddNew}
                sx={{
                  backgroundColor: 'rgba(255,255,255,0.2) !important',
                  backdropFilter: 'blur(10px)',
                  color: '#ffffff !important',
                  fontWeight: 600,
                  px: 2.5,
                  py: 1.2,
                  borderRadius: 2.5,
                  textTransform: 'none',
                  border: '1px solid rgba(255,255,255,0.3)',
                  boxShadow: '0 4px 15px rgba(0,0,0,0.2)',
                  transition: 'all 0.2s ease',
                  '&:hover': {
                    backgroundColor: 'rgba(255,255,255,0.3) !important',
                    boxShadow: '0 6px 20px rgba(0,0,0,0.25)',
                  },
                }}
              >
                Add Expense
              </Button>
            </motion.div>
          </Stack>
        </Paper>
      </motion.div>

      {/* Summary Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card
            sx={{
              borderRadius: 3,
              background: '#4F46E5',
            }}
          >
            <CardContent>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                <AccountBalanceWalletIcon sx={{ color: 'rgba(255,255,255,0.8)' }} />
                <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.8)' }}>
                  Total Expenses
                </Typography>
              </Stack>
              <Typography variant="h4" fontWeight={700} sx={{ color: 'white' }}>
                {formatCurrency(totalExpenses)}
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.7)' }}>
                {datePresets.find((p) => p.value === datePreset)?.label}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card
            sx={{
              borderRadius: 3,
              background: '#059669',
            }}
          >
            <CardContent>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                <TrendingUpIcon sx={{ color: 'rgba(255,255,255,0.8)' }} />
                <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.8)' }}>
                  Transactions
                </Typography>
              </Stack>
              <Typography variant="h4" fontWeight={700} sx={{ color: 'white' }}>
                {expenses.length}
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.7)' }}>
                Expense entries
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <ExpenseChart data={summary} />
        </Grid>
      </Grid>

      {/* Filters */}
      <Card sx={{ mb: 3, borderRadius: 3 }}>
        <CardContent>
          <Grid container spacing={2} alignItems="center">
            <Grid size={{ xs: 12, sm: 3 }}>
              <TextField
                fullWidth
                size="small"
                placeholder="Search expenses..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ color: 'text.secondary' }} />
                    </InputAdornment>
                  ),
                }}
              />
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Category</InputLabel>
                <Select
                  value={categoryFilter}
                  label="Category"
                  onChange={(e) => setCategoryFilter(e.target.value)}
                >
                  <MenuItem value="all">All Categories</MenuItem>
                  {categories.map((cat) => (
                    <MenuItem key={cat.id} value={cat.name}>
                      {cat.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Date Range</InputLabel>
                <Select
                  value={datePreset}
                  label="Date Range"
                  onChange={(e) => setDatePreset(e.target.value)}
                >
                  {datePresets.map((preset) => (
                    <MenuItem key={preset.value} value={preset.value}>
                      {preset.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 3 }}>
              <Typography variant="body2" color="text.secondary" textAlign="right">
                {filteredExpenses.length} expense{filteredExpenses.length !== 1 ? 's' : ''}
              </Typography>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Expenses Table */}
      {filteredExpenses.length === 0 ? (
        <EmptyState
          icon={<AccountBalanceWalletIcon sx={{ fontSize: 64 }} />}
          title="No expenses found"
          description={
            search || categoryFilter !== 'all'
              ? 'No expenses match your filters'
              : 'Add your first expense to start tracking'
          }
          action={
            !search &&
            categoryFilter === 'all' && (
              <Button variant="contained" startIcon={<AddIcon />} onClick={handleAddNew}>
                Add Expense
              </Button>
            )
          }
        />
      ) : (
        <TableContainer component={Paper} sx={{ borderRadius: 3 }}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Date</TableCell>
                <TableCell>Category</TableCell>
                <TableCell>Description</TableCell>
                <TableCell align="right">Amount</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredExpenses.map((expense) => (
                <TableRow key={expense.id} hover>
                  <TableCell>
                    <Stack direction="row" alignItems="center" spacing={1}>
                      <CalendarTodayIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
                      <Typography variant="body2">{formatDate(expense.expense_date)}</Typography>
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={expense.category}
                      size="small"
                      sx={{
                        bgcolor: `${getCategoryColor(expense.category)}20`,
                        color: getCategoryColor(expense.category),
                        fontWeight: 500,
                      }}
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{expense.description || '—'}</Typography>
                    {expense.inventory_name && (
                      <Typography variant="caption" color="text.secondary">
                        Linked to: {expense.inventory_name}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right">
                    <Typography variant="body2" fontWeight={600}>
                      {formatCurrency(expense.amount)}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <IconButton
                      size="small"
                      onClick={() => handleEdit(expense)}
                      aria-label="Edit expense"
                    >
                      <EditIcon fontSize="small" />
                    </IconButton>
                    <IconButton
                      size="small"
                      color="error"
                      onClick={() => handleDelete(expense)}
                      aria-label="Delete expense"
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {/* Editor Dialog */}
      <ExpenseEditor
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditingExpense(null);
        }}
        onSave={handleSave}
        expense={editingExpense}
        categories={categories}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteDialog.open}
        title="Delete Expense"
        message={`Are you sure you want to delete this expense of ${formatCurrency(deleteDialog.expense?.amount)}? This action cannot be undone.`}
        confirmText="Delete"
        confirmColor="error"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteDialog({ open: false, expense: null })}
      />
    </motion.div>
  );
}

export default Expenses;
