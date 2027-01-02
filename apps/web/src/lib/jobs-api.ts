'use client';

import { translate } from '@/i18n/translate';
import type { PrivacyReport } from '@/lib/ai';

export type RequirementPriority = 'must_have' | 'nice_to_have';
export type RequirementStatus = 'met' | 'partial' | 'missing';

/** The limits of the API (schemas/job_posting.py). */
export const JOB_LIMITS = { shortText: 255, url: 2048, description: 80_000, search: 200 } as const;

export interface JobRequirementItem {
  id: string;
  text: string;
  priority: RequirementPriority;
  keywords: string[];
}

export interface FetchJobUrlResponse {
  url: string;
  final_url: string;
  title: string | null;
  company: string | null;
  location: string | null;
  description: string;
}

export interface JobPostingSummary {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  source_url: string | null;
  source_type: string;
  must_have_count: number;
  nice_to_have_count: number;
  created_at: string;
  updated_at: string;
}

export interface JobPostingRecord {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  source_url: string | null;
  source_type: string;
  description: string;
  requirements: JobRequirementItem[];
  privacy: PrivacyReport | null;
  created_at: string;
  updated_at: string;
}

export interface MatchEvidenceItem {
  chunk_id: string;
  field_path: string;
  section: string;
  label: string;
  snippet: string;
  similarity: number;
}

export interface RequirementMatchResult {
  requirement_id: string;
  text: string;
  priority: RequirementPriority;
  status: RequirementStatus;
  reason: string;
  best_similarity: number;
  evidence: MatchEvidenceItem[];
}

export interface MatchCountsSummary {
  must_have_met: number;
  must_have_partial: number;
  must_have_missing: number;
  nice_to_have_met: number;
  nice_to_have_partial: number;
  nice_to_have_missing: number;
}

export interface MatchAnalysis {
  id: string;
  job_posting_id: string;
  resume_id: string;
  resume_version: number;
  job_title: string;
  job_company: string | null;
  score: number;
  explanation: string;
  counts: MatchCountsSummary;
  requirements: RequirementMatchResult[];
  used_llm: boolean;
  privacy: PrivacyReport | null;
  updated_at: string;
}

export interface CreateJobPayload {
  title?: string | null;
  company?: string | null;
  location?: string | null;
  description?: string | null;
  url?: string | null;
  use_llm?: boolean;
}

export class JobApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'JobApiError';
    this.status = status;
  }
}

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');

async function getBearerToken(): Promise<string> {
  const res = await fetch('/api/auth/token', { credentials: 'include' });
  if (!res.ok) {
    throw new JobApiError(translate('LibJobsApi.pleaseSignInToManageJobs'), res.status);
  }
  const data = (await res.json()) as { token?: string };
  if (!data.token) {
    throw new JobApiError(translate('LibJobsApi.authenticationTokenUnavailablePleaseSignIn'), 401);
  }
  return data.token;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getBearerToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let detail = translate('LibJobsApi.requestFailedStatus', { status: res.status });
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === 'string') {
        detail = body.detail;
      } else if (Array.isArray(body.detail)) {
        // FastAPI validation errors: [{ msg: "..." }]
        const first = body.detail[0] as { msg?: unknown } | undefined;
        if (typeof first?.msg === 'string') detail = first.msg;
      }
    } catch {
      // keep fallback detail
    }
    throw new JobApiError(detail, res.status);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export async function listJobs(query?: string): Promise<JobPostingSummary[]> {
  const trimmed = query?.trim();
  const suffix = trimmed ? `?q=${encodeURIComponent(trimmed)}` : '';
  return apiRequest<JobPostingSummary[]>(`/v1/jobs${suffix}`);
}

export async function getJob(jobId: string): Promise<JobPostingRecord> {
  return apiRequest<JobPostingRecord>(`/v1/jobs/${encodeURIComponent(jobId)}`);
}

export async function fetchJobUrl(url: string): Promise<FetchJobUrlResponse> {
  return apiRequest<FetchJobUrlResponse>('/v1/jobs/fetch-url', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

export async function createJob(payload: CreateJobPayload): Promise<JobPostingRecord> {
  return apiRequest<JobPostingRecord>('/v1/jobs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteJob(jobId: string): Promise<void> {
  await apiRequest<undefined>(`/v1/jobs/${encodeURIComponent(jobId)}`, {
    method: 'DELETE',
  });
}

export async function runMatchRadar(
  jobId: string,
  resumeId: string,
  useLlm = true,
): Promise<MatchAnalysis> {
  return apiRequest<MatchAnalysis>(`/v1/jobs/${encodeURIComponent(jobId)}/match`, {
    method: 'POST',
    body: JSON.stringify({ resume_id: resumeId, use_llm: useLlm }),
  });
}

export async function getMatchAnalysis(jobId: string, resumeId: string): Promise<MatchAnalysis> {
  return apiRequest<MatchAnalysis>(
    `/v1/jobs/${encodeURIComponent(jobId)}/match?resume_id=${encodeURIComponent(resumeId)}`,
  );
}
