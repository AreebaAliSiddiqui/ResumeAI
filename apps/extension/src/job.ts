/** What read-page.ts returns from the open page. */
export interface PageText {
  url: string;
  heading: string;
  text: string;
}

/** The body of the job import API. */
export interface JobRequest {
  title: string | null;
  description: string;
  url: string | null;
}

export interface PreparedJob {
  request: JobRequest;
  shortened: boolean;
}

// The limits of the API (apps/api/src/resumeai_api/schemas/job_posting.py).
export const MAX_DESCRIPTION = 80_000;
const MAX_TITLE = 255;
const MAX_URL = 2048;

// The same test for "is there any text" as in services/job_import.py. Thai, Lao, Burmese, Khmer,
// Japanese and Chinese have no spaces between words, so there the characters count.
const MIN_CHARS = 30;
const MIN_WORDS = 5;
const WORD = /[\p{L}\p{N}]{2,}/gu;
const UNSPACED = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff]/gu;

function clean(text: string): string {
  return (
    text
      .replace(/\r\n?/g, '\n')
      // The database rejects NUL, and the other control characters are never visible.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ ?\n ?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

/** Cuts at a length without leaving half of an emoji, which is not valid text. */
function cut(text: string, max: number): string {
  return text.slice(0, max).replace(/[\ud800-\udbff]$/, '');
}

function hasJobText(text: string): boolean {
  if (text.length < MIN_CHARS) return false;
  return (
    (text.match(WORD)?.length ?? 0) >= MIN_WORDS || (text.match(UNSPACED)?.length ?? 0) >= MIN_CHARS
  );
}

function sourceUrl(raw: string): string | null {
  const url = URL.canParse(raw) ? new URL(raw) : null;
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password) return null;
  url.hash = '';
  return url.href.length <= MAX_URL ? url.href : null;
}

/** Makes the import request for a page, or returns null when the page has no job text. */
export function prepareJob(page: PageText): PreparedJob | null {
  const text = clean(page.text);
  if (!hasJobText(text)) return null;
  const description = cut(text, MAX_DESCRIPTION);
  return {
    request: {
      title: cut(clean(page.heading).replace(/\n/g, ' '), MAX_TITLE) || null,
      description,
      url: sourceUrl(page.url),
    },
    shortened: description.length < text.length,
  };
}
