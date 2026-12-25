import {
  DEFAULT_HOURS,
  freeSlots,
  fromMinutes,
  getClinicHours,
  isClosedOn,
  layOut,
  timeLabel,
  toMinutes,
  visibleHours,
} from '../clinicHours';

const apt = (id, appointment_time, duration = 30) => ({ id, appointment_time, duration });
const hours = { open: 9, close: 17, closedDays: [5] };

it('falls back when hours are missing or impossible', () => {
  expect(getClinicHours({})).toEqual(DEFAULT_HOURS);
  expect(getClinicHours({ hours: { open: 18, close: 9 } })).toMatchObject({ open: 9, close: 22 });
  expect(getClinicHours({ hours: { open: '12', close: '24' } })).toMatchObject({
    open: 12,
    close: 24,
  });
});

it('reads and writes times both ways', () => {
  expect(toMinutes('12:15 AM')).toBe(15);
  expect(toMinutes('1:30 PM')).toBe(810);
  expect(toMinutes('')).toBeNull();
  expect(fromMinutes(810)).toBe('13:30');
  expect(timeLabel('00:00')).toBe('12:00 AM');
  expect(timeLabel(1440)).toBe('12:00 AM');
});

it('stretches the day so a booking outside hours is still drawn', () => {
  expect(visibleHours(hours, [apt(1, '07:30'), apt(2, '16:45', 60)])).toEqual({
    open: 7,
    close: 18,
  });
});

it('puts overlapping bookings side by side and starts afresh after them', () => {
  const placed = layOut([
    apt(1, '10:00', 60),
    apt(2, '10:30', 60),
    apt(3, '11:00'),
    apt(4, '14:00'),
  ]);
  expect(placed.map((p) => [p.apt.id, p.column, p.columns])).toEqual([
    [1, 0, 2],
    [2, 1, 2],
    [3, 0, 2],
    [4, 0, 1],
  ]);
});

it('finds the free time left in the day', () => {
  const gaps = freeSlots(hours, [apt(1, '10:00', 60), apt(2, '11:15', 60)], { from: 9 * 60 + 45 });
  expect(gaps).toEqual([{ start: 735, end: 1020 }]);
});

it('knows the days the clinic is closed', () => {
  expect(isClosedOn(hours, '2026-12-25')).toBe(true); // a Friday
  expect(isClosedOn(hours, '2026-12-26')).toBe(false);
});
