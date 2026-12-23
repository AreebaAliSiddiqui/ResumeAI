const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const SENSITIVE_KEYS = new Set([
  'email',
  'password',
  'secret',
  'token',
  'authorization',
  'cookie',
  'resume_text',
  'raw_text',
]);

export function scrubPii(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.replace(EMAIL_RE, '[REDACTED]');
  }
  if (Array.isArray(value)) {
    return value.map(scrubPii);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEYS.has(k.toLowerCase()) ? '[REDACTED]' : scrubPii(v);
    }
    return out;
  }
  return value;
}

export interface WebLogEntry {
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  service: 'resumeai-web';
  message: string;
  request_id: string;
}

export function createStructuredLog(
  level: WebLogEntry['level'],
  message: string,
  requestId: string,
): WebLogEntry {
  return {
    timestamp: new Date().toISOString(),
    level,
    service: 'resumeai-web',
    message,
    request_id: requestId,
  };
}

export function getUmamiConfig(env: Record<string, string | undefined>): {
  enabled: boolean;
  websiteId?: string;
  scriptUrl?: string;
} {
  const websiteId = env['NEXT_PUBLIC_UMAMI_WEBSITE_ID']?.trim();
  const scriptUrl = env['NEXT_PUBLIC_UMAMI_SCRIPT_URL']?.trim();
  if (!websiteId || !scriptUrl) {
    return { enabled: false };
  }
  return { enabled: true, websiteId, scriptUrl };
}
