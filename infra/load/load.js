// Load test of the signed-in app. docs/runbooks/launch-tests.md explains the numbers.
import http from 'k6/http';
import { check } from 'k6';
import { SharedArray } from 'k6/data';
import exec from 'k6/execution';

const BASE = __ENV.BASE_URL || 'https://localhost';
const RATE = Number(__ENV.RATE || 50);
const users = new SharedArray('users', () => JSON.parse(open(__ENV.USERS || './users.json')));

export const options = {
  insecureSkipTLSVerify: __ENV.INSECURE === '1',
  scenarios: {
    app: {
      executor: 'ramping-arrival-rate',
      startRate: 1,
      timeUnit: '1s',
      preAllocatedVUs: RATE * 2,
      maxVUs: RATE * 6,
      stages: [
        { target: RATE, duration: __ENV.RAMP || '20s' },
        { target: RATE, duration: __ENV.DURATION || '60s' },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
    dropped_iterations: ['count==0'],
    'http_req_duration{kind:page}': ['p(95)<500'],
    'http_req_duration{kind:read}': ['p(95)<500'],
    'http_req_duration{kind:write}': ['p(95)<800'],
  },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
};

const READS = ['/resumes', '/jobs', '/applications', '/facts', '/ai/usage', '/notifications'];

export default function () {
  const turn = exec.scenario.iterationInTest;
  const user = users[turn % users.length];
  const params = (kind) => ({
    headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json' },
    tags: { kind },
  });
  // Of every 10 requests, 2 open a page, 7 read and 1 writes.
  const slot = turn % 10;
  if (slot < 2) {
    const page = http.get(`${BASE}${slot === 0 ? '/' : '/sign-in'}`, { tags: { kind: 'page' } });
    check(page, { 'page opens': (r) => r.status === 200 });
  } else if (slot < 9) {
    const path = READS[Math.floor(turn / 10 + slot) % READS.length];
    const reply = http.get(`${BASE}/v1${path}`, params('read'));
    check(reply, { 'read works': (r) => r.status === 200 });
  } else {
    const body = JSON.stringify({ title: 'Load test', start_blank: true });
    const reply = http.post(`${BASE}/v1/resumes`, body, params('write'));
    check(reply, { 'write works': (r) => r.status === 201 || r.status === 200 });
  }
}
