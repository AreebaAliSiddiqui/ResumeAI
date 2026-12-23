import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 3000);

const server = createServer((req, res) => {
  if (req.url === '/api/healthz' || req.url === '/healthz') {
    const body = JSON.stringify({ status: 'ok', service: 'resumeai-web' });
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
    });
    res.end(body);
    return;
  }

  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>ResumeAI</title></head><body><h1>ResumeAI</h1></body></html>';
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
  });
  res.end(html);
});

server.listen(port, '0.0.0.0', () => {
  console.log(JSON.stringify({ service: 'resumeai-web', status: 'listening', port }));
});
