import React, { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import {
  Alert,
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
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import WarningIcon from '@mui/icons-material/Warning';
import AddCircleIcon from '@mui/icons-material/AddCircle';
import RemoveCircleIcon from '@mui/icons-material/RemoveCircle';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import { motion } from 'framer-motion';
import { animations } from '../../theme';
import {
  getInventoryItemsAsync,
  addInventoryItem,
  updateInventoryItem,
  deleteInventoryItem,
  adjustInventoryStock,
  getLowStockItemsAsync,
} from '../../services/database';
import InventoryEditor from './InventoryEditor';
import { useDataSync } from '../../hooks/useDataSync';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';

const categoryColors = {
  Consumables: '#4F46E5',
  Instruments: '#4F46E5',
  Medications: '#059669',
  Equipment: '#B45309',
  'Office Supplies': '#64748b',
  Other: '#64748B',
};

// Use enhanced animations from theme
const containerVariants = animations.container;

function Inventory() {
  const { hasPermission } = useAuth();
  const canManageInventory = hasPermission('manage_inventory');

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, item: null });
  const [lowStockCount, setLowStockCount] = useState(0);

  const loadData = async () => {
    setLoading(true);
    try {
      // Together: the low-stock count is its own query and has no need to wait
      // for the full list to come back first.
      const [data, lowStock] = await Promise.all([
        getInventoryItemsAsync(),
        getLowStockItemsAsync(),
      ]);
      setItems(data);
      setLowStockCount(lowStock.length);
    } finally {
      // A spinner that never stops reports no error and never finishes.
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useDataSync(loadData);

  const handleAddNew = () => {
    setEditingItem(null);
    setEditorOpen(true);
  };

  const handleEdit = (item) => {
    setEditingItem(item);
    setEditorOpen(true);
  };

  const handleSave = async (item) => {
    if (editingItem) {
      await updateInventoryItem(editingItem.id, item);
    } else {
      await addInventoryItem(item);
    }
    setEditorOpen(false);
    setEditingItem(null);
    loadData();
  };

  const handleDelete = (item) => {
    setDeleteDialog({ open: true, item });
  };

  const confirmDelete = async () => {
    if (deleteDialog.item) {
      await deleteInventoryItem(deleteDialog.item.id);
      loadData();
    }
    setDeleteDialog({ open: false, item: null });
  };

  const handleQuickAdjust = async (item, adjustment) => {
    await adjustInventoryStock(item.id, adjustment);
    loadData();
  };

  const categories = [...new Set(items.map((i) => i.category).filter(Boolean))];

  const filteredItems = items.filter((item) => {
    const matchesSearch =
      !search ||
      item.name?.toLowerCase().includes(search.toLowerCase()) ||
      item.supplier?.toLowerCase().includes(search.toLowerCase());

    const matchesCategory = categoryFilter === 'all' || item.category === categoryFilter;

    const matchesStock =
      stockFilter === 'all' ||
      (stockFilter === 'low' &&
        (item.quantity === 0 ||
          (item.min_stock_level > 0 && item.quantity <= item.min_stock_level))) ||
      (stockFilter === 'ok' &&
        item.quantity > 0 &&
        (item.min_stock_level === 0 || item.quantity > item.min_stock_level));

    return matchesSearch && matchesCategory && matchesStock;
  });

  const isLowStock = (item) =>
    item.quantity === 0 || (item.min_stock_level > 0 && item.quantity <= item.min_stock_level);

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
      variants={containerVariants}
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
                  <Inventory2Icon sx={{ fontSize: 28 }} />
                </Box>
              </motion.div>
              <Box>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0, duration: 0.2 }}
                >
                  <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: '-0.02em' }}>
                    Inventory
                  </Typography>
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.03, duration: 0.2 }}
                >
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    {items.length} items in stock
                  </Typography>
                </motion.div>
              </Box>
            </Stack>
            {canManageInventory && (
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
                  Add Item
                </Button>
              </motion.div>
            )}
          </Stack>
        </Paper>
      </motion.div>

      {/* Low Stock Alert */}
      {lowStockCount > 0 && (
        <Alert severity="warning" sx={{ mb: 3, borderRadius: 2 }} icon={<WarningIcon />}>
          {lowStockCount} item{lowStockCount > 1 ? 's' : ''} running low on stock
        </Alert>
      )}

      {/* Filters */}
      <Card sx={{ mb: 3, borderRadius: 3 }}>
        <CardContent>
          <Grid container spacing={2} alignItems="center">
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                fullWidth
                size="small"
                placeholder="Search items..."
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
                    <MenuItem key={cat} value={cat}>
                      {cat}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Stock Status</InputLabel>
                <Select
                  value={stockFilter}
                  label="Stock Status"
                  onChange={(e) => setStockFilter(e.target.value)}
                >
                  <MenuItem value="all">All Items</MenuItem>
                  <MenuItem value="low">Low Stock</MenuItem>
                  <MenuItem value="ok">In Stock</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 2 }}>
              <Typography variant="body2" color="text.secondary" textAlign="right">
                {filteredItems.length} item{filteredItems.length !== 1 ? 's' : ''}
              </Typography>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Items Grid */}
      {filteredItems.length === 0 ? (
        <EmptyState
          icon={<Inventory2Icon sx={{ fontSize: 64 }} />}
          title="No inventory items"
          description={
            search || categoryFilter !== 'all'
              ? 'No items match your filters'
              : 'Add your first inventory item to get started'
          }
          action={
            canManageInventory &&
            !search &&
            categoryFilter === 'all' && (
              <Button variant="contained" startIcon={<AddIcon />} onClick={handleAddNew}>
                Add Item
              </Button>
            )
          }
        />
      ) : (
        <motion.div variants={containerVariants} initial="hidden" animate="visible">
          <Grid container spacing={2}>
            {filteredItems.map((item) => (
              <Grid key={item.id} size={{ xs: 12, sm: 6, md: 4 }}>
                {/* Animates itself in: the parent's entrance runs once on
                    mount, before the items have loaded, so cards arriving after
                    it inherited "hidden" and were never shown. */}
                <motion.div {...animations.itemOnMount}>
                  <Card
                    sx={{
                      borderRadius: 3,
                      border: isLowStock(item) ? '2px solid #B45309' : 'none',
                      bgcolor: isLowStock(item) ? 'rgba(245, 158, 11, 0.05)' : 'background.paper',
                    }}
                  >
                    <CardContent>
                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        alignItems="flex-start"
                        sx={{ mb: 2 }}
                      >
                        <Box sx={{ flex: 1 }}>
                          <Typography variant="subtitle1" fontWeight={600} noWrap>
                            {item.name}
                          </Typography>
                          {item.category && (
                            <Chip
                              label={item.category}
                              size="small"
                              sx={{
                                mt: 0.5,
                                bgcolor: `${categoryColors[item.category] || '#64748b'}20`,
                                color: categoryColors[item.category] || '#64748b',
                                fontWeight: 500,
                              }}
                            />
                          )}
                        </Box>
                        {canManageInventory && (
                          <Stack direction="row" spacing={0.5}>
                            <IconButton
                              size="small"
                              onClick={() => handleEdit(item)}
                              aria-label="Edit item"
                            >
                              <EditIcon fontSize="small" />
                            </IconButton>
                            <IconButton
                              aria-label="Delete item"
                              size="small"
                              color="error"
                              onClick={() => handleDelete(item)}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Stack>
                        )}
                      </Stack>

                      {/* Stock Level */}
                      <Box sx={{ mb: 2 }}>
                        <Stack
                          direction="row"
                          alignItems="center"
                          justifyContent="space-between"
                          sx={{ mb: 0.5 }}
                        >
                          <Typography variant="body2" color="text.secondary">
                            Stock Level
                          </Typography>
                          {isLowStock(item) && (
                            <Chip
                              icon={<WarningIcon sx={{ fontSize: 14 }} />}
                              label="Low Stock"
                              size="small"
                              color="warning"
                              sx={{ height: 20, '& .MuiChip-label': { px: 1, fontSize: 11 } }}
                            />
                          )}
                        </Stack>
                        <Stack direction="row" alignItems="center" spacing={1}>
                          {canManageInventory && (
                            <Tooltip title="Decrease">
                              <IconButton
                                size="small"
                                onClick={() => handleQuickAdjust(item, -1)}
                                disabled={item.quantity <= 0}
                              >
                                <RemoveCircleIcon
                                  color={item.quantity <= 0 ? 'disabled' : 'error'}
                                />
                              </IconButton>
                            </Tooltip>
                          )}
                          <Typography
                            variant="h5"
                            fontWeight={700}
                            sx={{ minWidth: 60, textAlign: 'center' }}
                          >
                            {item.quantity}
                          </Typography>
                          {canManageInventory && (
                            <Tooltip title="Increase">
                              <IconButton size="small" onClick={() => handleQuickAdjust(item, 1)}>
                                <AddCircleIcon color="success" />
                              </IconButton>
                            </Tooltip>
                          )}
                          {item.unit && (
                            <Typography variant="body2" color="text.secondary">
                              {item.unit}
                            </Typography>
                          )}
                        </Stack>
                        {item.min_stock_level > 0 && (
                          <Typography variant="caption" color="text.secondary">
                            Min. stock: {item.min_stock_level}
                          </Typography>
                        )}
                      </Box>

                      {/* Details */}
                      <Stack spacing={0.5}>
                        {item.unit_cost > 0 && (
                          <Typography variant="body2" color="text.secondary">
                            Unit cost: ${item.unit_cost.toFixed(2)}
                          </Typography>
                        )}
                        {item.supplier && (
                          <Typography variant="body2" color="text.secondary" noWrap>
                            Supplier: {item.supplier}
                          </Typography>
                        )}
                      </Stack>
                    </CardContent>
                  </Card>
                </motion.div>
              </Grid>
            ))}
          </Grid>
        </motion.div>
      )}

      {/* Editor Dialog */}
      <InventoryEditor
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSave}
        item={editingItem}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteDialog.open}
        title="Delete Item"
        message={`Are you sure you want to delete "${deleteDialog.item?.name}"? This action cannot be undone.`}
        confirmText="Delete"
        confirmColor="error"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteDialog({ open: false, item: null })}
      />
    </motion.div>
  );
}

export default Inventory;
