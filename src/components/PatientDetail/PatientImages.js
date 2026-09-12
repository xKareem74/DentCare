import React, { useEffect, useState, useCallback } from 'react';
import { clickable } from '../../utils/clickable';
import {
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  CardMedia,
  Checkbox,
  Chip,
  Alert,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,
  IconButton,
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
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import DeleteIcon from '@mui/icons-material/Delete';
import DriveFileRenameOutlineIcon from '@mui/icons-material/DriveFileRenameOutline';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import CloseIcon from '@mui/icons-material/Close';
import NavigateBeforeIcon from '@mui/icons-material/NavigateBefore';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import { format, parseISO } from 'date-fns';
import {
  addPatientImage,
  getPatientImagesAsync,
  updatePatientImage,
  deletePatientImage,
} from '../../services/database';
import {
  downloadPatientImages,
  loadPatientImageData,
  savePatientImage,
} from '../../services/fileStorage';
import { imageName, uniqueName, withoutImageExtension } from '../../utils/documentName';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';

const categoryColors = {
  xrays: '#4F46E5',
  photos: '#059669',
  scans: '#4F46E5',
  other: '#64748b',
};

/**
 * One stored image, fetched by id.
 *
 * The bytes come back as a data URL from the database layer, so this renders
 * the same whether the app is running on the front desk or in a browser on a
 * tablet. Previously the src was a `file:///` path into the desk machine's own
 * disk, which every other device drew as a broken icon.
 */
function useImageData(image) {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    setFailed(false);
    if (!image?.id) return undefined;
    loadPatientImageData(image.id)
      .then((data) => {
        if (cancelled) return;
        if (data) setSrc(data);
        else setFailed(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [image?.id]);

  return { src, failed };
}

function PatientImageMedia({ image }) {
  const { src, failed } = useImageData(image);

  if (!src) {
    return (
      <Box
        sx={{
          height: 180,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          bgcolor: 'action.hover',
          color: 'text.disabled',
          fontSize: 12,
        }}
      >
        {failed ? 'Image unavailable' : 'Loading...'}
      </Box>
    );
  }

  return <CardMedia component="img" height="180" image={src} sx={{ objectFit: 'cover' }} />;
}

function PatientImageFull({ image, style }) {
  const { src, failed } = useImageData(image);

  if (!src) {
    return (
      <Typography sx={{ color: 'rgba(255,255,255,0.7)', py: 6 }}>
        {failed ? 'This image could not be loaded.' : 'Loading...'}
      </Typography>
    );
  }

  return <img src={src} alt={image?.file_name || 'Patient image'} style={style} />;
}

function PatientImages({ patientId, patientName = '' }) {
  const [images, setImages] = useState([]);
  const [category, setCategory] = useState('xrays');
  const [filterCategory, setFilterCategory] = useState('all');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, id: null });
  const [uploading, setUploading] = useState(null);
  const [uploadError, setUploadError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [renameDialog, setRenameDialog] = useState({ open: false, image: null, value: '' });
  const [downloading, setDownloading] = useState(false);

  const loadImages = useCallback(async () => {
    const data = await getPatientImagesAsync(patientId);
    setImages(data);
  }, [patientId]);

  useEffect(() => {
    loadImages();
  }, [loadImages]);

  /**
   * Upload everything that was picked, one file at a time.
   *
   * Sequentially rather than all at once: each upload carries a whole image
   * base64-encoded through a single IPC channel, and firing twenty at a phone
   * over the clinic wifi is how the upload stalls rather than how it goes
   * faster. It also means a count that means something while it runs.
   *
   * One bad file - a PDF dropped in among the X-rays, something past the size
   * limit - no longer takes the rest of the batch down with it. The good ones
   * go in and the failures are named at the end.
   */
  const handleFileSelect = async (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    setUploadError('');
    setNotice('');
    setUploading({ done: 0, total: files.length });

    // Names are made unique against the gallery as it stands *plus* the ones
    // being added right now - the list on screen does not know about them yet.
    const taken = new Set(images.map((img) => withoutImageExtension(img.file_name)));
    const failures = [];
    let added = 0;

    for (const [index, file] of files.entries()) {
      setUploading({ done: index, total: files.length });
      try {
        // eslint-disable-next-line no-await-in-loop
        const stored = await savePatientImage(patientId, file, category);
        const name = uniqueName(imageName(category, patientName), taken);
        taken.add(name);
        // eslint-disable-next-line no-await-in-loop
        await addPatientImage(patientId, { ...stored, file_name: name });
        added += 1;
      } catch (e) {
        failures.push(`${file.name}: ${e?.message || 'could not be uploaded'}`);
      }
    }

    await loadImages();
    setUploading(null);
    event.target.value = '';

    if (failures.length > 0) {
      // Said out loud. This used to fail silently on any device that is not
      // the front desk machine, and the only sign was a crash.
      setUploadError(
        added > 0
          ? `Added ${added} of ${files.length}. ${failures.join('; ')}`
          : failures.join('; ')
      );
    } else if (added > 1) {
      setNotice(`Added ${added} images.`);
    }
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
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteDialog.id);
        return next;
      });
      loadImages();
    }
    setDeleteDialog({ open: false, id: null });
  };

  // ---- picking images out of the gallery ---------------------------------

  const toggleSelected = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Everything currently on screen, which with a filter applied is the useful
  // meaning of "all" - selecting hidden X-rays from a Photos view would be a
  // surprise the next time someone hit Download.
  const allShownSelected =
    filteredImages.length > 0 && filteredImages.every((img) => selectedIds.has(img.id));

  const toggleSelectAll = () => {
    setSelectedIds(allShownSelected ? new Set() : new Set(filteredImages.map((img) => img.id)));
  };

  /**
   * Save the chosen images. One comes down as itself; several as one archive.
   */
  const handleDownload = async (chosen) => {
    setUploadError('');
    setNotice('');
    setDownloading(true);
    try {
      const result = await downloadPatientImages(chosen, patientName);
      if (!result.saved) return; // the save dialog was dismissed
      const missing = result.missing
        ? ` ${result.missing} could not be found on disk and were left out.`
        : '';
      setNotice(
        result.count === 1 ? `Saved ${result.name}.` : `Saved ${result.count} images.${missing}`
      );
    } catch (e) {
      setUploadError(e?.message || 'Those images could not be saved.');
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadSelected = () =>
    handleDownload(images.filter((img) => selectedIds.has(img.id)));

  // ---- renaming ----------------------------------------------------------

  const openRename = (image) => {
    // Without the extension: it is not part of the name anyone chose, and the
    // right one is put back from the image's own content type on the way out.
    setRenameDialog({ open: true, image, value: withoutImageExtension(image.file_name || '') });
  };

  const closeRename = () => setRenameDialog({ open: false, image: null, value: '' });

  const handleRenameSave = async () => {
    const name = renameDialog.value.trim();
    if (!name || !renameDialog.image) return;
    await updatePatientImage(renameDialog.image.id, { file_name: name });
    closeRename();
    loadImages();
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
      {uploadError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setUploadError('')}>
          {uploadError}
        </Alert>
      )}
      {notice && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>
          {notice}
        </Alert>
      )}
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
        <Button
          variant="contained"
          component="label"
          disabled={Boolean(uploading)}
          startIcon={<AddPhotoAlternateIcon />}
        >
          {uploading ? `Uploading ${uploading.done + 1} of ${uploading.total}...` : 'Upload Images'}
          <input
            hidden
            multiple
            type="file"
            accept="image/*"
            disabled={Boolean(uploading)}
            onChange={handleFileSelect}
          />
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
        {filteredImages.length > 0 && (
          <Tooltip title={allShownSelected ? 'Clear selection' : 'Select all shown'}>
            <IconButton size="small" onClick={toggleSelectAll}>
              {allShownSelected ? (
                <CheckBoxIcon fontSize="small" sx={{ color: 'primary.main' }} />
              ) : (
                <CheckBoxOutlineBlankIcon fontSize="small" />
              )}
            </IconButton>
          </Tooltip>
        )}
        <Chip
          label={`${filteredImages.length} image${filteredImages.length !== 1 ? 's' : ''}`}
          size="small"
          variant="outlined"
        />
      </Stack>

      {uploading && (
        <LinearProgress
          variant="determinate"
          value={(uploading.done / uploading.total) * 100}
          sx={{ mb: 2, borderRadius: 1 }}
        />
      )}

      {/* What to do with the images that are ticked.
          unmountOnExit because a collapsed bar is only visually gone: its
          Download and Clear buttons stay in the page, and tabbing through the
          gallery lands on buttons nobody can see. */}
      <Collapse in={selectedIds.size > 0} unmountOnExit>
        <Paper
          elevation={3}
          sx={{ mb: 2, p: 1.5, borderRadius: 2, background: '#4F46E5', color: 'white' }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1 }}>
              {selectedIds.size} image{selectedIds.size !== 1 ? 's' : ''} selected
            </Typography>
            <Button
              size="small"
              variant="outlined"
              disabled={downloading}
              startIcon={<FileDownloadIcon />}
              onClick={handleDownloadSelected}
              sx={{
                color: 'white',
                borderColor: 'rgba(255,255,255,0.5)',
                '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' },
              }}
            >
              {downloading ? 'Saving...' : 'Download'}
            </Button>
            <Button
              size="small"
              onClick={() => setSelectedIds(new Set())}
              sx={{ color: 'white', '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' } }}
            >
              Clear
            </Button>
          </Stack>
        </Paper>
      </Collapse>

      {filteredImages.length === 0 ? (
        <EmptyState
          type="images"
          actionLabel="Upload Images"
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
                {/* The tick is a sibling of the picture, not a child of it.
                    Nested inside, a keyboard user pressing Space on the
                    checkbox would tick the image and open the lightbox on top
                    of it, because the key press carries on up to the
                    picture's own handler. */}
                <Box
                  sx={{
                    position: 'relative',
                    '&:hover .overlay': { opacity: 1 },
                    '&:hover .pick': { opacity: 1 },
                  }}
                >
                  <Box
                    sx={{ position: 'relative', cursor: 'pointer' }}
                    {...clickable(
                      () => openLightbox(index),
                      `View ${image.file_name || 'image'} full size`
                    )}
                  >
                    <PatientImageMedia image={image} />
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
                  <Checkbox
                    className="pick"
                    checked={selectedIds.has(image.id)}
                    onChange={() => toggleSelected(image.id)}
                    inputProps={{ 'aria-label': `Select ${image.file_name || 'image'}` }}
                    sx={{
                      position: 'absolute',
                      top: 4,
                      left: 4,
                      zIndex: 2,
                      color: 'white',
                      bgcolor: 'rgba(0,0,0,0.35)',
                      p: 0.5,
                      // Out of the way until the card is hovered - but a
                      // ticked one always shows, or the selection is invisible.
                      opacity: selectedIds.has(image.id) ? 1 : 0,
                      transition: 'opacity 0.2s',
                      '&:focus-within': { opacity: 1 },
                      '&:hover': { bgcolor: 'rgba(0,0,0,0.55)' },
                      '&.Mui-checked': { color: 'white' },
                    }}
                  />
                </Box>
                <CardContent sx={{ py: 1.5 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Tooltip title={image.file_name || ''}>
                        <Typography variant="body2" fontWeight={500} noWrap>
                          {image.file_name}
                        </Typography>
                      </Tooltip>
                      <Typography variant="caption" color="text.secondary">
                        {image.created_at ? format(parseISO(image.created_at), 'dd/MM/yyyy') : ''}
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
                  <Tooltip title="Rename image">
                    <IconButton size="small" onClick={() => openRename(image)}>
                      <DriveFileRenameOutlineIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Download image">
                    <IconButton
                      size="small"
                      disabled={downloading}
                      onClick={() => handleDownload([image])}
                    >
                      <FileDownloadIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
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
            aria-label="Close image"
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
                aria-label="Previous image"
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
                aria-label="Next image"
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
              <PatientImageFull
                image={filteredImages[currentImageIndex]}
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

      <Dialog open={renameDialog.open} onClose={closeRename} maxWidth="xs" fullWidth>
        <DialogTitle>Rename image</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Name"
            value={renameDialog.value}
            onChange={(event) =>
              setRenameDialog((prev) => ({ ...prev, value: event.target.value }))
            }
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleRenameSave();
            }}
            // No extension: the file type is decided by what is actually in
            // the picture, and is put back when it is downloaded.
            helperText="The file type is added automatically when you download it."
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeRename}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleRenameSave}
            disabled={!renameDialog.value.trim()}
          >
            Save
          </Button>
        </DialogActions>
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
