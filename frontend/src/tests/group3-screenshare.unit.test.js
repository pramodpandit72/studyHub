import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd(), 'src');

test('Group 3 Screen Sharing Frontend Checks', async (t) => {
  const hook = fs.readFileSync(path.join(root, 'hooks/useWebRTC.js'), 'utf8');
  const controls = fs.readFileSync(path.join(root, 'components/meeting/MeetingControls.jsx'), 'utf8');
  const room = fs.readFileSync(path.join(root, 'pages/MeetingRoom.jsx'), 'utf8');

  await t.test('requests server approval before sending screen track and aborts cleanly on denial', () => {
    assert.ok(hook.includes("emit('request-screen-share'"), 'startScreenShare must emit request-screen-share');
    assert.ok(hook.includes("socket.on('screen-share-approved'"), 'must wait for screen-share-approved before replacing peer tracks');
    assert.ok(hook.includes('pendingScreenShareRef'), 'must hold captured screen track in pendingScreenShareRef until approved');
    assert.ok(hook.includes('clearPendingShare()'), 'must stop/clear pending capture on screen-share-denied');
  });

  await t.test('clears remoteScreenShareFrame on stop, switch, leave, disconnect, and guards stale frames', () => {
    const clearMatches = hook.match(/setRemoteScreenShareFrame\(null\)/g) || [];
    assert.ok(clearMatches.length >= 6, `expected remoteScreenShareFrame to be cleared in all stop/reset paths, found ${clearMatches.length}`);
    assert.ok(hook.includes('activeScreenShareRef.current.socketId !== socketId'), 'must ignore late frames from previous presenter');
  });

  await t.test('detaches onended before stopping and restores only live camera tracks', () => {
    assert.ok(hook.includes('screenTrackRef.current.onended = null'), 'must detach onended before stopping programmatically');
    assert.ok(hook.includes("cameraTrackRef.current.readyState === 'live'"), 'must restore camera only when track is live');
    assert.ok(hook.includes('stopShareAndRestoreCamera'), 'force-stop-screen-share must restore camera via shared helper');
  });

  await t.test('disables Screen Share button and explains why when getDisplayMedia is unsupported', () => {
    assert.ok(hook.includes('isScreenShareSupported'), 'useWebRTC must expose isScreenShareSupported');
    assert.ok(controls.includes('isScreenShareSupported'), 'MeetingControls must accept isScreenShareSupported');
    assert.ok(controls.includes('disabled={screenShareDisabled}'), 'Screen Share button must be disabled when unsupported or disallowed');
    assert.ok(controls.includes('Screen sharing is not supported on this browser or device.'), 'must explain why button is disabled');
    assert.ok(room.includes('isScreenShareSupported={isScreenShareSupported}'), 'MeetingRoom must pass isScreenShareSupported to MeetingControls');
  });
});
