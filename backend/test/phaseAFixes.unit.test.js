import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  submitMockTest,
  recordSessionActivity,
} from '../src/controllers/mockTest.controller.js';
import { setupMeetingSocket } from '../src/socket/meeting.socket.js';
import MockTest from '../src/models/MockTest.js';
import MockTestAttempt from '../src/models/MockTestAttempt.js';

const oid = () => new mongoose.Types.ObjectId().toString();

const makeMockRes = () => ({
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
});

const createMockIo = () => {
  const socketsMap = new Map();
  const emitted = [];
  const handlers = {};
  const recordEmit = (target, event, payload) => emitted.push({ target, event, payload });
  return {
    sockets: { sockets: socketsMap },
    use: () => {},
    on: (ev, fn) => { handlers[ev] = fn; },
    to: (target) => ({ emit: (event, payload) => recordEmit(target, event, payload) }),
    connectSocket: (id, user) => {
      const sockHandlers = {};
      const sockEmits = [];
      const socket = {
        id,
        user,
        connected: true,
        handshake: { auth: {} },
        on: (ev, fn) => { sockHandlers[ev] = fn; },
        emit: (event, payload) => sockEmits.push({ event, payload }),
        join: () => {},
        leave: () => {},
        to: (target) => ({ emit: (event, payload) => recordEmit(`except:${id}->${target}`, event, payload) }),
        trigger: async (ev, payload) => { if (sockHandlers[ev]) await sockHandlers[ev](payload); },
        _emits: sockEmits,
      };
      socketsMap.set(id, socket);
      handlers.connection?.(socket);
      return socket;
    },
    _emitted: emitted,
  };
};

test('Phase A — MockTest & Socket Regression Tests (mocked, offline)', async (t) => {
  const origAttemptFindOne = MockTestAttempt.findOne;
  const origTestFindById = MockTest.findById;

  t.afterEach(() => {
    MockTestAttempt.findOne = origAttemptFindOne;
    MockTest.findById = origTestFindById;
  });

  await t.test('A1: repeat submitMockTest with no active session returns existing attempt and never creates/grades a new one', async () => {
    const fakeTest = {
      _id: oid(),
      title: 'Test',
      category: 'SSC',
      durationMinutes: 10,
      totalMarks: 4,
      passingPercentage: 50,
      questions: [
        { questionText: 'Q1', options: ['a', 'b'], correctOptionIndex: 0, marks: 2, negativeMarks: 0 },
        { questionText: 'Q2', options: ['a', 'b'], correctOptionIndex: 1, marks: 2, negativeMarks: 0 },
      ],
    };
    const oldSubmitted = {
      _id: oid(),
      status: 'submitted',
      score: 2,
      totalMarks: 4,
      percentage: 50,
      isPassed: true,
      correctCount: 1,
      incorrectCount: 0,
      unattemptedCount: 1,
      submittedAt: new Date(Date.now() - 60_000), // 1 minute ago (> 5s!)
      createdAt: new Date(Date.now() - 120_000),
      answers: [],
    };

    MockTest.findById = async () => fakeTest;
    MockTestAttempt.findOne = (query) => {
      const wantActive = query?.status?.$in?.includes?.('in_progress');
      return { sort: async () => (wantActive ? null : oldSubmitted) };
    };

    const res = makeMockRes();
    await submitMockTest(
      { params: { id: fakeTest._id }, user: { _id: oid() }, body: { answers: { 0: 0, 1: 1 } } },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body?.data?.attempt?._id, oldSubmitted._id);
    assert.equal(res.body?.data?.attempt?.score, 2);
  });

  await t.test('A1b: submitMockTest with no active session and no prior attempt returns 400', async () => {
    const fakeTest = {
      _id: oid(),
      title: 'Test',
      category: 'SSC',
      durationMinutes: 10,
      questions: [{ questionText: 'Q1', options: ['a', 'b'], correctOptionIndex: 0, marks: 2, negativeMarks: 0 }],
    };
    MockTest.findById = async () => fakeTest;
    MockTestAttempt.findOne = () => ({ sort: async () => null });

    const res = makeMockRes();
    await submitMockTest(
      { params: { id: fakeTest._id }, user: { _id: oid() }, body: { answers: { 0: 0 } } },
      res
    );
    assert.equal(res.statusCode, 400);
  });

  await t.test('A7: repeated session_interrupted on already-paused session preserves remainingSecondsAtPause', async () => {
    const now = Date.now();
    const originalPausedAt = new Date(now - 300_000);
    const originalExpires = new Date(now + 6 * 24 * 60 * 60 * 1000);
    const pausedSession = {
      _id: oid(),
      durationMinutes: 15,
      startedAt: new Date(now - 600_000),
      deadline: new Date(now - 60_000), // wall-clock deadline has passed while paused!
      status: 'interrupted',
      isPaused: true,
      pausedAt: originalPausedAt,
      pauseExpiresAt: originalExpires,
      remainingSecondsAtPause: 420,
      activityEvents: [],
      save: async () => {},
    };
    MockTestAttempt.findOne = () => ({ sort: async () => pausedSession });

    const res = makeMockRes();
    await recordSessionActivity(
      { params: { id: oid() }, user: { _id: oid() }, body: { type: 'session_interrupted' } },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(pausedSession.remainingSecondsAtPause, 420);
    assert.equal(pausedSession.pausedAt.getTime(), originalPausedAt.getTime());
    assert.equal(pausedSession.pauseExpiresAt.getTime(), originalExpires.getTime());
  });

  await t.test('A2: join-room emits explicit room-joined confirmation event', async () => {
    const hostId = oid();
    const meeting = {
      _id: oid(),
      host: hostId,
      meetingCode: 'JOIN01',
      status: 'live',
      maxParticipants: 10,
      participantPermissions: { canShareScreen: true, canChat: true, canUnmute: true, canEnableCamera: true },
      participants: [{ user: hostId, role: 'host' }],
      removedUsers: [],
    };
    const makeQuery = (doc) => ({
      select: () => makeQuery(doc),
      populate: () => makeQuery(doc),
      lean: async () => doc || null,
      then: (res, rej) => Promise.resolve(doc || null).then(res, rej),
    });
    const MeetingModel = {
      findOne: () => makeQuery(meeting),
      findById: () => makeQuery(meeting),
    };
    const io = createMockIo();
    setupMeetingSocket(io, {
      skipAuth: true,
      MeetingModel,
      attendanceService: { recordJoin: async () => {}, recordLeave: async () => {}, finalizeMeetingAttendance: async () => {} },
      activeRooms: new Map(),
      activePolls: new Map(),
    });

    const sock = io.connectSocket('s1', { _id: hostId, name: 'Host', role: 'Teacher' });
    await sock.trigger('join-room', { meetingCode: 'JOIN01' });

    const joined = sock._emits.find((e) => e.event === 'room-joined');
    assert.ok(joined, 'Expected server to emit room-joined confirmation');
    assert.equal(joined.payload.roomId, 'JOIN01');
    assert.equal(joined.payload.isHost, true);
  });
});
