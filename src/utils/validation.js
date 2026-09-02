// Form validation utilities

export const validateRequired = (value, fieldName = 'This field') => {
  if (value === null || value === undefined || value === '') {
    return `${fieldName} is required`;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return `${fieldName} is required`;
  }
  return null;
};

export const validateEmail = (email) => {
  if (!email) return null; // Not required by default
  // RFC 5322 simplified: local@domain.tld, supports +, -, _, dots, and subdomains
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(email)) {
    return 'Please enter a valid email address';
  }
  return null;
};

export const validatePhone = (phone) => {
  if (!phone) return null; // Not required by default
  // Remove common formatting characters for validation
  const cleaned = phone.replace(/[\s\-().+]/g, '');
  // Require 8–15 digits (ITU-T E.164: 7 is too short for most countries)
  const phoneRegex = /^\d{8,15}$/;
  if (!phoneRegex.test(cleaned)) {
    return 'Please enter a valid phone number (8–15 digits)';
  }
  return null;
};

// Parse date string as local date (handles YYYY-MM-DD format consistently)
const parseLocalDate = (dateStr) => {
  if (!dateStr) return null;

  // Handle ISO date strings (YYYY-MM-DD) - parse as local time to avoid timezone shifts
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [year, month, day] = dateStr.split('-').map(Number);
    return new Date(year, month - 1, day); // month is 0-indexed
  }

  // Fallback to standard Date parsing
  const dateObj = new Date(dateStr);
  return isNaN(dateObj.getTime()) ? null : dateObj;
};

export const validateDate = (date, options = {}) => {
  const { required = false, minDate, maxDate, fieldName = 'Date' } = options;

  if (!date) {
    return required ? `${fieldName} is required` : null;
  }

  const dateObj = parseLocalDate(date);
  if (!dateObj) {
    return 'Please enter a valid date';
  }

  if (minDate) {
    const minDateObj = parseLocalDate(minDate);
    if (minDateObj && dateObj < minDateObj) {
      return `${fieldName} must be after ${minDateObj.toLocaleDateString()}`;
    }
  }

  if (maxDate) {
    const maxDateObj = parseLocalDate(maxDate);
    if (maxDateObj && dateObj > maxDateObj) {
      return `${fieldName} must be before ${maxDateObj.toLocaleDateString()}`;
    }
  }

  return null;
};

export const validateAmount = (amount, options = {}) => {
  const { required = false, min = 0, max, fieldName = 'Amount' } = options;
  
  if (amount === null || amount === undefined || amount === '') {
    return required ? `${fieldName} is required` : null;
  }
  
  const numAmount = parseFloat(amount);
  if (isNaN(numAmount)) {
    return 'Please enter a valid number';
  }
  
  if (numAmount < min) {
    return `${fieldName} must be at least ${min}`;
  }
  
  if (max !== undefined && numAmount > max) {
    return `${fieldName} must be at most ${max}`;
  }
  
  return null;
};

export const validateTime = (time, options = {}) => {
  const { required = false, fieldName = 'Time' } = options;
  
  if (!time) {
    return required ? `${fieldName} is required` : null;
  }
  
  // Check HH:MM format
  const timeRegex = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/;
  if (!timeRegex.test(time)) {
    return 'Please enter a valid time (HH:MM)';
  }
  
  return null;
};

export const validateMinLength = (value, minLength, fieldName = 'This field') => {
  if (!value) return null;
  if (value.length < minLength) {
    return `${fieldName} must be at least ${minLength} characters`;
  }
  return null;
};

export const validateMaxLength = (value, maxLength, fieldName = 'This field') => {
  if (!value) return null;
  if (value.length > maxLength) {
    return `${fieldName} must be at most ${maxLength} characters`;
  }
  return null;
};

// Validate an entire form object
export const validateForm = (formData, validationRules) => {
  const errors = {};
  let isValid = true;
  
  for (const [field, rules] of Object.entries(validationRules)) {
    const value = formData[field];
    
    for (const rule of rules) {
      const error = rule(value);
      if (error) {
        errors[field] = error;
        isValid = false;
        break; // Stop at first error for this field
      }
    }
  }
  
  return { isValid, errors };
};

// Helper to check if form has any errors
export const hasErrors = (errors) => {
  return Object.values(errors).some(error => error !== null && error !== undefined);
};
