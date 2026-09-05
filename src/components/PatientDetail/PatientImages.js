import React, { useEffect, useState, useCallback } from 'react';
import { clickable } from '../../utils/clickable';
import {
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  CardMedia,
  Chip,
  Dialog,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import DeleteIcon from '@mui/icons-material/Delete';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import CloseIcon from '@mui/icons-material/Close';
import NavigateBeforeIcon from '@mui/icons-material/NavigateBefore';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import { format, parseISO } from 'date-fns';
import {
  addPatientImage,
  getPatientImagesAsync,
  deletePatientImage,
} from '../../services/database';
import { getImageFileUrl, savePatientImage } from '../../services/fileStorage';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';

const categoryColors = {
  xrays: '#3b82f6',
  photos: '#10b981',
  scans: '#8b5cf6',
  other: '#64748b',
};

function PatientImages({ patientId }) {
  const [images, setImages] = useState([]);
  const [category, setCategory] = useState('xrays');
  const [filterCategory, setFilterCategory] = useState('all');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, id: null });

  const loadImages = useCallback(async () => {
    const data = await getPatientImagesAsync(patientId);
    setImages(data);
  }, [patientId]);

  useEffect(() => {
    loadImages();
  }, [loadImages]);

  const handleFileSelect = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const stored = await savePatientImage(patientId, file, category);
    await addPatientImage(patientId, stored);
    loadImages();
    event.target.value = '';
  };

  const filteredImages =
    filterCategory === 'all' ? images : images.filter((img) => img.category === filterCategory);

  const openLightbox = (index) => {
    setCurrentImageIndex(index);
    setLightboxOpen(true);
  };

  const closeLightbox = () => {
    setLightboxOpen(false);
  };

  const navigateLightbox = useCallback(
    (direction) => {
      if (direction === 'prev') {
        setCurrentImageIndex((prev) => (prev > 0 ? prev - 1 : filteredImages.length - 1));
      } else {
        setCurrentImageIndex((prev) => (prev < filteredImages.length - 1 ? prev + 1 : 0));
      }
    },
    [filteredImages.length]
  );

  const handleDeleteClick = (id) => {
    setDeleteDialog({ open: true, id });
  };

  const handleDeleteConfirm = async () => {
    if (deleteDialog.id) {
      await deletePatientImage(deleteDialog.id);
      loadImages();
    }
    setDeleteDialog({ open: false, id: null });
  };

  // Keyboard navigation for lightbox
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!lightboxOpen) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') navigateLightbox('prev');
      if (e.key === 'ArrowRight') navigateLightbox('next');
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen, navigateLightbox]);

  return (
    <Box>
      <Stack
        direction="row"
        spacing={2}
        alignItems="center"
        sx={{ mb: 3 }}
        flexWrap="wrap"
        useFlexGap
      >
        <TextField
          select
          label="Upload Category"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          sx={{ width: 160 }}
          size="small"
        >
          <MenuItem value="xrays">X-rays</MenuItem>
          <MenuItem value="photos">Photos</MenuItem>
          <MenuItem value="scans">Scans</MenuItem>
          <MenuItem value="other">Other</MenuItem>
        </TextField>
        <Button variant="contained" component="label" startIcon={<AddPhotoAlternateIcon />}>
          Upload Image
          <input hidden type="file" accept="image/*" onChange={handleFileSelect} />
        </Button>
        <Box sx={{ flexGrow: 1 }} />
        <FormControl size="small" sx={{ minWidth: 140 }}>
          <InputLabel>Filter</InputLabel>
          <Select
            value={filterCategory}
            label="Filter"
            onChange={(e) => setFilterCategory(e.target.value)}
          >
            <MenuItem value="all">All Categories</MenuItem>
            <MenuItem value="xrays">X-rays</MenuItem>
            <MenuItem value="photos">Photos</MenuItem>
            <MenuItem value="scans">Scans</MenuItem>
            <MenuItem value="other">Other</MenuItem>
          </Select>
        </FormControl>
        <Chip
          label={`${filteredImages.length} image${filteredImages.length !== 1 ? 's' : ''}`}
          size="small"
          variant="outlined"
        />
      </Stack>

      {filteredImages.length === 0 ? (
        <EmptyState
          type="images"
          actionLabel="Upload Image"
          onAction={() => document.querySelector('input[type="file"]')?.click()}
        />
      ) : (
        <Grid container spacing={2}>
          {filteredImages.map((image, index) => (
            <Grid key={image.id} size={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
              <Card
                sx={{
                  borderRadius: 3,
                  overflow: 'hidden',
                  transition: 'all 0.2s ease',
                  '&:hover': {
                    boxShadow: '0 8px 30px rgba(0, 0, 0, 0.12)',
                    transform: 'translateY(-2px)',
                  },
                }}
              >
                <Box
                  sx={{
                    position: 'relative',
                    cursor: 'pointer',
                    '&:hover .overlay': { opacity: 1 },
                  }}
                  {...clickable(() => openLightbox(index))}
                >
                  <CardMedia
                    component="img"
                    height="180"
                    image={getImageFileUrl(image.file_path)}
                    sx={{ objectFit: 'cover' }}
                  />
                  <Box
                    className="overlay"
                    sx={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      backgroundColor: 'rgba(0, 0, 0, 0.4)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: 0,
                      transition: 'opacity 0.2s',
                    }}
                  >
                    <ZoomInIcon sx={{ color: 'white', fontSize: 40 }} />
                  </Box>
                </Box>
                <CardContent sx={{ py: 1.5 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" fontWeight={500} noWrap>
                        {image.file_name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {image.created_at ? format(parseISO(image.created_at), 'MMM d, yyyy') : ''}
                      </Typography>
                    </Box>
                    <Chip
                      label={image.category}
                      size="small"
                      sx={{
                        backgroundColor: categoryColors[image.category] || categoryColors.other,
                        color: 'white',
                        fontSize: 11,
                        height: 22,
                      }}
                    />
                  </Stack>
                </CardContent>
                <CardActions sx={{ pt: 0, justifyContent: 'flex-end' }}>
                  <Tooltip title="Delete image">
                    <IconButton
                      size="small"
                      color="error"
                      onClick={() => handleDeleteClick(image.id)}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </CardActions>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      {/* Lightbox Dialog */}
      <Dialog
        open={lightboxOpen}
        onClose={closeLightbox}
        maxWidth="lg"
        fullWidth
        PaperProps={{
          sx: {
            backgroundColor: 'transparent',
            boxShadow: 'none',
            overflow: 'visible',
          },
        }}
      >
        <Box sx={{ position: 'relative' }}>
          <IconButton
            onClick={closeLightbox}
            sx={{
              position: 'absolute',
              top: -40,
              right: 0,
              color: 'white',
              backgroundColor: 'rgba(0, 0, 0, 0.5)',
              '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.7)' },
            }}
          >
            <CloseIcon />
          </IconButton>

          {filteredImages.length > 1 && (
            <>
              <IconButton
                onClick={() => navigateLightbox('prev')}
                sx={{
                  position: 'absolute',
                  left: -60,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'white',
                  backgroundColor: 'rgba(0, 0, 0, 0.5)',
                  '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.7)' },
                }}
              >
                <NavigateBeforeIcon />
              </IconButton>
              <IconButton
                onClick={() => navigateLightbox('next')}
                sx={{
                  position: 'absolute',
                  right: -60,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'white',
                  backgroundColor: 'rgba(0, 0, 0, 0.5)',
                  '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.7)' },
                }}
              >
                <NavigateNextIcon />
              </IconButton>
            </>
          )}

          {filteredImages[currentImageIndex] && (
            <Box sx={{ textAlign: 'center' }}>
              <img
                src={getImageFileUrl(filteredImages[currentImageIndex].file_path)}
                alt={filteredImages[currentImageIndex].file_name}
                style={{
                  maxWidth: '100%',
                  maxHeight: '80vh',
                  borderRadius: 8,
                  boxShadow: '0 4px 30px rgba(0, 0, 0, 0.3)',
                }}
              />
              <Box sx={{ mt: 2, color: 'white', textAlign: 'center' }}>
                <Typography variant="subtitle1">
                  {filteredImages[currentImageIndex].file_name}
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.7 }}>
                  {currentImageIndex + 1} of {filteredImages.length} •{' '}
                  {filteredImages[currentImageIndex].category}
                </Typography>
              </Box>
            </Box>
          )}
        </Box>
      </Dialog>

      <ConfirmDialog
        open={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, id: null })}
        onConfirm={handleDeleteConfirm}
        title="Delete Image"
        message="Are you sure you want to delete this image? This action cannot be undone."
        confirmText="Delete"
        variant="danger"
      />
    </Box>
  );
}

export default PatientImages;
