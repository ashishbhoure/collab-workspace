// REST load test (k6).  Run the API with a raised rate limit, e.g. RATE_LIMIT=100000.
//   k6 run -e BASE=http://localhost:4000 k6-rest.js
//   docker run --rm -i -e BASE=http://host.docker.internal:4000 grafana/k6 run - < k6-rest.js
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE || 'http://localhost:4000';

export const options = {
  stages: [
    { duration: '15s', target: 50 },
    { duration: '45s', target: 200 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<300'],
  },
};

const json = { headers: { 'Content-Type': 'application/json' } };

export function setup() {
  const email = `k6-${Date.now()}@loadtest.dev`;
  const reg = http.post(`${BASE}/auth/register`, JSON.stringify({ email, password: 'load-test-password', name: 'k6' }), json);
  const token = reg.json('accessToken');
  const auth = { headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } };
  const ws = http.post(`${BASE}/workspaces`, JSON.stringify({ name: 'k6' }), auth).json();
  let docId;
  for (let i = 0; i < 20; i++) {
    docId = http.post(`${BASE}/workspaces/${ws.id}/documents`, JSON.stringify({ title: `d${i}` }), auth).json('id');
  }
  return { token, wid: ws.id, docId };
}

export default function (d) {
  const auth = { headers: { Authorization: `Bearer ${d.token}` } };
  const r1 = http.get(`${BASE}/workspaces`, auth);
  const r2 = http.get(`${BASE}/workspaces/${d.wid}/documents`, auth);
  const r3 = http.get(`${BASE}/workspaces/${d.wid}/documents/${d.docId}`, auth);
  check(r1, { 'workspaces 200': (r) => r.status === 200 });
  check(r2, { 'documents 200': (r) => r.status === 200 });
  check(r3, { 'document 200': (r) => r.status === 200 });
  sleep(0.2);
}
