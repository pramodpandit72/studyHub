import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    maxlength: [100, 'Name cannot exceed 100 characters'],
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    trim: true,
    lowercase: true,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please enter a valid email address'],
  },
  mobile: {
    type: String,
    default: '',
    trim: true,
  },
  age: {
    type: Number,
    required: [true, 'Age is required'],
    min: [10, 'Age must be at least 10'],
    max: [120, 'Age must be less than 120'],
  },
  role: {
    type: String,
    required: [true, 'Role is required'],
    enum: ['Student', 'Teacher', 'Trainer', 'Mentor', 'Working Professional', 'Other'],
  },
  studyOrPreparation: {
    type: String,
    default: '',
    trim: true,
  },
  institution: {
    type: String,
    default: '',
    trim: true,
  },
  experienceLevel: {
    type: String,
    default: '',
    trim: true,
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [6, 'Password must be at least 6 characters'],
    select: false,
  },
  resetPasswordToken: {
    type: String,
    select: false,
  },
  resetPasswordExpires: {
    type: Date,
    select: false,
  },
  resetPasswordAttempts: {
    type: Number,
    default: 0,
    select: false,
  },
  tokenVersion: {
    type: Number,
    default: 0,
  },
  passwordChangedAt: {
    type: Date,
  },
  avatar: {
    type: String,
    default: '',
    maxlength: [180000, 'Avatar image is too large'],
  },
  coverPreset: {
    type: String,
    enum: ['emerald', 'forest', 'teal', 'midnight', 'sage'],
    default: 'emerald',
  },
  headline: {
    type: String,
    default: '',
    trim: true,
    maxlength: [120, 'Headline cannot exceed 120 characters'],
  },
  bio: {
    type: String,
    default: '',
    trim: true,
    maxlength: [600, 'About section cannot exceed 600 characters'],
  },
  location: {
    type: String,
    default: '',
    trim: true,
    maxlength: [100, 'Location cannot exceed 100 characters'],
  },
  skills: {
    type: [String],
    default: [],
  },
  socialLinks: {
    github: { type: String, default: '', trim: true, maxlength: [200, 'URL too long'] },
    linkedin: { type: String, default: '', trim: true, maxlength: [200, 'URL too long'] },
    website: { type: String, default: '', trim: true, maxlength: [200, 'URL too long'] },
  },
  themePreference: {
    type: String,
    enum: ['light', 'dark'],
    default: 'light',
  },
}, {
  timestamps: true,
});

const BCRYPT_HASH_REGEX = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  // Avoid double-hashing when a verified pending signup record already carries a bcrypt digest.
  if (typeof this.password === 'string' && BCRYPT_HASH_REGEX.test(this.password)) {
    return next();
  }
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  let isMatch = await bcrypt.compare(candidatePassword, this.password);
  if (!isMatch && typeof candidatePassword === 'string' && candidatePassword.trim() !== candidatePassword) {
    isMatch = await bcrypt.compare(candidatePassword.trim(), this.password);
  }
  return isMatch;
};

userSchema.methods.toProfile = function () {
  return {
    _id: this._id,
    name: this.name,
    email: this.email,
    mobile: this.mobile,
    age: this.age,
    role: this.role,
    studyOrPreparation: this.studyOrPreparation,
    institution: this.institution,
    experienceLevel: this.experienceLevel,
    avatar: this.avatar || '',
    coverPreset: this.coverPreset || 'emerald',
    headline: this.headline || '',
    bio: this.bio || '',
    location: this.location || '',
    skills: Array.isArray(this.skills) ? this.skills : [],
    socialLinks: {
      github: this.socialLinks?.github || '',
      linkedin: this.socialLinks?.linkedin || '',
      website: this.socialLinks?.website || '',
    },
    themePreference: this.themePreference,
    createdAt: this.createdAt,
  };
};

const User = mongoose.model('User', userSchema);
export default User;
