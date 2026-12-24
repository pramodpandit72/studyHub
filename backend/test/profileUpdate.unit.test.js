import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAvatar,
  normalizeHttpUrl,
  sanitizeSkills,
  buildProfileUpdates,
  MAX_AVATAR_DATA_URL_LENGTH,
  MAX_SKILLS,
} from '../src/controllers/user.controller.js';

test('validateAvatar allows empty string removal and valid raster base64 data URLs', () => {
  assert.equal(validateAvatar('').valid, true);
  assert.equal(validateAvatar('data:image/webp;base64,UklGRh4AAABXRUJQ').valid, true);
  assert.equal(validateAvatar('data:image/jpeg;base64,/9j/4AAQSkZJRg==').valid, true);
  assert.equal(validateAvatar('data:image/png;base64,iVBORw0KGgo=').valid, true);
});

test('validateAvatar blocks SVG, HTML, external URLs, non-strings, and oversized images', () => {
  assert.equal(validateAvatar('data:image/svg+xml;base64,PHN2Zz4=').valid, false);
  assert.equal(validateAvatar('data:text/html;base64,PHNjcmlwdD4=').valid, false);
  assert.equal(validateAvatar('https://evil.example.com/a.png').valid, false);
  assert.equal(validateAvatar({ bad: true }).valid, false);
  const oversized = `data:image/jpeg;base64,${'A'.repeat(MAX_AVATAR_DATA_URL_LENGTH)}`;
  assert.equal(validateAvatar(oversized).valid, false);
});

test('normalizeHttpUrl accepts http/https and rejects javascript/data protocols', () => {
  assert.equal(normalizeHttpUrl('').valid, true);
  assert.equal(normalizeHttpUrl('https://github.com/studyhub').valid, true);
  assert.equal(normalizeHttpUrl('http://example.com').valid, true);
  assert.equal(normalizeHttpUrl('javascript:alert(1)').valid, false);
  assert.equal(normalizeHttpUrl('data:text/html,<script>').valid, false);
  assert.equal(normalizeHttpUrl('not-a-url').valid, false);
});

test('sanitizeSkills trims, deduplicates case-insensitively, and enforces MAX_SKILLS', () => {
  const input = [' React ', 'react', 'DSA', '   ', 'Node.js', ...Array.from({ length: 20 }, (_, i) => `Skill ${i}`)];
  const result = sanitizeSkills(input);
  assert.equal(result.valid, true);
  assert.equal(result.value.length, MAX_SKILLS);
  assert.equal(result.value[0], 'React');
  assert.equal(result.value[1], 'DSA');
  assert.equal(result.value[2], 'Node.js');
});

test('buildProfileUpdates accepts LinkedIn-style fields and rejects invalid payloads', () => {
  const ok = buildProfileUpdates({
    headline: ' B.Tech CSE Student ',
    bio: 'Preparing for GATE',
    location: 'Pune, India',
    coverPreset: 'teal',
    skills: ['Python', 'SQL'],
    socialLinks: { github: 'https://github.com/user', linkedin: '', website: 'https://example.com' },
  });
  assert.equal(ok.error, undefined);
  assert.equal(ok.updates.headline, 'B.Tech CSE Student');
  assert.equal(ok.updates.coverPreset, 'teal');
  assert.equal(ok.updates['socialLinks.github'], 'https://github.com/user');

  assert.ok(buildProfileUpdates({ coverPreset: 'invalid-theme' }).error);
  assert.ok(buildProfileUpdates({ socialLinks: { github: 'javascript:alert(1)' } }).error);
  assert.ok(buildProfileUpdates({ avatar: 'data:image/svg+xml;base64,abc' }).error);
  assert.ok(buildProfileUpdates({}).error);
});
