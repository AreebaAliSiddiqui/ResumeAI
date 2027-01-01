import { translate } from '@/i18n/translate';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type ApplicationSummary,
  type SalaryPeriod,
} from './applications-api';

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  get saved() {
    return translate('LibApplications.saved');
  },
  get applied() {
    return translate('LibApplications.applied');
  },
  get interview() {
    return translate('LibApplications.interview');
  },
  get offer() {
    return translate('LibApplications.offer');
  },
  get rejected() {
    return translate('LibApplications.rejected');
  },
};

export const PERIOD_LABELS: Record<SalaryPeriod, string> = {
  get year() {
    return translate('LibApplications.perYear');
  },
  month: 'per month',
  get day() {
    return translate('LibApplications.perDay');
  },
  get hour() {
    return translate('LibApplications.perHour');
  },
};

export type SortKey = 'job' | 'status' | 'applied' | 'follow_up' | 'salary' | 'updated';
export interface Sort {
  key: SortKey;
  descending: boolean;
}

export type FollowUpFilter = 'any' | 'due' | 'planned' | 'none';
export interface Filters {
  text: string;
  status: ApplicationStatus | 'all';
  followUp: FollowUpFilter;
}

/** The local day of a moment, in the format of a date input. */
export function toDay(moment: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${String(moment.getFullYear())}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`;
}

export function isoToDay(iso: string | null): string {
  return iso ? toDay(new Date(iso)) : '';
}

/**
 * Turns a chosen day into a moment: noon, so that it is the same day in nearby time zones.
 * `other` is the other of the two dates. On its day, noon could put the two in the wrong order.
 * This morning, noon is still to come, and nothing that happens before it could follow this date.
 */
export function dayToIso(day: string, other: string | null = null, now = new Date()): string {
  if (other && isoToDay(other) === day) return other;
  const noon = new Date(`${day}T12:00:00`);
  return (day === toDay(now) && now < noon ? now : noon).toISOString();
}

/** Shows a day without a time. `new Date('2026-06-15')` would be UTC, and so another day. */
export function formatDay(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDay(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function isFollowUpDue(
  item: Pick<ApplicationSummary, 'follow_up_on' | 'status'>,
  today: string,
): boolean {
  return item.follow_up_on !== null && item.follow_up_on <= today && item.status !== 'rejected';
}

export function formatSalary(
  item: Pick<ApplicationSummary, 'salary_min' | 'salary_max' | 'salary_currency' | 'salary_period'>,
): string {
  const { salary_min: low, salary_max: high, salary_currency: currency } = item;
  const amounts = [...new Set([low, high].filter((value) => value !== null))].map((value) =>
    value.toLocaleString(),
  );
  if (amounts.length === 0) return '';
  const prefix =
    low === null
      ? translate('LibApplications.upTo')
      : high === null
        ? translate('LibApplications.from')
        : '';
  const period = item.salary_period ? ` ${PERIOD_LABELS[item.salary_period]}` : '';
  return `${prefix}${currency ? `${currency} ` : ''}${amounts.join(' – ')}${period}`;
}

export function filterApplications(
  items: ApplicationSummary[],
  filters: Filters,
  today: string,
): ApplicationSummary[] {
  const words = filters.text.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const text = `${item.job_title} ${item.job_company ?? ''}`.toLocaleLowerCase();
    if (!words.every((word) => text.includes(word))) return false;
    if (filters.status !== 'all' && item.status !== filters.status) return false;
    if (filters.followUp === 'due') return isFollowUpDue(item, today);
    if (filters.followUp === 'planned') return item.follow_up_on !== null;
    return filters.followUp === 'any' || item.follow_up_on === null;
  });
}

const PERIODS_PER_YEAR: Record<SalaryPeriod, number> = { year: 1, month: 12, day: 260, hour: 2080 };

function sortValue(item: ApplicationSummary, key: SortKey): string | number | null {
  switch (key) {
    case 'job':
      return item.job_title;
    case 'status':
      return APPLICATION_STATUSES.indexOf(item.status);
    case 'applied':
      return item.applied_at;
    case 'follow_up':
      return item.follow_up_on;
    case 'salary': {
      const amount = item.salary_max ?? item.salary_min;
      return amount === null ? null : amount * PERIODS_PER_YEAR[item.salary_period ?? 'year'];
    }
    case 'updated':
      return item.updated_at;
  }
}

/** Sorts a copy. Applications without the value come last in both directions. */
export function sortApplications(items: ApplicationSummary[], sort: Sort): ApplicationSummary[] {
  return items
    .map((item) => ({ item, value: sortValue(item, sort.key) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) {
        return Number(a.value === null) - Number(b.value === null);
      }
      const order =
        typeof a.value === 'number' && typeof b.value === 'number'
          ? a.value - b.value
          : String(a.value).localeCompare(String(b.value));
      return sort.descending ? -order : order;
    })
    .map(({ item }) => item);
}

/** A round top for the axis, so that its middle is a whole number too. */
export function axisTop(highest: number): number {
  if (highest <= 4) return highest <= 2 ? 2 : 4;
  const step = 10 ** Math.floor(Math.log10(highest));
  return (
    [1, 2, 4, 6, 8, 10].map((factor) => factor * step).find((top) => top >= highest) ?? highest
  );
}

export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
