import { describe, it, beforeEach, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import env from '../src/config/env.js';
import {
  createShare,
  retrieveShare,
  deleteShare,
  cleanupExpired,
  __testHelpers,
} from '../src/services/textShare.service.js';

let server;
let baseUrl;

const postJson = async (path, body, headers = {}) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return { status: res.status, data };
};

const deleteJson = async (path, body, headers = {}) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return { status: res.status, data };
};

before(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  __testHelpers.resetStore();
});

describe('Temporary Text Sharing Service & API', () => {
  it('1-2. Guest creates a sharing code and another guest retrieves exact content', async () => {
    const sample = 'function add(a, b) {\n  return a + b;\n}\n// Special chars: <script>alert(1)</script>';
    const created = await postJson('/api/share/create/', { content: sample });

    assert.equal(created.status, 201);
    assert.equal(created.data.success, true);
    assert.match(created.data.sharing_code, /^[A-Z0-9]{4}$/);
    assert.ok(created.data.expires_at);
    assert.ok(created.data.delete_token);

    // Case-insensitive retrieval with surrounding whitespace
    const retrieved = await postJson('/api/share/retrieve/', {
      sharing_code: `  ${created.data.sharing_code.toLowerCase()}  `,
    });

    assert.equal(retrieved.status, 200);
    assert.equal(retrieved.data.success, true);
    assert.equal(retrieved.data.content, sample);
    assert.equal(retrieved.data.expires_at, created.data.expires_at);
  });

  it('3-5. Works with logged-in user token header and guest interchangeably', async () => {
    const authHeader = {
      Authorization: `Bearer ${jwt.sign({ id: '64f1234567890abcdef12345' }, env.JWT_SECRET)}`,
    };

    // Logged-in sender -> guest receiver
    const fromAuth = await postJson('/api/share/create', { content: 'Notes from logged-in user' }, authHeader);
    assert.equal(fromAuth.status, 201);
    const guestRead = await postJson('/api/share/retrieve', { sharing_code: fromAuth.data.sharing_code });
    assert.equal(guestRead.status, 200);
    assert.equal(guestRead.data.content, 'Notes from logged-in user');

    // Guest sender -> logged-in receiver
    const fromGuest = await postJson('/api/share/create', { content: 'Notes from guest user' });
    assert.equal(fromGuest.status, 201);
    const authRead = await postJson('/api/share/retrieve', { sharing_code: fromGuest.data.sharing_code }, authHeader);
    assert.equal(authRead.status, 200);
    assert.equal(authRead.data.content, 'Notes from guest user');
  });

  it('6. Rejects invalid and non-existent sharing codes', async () => {
    const badFormat = await postJson('/api/share/retrieve', { sharing_code: 'AB!' });
    assert.equal(badFormat.status, 400);
    assert.equal(badFormat.data.success, false);

    const missing = await postJson('/api/share/retrieve', { sharing_code: 'ZZ99' });
    assert.equal(missing.status, 404);
    assert.equal(missing.data.success, false);
  });

  it('7 & 12. Rejects expired sharing codes and removes expired content automatically', async () => {
    const created = await postJson('/api/share/create', { content: 'Temporary note' });
    assert.equal(created.status, 201);
    assert.equal(__testHelpers.getActiveCount(), 1);

    __testHelpers.forceExpire(created.data.sharing_code);
    const removed = cleanupExpired();
    assert.equal(removed, 1);
    assert.equal(__testHelpers.getActiveCount(), 0);

    const expiredRead = await postJson('/api/share/retrieve', {
      sharing_code: created.data.sharing_code,
    });
    assert.equal(expiredRead.status, 410);
    assert.match(expiredRead.data.message, /expired/i);
  });

  it('8. Rejects empty and whitespace-only content', async () => {
    const empty = await postJson('/api/share/create', { content: '' });
    assert.equal(empty.status, 400);

    const spaces = await postJson('/api/share/create', { content: '   \n\t  ' });
    assert.equal(spaces.status, 400);

    const missing = await postJson('/api/share/create', {});
    assert.equal(missing.status, 400);
  });

  it('9. Rejects oversized content (> 100 KB UTF-8)', async () => {
    const oversized = 'A'.repeat(100 * 1024 + 1);
    const res = await postJson('/api/share/create', { content: oversized });
    assert.equal(res.status, 413);
    assert.equal(res.data.success, false);
    assert.equal(__testHelpers.getActiveCount(), 0);

    // Exact 100 KB should succeed
    const exact = 'B'.repeat(100 * 1024);
    const ok = await postJson('/api/share/create', { content: exact });
    assert.equal(ok.status, 201);
  });

  it('10. Supports multiple simultaneous distinct shares', async () => {
    const items = await Promise.all([
      postJson('/api/share/create', { content: 'Note 1' }),
      postJson('/api/share/create', { content: 'Note 2' }),
      postJson('/api/share/create', { content: 'Note 3' }),
    ]);

    const codes = new Set(items.map((r) => r.data.sharing_code));
    assert.equal(codes.size, 3);
    assert.equal(__testHelpers.getActiveCount(), 3);

    for (let i = 0; i < 3; i += 1) {
      const read = await postJson('/api/share/retrieve', { sharing_code: items[i].data.sharing_code });
      assert.equal(read.status, 200);
      assert.equal(read.data.content, `Note ${i + 1}`);
    }
  });

  it('11. Allows multiple retrievals of the same code before expiration', () => {
    const created = createShare('Shared lecture summary');
    const first = retrieveShare(created.sharing_code);
    const second = retrieveShare(created.sharing_code);
    assert.equal(first.content, 'Shared lecture summary');
    assert.equal(second.content, 'Shared lecture summary');
  });

  it('13. Supports early deletion only with valid sender delete token', async () => {
    const created = await postJson('/api/share/create', { content: 'Delete me early' });
    assert.equal(created.status, 201);

    const wrongToken = await deleteJson('/api/share/delete', {
      sharing_code: created.data.sharing_code,
      delete_token: 'invalid-token',
    });
    assert.equal(wrongToken.status, 403);
    assert.equal(__testHelpers.getActiveCount(), 1);

    const ok = await deleteJson('/api/share/delete', {
      sharing_code: created.data.sharing_code,
      delete_token: created.data.delete_token,
    });
    assert.equal(ok.status, 200);
    assert.equal(__testHelpers.getActiveCount(), 0);

    const afterDelete = await postJson('/api/share/retrieve', {
      sharing_code: created.data.sharing_code,
    });
    assert.equal(afterDelete.status, 410);
  });

  it('enforces unit-level storage capacity limits cleanly', () => {
    assert.throws(
      () => createShare('Overflow item', { maxItems: 0 }),
      (err) => err.statusCode === 503
    );
    assert.throws(
      () => deleteShare('INVALID', 'token'),
      (err) => err.statusCode === 400
    );
  });

  it('supports custom TTL options and burn-after-read self-destruct', async () => {
    const created = await postJson('/api/share/create', {
      content: 'One-time secret note',
      ttl_minutes: 10,
      burn_after_read: true,
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.ttl_minutes, 10);
    assert.equal(created.data.burn_after_read, true);
    assert.ok(created.data.expires_in_seconds <= 600);

    const first = await postJson('/api/share/retrieve', { sharing_code: created.data.sharing_code });
    assert.equal(first.status, 200);
    assert.equal(first.data.content, 'One-time secret note');
    assert.equal(first.data.burned, true);
    assert.equal(__testHelpers.getActiveCount(), 0);

    const second = await postJson('/api/share/retrieve', { sharing_code: created.data.sharing_code });
    assert.equal(second.status, 410);

    // Invalid TTL falls back safely to default (30 min)
    const fallback = await postJson('/api/share/create', { content: 'Normal', ttl_minutes: 99999 });
    assert.equal(fallback.status, 201);
    assert.equal(fallback.data.ttl_minutes, 30);
  });
});
