import { describe, expect, it } from 'vitest';

import { parseProgressEvents } from './tailor-api';

describe('parseProgressEvents', () => {
  it('returns complete updates and keeps a partial frame for the next chunk', () => {
    const { jobs, rest } = parseProgressEvents(
      'event: progress\ndata: {"id":"1","status":"queued"}\n\nevent: progress\ndata: {"id"',
    );
    expect(jobs).toEqual([{ id: '1', status: 'queued' }]);
    expect(rest).toBe('event: progress\ndata: {"id"');
  });

  it('ignores keep-alives and timeouts, which are not job updates', () => {
    const { jobs } = parseProgressEvents(': keep-alive\n\nevent: timeout\ndata: {"id":"1"}\n\n');
    expect(jobs).toEqual([]);
  });
});
