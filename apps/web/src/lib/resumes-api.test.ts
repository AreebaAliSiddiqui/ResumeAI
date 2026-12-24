import { describe, expect, it } from 'vitest';

import {
  createBlankDocument,
  createStableId,
  isLowConfidence,
  LOW_CONFIDENCE_THRESHOLD,
} from './resumes-api';

describe('resumes-api helpers', () => {
  it('flags fields below the confidence threshold', () => {
    const scores = {
      'basics.name': 0.92,
      'basics.email': 0.45,
      'work.0.startDate': LOW_CONFIDENCE_THRESHOLD,
    };
    expect(isLowConfidence(scores, 'basics.name')).toBe(false);
    expect(isLowConfidence(scores, 'basics.email')).toBe(true);
    expect(isLowConfidence(scores, 'work.0.startDate')).toBe(false);
    expect(isLowConfidence(scores, 'missing.field')).toBe(false);
    expect(isLowConfidence(null, 'basics.name')).toBe(false);
  });

  it('creates a valid empty JSON Resume document for Start Blank', () => {
    const doc = createBlankDocument();
    expect(doc.basics.name).toBe('');
    expect(doc.work).toEqual([]);
    expect(doc.education).toEqual([]);
    expect(doc.skills).toEqual([]);
    expect(doc.meta.schemaVersion).toBe('1.0.0');
  });

  it('generates distinct stable identifiers', () => {
    const a = createStableId();
    const b = createStableId();
    expect(a.length).toBeGreaterThan(8);
    expect(a).not.toBe(b);
  });
});
