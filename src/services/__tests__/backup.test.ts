import { validateBackup, getLastBackupDate, getLastRestoreDate } from '../backup';

describe('backup service', () => {
  beforeEach(() => {
    // Clear localStorage before each test
    localStorage.clear();
  });

  describe('validateBackup', () => {
    it('should reject null backup', () => {
      const result = validateBackup(null);

      expect(result.valid).toBe(false);
      expect(result.error).toBe('Invalid backup file format');
    });

    it('should reject non-object backup', () => {
      const result = validateBackup('string');

      expect(result.valid).toBe(false);
      expect(result.error).toBe('Invalid backup file format');
    });

    it('should reject backup without version', () => {
      const result = validateBackup({ data: {} });

      expect(result.valid).toBe(false);
      expect(result.error).toBe('Missing required backup fields');
    });

    it('should reject backup without data', () => {
      const result = validateBackup({ version: 2 });

      expect(result.valid).toBe(false);
      expect(result.error).toBe('Missing required backup fields');
    });

    it('should reject backup without patients array', () => {
      const result = validateBackup({
        version: 2,
        data: {
          patients: 'not an array',
        },
      });

      expect(result.valid).toBe(false);
      expect(result.error).toBe('Missing or invalid patients data');
    });

    it('should accept valid backup and return stats', () => {
      const backup = {
        version: 2,
        exportedAt: '2024-01-01T00:00:00.000Z',
        data: {
          patients: [{ id: 1, first_name: 'John', last_name: 'Doe' }],
          appointments: [{ id: 1, patient_id: 1 }],
          billing: [],
          treatmentPlans: [{ id: 1 }, { id: 2 }],
          prescriptions: [],
          procedureTemplates: [{ id: 1 }],
        },
      };

      const result = validateBackup(backup);

      expect(result.valid).toBe(true);
      expect(result.stats).toEqual({
        patients: 1,
        appointments: 1,
        billing: 0,
        treatmentPlans: 2,
        prescriptions: 0,
        procedureTemplates: 1,
      });
    });
  });

  describe('getLastBackupDate', () => {
    it('should return null when no backup date is stored', () => {
      expect(getLastBackupDate()).toBeNull();
    });

    it('should return stored backup date', () => {
      const date = '2024-01-15T10:30:00.000Z';
      localStorage.setItem('lastBackupDate', date);

      expect(getLastBackupDate()).toBe(date);
    });
  });

  describe('getLastRestoreDate', () => {
    it('should return null when no restore date is stored', () => {
      expect(getLastRestoreDate()).toBeNull();
    });

    it('should return stored restore date', () => {
      const date = '2024-01-15T10:30:00.000Z';
      localStorage.setItem('lastRestoreDate', date);

      expect(getLastRestoreDate()).toBe(date);
    });
  });
});
