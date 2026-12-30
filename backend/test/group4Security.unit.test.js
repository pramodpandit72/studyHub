import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import env from '../src/config/env.js';
import { isAllowedOrigin } from '../src/config/cors.js';
import User from '../src/models/User.js';
import SignupVerification from '../src/models/SignupVerification.js';
import emailService from '../src/services/email.service.js';
import {
  signup,
  resendSignupOtp,
  forgotPassword,
  verifyResetCode,
  resetPassword,
} from '../src/controllers/auth.controller.js';
import { protect, generateToken } from '../src/middleware/auth.middleware.js';

const makeMockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  return res;
};

test('Group 4 CORS exact domain enforcement', () => {
  const opts = { nodeEnv: 'production', clientUrl: 'https://custom.studyhub.online' };
  assert.equal(isAllowedOrigin('https://studyhub.online', opts), true);
  assert.equal(isAllowedOrigin('https://www.studyhub.online', opts), true);
  assert.equal(isAllowedOrigin('https://custom.studyhub.online', opts), true);

  // Blocked in production
  assert.equal(isAllowedOrigin('https://evil.vercel.app', opts), false);
  assert.equal(isAllowedOrigin('https://evil-studyhub.online', opts), false);
  assert.equal(isAllowedOrigin('https://evil.studyhub.online', opts), false);
  assert.equal(isAllowedOrigin('http://localhost:5173', opts), false);
  assert.equal(isAllowedOrigin('http://127.0.0.1:5173', opts), false);
  assert.equal(isAllowedOrigin('https://evil-localhost.com', opts), false);

  // Allowed in development only (strict hostname match)
  const devOpts = { nodeEnv: 'development', clientUrl: '' };
  assert.equal(isAllowedOrigin('http://localhost:5173', devOpts), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:3000', devOpts), true);
  assert.equal(isAllowedOrigin('https://evil-localhost.com', devOpts), false);
  assert.equal(isAllowedOrigin('https://evil.vercel.app', devOpts), false);
});

test('Group 4 Email failure returns HTTP 502 and cleans up pending/reset state', async () => {
  const origUserFindOne = User.findOne;
  const origVerifyCreate = SignupVerification.create;
  const origVerifyDeleteMany = SignupVerification.deleteMany;
  const origVerifyFindOne = SignupVerification.findOne;
  const origSendOtp = emailService.sendSignupOtpEmail;
  const origSendReset = emailService.sendPasswordResetEmail;

  try {
    let deletedPending = false;
    User.findOne = async () => null;
    SignupVerification.deleteMany = async () => { deletedPending = true; };
    SignupVerification.create = async (doc) => doc;
    emailService.sendSignupOtpEmail = async () => ({ sent: false, error: 'SMTP down' });

    const resSignup = makeMockRes();
    await signup(
      {
        body: {
          name: 'Test User',
          email: 'fail@gmail.com',
          age: 22,
          role: 'Student',
          password: 'StrongPassword#2026',
        },
      },
      resSignup
    );
    assert.equal(resSignup.statusCode, 502);
    assert.equal(resSignup.body.success, false);
    assert.equal(deletedPending, true);

    // resendSignupOtp email failure
    SignupVerification.findOne = async () => ({
      email: 'fail@gmail.com',
      lastResendAt: new Date(Date.now() - 120000),
      signupData: { name: 'Test User' },
      save: async () => {},
    });
    const resResend = makeMockRes();
    await resendSignupOtp({ body: { email: 'fail@gmail.com' } }, resResend);
    assert.equal(resResend.statusCode, 502);
    assert.equal(resResend.body.success, false);

    // forgotPassword email failure clears reset fields
    let savedUser = false;
    const fakeUser = {
      name: 'Existing',
      email: 'existing@gmail.com',
      resetPasswordToken: undefined,
      resetPasswordExpires: undefined,
      resetPasswordAttempts: 0,
      save: async () => { savedUser = true; },
    };
    User.findOne = async () => fakeUser;
    emailService.sendPasswordResetEmail = async () => ({ sent: false, error: 'API error' });

    const resForgot = makeMockRes();
    await forgotPassword({ body: { email: 'existing@gmail.com' } }, resForgot);
    assert.equal(resForgot.statusCode, 502);
    assert.equal(savedUser, true);
    assert.equal(fakeUser.resetPasswordToken, undefined);
    assert.equal(fakeUser.resetPasswordExpires, undefined);
  } finally {
    User.findOne = origUserFindOne;
    SignupVerification.create = origVerifyCreate;
    SignupVerification.deleteMany = origVerifyDeleteMany;
    SignupVerification.findOne = origVerifyFindOne;
    emailService.sendSignupOtpEmail = origSendOtp;
    emailService.sendPasswordResetEmail = origSendReset;
  }
});

test('Group 4 Password reset hides email existence and invalidates old tokens', async () => {
  const origFindOne = User.findOne;
  const origFindById = User.findById;

  try {
    const code = '654321';
    const hashed = crypto.createHash('sha256').update(code).digest('hex');

    // Non-existent user vs wrong code return identical 400 status & message
    User.findOne = () => ({ select: async () => null });
    const resMissingVerify = makeMockRes();
    await verifyResetCode({ body: { email: 'ghost@gmail.com', code } }, resMissingVerify);
    const resMissingReset = makeMockRes();
    await resetPassword(
      { body: { email: 'ghost@gmail.com', code, newPassword: 'NewStrongPassword#9' } },
      resMissingReset
    );

    const mockUser = {
      _id: '507f1f77bcf86cd799439011',
      email: 'real@gmail.com',
      password: 'old-password',
      resetPasswordToken: hashed,
      resetPasswordExpires: new Date(Date.now() + 10 * 60 * 1000),
      resetPasswordAttempts: 0,
      tokenVersion: 0,
      passwordChangedAt: undefined,
      save: async () => {},
    };
    User.findOne = () => ({ select: async () => mockUser });

    const resWrongVerify = makeMockRes();
    await verifyResetCode({ body: { email: 'real@gmail.com', code: '000000' } }, resWrongVerify);
    const resWrongReset = makeMockRes();
    await resetPassword(
      { body: { email: 'real@gmail.com', code: '000000', newPassword: 'NewStrongPassword#9' } },
      resWrongReset
    );

    assert.equal(resMissingVerify.statusCode, 400);
    assert.equal(resWrongVerify.statusCode, 400);
    assert.equal(resMissingVerify.body.message, resWrongVerify.body.message);
    assert.equal(resMissingReset.statusCode, 400);
    assert.equal(resWrongReset.statusCode, 400);
    assert.equal(resMissingReset.body.message, resWrongReset.body.message);

    // Issue old token BEFORE reset
    const oldToken = generateToken(mockUser._id, mockUser.tokenVersion);
    assert.equal(jwt.verify(oldToken, env.JWT_SECRET).tv, 0);

    // Reset succeeds and increments tokenVersion
    const resOkReset = makeMockRes();
    await resetPassword(
      { body: { email: 'real@gmail.com', code, newPassword: 'NewStrongPassword#9' } },
      resOkReset
    );
    assert.equal(resOkReset.statusCode, 200);
    assert.equal(mockUser.tokenVersion, 1);
    assert.equal(mockUser.resetPasswordToken, undefined);
    assert.ok(mockUser.passwordChangedAt instanceof Date);

    // protect() rejects old token and accepts new token
    User.findById = () => ({ select: async () => mockUser });
    let nextCalled = false;
    const resOldAuth = makeMockRes();
    await protect({ headers: { authorization: `Bearer ${oldToken}` }, cookies: {} }, resOldAuth, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(resOldAuth.statusCode, 401);

    const newToken = generateToken(mockUser._id, mockUser.tokenVersion);
    const resNewAuth = makeMockRes();
    await protect({ headers: { authorization: `Bearer ${newToken}` }, cookies: {} }, resNewAuth, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
  } finally {
    User.findOne = origFindOne;
    User.findById = origFindById;
  }
});

test('Group 4 DB tests never fall back to env.MONGO_URI or studyhub db', () => {
  for (const relPath of ['test/rrbMockTest.unit.test.js', 'test/check-all-apis.mjs', 'test-suite.js']) {
    const testFile = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
    assert.ok(!testFile.includes('env.MONGO_URI'), `${relPath} must not connect using env.MONGO_URI`);
    assert.ok(!testFile.includes("dbName: 'studyhub'"), `${relPath} must not target live studyhub database`);
    assert.ok(testFile.includes('env.MONGO_TEST_URI'), `${relPath} must require separate MONGO_TEST_URI`);
    assert.ok(testFile.includes("dbName: 'studyhub_test'"), `${relPath} must use separate studyhub_test dbName`);
  }
});
