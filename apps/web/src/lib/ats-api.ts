import { requestJson } from './resumes-api';

export interface AtsFlag {
  kind: 'no_text' | 'multi_column' | 'table' | 'header_footer' | 'image' | 'icon' | 'missing_field';
  title: string;
  message: string;
  penalty: number;
  pages: number[];
  examples: string[];
}

export interface AtsField {
  key: string;
  label: string;
  /** "unclear" means that the text is in the PDF, but was not recognised as this field. */
  status: 'found' | 'unclear' | 'missing';
  expected: string;
  extracted: string | null;
}

export interface AtsReport {
  score: number;
  page_count: number;
  /** In the order a parser reads them. */
  lines: { page: number; text: string }[];
  truncated: boolean;
  flags: AtsFlag[];
  fields: AtsField[];
}

/** Re-parses a finished PDF export. */
export async function getAtsReport(
  resumeId: string,
  exportId: string,
  signal: AbortSignal,
): Promise<AtsReport> {
  return requestJson<AtsReport>(`/resumes/${resumeId}/exports/${exportId}/ats`, { signal });
}
