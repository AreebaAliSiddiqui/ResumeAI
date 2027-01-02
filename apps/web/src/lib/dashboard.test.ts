import { describe, expect, it } from 'vitest';

import { activityByDay } from './dashboard';

describe('activityByDay', () => {
  const now = new Date(2027, 0, 2, 9, 30);
  const at = (year: number, month: number, day: number, hour = 12): string =>
    new Date(year, month, day, hour).toISOString();

  it('covers 30 days and ends today', () => {
    const days = activityByDay([], now);
    expect(days).toHaveLength(30);
    expect(days[0]?.date).toEqual(new Date(2026, 11, 4));
    expect(days[29]?.date).toEqual(new Date(2027, 0, 2));
    expect(days.every((day) => day.count === 0)).toBe(true);
  });

  it('counts by local day and leaves out older moments', () => {
    const days = activityByDay(
      [at(2027, 0, 2, 0), at(2027, 0, 2, 8), at(2026, 11, 4, 23), at(2026, 11, 3, 23)],
      now,
    );
    expect(days[29]?.count).toBe(2);
    expect(days[0]?.count).toBe(1);
    expect(days.reduce((sum, day) => sum + day.count, 0)).toBe(3);
  });
});
