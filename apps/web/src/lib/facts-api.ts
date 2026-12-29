import type { PrivacyReport } from './ai';
import type { BulletStrength } from './bullets';
import { requestJson } from './resumes-api';
import type { TruthFlag } from './tailor-runs-api';

export const FACT_MAX_LENGTH = 2000;

export interface Fact {
  id: string;
  text: string;
  question: string | null;
  requirement: string | null;
  job_posting_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface FactBullet {
  text: string;
  rationale: string;
  fact_ids: string[];
  /** Only a bullet that passed Truth Guard may be added. */
  status: 'passed' | 'blocked' | 'unverified';
  flags: TruthFlag[];
  strength: BulletStrength;
}

export interface FactBullets {
  bullets: FactBullet[];
  privacy: PrivacyReport;
}

export type StarPart = 'situation' | 'task' | 'action' | 'result';
export type StarAnswer = Record<StarPart, string>;
export type PracticeRating = 'again' | 'almost' | 'got_it';

export interface InterviewQuestion {
  id: string;
  requirement: string;
  question: string;
  answer: StarAnswer | null;
  fact_ids: string[];
  /** A fact behind the answer was edited or deleted since. */
  answer_outdated: boolean;
  rating: PracticeRating | null;
  practice_count: number;
  practiced_at: string | null;
}

export interface InterviewPrep {
  job_posting_id: string;
  job_title: string;
  job_company: string | null;
  questions: InterviewQuestion[];
  requirements_without_questions: number;
}

export interface DraftAnswer {
  question: InterviewQuestion;
  status: 'passed' | 'blocked' | 'unverified' | 'empty';
  draft: StarAnswer;
  flags: TruthFlag[];
  privacy: PrivacyReport;
}

export function listFacts(): Promise<Fact[]> {
  return requestJson<Fact[]>('/facts');
}

export function createFact(payload: {
  text: string;
  question?: string;
  requirement?: string;
  job_posting_id?: string;
}): Promise<Fact> {
  return requestJson<Fact>('/facts', { method: 'POST', body: payload });
}

export function updateFact(id: string, text: string): Promise<Fact> {
  return requestJson<Fact>(`/facts/${id}`, { method: 'PATCH', body: { text } });
}

export async function deleteFact(id: string): Promise<void> {
  await requestJson<undefined>(`/facts/${id}`, { method: 'DELETE' });
}

export function writeFactBullets(
  factIds: string[],
  jobId: string,
  requirementId: string,
): Promise<FactBullets> {
  return requestJson<FactBullets>('/facts/bullets', {
    method: 'POST',
    body: { fact_ids: factIds, job_posting_id: jobId, requirement_id: requirementId },
  });
}

export function getInterviewPrep(jobId: string): Promise<InterviewPrep> {
  return requestJson<InterviewPrep>(`/jobs/${encodeURIComponent(jobId)}/interview`);
}

export function addInterviewQuestions(jobId: string): Promise<InterviewPrep> {
  return requestJson<InterviewPrep>(`/jobs/${encodeURIComponent(jobId)}/interview`, {
    method: 'POST',
  });
}

export function draftAnswer(questionId: string): Promise<DraftAnswer> {
  return requestJson<DraftAnswer>(`/interview-questions/${questionId}/draft`, { method: 'POST' });
}

export function rateQuestion(
  questionId: string,
  rating: PracticeRating,
): Promise<InterviewQuestion> {
  return requestJson<InterviewQuestion>(`/interview-questions/${questionId}/rating`, {
    method: 'POST',
    body: { rating },
  });
}

export async function deleteQuestion(questionId: string): Promise<void> {
  await requestJson<undefined>(`/interview-questions/${questionId}`, { method: 'DELETE' });
}
