/**
 * Stands in for the public share endpoints of the API. The share pages load their data on the
 * server, where Playwright cannot intercept it. The page itself is the real rendering of the API,
 * which apps/api/tests/test_share_links.py keeps up to date.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const PORT = Number(process.env.SHARE_API_PORT);
const TOKEN = 'e2e-token';
const { resume } = JSON.parse(
  readFileSync(new URL('../fixtures/shared-resume.json', import.meta.url), 'utf-8'),
);
const pdfRequests = new Map();

function send(res, status, body, headers = {}) {
  const isPdf = Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': isPdf ? 'application/pdf' : 'application/json',
    ...headers,
  });
  res.end(isPdf ? body : JSON.stringify(body));
}

async function readJson(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  return JSON.parse(text);
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  if (pathname === '/healthz') return send(res, 200, { status: 'ok' });
  const [slug = '', action] = pathname.replace('/v1/public/shares/', '').split('/');
  if (!/^(open|indexed|locked|failing)/.test(slug)) {
    return send(res, 404, { detail: 'This link is not available.' });
  }
  const isUnlocked = !slug.startsWith('locked') || req.headers['x-share-token'] === TOKEN;
  if (action === 'unlock') {
    const { password } = await readJson(req);
    if (password === 'too-many') return send(res, 429, { detail: 'Too many attempts.' });
    if (password !== 'correct-horse') return send(res, 403, { detail: 'Wrong password.' });
    return send(res, 200, { token: TOKEN, expires_in: 60 });
  }
  if (action === 'pdf') {
    if (!isUnlocked) return send(res, 403, { detail: 'This link needs a password.' });
    if (slug === 'failing') return send(res, 503, { detail: 'The PDF could not be created.' });
    // The first request finds the PDF still being made, as with the real worker.
    const count = (pdfRequests.get(slug) ?? 0) + 1;
    pdfRequests.set(slug, count);
    if (count === 1) return send(res, 202, { detail: 'The PDF is being prepared.' });
    return send(res, 200, Buffer.from('%PDF-1.4 e2e'), {
      'Content-Disposition': 'attachment; filename="Resume.pdf"',
    });
  }
  if (!isUnlocked) return send(res, 200, { locked: true, resume: null });
  return send(res, 200, {
    locked: false,
    resume: { ...resume, allow_indexing: slug === 'indexed' },
  });
}).listen(PORT, '127.0.0.1');
