export interface BulletItem {
  id: string;
  text: string;
  confidence?: number | null;
}

export interface LocationInfo {
  address?: string | null;
  postalCode?: string | null;
  city?: string | null;
  countryCode?: string | null;
  region?: string | null;
}

export interface SocialProfile {
  network: string;
  username?: string | null;
  url?: string | null;
}

export interface BasicsSection {
  name: string;
  label?: string | null;
  email?: string | null;
  phone?: string | null;
  url?: string | null;
  summary?: string | null;
  location: LocationInfo;
  profiles: SocialProfile[];
}

export interface WorkItem {
  id: string;
  name: string;
  position: string;
  url?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  summary?: string | null;
  highlights: BulletItem[];
}

export interface EducationItem {
  id: string;
  institution: string;
  url?: string | null;
  area?: string | null;
  studyType?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  score?: string | null;
  courses: string[];
}

export interface SkillItem {
  id: string;
  name: string;
  level?: string | null;
  keywords: string[];
}

export interface ProjectItem {
  id: string;
  name: string;
  description?: string | null;
  highlights: BulletItem[];
  keywords: string[];
  startDate?: string | null;
  endDate?: string | null;
  url?: string | null;
}

export interface CertificateItem {
  id: string;
  name: string;
  date?: string | null;
  issuer?: string | null;
  url?: string | null;
}

export interface LanguageItem {
  id: string;
  language: string;
  fluency?: string | null;
}

export interface VolunteerItem {
  id: string;
  organization: string;
  position: string;
  url?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  summary?: string | null;
  highlights: BulletItem[];
}

export interface ResumeMeta {
  schemaVersion: string;
  locale: string;
  sectionOrder: string[];
}

export interface ResumeDocument {
  basics: BasicsSection;
  work: WorkItem[];
  education: EducationItem[];
  skills: SkillItem[];
  projects: ProjectItem[];
  certificates: CertificateItem[];
  languages: LanguageItem[];
  volunteer: VolunteerItem[];
  meta: ResumeMeta;
}

export interface ResumeSummary {
  id: string;
  title: string;
  template_id: string | null;
  version: number;
  source_type: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface ResumeRecord extends ResumeSummary {
  content: ResumeDocument;
  source_text: string | null;
  confidence: Record<string, number> | null;
}

export interface ResumeImportResult {
  suggested_title: string;
  source_type: string;
  source_text: string;
  content: ResumeDocument;
  confidence: Record<string, number>;
  low_confidence_fields: string[];
  warnings: string[];
  used_llm: boolean;
  resume: ResumeRecord | null;
}

export interface ResumeConflictPayload {
  detail: string;
  current_version: number;
  expected_version: number;
  current_resume: ResumeRecord;
}

export class ResumeApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export class ResumeConflictError extends ResumeApiError {
  constructor(readonly conflict: ResumeConflictPayload) {
    super(conflict.detail, 409);
  }
}

export const LOW_CONFIDENCE_THRESHOLD = 0.75;

export function isLowConfidence(
  confidence: Record<string, number> | null | undefined,
  fieldPath: string,
): boolean {
  if (!confidence) return false;
  const score = confidence[fieldPath];
  return typeof score === 'number' && score < LOW_CONFIDENCE_THRESHOLD;
}

/** Drops one list entry's scores and moves the later entries' scores up, matching a deletion. */
export function removeConfidenceEntry(
  confidence: Record<string, number> | null,
  listPath: string,
  index: number,
): Record<string, number> | null {
  if (!confidence) return null;
  const prefix = `${listPath}.`;
  const next: Record<string, number> = {};
  for (const [path, score] of Object.entries(confidence)) {
    const [position = '', ...rest] = path.startsWith(prefix)
      ? path.slice(prefix.length).split('.')
      : [];
    if (!/^\d+$/.test(position)) {
      next[path] = score;
    } else if (Number(position) !== index) {
      const moved = Number(position) > index ? Number(position) - 1 : Number(position);
      next[[listPath, String(moved), ...rest].join('.')] = score;
    }
  }
  return next;
}

export function parseKeywords(text: string): string[] {
  return text
    .split(',')
    .map((keyword) => keyword.trim())
    .filter(Boolean);
}

const warningsKey = (resumeId: string): string => `import-warnings:${resumeId}`;

/** Keeps import warnings for the review page, which opens right after an import. */
export function storeImportWarnings(resumeId: string, warnings: string[]): void {
  if (warnings.length === 0) return;
  try {
    sessionStorage.setItem(warningsKey(resumeId), JSON.stringify(warnings));
  } catch {
    // Storage can be blocked; the import itself still worked.
  }
}

export function readImportWarnings(resumeId: string): string[] {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(warningsKey(resumeId)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((w): w is string => typeof w === 'string') : [];
  } catch {
    return [];
  }
}

export function clearImportWarnings(resumeId: string): void {
  try {
    sessionStorage.removeItem(warningsKey(resumeId));
  } catch {
    // Nothing was stored.
  }
}

export function createStableId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `id-${Math.random().toString(36).slice(2)}-${String(Date.now())}`;
}

export function createBlankDocument(): ResumeDocument {
  return {
    basics: {
      name: '',
      label: '',
      email: '',
      phone: '',
      url: '',
      summary: '',
      location: {},
      profiles: [],
    },
    work: [],
    education: [],
    skills: [],
    projects: [],
    certificates: [],
    languages: [],
    volunteer: [],
    meta: {
      schemaVersion: '1.0.0',
      locale: 'en',
      sectionOrder: [
        'basics',
        'work',
        'education',
        'skills',
        'projects',
        'certificates',
        'languages',
        'volunteer',
      ],
    },
  };
}

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');

async function getToken(): Promise<string> {
  const response = await fetch('/api/auth/token');
  if (response.status === 401) {
    throw new ResumeApiError('Please sign in to manage your resumes.', 401);
  }
  const body = (await response.json().catch(() => null)) as { token?: string } | null;
  if (!response.ok || !body?.token) {
    throw new ResumeApiError('Could not verify your session. Please try again.', response.status);
  }
  return body.token;
}

async function requestJson<T>(
  path: string,
  init: { method?: string; body?: unknown; isFormData?: boolean } = {},
): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  let body: BodyInit | undefined;
  if (init.body !== undefined) {
    if (init.isFormData) {
      body = init.body as FormData;
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(init.body);
    }
  }
  const response = await fetch(`${API_BASE}/v1${path}`, {
    method: init.method ?? 'GET',
    headers,
    ...(body !== undefined ? { body } : {}),
  });
  if (response.status === 409) {
    const conflict = (await response.json()) as ResumeConflictPayload;
    throw new ResumeConflictError(conflict);
  }
  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    const detail = typeof errBody?.detail === 'string' ? errBody.detail : null;
    throw new ResumeApiError(detail ?? 'Request failed. Please try again.', response.status);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export async function listResumes(): Promise<ResumeSummary[]> {
  return requestJson<ResumeSummary[]>('/resumes');
}

export async function getResume(resumeId: string): Promise<ResumeRecord> {
  return requestJson<ResumeRecord>(`/resumes/${resumeId}`);
}

export async function createBlankResume(title = 'Untitled Resume'): Promise<ResumeRecord> {
  return requestJson<ResumeRecord>('/resumes', {
    method: 'POST',
    body: {
      title,
      start_blank: true,
      content: createBlankDocument(),
    },
  });
}

export async function saveResumeVersion(
  resumeId: string,
  payload: {
    version: number;
    title: string;
    content: ResumeDocument;
    confidence?: Record<string, number> | null;
    change_summary?: string;
  },
): Promise<ResumeRecord> {
  return requestJson<ResumeRecord>(`/resumes/${resumeId}`, {
    method: 'PUT',
    body: payload,
  });
}

export async function importResumeFile(file: File, title?: string): Promise<ResumeImportResult> {
  const form = new FormData();
  form.append('file', file);
  form.append('create_draft', 'true');
  form.append('use_llm', 'true');
  if (title?.trim()) {
    form.append('title', title.trim());
  }
  return requestJson<ResumeImportResult>('/resumes/import', {
    method: 'POST',
    body: form,
    isFormData: true,
  });
}

export async function importResumeText(text: string, title?: string): Promise<ResumeImportResult> {
  return requestJson<ResumeImportResult>('/resumes/import/text', {
    method: 'POST',
    body: {
      text,
      ...(title?.trim() ? { title: title.trim() } : {}),
      create_draft: true,
      use_llm: true,
    },
  });
}

export async function deleteResume(resumeId: string): Promise<void> {
  await requestJson<undefined>(`/resumes/${resumeId}`, { method: 'DELETE' });
}
