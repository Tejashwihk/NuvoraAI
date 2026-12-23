import assert from 'node:assert/strict';

const BASE = process.env.TEST_BASE_URL || 'http://localhost:3001';

class TestClient {
  constructor() {
    this.cookie = '';
  }

  captureCookie(res) {
    const setCookies = res.headers.getSetCookie?.() || [];
    for (const sc of setCookies) {
      const part = sc.split(';')[0];
      const [name] = part.split('=');
      if (part.endsWith('=') || sc.includes('Max-Age=0')) {
        if (this.cookie.startsWith(`${name}=`)) this.cookie = '';
      } else {
        this.cookie = part;
      }
    }
  }

  async req(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (this.cookie) headers.Cookie = this.cookie;
    let body = opts.body;
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const res = await fetch(`${BASE}${path}`, {
      method: opts.method || 'GET',
      headers,
      body,
    });
    this.captureCookie(res);
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.text();
    return { status: res.status, headers: res.headers, data };
  }
}

async function run() {
  const runId = Date.now();
  const a = new TestClient();
  const b = new TestClient();
  const emailA = `test-a-${runId}@example.com`;
  const emailB = `test-b-${runId}@example.com`;
  const passA = 'StrongPass!123';
  const passB = 'OtherPass!456';

  console.log('1. Health check...');
  const health = await a.req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  console.log(`   OK (aiConfigured=${health.data.aiConfigured})`);

  console.log('2. Unauthenticated protection...');
  assert.equal((await a.req('/api/conversations')).status, 401);
  assert.equal((await a.req('/api/memories')).status, 401);
  assert.equal((await a.req('/api/settings')).status, 401);
  console.log('   OK (401 enforced on private endpoints)');

  console.log('3. Signup, duplicate rejection, logout, login...');
  const signupA = await a.req('/api/auth/signup', {
    method: 'POST',
    body: { name: 'Alice Tester', email: emailA, password: passA },
  });
  assert.equal(signupA.status, 201);
  assert.equal(signupA.data.user.email, emailA);

  const dup = await a.req('/api/auth/signup', {
    method: 'POST',
    body: { name: 'Alice Dup', email: emailA, password: passA },
  });
  assert.equal(dup.status, 409);

  await a.req('/api/auth/logout', { method: 'POST' });
  const meOut = await a.req('/api/auth/me');
  assert.equal(meOut.data.user, null);

  const badLogin = await a.req('/api/auth/login', {
    method: 'POST',
    body: { email: emailA, password: 'wrongpassword' },
  });
  assert.equal(badLogin.status, 401);

  const loginA = await a.req('/api/auth/login', {
    method: 'POST',
    body: { email: emailA, password: passA },
  });
  assert.equal(loginA.status, 200);
  assert.equal(loginA.data.user.name, 'Alice Tester');
  console.log('   OK');

  console.log('4. Settings update & persistence...');
  const updSet = await a.req('/api/settings', {
    method: 'PATCH',
    body: { theme: 'dark', assistantTone: 'tutor', responseLength: 'detailed', voiceRate: 1.2 },
  });
  assert.equal(updSet.status, 200);
  assert.equal(updSet.data.settings.theme, 'dark');
  assert.equal(updSet.data.settings.assistantTone, 'tutor');
  assert.equal(updSet.data.settings.voiceRate, 1.2);
  console.log('   OK');

  console.log('5. Personal memory CRUD & sensitive secret guard...');
  const blockedKey = await a.req('/api/memories', {
    method: 'POST',
    body: { content: 'My Gemini key is AIzaSyD1234567890abcdefghijklmnop', category: 'general' },
  });
  assert.equal(blockedKey.status, 400);
  assert.equal(blockedKey.data.code, 'SENSITIVE_MEMORY_BLOCKED');

  const blockedSsn = await a.req('/api/memories', {
    method: 'POST',
    body: { content: 'My SSN is 123-45-6789', category: 'profile' },
  });
  assert.equal(blockedSsn.status, 400);

  const mem = await a.req('/api/memories', {
    method: 'POST',
    body: { content: 'Prefers TypeScript and concise code examples', category: 'preference' },
  });
  assert.equal(mem.status, 201);
  const memId = mem.data.memory.id;

  const memPatch = await a.req(`/api/memories/${memId}`, {
    method: 'PATCH',
    body: { content: 'Prefers React with TypeScript examples' },
  });
  assert.equal(memPatch.status, 200);
  assert.equal(memPatch.data.memory.content, 'Prefers React with TypeScript examples');
  console.log('   OK');

  console.log('6. File upload (TXT) & content read...');
  const fd = new FormData();
  fd.append(
    'file',
    new Blob(['Hello NuvoraAi document analysis smoke test. Key phrase: lavender-orchid-42.'], {
      type: 'text/plain',
    }),
    'notes.txt'
  );
  const upload = await a.req('/api/uploads', { method: 'POST', body: fd });
  assert.equal(upload.status, 201);
  assert.equal(upload.data.attachment.kind, 'document');
  const attId = upload.data.attachment.id;

  const dl = await a.req(`/api/uploads/${attId}/file`);
  assert.equal(dl.status, 200);
  assert.ok(String(dl.data).includes('lavender-orchid-42'));
  console.log('   OK');

  console.log('7. Chat streaming SSE endpoint (with graceful AI_NOT_CONFIGURED if no key)...');
  const streamRes = await fetch(`${BASE}/api/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Cookie: a.cookie,
    },
    body: JSON.stringify({
      content: 'Summarize the attached notes.txt file briefly.',
      attachmentIds: [attId],
    }),
  });
  assert.equal(streamRes.status, 200);
  assert.ok((streamRes.headers.get('content-type') || '').includes('text/event-stream'));
  const rawSse = await streamRes.text();
  assert.ok(rawSse.includes('event: meta'));
  if (!health.data.aiConfigured) {
    assert.ok(rawSse.includes('event: error'));
    assert.ok(rawSse.includes('AI_NOT_CONFIGURED'));
    console.log('   OK (returned honest AI_NOT_CONFIGURED SSE error, no fake answer)');
  } else {
    assert.ok(rawSse.includes('event: done'));
    console.log('   OK (live Gemini response streamed!)');
  }

  console.log('8. Conversation listing, search, rename, export...');
  const convList = await a.req('/api/conversations');
  assert.equal(convList.status, 200);
  assert.equal(convList.data.conversations.length, 1);
  const convId = convList.data.conversations[0].id;

  const renamed = await a.req(`/api/conversations/${convId}`, {
    method: 'PATCH',
    body: { title: 'Notes Summary Chat' },
  });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.data.conversation.title, 'Notes Summary Chat');

  const searchHit = await a.req('/api/conversations?q=Summary');
  assert.equal(searchHit.data.conversations.length, 1);
  const searchMiss = await a.req('/api/conversations?q=zzznomatchzzz');
  assert.equal(searchMiss.data.conversations.length, 0);

  const exportMd = await a.req(`/api/conversations/${convId}/export?format=md`);
  assert.equal(exportMd.status, 200);
  assert.ok(String(exportMd.data).includes('# Notes Summary Chat'));

  const exportJson = await a.req(`/api/conversations/${convId}/export?format=json`);
  assert.equal(exportJson.status, 200);
  assert.equal(exportJson.data.title, 'Notes Summary Chat');
  assert.equal(exportJson.data.messages[0].attachments.length, 1);
  console.log('   OK');

  console.log('9. Cross-user privacy isolation...');
  const signupB = await b.req('/api/auth/signup', {
    method: 'POST',
    body: { name: 'Bob Tester', email: emailB, password: passB },
  });
  assert.equal(signupB.status, 201);
  assert.equal((await b.req(`/api/conversations/${convId}`)).status, 404);
  assert.equal((await b.req(`/api/conversations/${convId}`, { method: 'DELETE' })).status, 404);
  assert.equal((await b.req(`/api/memories/${memId}`, { method: 'DELETE' })).status, 404);
  assert.equal((await b.req(`/api/uploads/${attId}/file`)).status, 404);
  assert.equal((await b.req('/api/conversations')).data.conversations.length, 0);
  assert.equal((await b.req('/api/memories')).data.memories.length, 0);
  console.log('   OK (User B fully isolated from User A data)');

  console.log('10. Cleanup test accounts...');
  assert.equal(
    (await a.req('/api/auth/account', { method: 'DELETE', body: { password: passA } })).status,
    200
  );
  assert.equal(
    (await b.req('/api/auth/account', { method: 'DELETE', body: { password: passB } })).status,
    200
  );
  console.log('   OK\nAll smoke tests passed!');
}

run().catch((err) => {
  console.error('\nSmoke test FAILED:', err);
  process.exit(1);
});
