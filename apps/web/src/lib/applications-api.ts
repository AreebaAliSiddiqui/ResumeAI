import { requestJson } from './resumes-api';

export const APPLICATION_STATUSES = ['saved', 'applied', 'interview', 'offer', 'rejected'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const SALARY_PERIODS = ['year', 'month', 'day', 'hour'] as const;
export type SalaryPeriod = (typeof SALARY_PERIODS)[number];

/** The limits of the API (schemas/application.py). */
export const APPLICATION_LIMITS = {
  shortText: 255,
  email: 320,
  phone: 64,
  url: 2048,
  note: 10_000,
  salary: 1_000_000_000,
} as const;

export interface ApplicationSummary {
  id: string;
  status: ApplicationStatus;
  /** Null once the job is deleted. */
  job_posting_id: string | null;
  job_title: string;
  job_company: string | null;
  applied_at: string | null;
  responded_at: string | null;
  /** A day without a time, in the user's time zone. */
  follow_up_on: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: SalaryPeriod | null;
  /** Sent back with a change, so that it cannot overwrite a newer one. */
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface ContactInput {
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
  url: string | null;
}

export interface Contact extends ContactInput {
  id: string;
}

export interface Note {
  id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface ApplicationDetail extends ApplicationSummary {
  job_location: string | null;
  job_url: string | null;
  resume: {
    /** Both are null once the resume is deleted. */
    resume_id: string | null;
    version_id: string | null;
    title: string;
    version: number;
  } | null;
  letter: { text: string; source: 'snapshot' | 'current' } | null;
  contacts: Contact[];
  notes: Note[];
}

export type ApplicationChange = Partial<
  Pick<
    ApplicationSummary,
    | 'status'
    | 'applied_at'
    | 'responded_at'
    | 'follow_up_on'
    | 'salary_min'
    | 'salary_max'
    | 'salary_currency'
    | 'salary_period'
  > & { resume_version_id: string | null }
>;

export interface ApplicationStats {
  applied: number;
  responded: number;
  response_rate: number | null;
  weeks: { week_start: string; applied: number; responded: number }[];
}

export interface ResumeVersionSummary {
  id: string;
  version: number;
  title: string;
  created_at: string;
}

export function listApplications(): Promise<ApplicationSummary[]> {
  return requestJson<ApplicationSummary[]>('/applications');
}

export function getApplication(id: string): Promise<ApplicationDetail> {
  return requestJson<ApplicationDetail>(`/applications/${encodeURIComponent(id)}`);
}

export function createApplication(
  jobId: string,
  status: ApplicationStatus,
): Promise<ApplicationDetail> {
  return requestJson<ApplicationDetail>('/applications', {
    method: 'POST',
    body: { job_posting_id: jobId, status },
  });
}

export function updateApplication(
  id: string,
  revision: number,
  change: ApplicationChange,
): Promise<ApplicationDetail> {
  return requestJson<ApplicationDetail>(`/applications/${id}`, {
    method: 'PATCH',
    body: { ...change, revision },
  });
}

export async function deleteApplication(id: string): Promise<void> {
  await requestJson<undefined>(`/applications/${id}`, { method: 'DELETE' });
}

export function getApplicationStats(timeZone: string): Promise<ApplicationStats> {
  return requestJson<ApplicationStats>(
    `/applications/stats?time_zone=${encodeURIComponent(timeZone)}`,
  );
}

/** Adds a contact, or replaces the one with the given ID. */
export function saveContact(
  applicationId: string,
  contact: ContactInput,
  contactId?: string,
): Promise<Contact> {
  return contactId
    ? requestJson<Contact>(`/applications/contacts/${contactId}`, { method: 'PUT', body: contact })
    : requestJson<Contact>(`/applications/${applicationId}/contacts`, {
        method: 'POST',
        body: contact,
      });
}

export async function deleteContact(id: string): Promise<void> {
  await requestJson<undefined>(`/applications/contacts/${id}`, { method: 'DELETE' });
}

/** Adds a note, or replaces the one with the given ID. */
export function saveNote(applicationId: string, body: string, noteId?: string): Promise<Note> {
  return noteId
    ? requestJson<Note>(`/applications/notes/${noteId}`, { method: 'PUT', body: { body } })
    : requestJson<Note>(`/applications/${applicationId}/notes`, { method: 'POST', body: { body } });
}

export async function deleteNote(id: string): Promise<void> {
  await requestJson<undefined>(`/applications/notes/${id}`, { method: 'DELETE' });
}

export function listResumeVersions(resumeId: string): Promise<ResumeVersionSummary[]> {
  return requestJson<ResumeVersionSummary[]>(`/resumes/${resumeId}/versions`);
}
