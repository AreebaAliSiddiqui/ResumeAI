import type { PrivacyReport } from './ai';
import {
  exportFile,
  linkFonts,
  requestJson,
  type ResumeExport,
  type ResumePreview,
} from './resumes-api';
import type { TruthFlag } from './tailor-runs-api';

import type { OutputLanguage } from './languages';

export type LetterKind = 'cover_letter' | 'linkedin' | 'email';
export type LetterTone = 'professional' | 'friendly' | 'confident';
export type LetterLength = 'short' | 'medium' | 'long';

export interface Letter {
  id: string;
  kind: LetterKind;
  /** Null once the resume is deleted. */
  resume_id: string | null;
  tone: LetterTone;
  length: LetterLength;
  language: OutputLanguage;
  subject: string;
  /** A cover letter has one paragraph per line with inline HTML. Messages are plain text. */
  body: string;
  /** Only a letter that passed may be exported or copied. */
  status: 'passed' | 'blocked' | 'unverified';
  flags: TruthFlag[];
  character_limit: number | null;
  updated_at: string;
}

export interface JobLetters {
  job_posting_id: string;
  job_title: string;
  job_company: string | null;
  letters: Letter[];
  /** Resumes tailored for this job come first. */
  resumes: { id: string; title: string; tailored: boolean }[];
  subject_limit: number;
}

export interface LetterRequest {
  kind: LetterKind;
  resume_id: string;
  tone: LetterTone;
  length: LetterLength;
  language: OutputLanguage;
}

export function getJobLetters(jobId: string): Promise<JobLetters> {
  return requestJson<JobLetters>(`/jobs/${encodeURIComponent(jobId)}/letters`);
}

export function writeLetter(
  jobId: string,
  payload: LetterRequest,
): Promise<{ letter: Letter; privacy: PrivacyReport }> {
  return requestJson(`/jobs/${encodeURIComponent(jobId)}/letters`, {
    method: 'POST',
    body: payload,
  });
}

export function saveLetter(id: string, text: { subject: string; body: string }): Promise<Letter> {
  return requestJson<Letter>(`/letters/${id}`, { method: 'PUT', body: text });
}

export function checkLetter(id: string): Promise<Letter> {
  return requestJson<Letter>(`/letters/${id}/check`, { method: 'POST' });
}

export async function deleteLetter(id: string): Promise<void> {
  await requestJson<undefined>(`/letters/${id}`, { method: 'DELETE' });
}

export async function previewLetter(id: string, signal: AbortSignal): Promise<ResumePreview> {
  return linkFonts(await requestJson<ResumePreview>(`/letters/${id}/preview`, { signal }));
}

export function exportLetter(
  id: string,
  format: 'pdf' | 'docx',
  signal: AbortSignal,
): Promise<ResumeExport> {
  return exportFile(`/letters/${id}/exports`, format, signal);
}
