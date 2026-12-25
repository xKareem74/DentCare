import { format, isValid, parseISO } from 'date-fns';

/** 5 Jan 2027, or nothing at all for a date that is not one. */
export const niceDate = (value) => {
  const date = value ? parseISO(String(value)) : null;
  return date && isValid(date) ? format(date, 'd MMM yyyy') : '';
};

export default niceDate;
