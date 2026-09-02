import {
  createAppError,
  success,
  failure,
  operationSuccess,
  operationFailure,
  withErrorHandling,
  withSyncErrorHandling,
  getUserFriendlyMessage,
  isErrorCode
} from '../errorService';
import type { AppError, ErrorCode } from '../../types/errors';

// Mock the logger to avoid console output during tests
jest.mock('../logger', () => ({
  logger: {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
    debug: jest.fn()
  }
}));

describe('errorService', () => {
  describe('createAppError', () => {
    it('should create an error with code and default message', () => {
      const error = createAppError('DB_FETCH_ERROR');

      expect(error.code).toBe('DB_FETCH_ERROR');
      expect(error.message).toBe('Failed to fetch data from database');
      expect(error.timestamp).toBeInstanceOf(Date);
    });

    it('should use custom message when provided', () => {
      const error = createAppError('DB_FETCH_ERROR', undefined, undefined, 'Custom error message');

      expect(error.message).toBe('Custom error message');
    });

    it('should include original error when provided', () => {
      const originalError = new Error('Original error');
      const error = createAppError('UNKNOWN_ERROR', originalError);

      expect(error.originalError).toBe(originalError);
    });

    it('should include context when provided', () => {
      const context = { patientId: 123, operation: 'fetch' };
      const error = createAppError('DB_FETCH_ERROR', undefined, context);

      expect(error.context).toEqual(context);
    });
  });

  describe('success', () => {
    it('should create a successful result with data', () => {
      const data = { id: 1, name: 'Test' };
      const result = success(data);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(data);
      expect(result.error).toBeUndefined();
    });
  });

  describe('failure', () => {
    it('should create a failed result with error', () => {
      const result = failure<string>('DB_INSERT_ERROR');

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error?.code).toBe('DB_INSERT_ERROR');
      expect(result.data).toBeUndefined();
    });
  });

  describe('operationSuccess', () => {
    it('should create a successful operation result', () => {
      const result = operationSuccess();

      expect(result.success).toBe(true);
      expect(result.error).toBeUndefined();
    });
  });

  describe('operationFailure', () => {
    it('should create a failed operation result', () => {
      const result = operationFailure('DB_DELETE_ERROR');

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('DB_DELETE_ERROR');
    });
  });

  describe('withErrorHandling', () => {
    it('should return success result for successful async function', async () => {
      const asyncFn = async () => 'test data';
      const result = await withErrorHandling(asyncFn);

      expect(result.success).toBe(true);
      expect(result.data).toBe('test data');
    });

    it('should return failure result for throwing async function', async () => {
      const asyncFn = async () => {
        throw new Error('Async error');
      };
      const result = await withErrorHandling(asyncFn, 'DB_QUERY_ERROR');

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('DB_QUERY_ERROR');
    });
  });

  describe('withSyncErrorHandling', () => {
    it('should return success result for successful sync function', () => {
      const syncFn = () => 42;
      const result = withSyncErrorHandling(syncFn);

      expect(result.success).toBe(true);
      expect(result.data).toBe(42);
    });

    it('should return failure result for throwing sync function', () => {
      const syncFn = () => {
        throw new Error('Sync error');
      };
      const result = withSyncErrorHandling(syncFn, 'VALIDATION_ERROR');

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('getUserFriendlyMessage', () => {
    it('should return error message for AppError', () => {
      const appError: AppError = {
        code: 'DB_FETCH_ERROR',
        message: 'Failed to fetch data from database',
        timestamp: new Date()
      };

      expect(getUserFriendlyMessage(appError)).toBe('Failed to fetch data from database');
    });

    it('should return message for Error instance', () => {
      const error = new Error('Something went wrong');

      expect(getUserFriendlyMessage(error)).toBe('Something went wrong');
    });

    it('should return default message for unknown error type', () => {
      expect(getUserFriendlyMessage('string error')).toBe('An unexpected error occurred');
      expect(getUserFriendlyMessage(null)).toBe('An unexpected error occurred');
    });
  });

  describe('isErrorCode', () => {
    it('should return true for matching error code', () => {
      const error: AppError = {
        code: 'DB_FETCH_ERROR',
        message: 'Test',
        timestamp: new Date()
      };

      expect(isErrorCode(error, 'DB_FETCH_ERROR')).toBe(true);
    });

    it('should return false for non-matching error code', () => {
      const error: AppError = {
        code: 'DB_FETCH_ERROR',
        message: 'Test',
        timestamp: new Date()
      };

      expect(isErrorCode(error, 'DB_INSERT_ERROR')).toBe(false);
    });

    it('should return false for non-object values', () => {
      expect(isErrorCode(null, 'DB_FETCH_ERROR')).toBe(false);
      expect(isErrorCode('string', 'DB_FETCH_ERROR')).toBe(false);
    });
  });
});
