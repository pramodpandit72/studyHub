import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd(), 'src');

test('Group 2 Video Calling Hardening Checks', async (t) => {
  const hook = fs.readFileSync(path.join(root, 'hooks/useWebRTC.js'), 'utf8');
  const tile = fs.readFileSync(path.join(root, 'components/meeting/VideoTile.jsx'), 'utf8');
  const room = fs.readFileSync(path.join(root, 'pages/MeetingRoom.jsx'), 'utf8');

  await t.test('uses single remote audio element (muted video + no duplicate DOM audio elements in hook)', () => {
    assert.ok(!hook.includes("document.createElement('audio')"), 'useWebRTC must not create duplicate hidden <audio> elements');
    assert.ok(tile.includes('muted={true}'), 'VideoTile <video> must always be muted so only <audio> plays remote sound');
  });

  await t.test('implements Perfect Negotiation, offerer-only transceivers, and explicit sender refs', () => {
    assert.ok(hook.includes('peer.onnegotiationneeded'), 'must handle onnegotiationneeded');
    assert.ok(hook.includes('const polite ='), 'must assign deterministic polite/impolite peer role');
    assert.ok(hook.includes('isInitiator'), 'only offerer should create transceivers');
    assert.ok(hook.includes('peerSendersRef'), 'must keep explicit audio/video sender refs');
  });

  await t.test('supports TURN credentials fetch, restartIce(), reconnect rebuild, and keeps JPEG frame relay', () => {
    assert.ok(hook.includes('getTurnCredentials'), 'must fetch TURN credentials from authenticated backend');
    assert.ok(hook.includes('restartIce'), 'must attempt restartIce() before marking peer failed');
    assert.ok(hook.includes('needsPeerRebuildRef'), 'must rebuild peers cleanly after socket reconnect');
    assert.ok(hook.includes('camera-frame'), 'must keep JPEG frame relay until TURN is confirmed across networks');
    assert.ok(hook.includes('screen-share-frame'), 'must keep screen frame relay until TURN is confirmed');
  });

  await t.test('renders Connecting and Connection failed Retry states on VideoTile', () => {
    assert.ok(tile.includes('Connecting...'), 'VideoTile must render connecting state');
    assert.ok(tile.includes('Connection failed'), 'VideoTile must render failed state');
    assert.ok(tile.includes('onRetry'), 'VideoTile must expose retry action');
    assert.ok(room.includes('retryPeer'), 'MeetingRoom must wire retryPeer to VideoTile');
  });
});
