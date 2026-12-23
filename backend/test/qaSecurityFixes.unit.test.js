import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { execFileSync } from 'child_process';
import bcrypt from 'bcryptjs';
import app from '../src/app.js';
import Attendance from '../src/models/Attendance.js';
import User from '../src/models/User.js';

let server;
let baseUrl;

before(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const postRaw = async (path, rawBody, contentType = 'application/json') => {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: rawBody,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
};

describe('QA Security & Bug-Fix Regression Tests', () => {
  it('BUG-003: production startup fails fast when JWT_SECRET is missing or short', () => {
    assert.throws(() => {
      execFileSync(process.execPath, ['-e', "import('./src/config/env.js')"], {
        cwd: process.cwd(),
        env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'short' },
        stdio: 'pipe',
      });
    });
  });

  it('BUG-003: non-production never falls back to old hardcoded dev_secret string', () => {
    const out = execFileSync(
      process.execPath,
      ['-e', "import('./src/config/env.js').then(m => console.log(m.default.JWT_SECRET))"],
      {
        cwd: process.cwd(),
        env: { ...process.env, NODE_ENV: 'development', JWT_SECRET: '' },
        encoding: 'utf8',
      }
    ).trim();
    assert.ok(out.length >= 64);
    assert.notEqual(out, 'dev_secret_change_in_production');
  });

  it('BUG-002: login rejects non-string / NoSQL object / array / null with HTTP 400 (never 500)', async () => {
    const cases = [
      { email: { $ne: '' }, password: { $ne: '' } },
      { email: ['a@b.com'], password: 'password123' },
      { email: null, password: 'password123' },
      { email: 12345, password: true },
    ];
    for (const payload of cases) {
      const res = await postRaw('/api/auth/login', JSON.stringify(payload));
      assert.equal(res.status, 400);
      assert.equal(res.data.success, false);
    }
  });

  it('BUG-020: malformed JSON returns generic 400 without raw V8 syntax error position', async () => {
    const res = await postRaw('/api/share/create', '{bad json');
    assert.equal(res.status, 400);
    assert.equal(res.data.message, 'Invalid JSON payload.');
  });

  it('BUG-021: global body parser rejects oversized >200 KB JSON on auth endpoints', async () => {
    const res = await postRaw('/api/auth/login', JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(250 * 1024) }));
    assert.equal(res.status, 413);
    assert.equal(res.data.success, false);
  });

  it('BUG-022: signup rejects weak passwords (< 8 chars or common passwords)', async () => {
    for (const pwd of ['123456', 'password', '12345678', 'aaaaaaaa']) {
      const res = await postRaw('/api/auth/signup', JSON.stringify({
        name: 'QA Tester',
        email: 'qa_weak@example.com',
        age: 22,
        role: 'Student',
        password: pwd,
      }));
      assert.equal(res.status, 400);
      assert.match(res.data.message, /8 characters|common/i);
    }
  });

  it('BUG-013: Attendance pre-save hook clamps short (<30s) duration to >= 1 min', async () => {
    const now = Date.now();
    const doc = new Attendance({
      meeting: '64f1234567890abcdef12345',
      user: '64f1234567890abcdef12346',
      joinedAt: new Date(now - 5000),
      leftAt: new Date(now),
    });
    // Validate hook logic directly via schema pre('save')
    await new Promise((resolve, reject) => {
      doc.schema.s.hooks.execPre('save', doc, [], (err) => (err ? reject(err) : resolve()));
    });
    assert.equal(doc.duration, 1);
  });

  it('BUG-001: User pre-save hook preserves pre-hashed bcrypt password without double-hashing', async () => {
    const raw = 'StrongPass!2026';
    const preHash = await bcrypt.hash(raw, 10);
    const userDoc = new User({
      name: 'PreHashed QA',
      email: 'prehash_qa@example.com',
      age: 21,
      role: 'Student',
      password: preHash,
    });
    await new Promise((resolve, reject) => {
      userDoc.schema.s.hooks.execPre('save', userDoc, [], (err) => (err ? reject(err) : resolve()));
    });
    assert.equal(userDoc.password, preHash);
    assert.equal(await bcrypt.compare(raw, userDoc.password), true);
  });
});
