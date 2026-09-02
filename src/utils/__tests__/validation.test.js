import {
  validateRequired,
  validateEmail,
  validatePhone,
  validateDate,
  validateAmount,
  validateTime,
  validateMinLength,
  validateMaxLength,
  validateForm,
  hasErrors,
} from '../validation';

describe('validateRequired', () => {
  it('returns null for valid string', () => {
    expect(validateRequired('hello')).toBeNull();
    expect(validateRequired(0)).toBeNull();
  });

  it('returns error for empty string', () => {
    expect(validateRequired('')).toMatch(/required/i);
  });

  it('returns error for whitespace-only string', () => {
    expect(validateRequired('   ')).toMatch(/required/i);
  });

  it('returns error for null', () => {
    expect(validateRequired(null)).toMatch(/required/i);
  });

  it('returns error for undefined', () => {
    expect(validateRequired(undefined)).toMatch(/required/i);
  });

  it('includes field name in error message', () => {
    expect(validateRequired('', 'First Name')).toContain('First Name');
  });
});

describe('validateEmail', () => {
  it('returns null for empty email (not required)', () => {
    expect(validateEmail('')).toBeNull();
    expect(validateEmail(null)).toBeNull();
    expect(validateEmail(undefined)).toBeNull();
  });

  it('returns null for valid emails', () => {
    expect(validateEmail('user@example.com')).toBeNull();
    expect(validateEmail('user.name+tag@example.co.uk')).toBeNull();
  });

  it('returns error for invalid email formats', () => {
    expect(validateEmail('notanemail')).toMatch(/valid email/i);
    expect(validateEmail('@nodomain.com')).toMatch(/valid email/i);
    expect(validateEmail('user@')).toMatch(/valid email/i);
    expect(validateEmail('user @example.com')).toMatch(/valid email/i);
  });
});

describe('validatePhone', () => {
  it('returns null for empty phone (not required)', () => {
    expect(validatePhone('')).toBeNull();
    expect(validatePhone(null)).toBeNull();
  });

  it('returns null for valid phone numbers', () => {
    expect(validatePhone('5551234567')).toBeNull();
    expect(validatePhone('(555) 123-4567')).toBeNull();
    expect(validatePhone('+1-555-123-4567')).toBeNull();
    expect(validatePhone('555 123 4567')).toBeNull();
  });

  it('returns error for too-short phone numbers', () => {
    expect(validatePhone('123')).toMatch(/valid phone/i);
  });

  it('returns error for non-numeric characters beyond formatting', () => {
    expect(validatePhone('abc-defg-hijk')).toMatch(/valid phone/i);
  });
});

describe('validateDate', () => {
  it('returns null for empty date when not required', () => {
    expect(validateDate('')).toBeNull();
    expect(validateDate(null)).toBeNull();
  });

  it('returns error for empty date when required', () => {
    expect(validateDate('', { required: true })).toMatch(/required/i);
  });

  it('returns null for valid date string', () => {
    expect(validateDate('2024-01-15')).toBeNull();
    expect(validateDate('2000-12-31')).toBeNull();
  });

  it('returns error for invalid date string', () => {
    expect(validateDate('not-a-date')).toMatch(/valid date/i);
  });

  it('enforces minDate constraint', () => {
    const error = validateDate('2020-01-01', { minDate: '2021-01-01', fieldName: 'DOB' });
    expect(error).toMatch(/after/i);
  });

  it('enforces maxDate constraint', () => {
    const error = validateDate('2030-01-01', { maxDate: '2025-01-01', fieldName: 'DOB' });
    expect(error).toMatch(/before/i);
  });

  it('returns null when date is within range', () => {
    expect(validateDate('2023-06-15', { minDate: '2020-01-01', maxDate: '2025-12-31' })).toBeNull();
  });
});

describe('validateAmount', () => {
  it('returns null for empty when not required', () => {
    expect(validateAmount('')).toBeNull();
    expect(validateAmount(null)).toBeNull();
  });

  it('returns error for empty when required', () => {
    expect(validateAmount('', { required: true })).toMatch(/required/i);
  });

  it('returns null for valid amounts', () => {
    expect(validateAmount('100')).toBeNull();
    expect(validateAmount('0.99')).toBeNull();
    expect(validateAmount(0)).toBeNull();
  });

  it('returns error for non-numeric values', () => {
    expect(validateAmount('abc')).toMatch(/valid number/i);
  });

  it('enforces min constraint', () => {
    expect(validateAmount(-1, { min: 0 })).toMatch(/at least/i);
  });

  it('enforces max constraint', () => {
    expect(validateAmount(200, { max: 100 })).toMatch(/at most/i);
  });
});

describe('validateTime', () => {
  it('returns null for empty when not required', () => {
    expect(validateTime('')).toBeNull();
    expect(validateTime(null)).toBeNull();
  });

  it('returns error for empty when required', () => {
    expect(validateTime('', { required: true })).toMatch(/required/i);
  });

  it('returns null for valid HH:MM times', () => {
    expect(validateTime('09:00')).toBeNull();
    expect(validateTime('14:30')).toBeNull();
    expect(validateTime('23:59')).toBeNull();
  });

  it('returns error for invalid time formats', () => {
    expect(validateTime('25:00')).toMatch(/valid time/i);
    expect(validateTime('9:00')).toBeNull(); // single digit hour is allowed
    expect(validateTime('9:60')).toMatch(/valid time/i);
    expect(validateTime('abc')).toMatch(/valid time/i);
  });
});

describe('validateMinLength', () => {
  it('returns null for empty value', () => {
    expect(validateMinLength('', 5)).toBeNull();
    expect(validateMinLength(null, 5)).toBeNull();
  });

  it('returns null when value meets min length', () => {
    expect(validateMinLength('hello', 5)).toBeNull();
    expect(validateMinLength('hello world', 5)).toBeNull();
  });

  it('returns error when value is too short', () => {
    expect(validateMinLength('hi', 5)).toMatch(/at least 5/i);
  });

  it('includes field name in error', () => {
    expect(validateMinLength('ab', 5, 'Password')).toContain('Password');
  });
});

describe('validateMaxLength', () => {
  it('returns null for empty value', () => {
    expect(validateMaxLength('', 10)).toBeNull();
  });

  it('returns null when value is within max length', () => {
    expect(validateMaxLength('hello', 10)).toBeNull();
  });

  it('returns error when value exceeds max length', () => {
    expect(validateMaxLength('hello world!', 10)).toMatch(/at most 10/i);
  });
});

describe('validateForm', () => {
  it('returns isValid true and no errors when all rules pass', () => {
    const { isValid, errors } = validateForm(
      { name: 'Alice', email: 'alice@test.com' },
      {
        name: [(v) => validateRequired(v, 'Name')],
        email: [(v) => validateEmail(v)],
      }
    );
    expect(isValid).toBe(true);
    expect(errors).toEqual({});
  });

  it('returns isValid false and errors when a rule fails', () => {
    const { isValid, errors } = validateForm(
      { name: '', email: 'notanemail' },
      {
        name: [(v) => validateRequired(v, 'Name')],
        email: [(v) => validateEmail(v)],
      }
    );
    expect(isValid).toBe(false);
    expect(errors.name).toMatch(/required/i);
    expect(errors.email).toMatch(/valid email/i);
  });

  it('stops at the first failing rule per field', () => {
    const secondRule = jest.fn().mockReturnValue(null);
    validateForm(
      { name: '' },
      { name: [(v) => validateRequired(v), secondRule] }
    );
    // Second rule should not be called because first already failed
    expect(secondRule).not.toHaveBeenCalled();
  });
});

describe('hasErrors', () => {
  it('returns false when no errors', () => {
    expect(hasErrors({})).toBe(false);
    expect(hasErrors({ name: null, email: null })).toBe(false);
  });

  it('returns true when any error is set', () => {
    expect(hasErrors({ name: 'Required', email: null })).toBe(true);
    expect(hasErrors({ name: 'Required' })).toBe(true);
  });
});
