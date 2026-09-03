/**
 * Logging service for the renderer process
 * Provides structured logging with level filtering and optional persistence
 */

import type { ErrorSeverity, LogEntry } from '../types/errors';

// Log level hierarchy (higher number = more severe)
const LOG_LEVELS: Record<ErrorSeverity, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
  fatal: 4,
};

// Current minimum log level (can be changed at runtime)
let currentLogLevel: ErrorSeverity = process.env.NODE_ENV === 'production' ? 'warn' : 'debug';

// Log buffer for recent logs (useful for error reports)
const LOG_BUFFER_SIZE = 100;
const logBuffer: LogEntry[] = [];

/**
 * Format a log entry for console output
 */
function formatLogEntry(entry: LogEntry): string {
  const timestamp = entry.timestamp.toISOString();
  const level = entry.level.toUpperCase().padEnd(5);
  let message = `[${timestamp}] [${level}] ${entry.message}`;

  if (entry.context && Object.keys(entry.context).length > 0) {
    message += ` | Context: ${JSON.stringify(entry.context)}`;
  }

  return message;
}

/**
 * Add entry to the circular buffer
 */
function addToBuffer(entry: LogEntry): void {
  logBuffer.push(entry);
  if (logBuffer.length > LOG_BUFFER_SIZE) {
    logBuffer.shift();
  }
}

/**
 * Send log to main process (if available)
 */
function sendToMain(level: string, message: string): void {
  try {
    if (typeof window !== 'undefined' && window.electronAPI?.log) {
      window.electronAPI.log(level, message);
    }
  } catch {
    // Silently fail if IPC is not available
  }
}

/**
 * Core logging function
 */
function log(
  level: ErrorSeverity,
  message: string,
  context?: Record<string, unknown>,
  error?: Error
): void {
  // Check if we should log this level
  if (LOG_LEVELS[level] < LOG_LEVELS[currentLogLevel]) {
    return;
  }

  const entry: LogEntry = {
    level,
    message,
    timestamp: new Date(),
    context,
    error,
  };

  // Add to buffer
  addToBuffer(entry);

  // Format message
  const formattedMessage = formatLogEntry(entry);

  // Output to console
  switch (level) {
    case 'debug':
      console.debug(formattedMessage);
      break;
    case 'info':
      console.info(formattedMessage);
      break;
    case 'warn':
      console.warn(formattedMessage);
      break;
    case 'error':
    case 'fatal':
      console.error(formattedMessage);
      if (error) {
        console.error('Stack trace:', error.stack);
      }
      break;
  }

  // Send to main process for file logging
  sendToMain(level, message);
}

/**
 * Logger interface
 */
export const logger = {
  /**
   * Log debug message
   */
  debug(message: string, context?: Record<string, unknown>): void {
    log('debug', message, context);
  },

  /**
   * Log info message
   */
  info(message: string, context?: Record<string, unknown>): void {
    log('info', message, context);
  },

  /**
   * Log warning message
   */
  warn(message: string, context?: Record<string, unknown>): void {
    log('warn', message, context);
  },

  /**
   * Log error message
   */
  error(message: string, context?: Record<string, unknown>, error?: Error): void {
    log('error', message, context, error);
  },

  /**
   * Log fatal error message
   */
  fatal(message: string, context?: Record<string, unknown>, error?: Error): void {
    log('fatal', message, context, error);
  },

  /**
   * Set the minimum log level
   */
  setLogLevel(level: ErrorSeverity): void {
    currentLogLevel = level;
  },

  /**
   * Get current log level
   */
  getLogLevel(): ErrorSeverity {
    return currentLogLevel;
  },

  /**
   * Get recent log entries
   */
  getRecentLogs(): ReadonlyArray<LogEntry> {
    return [...logBuffer];
  },

  /**
   * Clear the log buffer
   */
  clearBuffer(): void {
    logBuffer.length = 0;
  },

  /**
   * Create a child logger with preset context
   */
  child(baseContext: Record<string, unknown>) {
    return {
      debug: (message: string, context?: Record<string, unknown>) =>
        logger.debug(message, { ...baseContext, ...context }),
      info: (message: string, context?: Record<string, unknown>) =>
        logger.info(message, { ...baseContext, ...context }),
      warn: (message: string, context?: Record<string, unknown>) =>
        logger.warn(message, { ...baseContext, ...context }),
      error: (message: string, context?: Record<string, unknown>, error?: Error) =>
        logger.error(message, { ...baseContext, ...context }, error),
      fatal: (message: string, context?: Record<string, unknown>, error?: Error) =>
        logger.fatal(message, { ...baseContext, ...context }, error),
    };
  },
};

export default logger;

// Extend window type for electronAPI
declare global {
  interface Window {
    electronAPI?: {
      log?: (level: string, message: string) => void;
      database?: Record<string, unknown>;
      getAppVersion?: () => Promise<string>;
      getDataPath?: () => string;
      reminders?: {
        getSettings?: () => Promise<{ enabled: boolean; reminderMinutes: number }>;
        setSettings?: (settings: {
          enabled: boolean;
          reminderMinutes: number;
        }) => Promise<{ enabled: boolean; reminderMinutes: number }>;
        testNotification?: () => Promise<{ success: boolean; message: string }>;
      };
    };
  }
}
