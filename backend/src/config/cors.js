import env from './env.js';

const PRODUCTION_ALLOWED_ORIGINS = [
  'https://studyhub.online',
  'https://www.studyhub.online',
];

const normalizeOrigin = (raw) => {
  if (typeof raw !== 'string') return '';
  let clean = raw.trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
    clean = `https://${clean}`;
  }
  try {
    const parsed = new URL(clean);
    return parsed.origin;
  } catch {
    return '';
  }
};

export const getAllowedOrigins = (clientUrl = env.CLIENT_URL) => {
  const fromEnv = typeof clientUrl === 'string'
    ? clientUrl.split(',').map(normalizeOrigin).filter(Boolean)
    : [];
  return new Set([...PRODUCTION_ALLOWED_ORIGINS, ...fromEnv]);
};

export const isLocalDevOrigin = (origin) => {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
};

export const isAllowedOrigin = (
  origin,
  { nodeEnv = env.NODE_ENV, clientUrl = env.CLIENT_URL } = {}
) => {
  if (!origin) return true;
  if (typeof origin !== 'string') return false;
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  const allowed = getAllowedOrigins(clientUrl);
  if (allowed.has(normalized)) return true;

  // Allow localhost/127.0.0.1 strictly outside production
  if (nodeEnv !== 'production' && isLocalDevOrigin(normalized)) {
    return true;
  }

  return false;
};

export const corsOriginHandler = (origin, callback) => {
  if (isAllowedOrigin(origin)) {
    return callback(null, true);
  }
  return callback(null, false);
};
