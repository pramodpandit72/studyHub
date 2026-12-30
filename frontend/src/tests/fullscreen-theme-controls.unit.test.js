import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd(), 'src');

test('Shared FullscreenThemeControls Component & MockTestAttempt Integration', async (t) => {
  await t.test('shared FullscreenThemeControls component exists and exposes text size + theme toggle', () => {
    const file = path.join(root, 'components/common/FullscreenThemeControls.jsx');
    assert.ok(fs.existsSync(file), 'FullscreenThemeControls.jsx must exist');
    const src = fs.readFileSync(file, 'utf8');
    assert.ok(src.includes('A-'), 'must render A- button');
    assert.ok(src.includes('A+'), 'must render A+ button');
    assert.ok(src.includes('setFontScale'), 'must call setFontScale');
    assert.ok(src.includes('toggleTheme'), 'must call toggleTheme');
    assert.ok(src.includes('if (!show) return null'), 'must hide when not in fullscreen');
  });

  await t.test('MockTestAttempt renders FullscreenThemeControls on instructions, resume, result, and active screens', () => {
    const src = fs.readFileSync(path.join(root, 'pages/MockTestAttempt.jsx'), 'utf8');
    const matches = src.match(/<FullscreenThemeControls\b/g) || [];
    assert.equal(matches.length, 4, `Expected 4 <FullscreenThemeControls /> usages, found ${matches.length}`);
  });
});
