/**
 * Centralized error handling service
 * Provides utilities for creating, handling, and logging errors
 */

import type { AppError, ErrorCode, DatabaseResult, OperationResult } from '../types/errors';
import { logger } from './logger';

/**
 * Error messages for each error code
 */
const ERROR_MESSAGES: Record<ErrorCode, string> = {
  // Database errors
  DB_CONNECTION_ERROR: 'Failed to connect to the database',
  DB_QUERY_ERROR: 'Database query failed',
  DB_FETCH_ERROR: 'Failed to fetch data from database',
  DB_INSERT_ERROR: 'Failed to insert data into database',
  DB_UPDATE_ERROR: 'Failed to update database record',
  DB_DELETE_ERROR: 'Failed to delete database record',
  DB_TRANSACTION_ERROR: 'Database transaction failed',
  DB_NOT_FOUND: 'Record not found in database',
  DB_DUPLICATE_KEY: 'A record with this key already exists',
  // IPC errors
  IPC_SEND_ERROR: 'Failed to send IPC message',
  IPC_RECEIVE_ERROR: 'Failed to receive IPC response',
  IPC_TIMEOUT: 'IPC request timed out',
  IPC_NOT_AVAILABLE: 'IPC is not available in this environment',
  // Validation errors
  VALIDATION_ERROR: 'Validation failed',
  INVALID_INPUT: 'Invalid input provided',
  MISSING_REQUIRED_FIELD: 'Required field is missing',
  // File errors
  FILE_READ_ERROR: 'Failed to read file',
  FILE_WRITE_ERROR: 'Failed to write file',
  FILE_NOT_FOUND: 'File not found',
  FILE_PERMISSION_ERROR: 'Permission denied for file operation',
  // Backup/Restore errors
  BACKUP_CREATE_ERROR: 'Failed to create backup',
  BACKUP_RESTORE_ERROR: 'Failed to restore backup',
  BACKUP_PARSE_ERROR: 'Failed to parse backup file',
  BACKUP_VALIDATION_ERROR: 'Backup file validation failed',
  // Authentication errors
  AUTH_INVALID_CREDENTIALS: 'Invalid username or password',
  AUTH_SESSION_EXPIRED: 'Session has expired',
  AUTH_PERMISSION_DENIED: 'Permission denied',
  // General errors
  UNKNOWN_ERROR: 'An unexpected error occurred',
  NETWORK_ERROR: 'Network error occurred',
  OPERATION_CANCELLED: 'Operation was cancelled',
};

/**
 * Create an AppError from an error code and optional context
 */
export function createAppError(
  code: ErrorCode,
  originalError?: unknown,
  context?: Record<string, unknown>,
  customMessage?: string
): AppError {
  const message = customMessage || ERROR_MESSAGES[code] || 'An error occurred';

  return {
    code,
    message,
    context,
    timestamp: new Date(),
    originalError: originalError instanceof Error ? originalError : undefined,
  };
}

/**
 * Create a successful database result
 */
export function success<T>(data: T): DatabaseResult<T> {
  return {
    success: true,
    data,
  };
}

/**
 * Create a failed database result
 */
export function failure<T>(
  code: ErrorCode,
  originalError?: unknown,
  context?: Record<string, unknown>
): DatabaseResult<T> {
  const error = createAppError(code, originalError, context);

  // Log the error
  logger.error(
    error.message,
    {
      code: error.code,
      ...context,
    },
    error.originalError
  );

  return {
    success: false,
    error,
  };
}

/**
 * Create a successful operation result
 */
export function operationSuccess(): OperationResult {
  return { success: true };
}

/**
 * Create a failed operation result
 */
export function operationFailure(
  code: ErrorCode,
  originalError?: unknown,
  context?: Record<string, unknown>
): OperationResult {
  const error = createAppError(code, originalError, context);

  logger.error(
    error.message,
    {
      code: error.code,
      ...context,
    },
    error.originalError
  );

  return {
    success: false,
    error,
  };
}

/**
 * Wrap an async function with error handling
 * Returns a DatabaseResult instead of throwing
 */
export async function withErrorHandling<T>(
  fn: () => Promise<T>,
  errorCode: ErrorCode = 'UNKNOWN_ERROR',
  context?: Record<string, unknown>
): Promise<DatabaseResult<T>> {
  try {
    const data = await fn();
    return success(data);
  } catch (error) {
    return failure<T>(errorCode, error, context);
  }
}

/**
 * Wrap a sync function with error handling
 */
export function withSyncErrorHandling<T>(
  fn: () => T,
  errorCode: ErrorCode = 'UNKNOWN_ERROR',
  context?: Record<string, unknown>
): DatabaseResult<T> {
  try {
    const data = fn();
    return success(data);
  } catch (error) {
    return failure<T>(errorCode, error, context);
  }
}

/**
 * Handle an error and return a user-friendly message
 */
export function getUserFriendlyMessage(error: AppError | unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const appError = error as AppError;
    return ERROR_MESSAGES[appError.code] || appError.message || 'An unexpected error occurred';
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'An unexpected error occurred';
}

/**
 * Check if an error is a specific type
 */
export function isErrorCode(error: unknown, code: ErrorCode): boolean {
  return (
    error !== null &&
    typeof error === 'object' &&
    'code' in error &&
    (error as AppError).code === code
  );
}

/**
 * Error boundary helper for React components
 */
export function handleComponentError(error: Error, errorInfo: React.ErrorInfo): void {
  logger.error(
    'React component error',
    {
      componentStack: errorInfo.componentStack,
    },
    error
  );
}

/**
 * Global unhandled error handler
 */
export function setupGlobalErrorHandlers(): void {
  // Handle unhandled promise rejections
  window.addEventListener('unhandledrejection', (event) => {
    logger.error('Unhandled promise rejection', {
      reason: event.reason,
    });
  });

  // Handle global errors
  window.addEventListener('error', (event) => {
    logger.error(
      'Uncaught error',
      {
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
      },
      event.error
    );
  });
}

export default {
  createAppError,
  success,
  failure,
  operationSuccess,
  operationFailure,
  withErrorHandling,
  withSyncErrorHandling,
  getUserFriendlyMessage,
  isErrorCode,
  handleComponentError,
  setupGlobalErrorHandlers,
};
