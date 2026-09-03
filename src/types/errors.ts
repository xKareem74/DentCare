// ============================================
// Error Types
// ============================================

/**
 * Standard application error structure
 */
export interface AppError {
  code: ErrorCode;
  message: string;
  context?: Record<string, unknown>;
  timestamp: Date;
  originalError?: Error;
}

/**
 * Error codes for categorizing errors
 */
export type ErrorCode =
  // Database errors
  | 'DB_CONNECTION_ERROR'
  | 'DB_QUERY_ERROR'
  | 'DB_FETCH_ERROR'
  | 'DB_INSERT_ERROR'
  | 'DB_UPDATE_ERROR'
  | 'DB_DELETE_ERROR'
  | 'DB_TRANSACTION_ERROR'
  | 'DB_NOT_FOUND'
  | 'DB_DUPLICATE_KEY'
  // IPC errors
  | 'IPC_SEND_ERROR'
  | 'IPC_RECEIVE_ERROR'
  | 'IPC_TIMEOUT'
  | 'IPC_NOT_AVAILABLE'
  // Validation errors
  | 'VALIDATION_ERROR'
  | 'INVALID_INPUT'
  | 'MISSING_REQUIRED_FIELD'
  // File errors
  | 'FILE_READ_ERROR'
  | 'FILE_WRITE_ERROR'
  | 'FILE_NOT_FOUND'
  | 'FILE_PERMISSION_ERROR'
  // Backup/Restore errors
  | 'BACKUP_CREATE_ERROR'
  | 'BACKUP_RESTORE_ERROR'
  | 'BACKUP_PARSE_ERROR'
  | 'BACKUP_VALIDATION_ERROR'
  // Authentication errors
  | 'AUTH_INVALID_CREDENTIALS'
  | 'AUTH_SESSION_EXPIRED'
  | 'AUTH_PERMISSION_DENIED'
  // General errors
  | 'UNKNOWN_ERROR'
  | 'NETWORK_ERROR'
  | 'OPERATION_CANCELLED';

/**
 * Result type for database operations
 * Follows the Result pattern for explicit error handling
 */
export interface DatabaseResult<T> {
  success: boolean;
  data?: T;
  error?: AppError;
}

/**
 * Result type for operations that don't return data
 */
export interface OperationResult {
  success: boolean;
  error?: AppError;
}

/**
 * IPC response wrapper for main process handlers
 */
export interface IPCResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: ErrorCode;
    message: string;
  };
}

/**
 * Error severity levels for logging
 */
export type ErrorSeverity = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

/**
 * Log entry structure
 */
export interface LogEntry {
  level: ErrorSeverity;
  message: string;
  timestamp: Date;
  context?: Record<string, unknown>;
  error?: Error;
}

/**
 * Type guard to check if a value is an AppError
 */
export function isAppError(value: unknown): value is AppError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    'message' in value &&
    'timestamp' in value
  );
}

/**
 * Type guard to check if a result is successful
 */
export function isSuccess<T>(
  result: DatabaseResult<T>
): result is DatabaseResult<T> & { success: true; data: T } {
  return result.success === true && result.data !== undefined;
}

/**
 * Type guard to check if a result is a failure
 */
export function isFailure<T>(
  result: DatabaseResult<T>
): result is DatabaseResult<T> & { success: false; error: AppError } {
  return result.success === false && result.error !== undefined;
}
