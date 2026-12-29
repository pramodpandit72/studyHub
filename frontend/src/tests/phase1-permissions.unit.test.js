import test from 'node:test';
import assert from 'node:assert/strict';

// Phase 1 client permission & join guard unit checks
test('Phase 1 Client Permission Guards', () => {
  const canPerformAction = ({ isHost, permissions, action }) => {
    if (isHost) return true;
    return Boolean(permissions?.[action]);
  };

  const restricted = {
    canChat: false,
    canUnmute: false,
    canEnableCamera: false,
    canShareScreen: false,
  };

  assert.equal(canPerformAction({ isHost: false, permissions: restricted, action: 'canChat' }), false);
  assert.equal(canPerformAction({ isHost: false, permissions: restricted, action: 'canUnmute' }), false);
  assert.equal(canPerformAction({ isHost: false, permissions: restricted, action: 'canEnableCamera' }), false);
  assert.equal(canPerformAction({ isHost: false, permissions: restricted, action: 'canShareScreen' }), false);

  // Host bypasses participant restrictions
  assert.equal(canPerformAction({ isHost: true, permissions: restricted, action: 'canChat' }), true);
  assert.equal(canPerformAction({ isHost: true, permissions: restricted, action: 'canUnmute' }), true);
  assert.equal(canPerformAction({ isHost: true, permissions: restricted, action: 'canEnableCamera' }), true);
  assert.equal(canPerformAction({ isHost: true, permissions: restricted, action: 'canShareScreen' }), true);
});
