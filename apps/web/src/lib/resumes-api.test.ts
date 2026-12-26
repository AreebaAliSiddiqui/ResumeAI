import { describe, expect, it } from 'vitest';

import {
  createBlankDocument,
  createStableId,
  estimatePageCount,
  isLowConfidence,
  LOW_CONFIDENCE_THRESHOLD,
  moveConfidenceEntry,
  removeConfidenceEntry,
  sameResumeContent,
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

  it('moves confidence scores with a reordered entry', () => {
    const scores = {
      'basics.name': 0.9,
      'work.0.name': 0.1,
      'work.1.name': 0.2,
      'work.2.name': 0.3,
    };
    expect(moveConfidenceEntry(scores, 'work', 0, 2)).toEqual({
      'basics.name': 0.9,
      'work.0.name': 0.2,
      'work.1.name': 0.3,
      'work.2.name': 0.1,
    });
    expect(moveConfidenceEntry(scores, 'work', 2, 0)).toEqual({
      'basics.name': 0.9,
      'work.0.name': 0.3,
      'work.1.name': 0.1,
      'work.2.name': 0.2,
    });
  });

  it('compares resumes without the empty fields that the server fills in', () => {
    const content = createBlankDocument();
    const filled = { ...content, basics: { ...content.basics, label: null } };
    expect(sameResumeContent({ title: 'CV ', content }, { title: 'CV', content: filled })).toBe(
      true,
    );
    const renamed = { ...content, basics: { ...content.basics, name: 'Ada' } };
    expect(sameResumeContent({ title: 'CV', content }, { title: 'CV', content: renamed })).toBe(
      false,
    );
  });

  it('moves later confidence scores up when an entry is removed', () => {
    const scores = {
      'basics.name': 0.9,
      'work.0.name': 0.1,
      'work.1.name': 0.2,
      'work.1.highlights.0': 0.3,
      'work.1.highlights.1': 0.4,
    };
    expect(removeConfidenceEntry(scores, 'work', 0)).toEqual({
      'basics.name': 0.9,
      'work.0.name': 0.2,
      'work.0.highlights.0': 0.3,
      'work.0.highlights.1': 0.4,
    });
    expect(removeConfidenceEntry(scores, 'work.1.highlights', 0)).toEqual({
      'basics.name': 0.9,
      'work.0.name': 0.1,
      'work.1.name': 0.2,
      'work.1.highlights.0': 0.4,
    });
    expect(removeConfidenceEntry(null, 'work', 0)).toBeNull();
  });

  it('estimates printed pages from the content height', () => {
    // 297 mm minus two 16 mm margins leaves 265 mm, or about 1001.6 px.
    const page = { page_height_mm: 297, margin_mm: 16 };
    expect(estimatePageCount(0, page)).toBe(1);
    expect(estimatePageCount(1002, page)).toBe(1);
    expect(estimatePageCount(1010, page)).toBe(2);
    expect(estimatePageCount(2100, page)).toBe(3);
  });
});
