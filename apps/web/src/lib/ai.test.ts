import { describe, expect, it } from 'vitest';

import { countRedactions, describeRedactions } from './ai';

describe('redaction summaries', () => {
  it('names each kind and uses the singular for one', () => {
    const redactions = { person: 2, email: 1, passport: 1 };
    expect(describeRedactions(redactions)).toEqual([
      '2 names',
      '1 email address',
      '1 other detail',
    ]);
    expect(countRedactions(redactions)).toBe(4);
  });

  it('handles a text without personal details', () => {
    expect(describeRedactions({})).toEqual([]);
    expect(countRedactions({})).toBe(0);
  });
});
