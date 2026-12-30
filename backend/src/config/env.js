import crypto from 'crypto';
import dotenv from 'dotenv';
dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const rawJwtSecret = process.env.JWT_SECRET ? process.env.JWT_SECRET.trim() : '';

if (nodeEnv === 'production' && rawJwtSecret.length < 32) {
  throw new Error(
    'FATAL: JWT_SECRET environment variable must be set to at least 32 characters in production.'
  );
}

// Never fall back to a known hardcoded secret. In non-production without .env,
// generate an ephemeral per-process cryptographic secret.
const resolvedJwtSecret = rawJwtSecret || crypto.randomBytes(48).toString('hex');

const env = {
  PORT: process.env.PORT || 5000,
  MONGO_URI: process.env.MONGO_URI || 'mongodb://localhost:27017/studyhub',
  MONGO_TEST_URI: process.env.MONGO_TEST_URI || '',
  JWT_SECRET: resolvedJwtSecret,
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  NODE_ENV: nodeEnv,
  ALLOW_DEV_OTP: process.env.ALLOW_DEV_OTP === 'true',
  JWT_EXPIRES_IN: '7d',
  RESET_TOKEN_EXPIRY_MINUTES: 15,
  EMAILJS_SERVICE_ID: process.env.EMAILJS_SERVICE_ID || '',
  EMAILJS_TEMPLATE_ID: process.env.EMAILJS_TEMPLATE_ID || '',
  EMAILJS_PUBLIC_KEY: process.env.EMAILJS_PUBLIC_KEY || '',
  EMAILJS_PRIVATE_KEY: process.env.EMAILJS_PRIVATE_KEY || '',
  TEXT_SHARE_TTL_MINUTES: Math.min(Math.max(Number(process.env.TEXT_SHARE_TTL_MINUTES) || 30, 1), 1440),
  TEXT_SHARE_MAX_BYTES: Math.min(Math.max(Number(process.env.TEXT_SHARE_MAX_BYTES) || 100 * 1024, 1024), 1024 * 1024),
  TEXT_SHARE_MAX_ITEMS: Math.min(Math.max(Number(process.env.TEXT_SHARE_MAX_ITEMS) || 500, 10), 5000),
  TURN_URLS: process.env.TURN_URLS || '',
  TURN_SECRET: process.env.TURN_SECRET || '',
  TURN_USERNAME: process.env.TURN_USERNAME || '',
  TURN_CREDENTIAL: process.env.TURN_CREDENTIAL || '',
  TURN_TTL_SECONDS: Math.min(Math.max(Number(process.env.TURN_TTL_SECONDS) || 3600, 60), 86400),
  METERED_DOMAIN: process.env.METERED_DOMAIN || '',
  METERED_API_KEY: process.env.METERED_API_KEY || '',
};

export default env;

