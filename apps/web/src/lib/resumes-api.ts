import { translate } from '@/i18n/translate';
import type { PrivacyReport } from './ai';
import { offlineGeneration, saveOfflineResumes } from './offline-resumes';

export interface BulletItem {
  id: string;
  text: string;
  confidence?: number | null;
  /** The facts in the fact bank that this bullet was written from. */
  factIds?: string[];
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

export interface ResumeStyle {
  /** Null uses the template's own colour. */
  accentColor: string | null;
  /** Null uses the template's own fonts. */
  fontPair: 'inter' | 'source-sans' | 'source-serif' | 'lora-source-sans' | null;
  density: 'compact' | 'comfortable' | 'spacious';
  pageSize: 'A4' | 'Letter';
}

export const DEFAULT_STYLE: ResumeStyle = {
  accentColor: null,
  fontPair: null,
  density: 'comfortable',
  pageSize: 'A4',
};

export interface ResumeMeta {
  schemaVersion: string;
  locale: string;
  style?: ResumeStyle;
  hiddenSections?: string[];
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
  preview_html?: string | null;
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
  privacy: PrivacyReport | null;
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

/** Moves one list entry's scores with it when the list is reordered. */
export function moveConfidenceEntry(
  confidence: Record<string, number> | null,
  listPath: string,
  from: number,
  to: number,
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
      continue;
    }
    let index = Number(position);
    if (index === from) index = to;
    else if (from < index && index <= to) index -= 1;
    else if (to <= index && index < from) index += 1;
    next[[listPath, String(index), ...rest].join('.')] = score;
  }
  return next;
}

/** Drops empty values, which the server fills with defaults, and ignores key order. */
function withoutEmpty(value: unknown): unknown {
  if (Array.isArray(value)) return value.length > 0 ? value.map(withoutEmpty) : undefined;
  if (value === null || value === '') return undefined;
  if (typeof value !== 'object') return value;
  const entries = Object.entries(value)
    .map(([key, item]) => [key, withoutEmpty(item)] as const)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

export function sameResumeContent(
  a: { title: string; content: ResumeDocument },
  b: { title: string; content: ResumeDocument },
): boolean {
  return (
    a.title.trim() === b.title.trim() &&
    JSON.stringify(withoutEmpty(a.content)) === JSON.stringify(withoutEmpty(b.content))
  );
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

const privacyKey = (resumeId: string): string => `import-privacy:${resumeId}`;

/** Keeps the redacted text that an import sent to the AI, for the review page. */
export function storeImportPrivacy(resumeId: string, report: PrivacyReport | null): void {
  if (!report) return;
  try {
    sessionStorage.setItem(privacyKey(resumeId), JSON.stringify(report));
  } catch {
    // Storage can be blocked; the import itself still worked.
  }
}

export function readImportPrivacy(resumeId: string): PrivacyReport | null {
  try {
    return JSON.parse(sessionStorage.getItem(privacyKey(resumeId)) ?? 'null') as PrivacyReport;
  } catch {
    return null;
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

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(
  /\/$/,
  '',
);

async function getToken(): Promise<string> {
  const response = await fetch('/api/auth/token');
  if (response.status === 401) {
    throw new ResumeApiError(translate('LibResumesApi.pleaseSignInToManageYour'), 401);
  }
  const body = (await response.json().catch(() => null)) as { token?: string } | null;
  if (!response.ok || !body?.token) {
    throw new ResumeApiError(
      translate('LibResumesApi.couldNotVerifyYourSessionPlease'),
      response.status,
    );
  }
  return body.token;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  isFormData?: boolean;
  signal?: AbortSignal;
}

async function request(path: string, init: RequestOptions = {}): Promise<Response> {
  const token = await getToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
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
    ...(init.signal ? { signal: init.signal } : {}),
  });
  if (response.status === 409) {
    const conflict = (await response.json()) as ResumeConflictPayload;
    throw new ResumeConflictError(conflict);
  }
  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    const detail = typeof errBody?.detail === 'string' ? errBody.detail : null;
    throw new ResumeApiError(
      detail ?? translate('LibResumesApi.requestFailedPleaseTryAgain'),
      response.status,
    );
  }
  return response;
}

export async function requestJson<T>(path: string, init: RequestOptions = {}): Promise<T> {
  const response = await request(path, init);
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

/** The page size of the previews in a list of resumes. */
export const THUMBNAIL_GEOMETRY = { page_width_mm: 210, page_height_mm: 297, margin_mm: 16 };

/** Also keeps a copy on this device, to be read without a connection. */
export async function listResumes(): Promise<ResumeSummary[]> {
  const loadedIn = offlineGeneration();
  const items = await requestJson<ResumeSummary[]>('/resumes');
  void saveOfflineResumes(items, loadedIn);
  return items;
}

export async function getResume(resumeId: string): Promise<ResumeRecord> {
  return requestJson<ResumeRecord>(`/resumes/${resumeId}`);
}

export async function createBlankResume(
  title = translate('LibResumesApi.untitledResume'),
): Promise<ResumeRecord> {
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
    template_id?: string | null;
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

export async function restoreResume(resumeId: string): Promise<ResumeRecord> {
  return requestJson<ResumeRecord>(`/resumes/${resumeId}/restore`, { method: 'POST' });
}

export async function renameResume(resumeId: string, title: string): Promise<ResumeRecord> {
  return requestJson<ResumeRecord>(`/resumes/${resumeId}`, {
    method: 'PATCH',
    body: { title },
  });
}

export async function duplicateResume(resumeId: string): Promise<ResumeRecord> {
  return requestJson<ResumeRecord>(`/resumes/${resumeId}/duplicate`, { method: 'POST' });
}

export interface OfflineDraft {
  version: number;
  title: string;
  content: ResumeDocument;
  confidence: Record<string, number> | null;
  updatedAt: number;
}

const offlineDraftKey = (resumeId: string): string => `resume-offline:${resumeId}`;

export function storeOfflineDraft(resumeId: string, draft: OfflineDraft): void {
  try {
    localStorage.setItem(offlineDraftKey(resumeId), JSON.stringify(draft));
  } catch {
    // Storage may be unavailable in private mode.
  }
}

export function readOfflineDraft(resumeId: string): OfflineDraft | null {
  try {
    const raw = localStorage.getItem(offlineDraftKey(resumeId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineDraft>;
    if (typeof parsed.version !== 'number' || typeof parsed.title !== 'string' || !parsed.content) {
      return null;
    }
    return {
      version: parsed.version,
      title: parsed.title,
      content: parsed.content,
      confidence: parsed.confidence ?? null,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearOfflineDraft(resumeId: string): void {
  try {
    localStorage.removeItem(offlineDraftKey(resumeId));
  } catch {
    // Ignore storage errors.
  }
}

export interface ResumeTemplate {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  is_default: boolean;
  layout_config: Record<string, unknown>;
}

export interface ResumePreview {
  /** A complete HTML page for each template slug. */
  pages: Record<string, string>;
  page_width_mm: number;
  page_height_mm: number;
  margin_mm: number;
}

export interface ResumeExport {
  id: string;
  format: string;
  status: string;
  error_message: string | null;
  page_count: number | null;
  filename: string;
  download_url: string | null;
}

export async function listTemplates(): Promise<ResumeTemplate[]> {
  return requestJson<ResumeTemplate[]>('/templates');
}

export async function previewResume(
  content: ResumeDocument,
  templateSlugs: string[],
  signal: AbortSignal,
): Promise<ResumePreview> {
  const preview = await requestJson<ResumePreview>('/render/preview', {
    method: 'POST',
    body: { content, template_slugs: templateSlugs },
    signal,
  });
  return linkFonts(preview);
}

/** The page links its fonts by path, and the API can be on another origin. */
export function linkFonts(preview: ResumePreview): ResumePreview {
  const pages = Object.entries(preview.pages).map(([slug, html]) => [
    slug,
    html.replaceAll('url("/v1/', `url("${API_BASE}/v1/`),
  ]);
  return { ...preview, pages: Object.fromEntries(pages) as Record<string, string> };
}

const EXPORT_POLL_MS = 1000;
const EXPORT_TIMEOUT_MS = 120_000;

/** Exports the saved resume and waits until the file is ready. */
export function exportResume(
  resumeId: string,
  format: 'pdf' | 'docx',
  signal: AbortSignal,
): Promise<ResumeExport> {
  return exportFile(`/resumes/${resumeId}/exports`, format, signal);
}

/** Starts an export at `path` and waits until the file is ready. */
export async function exportFile(
  path: string,
  format: 'pdf' | 'docx',
  signal: AbortSignal,
): Promise<ResumeExport> {
  let job = await requestJson<ResumeExport>(path, { method: 'POST', body: { format }, signal });
  const deadline = Date.now() + EXPORT_TIMEOUT_MS;
  while (job.status !== 'done') {
    if (job.status === 'failed') {
      throw new ResumeApiError(
        job.error_message ?? translate('LibResumesApi.theExportFailedPleaseTryAgain'),
        500,
      );
    }
    if (Date.now() > deadline) {
      throw new ResumeApiError(translate('LibResumesApi.theExportIsTakingTooLong'), 504);
    }
    await new Promise((resolve) => setTimeout(resolve, EXPORT_POLL_MS));
    signal.throwIfAborted();
    job = await requestJson<ResumeExport>(`${path}/${job.id}`, { signal });
  }
  return job;
}

export async function downloadResumeText(
  resumeId: string,
  format: 'text' | 'json',
  signal: AbortSignal,
): Promise<Blob> {
  const response = await request(`/resumes/${resumeId}/download/${format}`, { signal });
  return response.blob();
}

/** Estimates the number of printed pages from the height of the content without margins. */
export function estimatePageCount(
  contentHeightPx: number,
  preview: Pick<ResumePreview, 'page_height_mm' | 'margin_mm'>,
): number {
  const printableMm = preview.page_height_mm - 2 * preview.margin_mm;
  const contentMm = (contentHeightPx * 25.4) / 96;
  // Half a millimetre absorbs rounding, so a page that is exactly full counts as one.
  return Math.max(1, Math.ceil((contentMm - 0.5) / printableMm));
}
