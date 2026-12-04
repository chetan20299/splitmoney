import { fmtTime } from '../src/state/settings';

test('times are always 12-hour with AM/PM', () => {
  const at = (h: number, m: number) => fmtTime(new Date(2026, 11, 4, h, m));
  expect(at(0, 5)).toBe('12:05 AM');
  expect(at(9, 47)).toBe('9:47 AM');
  expect(at(12, 0)).toBe('12:00 PM');
  expect(at(13, 30)).toBe('1:30 PM');
  expect(at(23, 59)).toBe('11:59 PM');
});
