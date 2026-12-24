import User from '../models/User.js';
import { sendSuccess, sendError } from '../utils/response.js';

export const COVER_PRESETS = new Set(['emerald', 'forest', 'teal', 'midnight', 'sage']);
export const MAX_AVATAR_DATA_URL_LENGTH = 180000; // ~130 KB binary max (fits inside 200kb JSON limit)
export const MAX_SKILLS = 15;
export const MAX_SKILL_LENGTH = 32;

const ALLOWED_AVATAR_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export const validateAvatar = (value) => {
  if (value === '') return { valid: true, value: '' };
  if (typeof value !== 'string') {
    return { valid: false, message: 'Avatar must be a valid image.' };
  }
  if (value.length > MAX_AVATAR_DATA_URL_LENGTH) {
    return { valid: false, message: 'Profile photo is too large. Please choose a smaller image.' };
  }
  // Strictly allow only raster JPEG/PNG/WebP data URLs — blocks SVG/HTML XSS and external SSRF URLs.
  if (!ALLOWED_AVATAR_REGEX.test(value)) {
    return { valid: false, message: 'Only JPG, PNG, and WebP profile photos are allowed.' };
  }
  return { valid: true, value };
};

export const normalizeHttpUrl = (raw) => {
  if (raw === '' || raw === null || raw === undefined) return { valid: true, value: '' };
  if (typeof raw !== 'string') return { valid: false, message: 'Link must be a valid URL.' };
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: '' };
  if (trimmed.length > 200) return { valid: false, message: 'Link cannot exceed 200 characters.' };

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, message: 'Links must start with http:// or https://.' };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return { valid: false, message: 'Please enter a valid URL starting with https://.' };
  }
};

export const sanitizeSkills = (raw) => {
  if (!Array.isArray(raw)) {
    return { valid: false, message: 'Skills must be a list of short tags.' };
  }
  const seen = new Set();
  const cleaned = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const tag = item.trim().replace(/\s+/g, ' ');
    if (!tag) continue;
    if (tag.length > MAX_SKILL_LENGTH) {
      return { valid: false, message: `Each skill must be ${MAX_SKILL_LENGTH} characters or fewer.` };
    }
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      cleaned.push(tag);
    }
    if (cleaned.length >= MAX_SKILLS) break;
  }
  return { valid: true, value: cleaned };
};

export const buildProfileUpdates = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid profile payload.' };
  }

  const updates = {};

  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) {
      return { error: 'Full Name is required.' };
    }
    const trimmed = body.name.trim();
    if (trimmed.length > 100) return { error: 'Name cannot exceed 100 characters.' };
    updates.name = trimmed;
  }

  if (body.age !== undefined) {
    const parsedAge = Number(body.age);
    if (!Number.isInteger(parsedAge) || parsedAge < 10 || parsedAge > 120) {
      return { error: 'Please enter a valid age between 10 and 120.' };
    }
    updates.age = parsedAge;
  }

  const stringFields = [
    ['role', 50],
    ['mobile', 30],
    ['studyOrPreparation', 120],
    ['institution', 160],
    ['experienceLevel', 40],
    ['headline', 120],
    ['bio', 600],
    ['location', 100],
  ];

  for (const [field, maxLen] of stringFields) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== 'string') {
        return { error: `Invalid value for ${field}.` };
      }
      const trimmed = body[field].trim();
      if (trimmed.length > maxLen) {
        return { error: `${field} cannot exceed ${maxLen} characters.` };
      }
      updates[field] = trimmed;
    }
  }

  if (body.themePreference !== undefined) {
    if (body.themePreference !== 'light' && body.themePreference !== 'dark') {
      return { error: 'Invalid theme preference.' };
    }
    updates.themePreference = body.themePreference;
  }

  if (body.coverPreset !== undefined) {
    if (typeof body.coverPreset !== 'string' || !COVER_PRESETS.has(body.coverPreset)) {
      return { error: 'Invalid cover theme selection.' };
    }
    updates.coverPreset = body.coverPreset;
  }

  if (body.avatar !== undefined) {
    const check = validateAvatar(body.avatar);
    if (!check.valid) return { error: check.message };
    updates.avatar = check.value;
  }

  if (body.skills !== undefined) {
    const check = sanitizeSkills(body.skills);
    if (!check.valid) return { error: check.message };
    updates.skills = check.value;
  }

  if (body.socialLinks !== undefined) {
    if (!body.socialLinks || typeof body.socialLinks !== 'object' || Array.isArray(body.socialLinks)) {
      return { error: 'Invalid social links format.' };
    }
    const keys = ['github', 'linkedin', 'website'];
    for (const key of keys) {
      if (body.socialLinks[key] !== undefined) {
        const check = normalizeHttpUrl(body.socialLinks[key]);
        if (!check.valid) return { error: `${key}: ${check.message}` };
        updates[`socialLinks.${key}`] = check.value;
      }
    }
  }

  if (Object.keys(updates).length === 0) {
    return { error: 'No valid fields to update.' };
  }

  return { updates };
};

export const getProfile = async (req, res) => {
  try {
    return sendSuccess(res, 200, 'Profile fetched.', { user: req.user.toProfile() });
  } catch (error) {
    return sendError(res, 500, 'Failed to fetch profile.');
  }
};

export const updateProfile = async (req, res) => {
  try {
    const { updates, error } = buildProfileUpdates(req.body);
    if (error) {
      return sendError(res, 400, error);
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!user) {
      return sendError(res, 404, 'User not found.');
    }

    return sendSuccess(res, 200, 'Profile updated successfully.', { user: user.toProfile() });
  } catch (error) {
    if (error?.name === 'ValidationError') {
      const firstMsg = Object.values(error.errors || {})[0]?.message || 'Invalid profile data.';
      return sendError(res, 400, firstMsg);
    }
    console.error('Update profile error:', error);
    return sendError(res, 500, 'Failed to update profile.');
  }
};
