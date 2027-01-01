import { translate } from '@/i18n/translate';

export interface TailorOutput {
  format: string;
  filename: string;
  download_url: string;
}

export interface TailorJob {
  id: string;
  status: string;
  stage: string;
  progress: number;
  error_message: string | null;
  tailored_preview: string | null;
  outputs: TailorOutput[];
  /** Job requirements that the resume does not show. */
  gaps: string[];
  /** How many details of each kind were hidden from the AI. Null if no AI was used. */
  redactions: Record<string, number> | null;
  /** Set while the job waits because every AI provider is busy. */
  run_after: string | null;
}

export class TailorApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');
const networkError = (): string => translate('LibTailorApi.couldNotReachTheServerCheck');
const signedOut = (): string => translate('LibTailorApi.pleaseSignInToUseQuick');

/** Resolves to the session's API token, or throws if the user is signed out. */
async function getToken(signal?: AbortSignal): Promise<string> {
  const response = await fetch('/api/auth/token', signal ? { signal } : {});
  if (response.status === 401) {
    throw new TailorApiError(signedOut(), 401);
  }
  const body = (await response.json().catch(() => null)) as { token?: string } | null;
  if (!response.ok || !body?.token) {
    throw new TailorApiError(networkError(), response.status);
  }
  return body.token;
}

export async function callTailorApi(
  path: string,
  init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<Response> {
  let response: Response;
  try {
    const token = await getToken(init.signal);
    response = await fetch(`${API_BASE}/v1${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      ...(init.signal ? { signal: init.signal } : {}),
    });
  } catch (error) {
    if (error instanceof TailorApiError || init.signal?.aborted) {
      throw error;
    }
    throw new TailorApiError(networkError(), 0);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    // Validation errors carry a list instead of a message.
    const detail = typeof body?.detail === 'string' ? body.detail : null;
    throw new TailorApiError(
      response.status === 401
        ? signedOut()
        : (detail ?? translate('LibTailorApi.somethingWentWrongPleaseTryAgain')),
      response.status,
    );
  }
  return response;
}

export function uploadToStorage(
  url: string,
  file: File,
  contentType: string,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', url);
    request.setRequestHeader('Content-Type', contentType);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve();
      } else {
        reject(new Error(translate('LibTailorApi.theUploadWasNotAcceptedPlease')));
      }
    };
    request.onerror = () => {
      reject(new Error(translate('LibTailorApi.theUploadWasInterruptedCheckYour')));
    };
    request.send(file);
  });
}

/** Splits a Server-Sent Events buffer into complete progress updates and the unread rest. */
export function parseProgressEvents(buffer: string): { jobs: TailorJob[]; rest: string } {
  const frames = buffer.split('\n\n');
  const rest = frames.pop() ?? '';
  const jobs = frames.flatMap((frame) => {
    const lines = frame.split('\n');
    const data = lines.find((line) => line.startsWith('data: '));
    return lines.includes('event: progress') && data
      ? [JSON.parse(data.slice(6)) as TailorJob]
      : [];
  });
  return { jobs, rest };
}

export function isFinished(job: TailorJob): boolean {
  return job.status === 'done' || job.status === 'failed';
}

/** Reads one progress stream until it ends. Resolves to whether the job finished by then. */
export async function streamJob(
  jobId: string,
  signal: AbortSignal,
  onUpdate: (job: TailorJob) => void,
): Promise<boolean> {
  const response = await callTailorApi(`/tailor/jobs/${jobId}/events`, { signal });
  const reader = response.body?.getReader();
  if (!reader) {
    return false;
  }
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    const { jobs, rest } = parseProgressEvents(
      buffer + decoder.decode(chunk.value, { stream: true }),
    );
    buffer = rest;
    if (!signal.aborted) {
      jobs.forEach(onUpdate);
    }
    finished ||= jobs.some(isFinished);
  }
  return finished;
}
