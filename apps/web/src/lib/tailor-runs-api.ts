import { callTailorApi } from '@/lib/tailor-api';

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

export async function createTailorRun(payload: {
  resume_id: string;
  job_posting_id: string;
  tone?: TailorTone;
  length?: TailorLength;
}): Promise<TailorRun> {
  const res = await callTailorApi('/tailor/runs', { method: 'POST', body: payload });
  return (await res.json()) as TailorRun;
}

export async function getTailorRun(runId: string): Promise<TailorRun> {
  const res = await callTailorApi(`/tailor/runs/${encodeURIComponent(runId)}`);
  return (await res.json()) as TailorRun;
}

export async function listTailorRuns(): Promise<TailorRun[]> {
  const res = await callTailorApi('/tailor/runs');
  return (await res.json()) as TailorRun[];
}

export async function applyTailorDecision(
  runId: string,
  payload: {
    revision: number;
    action: DecisionAction;
    target_id?: string;
    edited_text?: string;
  },
): Promise<TailorRun> {
  const res = await callTailorApi(`/tailor/runs/${encodeURIComponent(runId)}/decisions`, {
    method: 'POST',
    body: payload,
  });
  return (await res.json()) as TailorRun;
}

export async function retrySemanticCheck(
  runId: string,
  payload: { revision: number; target_id: string },
): Promise<TailorRun> {
  const res = await callTailorApi(`/tailor/runs/${encodeURIComponent(runId)}/semantic-check`, {
    method: 'POST',
    body: payload,
  });
  return (await res.json()) as TailorRun;
}

export async function saveTailorRun(
  runId: string,
  payload: { revision: number; title?: string },
): Promise<SaveTailorRunResponse> {
  const res = await callTailorApi(`/tailor/runs/${encodeURIComponent(runId)}/save`, {
    method: 'POST',
    body: payload,
  });
  return (await res.json()) as SaveTailorRunResponse;
}
