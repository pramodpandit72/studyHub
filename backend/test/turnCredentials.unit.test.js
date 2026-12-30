import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { buildTurnIceServers } from '../src/controllers/meeting.controller.js';

test('Group 2 TURN Credentials Helper', async (t) => {
  await t.test('returns STUN-only fallback when no TURN env vars are configured', () => {
    const res = buildTurnIceServers({});
    assert.equal(res.provider, 'stun-only');
    assert.ok(Array.isArray(res.iceServers) && res.iceServers.length >= 2);
    assert.equal(res.expiresAt, null);
  });

  await t.test('generates valid short-lived HMAC-SHA1 coturn credentials', () => {
    const now = 1700000000;
    const secret = 'test-coturn-secret-123';
    const res = buildTurnIceServers(
      { TURN_URLS: 'turn:turn.example.com:3478,turns:turn.example.com:5349', TURN_SECRET: secret, TURN_TTL_SECONDS: 1800 },
      now
    );

    assert.equal(res.provider, 'coturn-hmac');
    assert.equal(res.ttl, 1800);
    assert.equal(res.expiresAt, now + 1800);

    const turnEntry = res.iceServers.find((s) => Array.isArray(s.urls));
    assert.ok(turnEntry, 'Expected TURN iceServer entry');
    assert.deepEqual(turnEntry.urls, ['turn:turn.example.com:3478', 'turns:turn.example.com:5349']);
    assert.equal(turnEntry.username, `${now + 1800}:studyhub`);

    const expectedCred = crypto.createHmac('sha1', secret).update(turnEntry.username).digest('base64');
    assert.equal(turnEntry.credential, expectedCred);
  });

  await t.test('supports static TURN credential fallback', () => {
    const res = buildTurnIceServers({
      TURN_URLS: 'turn:relay.example.com:3478',
      TURN_USERNAME: 'u',
      TURN_CREDENTIAL: 'p',
    });
    assert.equal(res.provider, 'static-turn');
    const turnEntry = res.iceServers.find((s) => Array.isArray(s.urls));
    assert.equal(turnEntry.username, 'u');
    assert.equal(turnEntry.credential, 'p');
  });
});
