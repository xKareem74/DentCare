/**
 * Appointment reminder text, for sending over WhatsApp.
 *
 * Email reminders were already here, but patients read WhatsApp. The app
 * cannot send on a patient's behalf — there is no WhatsApp Business account
 * behind this — so what it does is open WhatsApp with the message written and
 * the right conversation selected. The person at the desk presses send. Every
 * screen that offers this says so, rather than implying the message left.
 *
 * Bilingual on the same pattern as the patient instructions, since a clinic
 * here will have patients who read one or the other.
 */

const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTHS_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** 'YYYY-MM-DD' as a local Date, avoiding the UTC shift of `new Date(str)`. */
const parseLocalDate = (value) => {
  if (!value || typeof value !== 'string') return null;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return null;
  const date = new Date(y, m - 1, d);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatDateEn = (value) => {
  const date = parseLocalDate(value);
  if (!date) return value || '';
  return `${DAYS_EN[date.getDay()]} ${date.getDate()} ${MONTHS_EN[date.getMonth()]}`;
};

export const formatDateAr = (value) => {
  const date = parseLocalDate(value);
  if (!date) return value || '';
  return `${DAYS_AR[date.getDay()]} ${date.getDate()} ${MONTHS_AR[date.getMonth()]}`;
};

export const formatTime12h = (time24) => {
  if (!time24 || typeof time24 !== 'string' || !time24.includes(':')) return time24 || '';
  const [h, m] = time24.split(':').map(Number);
  if (Number.isNaN(h)) return time24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m || 0).padStart(2, '0')} ${suffix}`;
};

/**
 * Strip a phone number to digits for a wa.me link.
 *
 * wa.me needs a full international number with no plus and no leading zero. A
 * local number stored as "0100 123 4567" has to gain a country code and lose
 * its zero, which is guesswork the app should not do silently — so this
 * returns what it can and every caller shows the result in an editable field
 * before anything opens.
 */
export const toWhatsAppNumber = (phone, countryCode = '') => {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const cc = String(countryCode || '').replace(/\D/g, '');
  if (!cc) return digits;
  if (digits.startsWith(cc)) return digits;
  return cc + digits.replace(/^0+/, '');
};

/**
 * Could this be dialled internationally?
 *
 * wa.me silently accepts anything and opens a dead chat, so a number that
 * never had a country code applied — an Egyptian "01550002530", say — produced
 * a broken link while the app said it would open the chat for "+01550002530".
 * A country code never starts with zero and no real number is three digits, so
 * both mistakes are catchable before anything opens.
 */
export const isInternationalNumber = (digits) => /^[1-9]\d{7,14}$/.test(String(digits || ''));

/**
 * The reminder itself.
 *
 * @param {object} options
 * @param {object} options.appointment  row with appointment_date / appointment_time
 * @param {object} options.patient      row with first_name / last_name
 * @param {object} options.clinicInfo   clinic name, phone, address
 * @param {'en'|'ar'|'both'} options.language
 */
export const buildAppointmentReminder = ({
  appointment = {},
  patient = {},
  clinicInfo = {},
  language = 'en',
} = {}) => {
  const showEn = language === 'en' || language === 'both';
  const showAr = language === 'ar' || language === 'both';

  const clinicName = clinicInfo.clinicName || clinicInfo.name || 'DentCare';
  const patientName = `${patient.first_name || ''} ${patient.last_name || ''}`.trim();
  const time = formatTime12h(appointment.appointment_time);
  const procedure = appointment.procedure_name || appointment.type || '';

  const lines = [];
  lines.push(`*${clinicName}*${clinicInfo.phone ? ` — ${clinicInfo.phone}` : ''}`);
  lines.push('');

  if (showEn) {
    lines.push(`Hello ${patientName},`);
    lines.push(
      `This is a reminder of your appointment on *${formatDateEn(appointment.appointment_date)}* at *${time}*.`
    );
    if (procedure) lines.push(`Reason: ${procedure}`);
    if (clinicInfo.address) lines.push(`Address: ${clinicInfo.address}`);
    lines.push('');
    lines.push('Please reply to confirm, or let us know if you need to reschedule.');
  }

  if (showEn && showAr) {
    lines.push('');
    lines.push('—');
    lines.push('');
  }

  if (showAr) {
    lines.push(`مرحباً ${patientName}،`);
    lines.push(
      `نذكّركم بموعدكم يوم *${formatDateAr(appointment.appointment_date)}* الساعة *${time}*.`
    );
    if (procedure) lines.push(`السبب: ${procedure}`);
    if (clinicInfo.address) lines.push(`العنوان: ${clinicInfo.address}`);
    lines.push('');
    lines.push('برجاء الرد للتأكيد، أو إبلاغنا إذا رغبتم في تغيير الموعد.');
  }

  return lines.join('\n');
};

export default buildAppointmentReminder;
