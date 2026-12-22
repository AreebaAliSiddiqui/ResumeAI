import { describe, expect, it } from 'vitest';

import { PACKAGE_NAME } from './index';

describe('@resumeai/ui', () => {
  it('exports package metadata', () => {
    expect(PACKAGE_NAME).toBe('@resumeai/ui');
  });
});
