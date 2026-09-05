import {
  buildAppointmentReminder,
  formatDateAr,
  formatDateEn,
  formatTime12h,
  toWhatsAppNumber,
  isInternationalNumber,
} from '../appointmentMessages';

const appointment = {
  appointment_date: '2026-09-03',
  appointment_time: '14:30',
  procedure_name: 'Cleaning',
};
const patient = { first_name: 'Amira', last_name: 'Hassan', phone: '0100 123 4567' };
const clinicInfo = { name: 'DentCare Clinic', phone: '555-0100', address: '12 Elm St' };

describe('formatTime12h', () => {
  it('converts to 12-hour with a suffix', () => {
    expect(formatTime12h('14:30')).toBe('2:30 PM');
    expect(formatTime12h('09:05')).toBe('9:05 AM');
  });

  it('treats both ends of the day correctly', () => {
    expect(formatTime12h('00:00')).toBe('12:00 AM');
    expect(formatTime12h('12:00')).toBe('12:00 PM');
  });

  it('passes through anything it cannot parse', () => {
    expect(formatTime12h('')).toBe('');
    expect(formatTime12h(null)).toBe('');
    expect(formatTime12h('lunchtime')).toBe('lunchtime');
  });
});

describe('date formatting', () => {
  // A date-only string parsed as UTC lands on the previous day for anyone
  // west of Greenwich, which would put the wrong weekday in the reminder.
  it('reads a date string as local, not UTC', () => {
    expect(formatDateEn('2026-09-03')).toBe('Thursday 3 September');
  });

  it('has an Arabic equivalent', () => {
    expect(formatDateAr('2026-09-03')).toContain('3');
    expect(formatDateAr('2026-09-03')).toContain('سبتمبر');
  });

  it('returns the input unchanged when it is not a date', () => {
    expect(formatDateEn('')).toBe('');
    expect(formatDateEn('soon')).toBe('soon');
  });
});

describe('toWhatsAppNumber', () => {
  it('strips everything that is not a digit', () => {
    expect(toWhatsAppNumber('+20 (100) 123-4567')).toBe('201001234567');
  });

  it('adds a country code and drops the local leading zero', () => {
    expect(toWhatsAppNumber('0100 123 4567', '20')).toBe('201001234567');
  });

  it('leaves a number that already carries the country code alone', () => {
    expect(toWhatsAppNumber('201001234567', '20')).toBe('201001234567');
  });

  it('returns empty for nothing usable', () => {
    expect(toWhatsAppNumber('')).toBe('');
    expect(toWhatsAppNumber(null, '20')).toBe('');
  });
});

describe('buildAppointmentReminder', () => {
  it('names the clinic, the patient, the day and the time', () => {
    const message = buildAppointmentReminder({ appointment, patient, clinicInfo });
    expect(message).toContain('DentCare Clinic');
    expect(message).toContain('Amira Hassan');
    expect(message).toContain('Thursday 3 September');
    expect(message).toContain('2:30 PM');
    expect(message).toContain('Cleaning');
  });

  it('writes Arabic only when Arabic is asked for', () => {
    const en = buildAppointmentReminder({ appointment, patient, clinicInfo, language: 'en' });
    const ar = buildAppointmentReminder({ appointment, patient, clinicInfo, language: 'ar' });
    expect(en).toContain('Hello');
    expect(en).not.toContain('مرحباً');
    expect(ar).toContain('مرحباً');
    expect(ar).not.toContain('Hello');
  });

  it('carries both languages when asked for both', () => {
    const both = buildAppointmentReminder({ appointment, patient, clinicInfo, language: 'both' });
    expect(both).toContain('Hello');
    expect(both).toContain('مرحباً');
  });

  it('omits the reason line when there is no procedure', () => {
    const message = buildAppointmentReminder({
      appointment: { ...appointment, procedure_name: null, type: null },
      patient,
      clinicInfo,
    });
    expect(message).not.toContain('Reason:');
  });

  it('does not throw on an empty call', () => {
    expect(() => buildAppointmentReminder()).not.toThrow();
    expect(buildAppointmentReminder()).toContain('DentCare');
  });
});

describe('isInternationalNumber', () => {
  // The real failure: this clinic's patient numbers are stored the Egyptian
  // local way, and with no country code set they went to wa.me untouched. The
  // link opened an empty chat while the app said it would open the patient's.
  it('rejects a local number that never got a country code', () => {
    expect(isInternationalNumber('01550002530')).toBe(false);
    expect(isInternationalNumber(toWhatsAppNumber('01550002530', ''))).toBe(false);
  });

  it('accepts the same number once the country code is applied', () => {
    expect(toWhatsAppNumber('01550002530', '20')).toBe('201550002530');
    expect(isInternationalNumber('201550002530')).toBe(true);
  });

  it('rejects nothing, and obvious nonsense', () => {
    expect(isInternationalNumber('')).toBe(false);
    expect(isInternationalNumber(undefined)).toBe(false);
    expect(isInternationalNumber('123')).toBe(false);
    expect(isInternationalNumber('1234567890123456')).toBe(false);
  });

  it('accepts other countries', () => {
    expect(isInternationalNumber('447700900123')).toBe(true); // UK
    expect(isInternationalNumber('971501234567')).toBe(true); // UAE
  });
});
