/* eslint-disable no-undef */

/**
 * File storage service for patient images
 * Uses electronAPI exposed by preload script for secure file operations
 */

// Check if file system operations are available via electronAPI
const isFileSystemAvailable = () => {
  return typeof window !== 'undefined' &&
         window.electronAPI?.fs &&
         window.electronAPI?.path;
};

// Get the proper data directory (userData for packaged app)
const getDataDirectory = () => {
  if (typeof window !== 'undefined' && window.electronAPI?.getDataPath) {
    return window.electronAPI.getDataPath();
  }
  return 'data';
};

const ensureDir = (dirPath) => {
  if (!isFileSystemAvailable()) return;

  const { fs } = window.electronAPI;
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
};

export const savePatientImage = async (patientId, file, category) => {
  if (!isFileSystemAvailable()) {
    return null;
  }

  const { fs, path, sanitizeFilename } = window.electronAPI;
  const dataDir = getDataDirectory();

  // Sanitize category to prevent directory traversal
  const safeCategory = sanitizeFilename ? sanitizeFilename(category) : category.replace(/[/\\:\0.]/g, '_');

  // Build the directory path safely
  const baseDir = path.join(dataDir, 'patients', String(patientId), 'images', safeCategory);
  ensureDir(baseDir);

  // Sanitize the filename to prevent path traversal attacks
  const originalName = file.name || 'image';
  const safeName = sanitizeFilename
    ? `${Date.now()}_${sanitizeFilename(originalName)}`
    : `${Date.now()}_${originalName.replace(/[/\\:\0]/g, '_').replace(/\.\./g, '_')}`;

  const targetPath = path.join(baseDir, safeName);

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(targetPath, buffer);

    return {
      file_name: file.name,
      file_path: targetPath,
      category
    };
  } catch {
    return null;
  }
};

export const deletePatientImage = (filePath) => {
  if (!isFileSystemAvailable()) {
    return false;
  }

  const { fs } = window.electronAPI;

  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return true;
    }
    return false;
  } catch {
    return false;
  }
};

export const getImageFileUrl = (filePath) => {
  if (!filePath) return '';
  // Convert to file:// URL format, handling Windows paths
  return `file:///${filePath.replace(/\\/g, '/')}`;
};

export const imageExists = (filePath) => {
  if (!isFileSystemAvailable() || !filePath) {
    return false;
  }

  const { fs } = window.electronAPI;
  try {
    return fs.existsSync(filePath);
  } catch {
    return false;
  }
};
