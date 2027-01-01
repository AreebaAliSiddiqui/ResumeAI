import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

import { adminHref, findAdminSection, formatLatency, readableName } from './admin';
import { findGuide, HELP_FAQ, HELP_GROUPS, HELP_GUIDES, searchGuides } from './help';
import { applyOnboardingChange } from './onboarding-api';
import { TOUR_STEPS } from './tour';

/** Whether a page exists at an address of the workspace. */
function pageExists(href: string): boolean {
  const path = href.split(/[?#]/)[0] ?? '';
  return existsSync(fileURLToPath(new URL(`../app${path}/page.tsx`, import.meta.url)));
}

it('has complete guides that lead to existing pages', () => {
  expect(new Set(HELP_GUIDES.map((guide) => guide.slug)).size).toBe(HELP_GUIDES.length);
  expect(new Set(HELP_FAQ.map((item) => item.id)).size).toBe(HELP_FAQ.length);
  for (const { id } of HELP_GROUPS) {
    expect(HELP_GUIDES.some((guide) => guide.group === id)).toBe(true);
  }
  for (const guide of HELP_GUIDES) {
    expect(guide.steps.length, guide.slug).toBeGreaterThan(1);
    expect(pageExists(guide.href), guide.href).toBe(true);
  }
  for (const step of TOUR_STEPS) expect(pageExists(step.href), step.href).toBe(true);
});

it('has a guide for every feature', () => {
  // Add the guide of a new feature here.
  const features = {
    'add-a-resume': 'import',
    'edit-a-resume': 'editor',
    'bullet-strength': 'Bullet Strength',
    'design-and-export': 'templates and export',
    'ats-lens': 'ATS Lens',
    versions: 'version tree and compare',
    'share-a-resume': 'share links',
    'save-a-job': 'job library',
    'firefox-extension': 'extension',
    'match-radar': 'Match Radar',
    'gap-coach': 'Gap Coach',
    'fact-bank': 'fact bank',
    'quick-tailor': 'Quick Tailor',
    'review-changes': 'tailor runs and Truth Guard',
    'cover-letters': 'letters and messages',
    'interview-prep': 'interview prep',
    'write-in-another-language': 'output languages',
    'install-and-offline': 'installing and offline mode',
    'track-applications': 'tracker',
    reminders: 'reminders and notifications',
    'ai-and-privacy': 'Privacy Shield and the daily limit',
    'secure-your-account': 'sign-in and security',
    'export-or-delete-data': 'export and deletion',
    'tour-and-feedback': 'tour, tips and feedback',
  };
  expect(HELP_GUIDES.map((guide) => guide.slug).sort()).toEqual(Object.keys(features).sort());
  expect(findGuide('nope')).toBeUndefined();
});

it('finds guides that contain every word', () => {
  expect(searchGuides('  ')).toHaveLength(HELP_GUIDES.length);
  expect(searchGuides('REVOKE link').map((guide) => guide.slug)).toContain('share-a-resume');
  expect(searchGuides('revoke zzz')).toEqual([]);
});

it('applies a change to the tour and the tips', () => {
  const state = { tour_status: 'in_progress', tour_step: 2, dismissed_tips: ['jobs'] } as const;
  const current = { ...state, dismissed_tips: [...state.dismissed_tips] };
  expect(applyOnboardingChange(current, { tour_step: 0 }).tour_step).toBe(0);
  expect(applyOnboardingChange(current, { dismiss_tip: 'jobs' })).toEqual(state);
  expect(applyOnboardingChange(current, { dismiss_tip: 'facts' }).dismissed_tips).toEqual([
    'jobs',
    'facts',
  ]);
  expect(applyOnboardingChange(current, { reset_tips: true }).dismissed_tips).toEqual([]);
});

it('knows the sections of the console', () => {
  expect(findAdminSection()).toBe('overview');
  expect(findAdminSection(['users'])).toBe('users');
  for (const path of [['overview'], ['nope'], ['users', 'x']]) {
    expect(findAdminSection(path)).toBeNull();
  }
  expect(adminHref('overview')).toBe('/app/admin');
  expect(readableName('admin.user_role_changed')).toBe('User role changed');
  expect([formatLatency(null), formatLatency(840), formatLatency(4210)]).toEqual([
    'No data',
    '840 ms',
    '4.2 s',
  ]);
});
