import { describe, expect, it } from 'vitest';

import { MAX_DESCRIPTION, prepareJob } from '../src/job';

const TEXT = 'We are hiring a backend engineer with Python experience.';
const page = (over: Partial<Parameters<typeof prepareJob>[0]> = {}) => ({
  url: 'https://jobs.example.com/1?ref=a#apply',
  heading: 'Backend Engineer',
  text: TEXT,
  ...over,
});

describe('prepareJob', () => {
  it('makes an import request without the fragment of the address', () => {
    expect(prepareJob(page())).toEqual({
      request: {
        title: 'Backend Engineer',
        description: TEXT,
        url: 'https://jobs.example.com/1?ref=a',
      },
      shortened: false,
    });
  });

  it.each(['', '  \n\n ', 'Loading…', 'Page not found', '🚀'.repeat(50), '- '.repeat(100)])(
    'finds no job text in %j',
    (text) => {
      expect(prepareJob(page({ text }))).toBeNull();
    },
  );

  it.each([
    ['Arabic', 'نبحث عن مهندس برمجيات لديه خبرة في تطوير الخدمات'],
    ['Russian', 'Ищем разработчика с опытом работы на Python и SQL'],
    [
      'Japanese',
      '当社ではバックエンドエンジニアを募集しています。経験者を歓迎します。東京勤務です。',
    ],
    ['Thai', 'เรากำลังมองหาวิศวกรซอฟต์แวร์ที่มีประสบการณ์ในการพัฒนา'],
    ['Korean', '파이썬 경험이 있는 백엔드 개발자를 서울에서 모집합니다 지원 바랍니다'],
  ])('keeps %s text as it is', (_, text) => {
    expect(prepareJob(page({ text }))?.request.description).toBe(text);
  });

  it('shortens a very long page and says so', () => {
    const job = prepareJob(page({ text: `${TEXT} `.repeat(5000) }));
    expect(job?.shortened).toBe(true);
    expect(job?.request.description).toHaveLength(MAX_DESCRIPTION);
  });

  it('never cuts an emoji in half', () => {
    const text = `${TEXT}${'x'.repeat(MAX_DESCRIPTION - TEXT.length - 1)}🚀`;
    expect(prepareJob(page({ text }))?.request.description).toHaveLength(MAX_DESCRIPTION - 1);
  });

  it('removes characters that the database rejects and extra blank space', () => {
    const text = `A\u0000 \t\u00a0 role\r\n\r\n\r\n\r\n${TEXT}`;
    expect(prepareJob(page({ text }))?.request.description).toBe(`A role\n\n${TEXT}`);
  });

  it.each([
    'file:///C:/job.html',
    'https://user:secret@jobs.example.com/',
    `https://jobs.example.com/${'a'.repeat(2048)}`,
    'not a url',
  ])('leaves out the address %s', (url) => {
    expect(prepareJob(page({ url }))?.request.url).toBeNull();
  });

  it('sends no title when the page has no heading', () => {
    expect(prepareJob(page({ heading: ' ' }))?.request.title).toBeNull();
    expect(prepareJob(page({ heading: 'a'.repeat(300) }))?.request.title).toHaveLength(255);
  });
});
