import { translate } from '@/i18n/translate';
import { callTailorApi } from './tailor-api';

export interface AiUsage {
  limit: number;
  used: number;
  remaining: number;
  resets_at: string;
}

/** What was hidden from the AI provider, and the text it received instead. */
export interface PrivacyReport {
  redactions: Record<string, number>;
  provider: string;
  model: string;
  sent_text: string;
}

const KINDS = ['person', 'email', 'phone', 'address', 'url', 'handle'] as const;

/** Such as "2 names" and "1 email address". */
export function describeRedactions(redactions: Record<string, number>): string[] {
  return Object.entries(redactions).map(([kind, count]) =>
    translate(`LibAi.hidden.${KINDS.find((known) => known === kind) ?? 'other'}`, { count }),
  );
}

export function countRedactions(redactions: Record<string, number>): number {
  return Object.values(redactions).reduce((total, count) => total + count, 0);
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export async function getAiUsage(): Promise<AiUsage> {
  return (await (await callTailorApi('/ai/usage')).json()) as AiUsage;
}

export async function getTailorPrivacyReport(jobId: string): Promise<PrivacyReport> {
  return (await (await callTailorApi(`/tailor/jobs/${jobId}/privacy`)).json()) as PrivacyReport;
}
