import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd(), 'src');

test('Phase A Frontend Regression Checks', async (t) => {
  await t.test('A2 & A3: useWebRTC listens for room-joined and checks permissions in initLocalStream', () => {
    const src = fs.readFileSync(path.join(root, 'hooks/useWebRTC.js'), 'utf8');
    assert.ok(src.includes("socket.on('room-joined'"), 'useWebRTC must wait for room-joined before syncing mic/cam');
    assert.ok(src.includes('canUnmuteRef'), 'useWebRTC must check canUnmuteRef for preview-started audio');
    assert.ok(src.includes('canEnableCameraRef'), 'useWebRTC must check canEnableCameraRef for preview-started video');
  });

  await t.test('A4: MeetingRoom uses joinById when getById returns 403', () => {
    const src = fs.readFileSync(path.join(root, 'pages/MeetingRoom.jsx'), 'utf8');
    assert.ok(src.includes('meetingApi.joinById'), 'MeetingRoom must fall back to joinById on 403 for direct room URLs');
  });

  await t.test('A6: MockTestAttempt exposes text size and light/dark controls in fullscreen mode', () => {
    const src = fs.readFileSync(path.join(root, 'pages/MockTestAttempt.jsx'), 'utf8');
    assert.ok(src.includes('useTheme'), 'MockTestAttempt must use ThemeContext in fullscreen');
    assert.ok(src.includes('setFontScale'), 'MockTestAttempt must expose A-/A/A+ text size controls in fullscreen');
    assert.ok(src.includes('toggleTheme'), 'MockTestAttempt must expose light/dark toggle in fullscreen');
  });
});
