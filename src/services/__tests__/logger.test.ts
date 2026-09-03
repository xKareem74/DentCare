import { logger } from '../logger';

describe('logger', () => {
  let consoleSpy: {
    debug: jest.SpyInstance;
    info: jest.SpyInstance;
    warn: jest.SpyInstance;
    error: jest.SpyInstance;
  };

  beforeEach(() => {
    // Spy on console methods
    consoleSpy = {
      debug: jest.spyOn(console, 'debug').mockImplementation(),
      info: jest.spyOn(console, 'info').mockImplementation(),
      warn: jest.spyOn(console, 'warn').mockImplementation(),
      error: jest.spyOn(console, 'error').mockImplementation(),
    };

    // Reset log level to debug for tests
    logger.setLogLevel('debug');
    logger.clearBuffer();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('log levels', () => {
    it('should log debug messages when level is debug', () => {
      logger.debug('Debug message');

      expect(consoleSpy.debug).toHaveBeenCalled();
    });

    it('should log info messages', () => {
      logger.info('Info message');

      expect(consoleSpy.info).toHaveBeenCalled();
    });

    it('should log warning messages', () => {
      logger.warn('Warning message');

      expect(consoleSpy.warn).toHaveBeenCalled();
    });

    it('should log error messages', () => {
      logger.error('Error message');

      expect(consoleSpy.error).toHaveBeenCalled();
    });

    it('should log fatal messages as errors', () => {
      logger.fatal('Fatal message');

      expect(consoleSpy.error).toHaveBeenCalled();
    });
  });

  describe('log level filtering', () => {
    it('should not log debug when level is set to warn', () => {
      logger.setLogLevel('warn');
      logger.debug('Debug message');
      logger.info('Info message');

      expect(consoleSpy.debug).not.toHaveBeenCalled();
      expect(consoleSpy.info).not.toHaveBeenCalled();
    });

    it('should log warn and above when level is set to warn', () => {
      logger.setLogLevel('warn');
      logger.warn('Warning message');
      logger.error('Error message');

      expect(consoleSpy.warn).toHaveBeenCalled();
      expect(consoleSpy.error).toHaveBeenCalled();
    });
  });

  describe('getLogLevel', () => {
    it('should return current log level', () => {
      logger.setLogLevel('error');

      expect(logger.getLogLevel()).toBe('error');
    });
  });

  describe('log buffer', () => {
    it('should store recent logs in buffer', () => {
      logger.debug('Message 1');
      logger.info('Message 2');

      const logs = logger.getRecentLogs();

      expect(logs.length).toBe(2);
      expect(logs[0].message).toBe('Message 1');
      expect(logs[1].message).toBe('Message 2');
    });

    it('should clear buffer', () => {
      logger.info('Message');
      logger.clearBuffer();

      expect(logger.getRecentLogs().length).toBe(0);
    });
  });

  describe('context', () => {
    it('should include context in log entry', () => {
      const context = { userId: 123, action: 'test' };
      logger.info('Test message', context);

      const logs = logger.getRecentLogs();
      expect(logs[0].context).toEqual(context);
    });
  });

  describe('child logger', () => {
    it('should create child logger with base context', () => {
      const childLogger = logger.child({ component: 'TestComponent' });
      childLogger.info('Child message', { extra: 'data' });

      const logs = logger.getRecentLogs();
      expect(logs[0].context).toEqual({
        component: 'TestComponent',
        extra: 'data',
      });
    });
  });

  describe('error logging', () => {
    it('should include error stack trace', () => {
      const error = new Error('Test error');
      logger.error('Error occurred', {}, error);

      const logs = logger.getRecentLogs();
      expect(logs[0].error).toBe(error);
    });
  });
});
