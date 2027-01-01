import { translate } from '@/i18n/translate';
import type { TailorLanguage } from '@/lib/languages';
import { TailorApiError } from '@/lib/tailor-api';

export type TailorTone = 'concise' | 'balanced' | 'confident';
export type TailorLength = 'shorter' | 'same' | 'longer';
export type TailorRunStatus = 'queued' | 'processing' | 'completed' | 'failed';
export type ProposalDecision = 'pending' | 'accepted' | 'edited' | 'rejected';
export type SemanticStatus = 'passed' | 'flagged' | 'unverified';
export type FlagKind = 'number' | 'date' | 'title' | 'employer' | 'tech' | 'semantic';

export interface TruthFlag {
  kind: FlagKind;
  value: string;
  reason: string;
  source: 'rule' | 'semantic';
  confirmed: boolean;
}

export interface TailorProposal {
  target_id: string;
  section: string;
  entry_id: string | null;
  entry_label: string;
  source_ids: string[];
  original_text: string;
  proposed_text: string;
  edited_text: string | null;
  rationale: string;
  decision: ProposalDecision;
  rules_ran: boolean;
  flags: TruthFlag[];
  semantic_status: SemanticStatus;
  semantic_error: string | null;
}

export interface TailorRunCounts {
  total: number;
  pending: number;
  accepted: number;
  edited: number;
  rejected: number;
  flagged_unconfirmed: number;
  unverified: number;
}

export interface TailorRun {
  id: string;
  resume_id: string;
  job_posting_id: string;
  tone: TailorTone;
  length: TailorLength;
  language: TailorLanguage;
  status: TailorRunStatus;
  source_resume_version: number;
  revision: number;
  saved_resume_id: string | null;
  resume_snapshot: Record<string, unknown>;
  proposals: TailorProposal[];
  counts: TailorRunCounts;
  error_message: string | null;
  provider: string | null;
  model: string | null;
  privacy_report: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  can_undo: boolean;
}

export interface SaveTailorRunResponse {
  run_id: string;
  saved_resume_id: string;
  title: string;
  version: number;
  already_saved: boolean;
}

export type DecisionAction =
  'accept' | 'reject' | 'edit' | 'confirm_flags' | 'accept_all' | 'reject_all' | 'undo';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');

async function requestJson<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const tokenRes = await fetch('/api/auth/token');
  if (tokenRes.status === 401) {
    throw new TailorApiError(translate('LibTailorRunsApi.pleaseSignInToContinue'), 401);
  }
  const tokenBody = (await tokenRes.json().catch(() => null)) as { token?: string } | null;
  if (!tokenRes.ok || !tokenBody?.token) {
    throw new TailorApiError(
      translate('LibTailorRunsApi.couldNotReachTheServerPlease'),
      tokenRes.status,
    );
  }

  const res = await fetch(`${API_BASE}/v1${path}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${tokenBody.token}`,
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { detail?: unknown } | null;
    let message = translate('LibTailorRunsApi.somethingWentWrongPleaseTryAgain');
    if (typeof body?.detail === 'string') {
      message = body.detail;
    } else if (
      body?.detail &&
      typeof body.detail === 'object' &&
      'message' in body.detail &&
      typeof (body.detail as { message?: unknown }).message === 'string'
    ) {
      message = (body.detail as { message: string }).message;
    }
    throw new TailorApiError(message, res.status);
  }
  return (await res.json()) as T;
}

export function createTailorRun(payload: {
  resume_id: string;
  job_posting_id: string;
  tone?: TailorTone;
  length?: TailorLength;
  language?: TailorLanguage;
}): Promise<TailorRun> {
  return requestJson<TailorRun>('/tailor/runs', { method: 'POST', body: payload });
}

export function getTailorRun(runId: string): Promise<TailorRun> {
  return requestJson<TailorRun>(`/tailor/runs/${encodeURIComponent(runId)}`);
}

export function listTailorRuns(): Promise<TailorRun[]> {
  return requestJson<TailorRun[]>('/tailor/runs');
}

export function retryTailorRun(runId: string): Promise<TailorRun> {
  return requestJson<TailorRun>(`/tailor/runs/${encodeURIComponent(runId)}/retry`, {
    method: 'POST',
  });
}

export function applyTailorDecision(
  runId: string,
  payload: {
    revision: number;
    action: DecisionAction;
    target_id?: string;
    edited_text?: string;
  },
): Promise<TailorRun> {
  return requestJson<TailorRun>(`/tailor/runs/${encodeURIComponent(runId)}/decisions`, {
    method: 'POST',
    body: payload,
  });
}

export function retrySemanticCheck(
  runId: string,
  payload: { revision: number; target_id: string },
): Promise<TailorRun> {
  return requestJson<TailorRun>(`/tailor/runs/${encodeURIComponent(runId)}/semantic-check`, {
    method: 'POST',
    body: payload,
  });
}

export function saveTailorRun(
  runId: string,
  payload: { revision: number; title?: string },
): Promise<SaveTailorRunResponse> {
  return requestJson<SaveTailorRunResponse>(`/tailor/runs/${encodeURIComponent(runId)}/save`, {
    method: 'POST',
    body: payload,
  });
}
