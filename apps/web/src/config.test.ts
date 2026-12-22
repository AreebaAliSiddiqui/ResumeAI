import { describe, expect, it } from 'vitest';

import { APP_NAME } from './config';

describe('@resumeai/web', () => {
  it('exports application name', () => {
    expect(APP_NAME).toBe('ResumeAI');
  });
});
