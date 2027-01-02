export const ACTIVITY_DAYS = 30;

export interface ActivityDay {
  /** Local midnight. */
  date: Date;
  count: number;
}

/** How many of the given moments fall on each of the last 30 days, today included. */
export function activityByDay(moments: string[], now = new Date()): ActivityDay[] {
  const counts = new Map<string, number>();
  for (const moment of moments) {
    const key = new Date(moment).toDateString();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from({ length: ACTIVITY_DAYS }, (_, index) => {
    const date = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - (ACTIVITY_DAYS - 1 - index),
    );
    return { date, count: counts.get(date.toDateString()) ?? 0 };
  });
}
