import type { ResumeDocument } from '@/lib/resumes-api';

const BULLET_PATH = /^(work|projects|volunteer)\.(\d+)\.highlights\.(\d+)$/;

/** Letters and digits only: the API sends evidence without the formatting of the editor. */
function plain(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&#?\w+;/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * Where a line of evidence is now. Bullets may have been moved, edited or deleted since the
 * analysis; `found` is false when the text is no longer in the resume.
 */
export function locateEvidence(
  doc: ResumeDocument,
  fieldPath: string,
  snippet: string,
): { path: string; found: boolean } {
  // The editor shows no field for the summary of a role, so go to the role itself.
  const summary = /^(work\.\d+)\.summary$/.exec(fieldPath);
  if (summary?.[1]) return { path: `${summary[1]}.position`, found: true };

  const bullet = BULLET_PATH.exec(fieldPath);
  if (!bullet) return { path: fieldPath, found: true };
  const section = bullet[1] as 'work' | 'projects' | 'volunteer';
  const itemIndex = Number(bullet[2]);
  const bulletIndex = Number(bullet[3]);
  const items = doc[section];
  const wanted = plain(snippet);
  if (plain(items[itemIndex]?.highlights[bulletIndex]?.text ?? '') === wanted) {
    return { path: fieldPath, found: true };
  }
  for (const [i, item] of items.entries()) {
    const j = item.highlights.findIndex((entry) => plain(entry.text) === wanted);
    if (j !== -1) return { path: `${section}.${String(i)}.highlights.${String(j)}`, found: true };
  }
  const field = section === 'projects' ? 'description' : 'position';
  return { path: `${section}.${String(itemIndex)}.${field}`, found: false };
}
