import crypto from 'crypto';
import env from '../config/env.js';

// Unambiguous uppercase alphanumeric alphabet (32 chars -> 32^4 = 1,048,576 combos)
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 4;
const CODE_REGEX = /^[A-Z0-9]{4}$/;
const CLEANUP_INTERVAL_MS = 60 * 1000;
const TOMBSTONE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_TOMBSTONES = 1000;
const MAX_COLLISION_RETRIES = 20;

// In-memory volatile stores — NEVER written to disk or database.
// Cleared automatically on expiration or process restart.
const shareStore = new Map();
// Lightweight expired-code tombstones (NO content stored, only expiry timestamp)
// so users receive a clear "expired" message instead of a generic "not found".
const expiredTombstones = new Map();

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const hashToken = (token) =>
  crypto.createHash('sha256').update(String(token)).digest();

const generateCode = () => {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return code;
};

const generateUniqueCode = () => {
  for (let attempt = 0; attempt < MAX_COLLISION_RETRIES; attempt += 1) {
    const candidate = generateCode();
    if (!shareStore.has(candidate) && !expiredTombstones.has(candidate)) {
      return candidate;
    }
  }
  throw createHttpError(503, 'Unable to generate a unique sharing code right now. Please try again.');
};

const recordTombstone = (code, now) => {
  if (expiredTombstones.size >= MAX_TOMBSTONES) {
    const oldestKey = expiredTombstones.keys().next().value;
    if (oldestKey) expiredTombstones.delete(oldestKey);
  }
  expiredTombstones.set(code, now + TOMBSTONE_TTL_MS);
};

export const cleanupExpired = (now = Date.now()) => {
  let removed = 0;

  for (const [code, entry] of shareStore.entries()) {
    if (now >= entry.expiresAt) {
      shareStore.delete(code);
      recordTombstone(code, now);
      removed += 1;
    }
  }

  for (const [code, tombstoneExpiresAt] of expiredTombstones.entries()) {
    if (now >= tombstoneExpiresAt) {
      expiredTombstones.delete(code);
    }
  }

  return removed;
};

// Periodic sweep; unref() so Node/test runners exit without waiting on the timer.
const cleanupTimer = setInterval(() => {
  cleanupExpired();
}, CLEANUP_INTERVAL_MS);
if (typeof cleanupTimer.unref === 'function') {
  cleanupTimer.unref();
}

export const getShareConfig = () => ({
  ttlMinutes: env.TEXT_SHARE_TTL_MINUTES,
  maxBytes: env.TEXT_SHARE_MAX_BYTES,
  maxItems: env.TEXT_SHARE_MAX_ITEMS,
  codeLength: CODE_LENGTH,
});

export const normalizeCode = (rawCode) => {
  if (typeof rawCode !== 'string') return '';
  return rawCode.trim().toUpperCase();
};

export const isValidCodeFormat = (code) => CODE_REGEX.test(code);

const ALLOWED_TTL_MINUTES = new Set([10, 30, 60, 120]);

export const createShare = (rawContent, options = {}) => {
  if (typeof rawContent !== 'string') {
    throw createHttpError(400, 'Content must be provided as text.');
  }

  if (rawContent.trim().length === 0) {
    throw createHttpError(400, 'Content cannot be empty or contain only whitespace.');
  }

  const maxBytes = options.maxBytes ?? env.TEXT_SHARE_MAX_BYTES;
  const maxItems = options.maxItems ?? env.TEXT_SHARE_MAX_ITEMS;
  const requestedTtl = Number(options.ttlMinutes);
  const ttlMinutes = ALLOWED_TTL_MINUTES.has(requestedTtl)
    ? requestedTtl
    : env.TEXT_SHARE_TTL_MINUTES;
  const ttlMs = ttlMinutes * 60 * 1000;
  const burnAfterRead = Boolean(options.burnAfterRead);

  const byteLength = Buffer.byteLength(rawContent, 'utf8');
  if (byteLength > maxBytes) {
    const maxKb = Math.round(maxBytes / 1024);
    throw createHttpError(413, `Content exceeds the maximum allowed size of ${maxKb} KB.`);
  }

  const now = options.now ?? Date.now();
  cleanupExpired(now);

  if (shareStore.size >= maxItems) {
    throw createHttpError(
      503,
      'Temporary sharing storage is currently full. Please try again in a few minutes.'
    );
  }

  const sharingCode = generateUniqueCode();
  const expiresAt = now + ttlMs;
  const deleteToken = crypto.randomBytes(16).toString('hex');

  shareStore.set(sharingCode, {
    content: rawContent,
    byteLength,
    createdAt: now,
    expiresAt,
    burnAfterRead,
    deleteTokenHash: hashToken(deleteToken),
  });

  return {
    sharing_code: sharingCode,
    expires_at: new Date(expiresAt).toISOString(),
    expires_in_seconds: Math.max(0, Math.round((expiresAt - now) / 1000)),
    ttl_minutes: ttlMinutes,
    burn_after_read: burnAfterRead,
    max_bytes: maxBytes,
    delete_token: deleteToken,
  };
};

export const retrieveShare = (rawCode, options = {}) => {
  const code = normalizeCode(rawCode);
  if (!isValidCodeFormat(code)) {
    throw createHttpError(400, 'Please enter a valid 4-character alphanumeric sharing code.');
  }

  const now = options.now ?? Date.now();
  const entry = shareStore.get(code);

  if (!entry) {
    if (expiredTombstones.has(code)) {
      const tombstoneExpiry = expiredTombstones.get(code);
      if (now < tombstoneExpiry) {
        throw createHttpError(410, 'This sharing code has expired and the content has been removed.');
      }
      expiredTombstones.delete(code);
    }
    throw createHttpError(404, 'Sharing code not found. Please check the code and try again.');
  }

  if (now >= entry.expiresAt) {
    shareStore.delete(code);
    recordTombstone(code, now);
    throw createHttpError(410, 'This sharing code has expired and the content has been removed.');
  }

  const result = {
    content: entry.content,
    expires_at: new Date(entry.expiresAt).toISOString(),
    burned: Boolean(entry.burnAfterRead),
  };

  if (entry.burnAfterRead) {
    shareStore.delete(code);
    recordTombstone(code, now);
  }

  return result;
};

export const deleteShare = (rawCode, deleteToken, options = {}) => {
  const code = normalizeCode(rawCode);
  if (!isValidCodeFormat(code)) {
    throw createHttpError(400, 'Please enter a valid 4-character alphanumeric sharing code.');
  }

  if (typeof deleteToken !== 'string' || deleteToken.trim().length === 0) {
    throw createHttpError(403, 'A valid delete token is required to remove this share.');
  }

  const now = options.now ?? Date.now();
  const entry = shareStore.get(code);

  if (!entry) {
    if (expiredTombstones.has(code)) {
      throw createHttpError(410, 'This sharing code has already expired.');
    }
    throw createHttpError(404, 'Sharing code not found.');
  }

  if (now >= entry.expiresAt) {
    shareStore.delete(code);
    recordTombstone(code, now);
    throw createHttpError(410, 'This sharing code has already expired.');
  }

  const providedHash = hashToken(deleteToken);
  const matches =
    providedHash.length === entry.deleteTokenHash.length &&
    crypto.timingSafeEqual(providedHash, entry.deleteTokenHash);

  if (!matches) {
    throw createHttpError(403, 'Invalid delete token. Only the sender can delete this content early.');
  }

  shareStore.delete(code);
  recordTombstone(code, now);
  return true;
};

// Internal diagnostics for unit tests only (never exposed via HTTP routes).
export const __testHelpers = {
  getActiveCount: () => shareStore.size,
  getTombstoneCount: () => expiredTombstones.size,
  resetStore: () => {
    shareStore.clear();
    expiredTombstones.clear();
  },
  forceExpire: (code) => {
    const entry = shareStore.get(normalizeCode(code));
    if (entry) entry.expiresAt = Date.now() - 1000;
  },
};
