import { translate } from '@/i18n/translate';
import { API_BASE, requestJson, type ResumeRecord } from './resumes-api';

export type TourStatus = 'not_started' | 'in_progress' | 'paused' | 'completed' | 'skipped';

export interface OnboardingState {
  tour_status: TourStatus;
  tour_step: number;
  dismissed_tips: string[];
}

export interface OnboardingChange {
  tour_status?: TourStatus;
  tour_step?: number;
  dismiss_tip?: string;
  reset_tips?: boolean;
}

export type FeedbackCategory = 'bug' | 'idea' | 'question' | 'other';

export interface Announcement {
  id: string;
  message: string;
  tone: 'info' | 'warning';
  ends_at: string | null;
  created_at: string;
}

export function getOnboarding(): Promise<OnboardingState> {
  return requestJson<OnboardingState>('/onboarding');
}

export function updateOnboarding(change: OnboardingChange): Promise<OnboardingState> {
  return requestJson<OnboardingState>('/onboarding', { method: 'PATCH', body: change });
}

/** The state after a change, so that the screen does not have to wait for the API. */
export function applyOnboardingChange(
  state: OnboardingState,
  change: OnboardingChange,
): OnboardingState {
  const tips = change.reset_tips ? [] : state.dismissed_tips;
  return {
    tour_status: change.tour_status ?? state.tour_status,
    tour_step: change.tour_step ?? state.tour_step,
    dismissed_tips:
      change.dismiss_tip && !tips.includes(change.dismiss_tip)
        ? [...tips, change.dismiss_tip]
        : tips,
  };
}

export function createSampleResume(): Promise<ResumeRecord> {
  return requestJson<ResumeRecord>('/onboarding/sample-resume', { method: 'POST' });
}

export function sendFeedback(feedback: {
  category: FeedbackCategory;
  message: string;
  page: string;
}): Promise<{ id: string }> {
  return requestJson<{ id: string }>('/feedback', { method: 'POST', body: feedback });
}

/** Works without signing in. */
export async function getAnnouncement(): Promise<Announcement | null> {
  const response = await fetch(`${API_BASE}/v1/announcement`, { credentials: 'omit' });
  if (!response.ok) {
    // An unread reply would keep its connection open.
    void response.body?.cancel();
    throw new Error(translate('LibOnboardingApi.couldNotLoadTheAnnouncement'));
  }
  return (await response.json()) as Announcement | null;
}
