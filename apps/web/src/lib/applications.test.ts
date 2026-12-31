import { describe, expect, it } from 'vitest';

import {
  axisTop,
  dayToIso,
  filterApplications,
  formatDay,
  formatSalary,
  isFollowUpDue,
  isoToDay,
  sortApplications,
  type Filters,
} from './applications';
import type { ApplicationSummary } from './applications-api';

function item(id: string, values: Partial<ApplicationSummary> = {}): ApplicationSummary {
  return {
    id,
    status: 'applied',
    job_posting_id: null,
    job_title: id,
    job_company: null,
    applied_at: null,
    responded_at: null,
    follow_up_on: null,
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    salary_period: null,
    revision: 1,
    created_at: '2026-06-01T00:00:00Z',
    updated_at: '2026-06-01T00:00:00Z',
    ...values,
  };
}

const ids = (items: ApplicationSummary[]): string[] => items.map(({ id }) => id);
const ALL: Filters = { text: '', status: 'all', followUp: 'any' };
const TODAY = '2026-06-15';

describe('filters', () => {
  const items = [
    item('Söhne', { job_company: 'Contoso', follow_up_on: '2026-06-15' }),
    item('SRE', { job_company: 'Fabrikam', status: 'offer', follow_up_on: '2026-06-16' }),
    item('Old', { status: 'rejected', follow_up_on: '2026-06-01' }),
    item('None'),
  ];
  it.each([
    [{}, ['Söhne', 'SRE', 'Old', 'None']],
    [{ text: '  fabri SRE ' }, ['SRE']],
    [{ text: 'SÖHNE' }, ['Söhne']],
    [{ text: '.*' }, []],
    [{ status: 'offer' as const }, ['SRE']],
    [{ followUp: 'due' as const }, ['Söhne']],
    [{ followUp: 'planned' as const }, ['Söhne', 'SRE', 'Old']],
    [{ followUp: 'none' as const }, ['None']],
  ])('%o', (change, expected) => {
    expect(ids(filterApplications(items, { ...ALL, ...change }, TODAY))).toEqual(expected);
  });

  it('is due from the day itself, unless rejected', () => {
    expect(isFollowUpDue({ follow_up_on: TODAY, status: 'applied' }, TODAY)).toBe(true);
    expect(isFollowUpDue({ follow_up_on: '2026-06-16', status: 'applied' }, TODAY)).toBe(false);
    expect(isFollowUpDue({ follow_up_on: TODAY, status: 'rejected' }, TODAY)).toBe(false);
  });
});

describe('sorting', () => {
  it('keeps empty values last in both directions, and does not change the input', () => {
    const items = [
      item('none'),
      item('late', { applied_at: '2026-06-02T00:00:00Z' }),
      item('early', { applied_at: '2026-06-01T00:00:00Z' }),
    ];
    const sorted = (descending: boolean) =>
      ids(sortApplications(items, { key: 'applied', descending }));
    expect(sorted(false)).toEqual(['early', 'late', 'none']);
    expect(sorted(true)).toEqual(['late', 'early', 'none']);
    expect(ids(items)).toEqual(['none', 'late', 'early']);
  });

  it('follows the order of the board, and compares salaries per year', () => {
    const items = [
      item('hourly', { status: 'offer', salary_min: 50, salary_period: 'hour' }),
      item('yearly', { status: 'saved', salary_max: 90_000, salary_period: 'year' }),
    ];
    expect(ids(sortApplications(items, { key: 'status', descending: false }))[0]).toBe('yearly');
    expect(ids(sortApplications(items, { key: 'salary', descending: true }))[0]).toBe('hourly');
  });
});

describe('dates and salary', () => {
  it('shows and stores the day that was chosen', () => {
    expect(isoToDay(dayToIso('2026-03-08'))).toBe('2026-03-08');
    expect(formatDay('2026-06-15')).toContain('15');
    expect(isoToDay(null)).toBe('');
  });

  it('keeps two dates on the same day in order', () => {
    const applied = new Date('2026-06-15T18:00:00').toISOString();
    expect(dayToIso('2026-06-15', applied)).toBe(applied);
    expect(dayToIso('2026-06-16', applied) > applied).toBe(true);
  });

  it('does not store a moment of today that is still to come', () => {
    const morning = new Date('2026-06-15T08:30:00');
    const evening = new Date('2026-06-15T20:00:00');
    const noon = new Date('2026-06-15T12:00:00').toISOString();
    expect(dayToIso('2026-06-15', null, morning)).toBe(morning.toISOString());
    expect(dayToIso('2026-06-15', null, evening)).toBe(noon);
    // The API refuses a day in the future, so it must not become today.
    expect(dayToIso('2026-06-15', null, new Date('2026-06-14T08:30:00'))).toBe(noon);
  });

  it('describes a range, one end and nothing', () => {
    const base = { salary_currency: 'EUR', salary_period: 'year' as const };
    const show = (low: number | null, high: number | null) =>
      formatSalary({ ...base, salary_min: low, salary_max: high });
    expect(show(500, 600)).toBe('EUR 500 – 600 per year');
    expect(show(500, 500)).toBe('EUR 500 per year');
    expect(show(500, null)).toBe('From EUR 500 per year');
    expect(show(null, 0)).toBe('Up to EUR 0 per year');
    expect(show(null, null)).toBe('');
  });

  it('has an axis with a whole number in the middle', () => {
    expect([0, 1, 3, 5, 11, 45, 100, 950].map(axisTop)).toEqual([2, 2, 4, 6, 20, 60, 100, 1000]);
  });
});
