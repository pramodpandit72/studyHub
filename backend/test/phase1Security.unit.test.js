import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { setupMeetingSocket } from '../src/socket/meeting.socket.js';
import {
  saveSessionAnswer,
  recordSessionActivity,
  submitMockTest,
  computeServerRemainingSeconds,
  SUBMIT_GRACE_MS,
} from '../src/controllers/mockTest.controller.js';
import MockTest from '../src/models/MockTest.js';
import MockTestAttempt from '../src/models/MockTestAttempt.js';

// Lightweight in-memory mock Socket.IO server & sockets (zero DB / .env touch)
const createMockIo = () => {
  const socketsMap = new Map();
  const emitted = [];
  const handlers = {};

  const recordEmit = (target, event, payload) => {
    emitted.push({ target, event, payload });
  };

  const io = {
    sockets: { sockets: socketsMap },
    use: () => {},
    on: (ev, fn) => {
      handlers[ev] = fn;
    },
    to: (target) => ({
      emit: (event, payload) => recordEmit(target, event, payload),
    }),
    connectSocket: (id, user) => {
      const sockHandlers = {};
      const sockEmits = [];
      const joinedRooms = new Set();
      const socket = {
        id,
        user,
        connected: true,
        handshake: { auth: {} },
        on: (ev, fn) => {
          sockHandlers[ev] = fn;
        },
        emit: (event, payload) => {
          sockEmits.push({ event, payload });
        },
        join: (room) => joinedRooms.add(room),
        leave: (room) => joinedRooms.delete(room),
        to: (target) => ({
          emit: (event, payload) => recordEmit(`except:${id}->${target}`, event, payload),
        }),
        trigger: async (ev, payload) => {
          if (sockHandlers[ev]) {
            await sockHandlers[ev](payload);
          }
        },
        _emits: sockEmits,
        _rooms: joinedRooms,
      };
      socketsMap.set(id, socket);
      handlers.connection?.(socket);
      return socket;
    },
    _emitted: emitted,
  };

  return io;
};

const createMockMeetingModel = (meetingsById) => {
  const makeQuery = (doc) => ({
    select: () => makeQuery(doc),
    populate: () => makeQuery(doc),
    lean: async () => doc || null,
    then: (resolve, reject) => Promise.resolve(doc || null).then(resolve, reject),
  });

  const updates = [];
  const model = {
    updates,
    findById: (id) => {
      const found = meetingsById.find((m) => m._id.toString() === String(id));
      return makeQuery(found);
    },
    findOne: (filter) => {
      const code = filter?.meetingCode?.toUpperCase?.();
      const found = meetingsById.find((m) => m.meetingCode.toUpperCase() === code);
      return makeQuery(found);
    },
    findByIdAndUpdate: async (id, update) => {
      updates.push({ id: String(id), update });
      const found = meetingsById.find((m) => m._id.toString() === String(id));
      if (found && update?.$pull?.participants?.user) {
        const uid = String(update.$pull.participants.user);
        found.participants = found.participants.filter((p) => String(p.user) !== uid);
      }
      if (found && update?.$addToSet?.removedUsers) {
        const uid = String(update.$addToSet.removedUsers);
        found.removedUsers = found.removedUsers || [];
        if (!found.removedUsers.some((r) => String(r) === uid)) {
          found.removedUsers.push(uid);
        }
      }
      return found;
    },
  };
  return model;
};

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

const oid = () => new mongoose.Types.ObjectId().toString();

test('Phase 1 Socket Security & Crash Protection (mocked, offline)', async (t) => {
  await t.test('join-room rejects dual identifiers, ended/cancelled meetings, non-admitted users, removed users, and full rooms', async () => {
    const hostId = oid();
    const guestId = oid();
    const outsiderId = oid();
    const removedId = oid();
    const liveId = oid();
    const endedId = oid();

    const meetings = [
      {
        _id: liveId,
        host: hostId,
        meetingCode: 'LIVE01',
        status: 'live',
        maxParticipants: 2,
        waitingRoom: false,
        participantPermissions: { canShareScreen: true, canChat: false, canUnmute: false, canEnableCamera: false },
        participants: [{ user: hostId, role: 'host' }, { user: guestId, role: 'participant' }],
        waitingList: [],
        removedUsers: [removedId],
      },
      {
        _id: endedId,
        host: hostId,
        meetingCode: 'END001',
        status: 'completed',
        maxParticipants: 10,
        participants: [{ user: hostId, role: 'host' }],
        removedUsers: [],
      },
    ];

    const MeetingModel = createMockMeetingModel(meetings);
    const io = createMockIo();
    setupMeetingSocket(io, {
      skipAuth: true,
      MeetingModel,
      attendanceService: { recordJoin: async () => {}, recordLeave: async () => {}, finalizeMeetingAttendance: async () => {} },
      activeRooms: new Map(),
      activePolls: new Map(),
    });

    const hostSock = io.connectSocket('s-host', { _id: hostId, name: 'Host', role: 'Teacher' });
    const outsiderSock = io.connectSocket('s-out', { _id: outsiderId, name: 'Outsider', role: 'Student' });
    const removedSock = io.connectSocket('s-rem', { _id: removedId, name: 'Removed', role: 'Student' });

    // Dual identifier rejected
    await hostSock.trigger('join-room', { meetingId: liveId, meetingCode: 'LIVE01' });
    assert.ok(hostSock._emits.some((e) => e.event === 'join-rejected'));

    // Ended meeting rejected
    await hostSock.trigger('join-room', { meetingCode: 'END001' });
    assert.equal(hostSock._emits.filter((e) => e.event === 'join-rejected').length, 2);

    // Non-admitted outsider rejected
    await outsiderSock.trigger('join-room', { meetingCode: 'LIVE01' });
    assert.ok(outsiderSock._emits.some((e) => e.event === 'join-rejected'));

    // Removed user rejected
    await removedSock.trigger('join-room', { meetingCode: 'LIVE01' });
    assert.ok(removedSock._emits.some((e) => e.event === 'join-rejected'));

    // Host allowed with single canonical identifier, derives room state server-side
    hostSock._emits.length = 0;
    await hostSock.trigger('join-room', { meetingCode: 'live01' });
    assert.equal(hostSock.currentRoomId, 'LIVE01');
    assert.equal(hostSock.currentMeetingId, liveId);
    assert.ok(hostSock._emits.some((e) => e.event === 'room-permissions' && e.payload.isHost === true));

    // Room capacity enforced (maxParticipants = 2; host + guest admitted, extra 3rd user rejected)
    const extraId = oid();
    meetings[0].participants.push({ user: extraId, role: 'participant' });
    const guestSock = io.connectSocket('s-guest', { _id: guestId, name: 'Guest', role: 'Student' });
    const extraSock = io.connectSocket('s-extra', { _id: extraId, name: 'Extra', role: 'Student' });
    await guestSock.trigger('join-room', { meetingCode: 'LIVE01' });
    assert.equal(guestSock.currentRoomId, 'LIVE01');
    await extraSock.trigger('join-room', { meetingCode: 'LIVE01' });
    assert.ok(extraSock._emits.some((e) => e.event === 'join-rejected' && /full/i.test(e.payload.message)));
  });

  await t.test('bad/missing payloads never crash any socket handler', async () => {
    const io = createMockIo();
    setupMeetingSocket(io, {
      skipAuth: true,
      MeetingModel: createMockMeetingModel([]),
      attendanceService: { recordJoin: async () => {}, recordLeave: async () => {}, finalizeMeetingAttendance: async () => {} },
      activeRooms: new Map(),
      activePolls: new Map(),
    });
    const sock = io.connectSocket('s-bad', { _id: oid(), name: 'Bad', role: 'Student' });
    const events = [
      'join-room', 'join-waiting-room', 'host-admit-user', 'host-deny-user',
      'offer', 'answer', 'ice-candidate', 'audio-offer', 'audio-answer', 'audio-ice-candidate',
      'toggle-audio', 'toggle-video', 'screen-share-started', 'screen-share-stopped',
      'screen-share-frame', 'camera-frame', 'mute-participant', 'request-unmute',
      'set-screen-share-permission', 'set-room-permissions', 'host-stop-screen-share',
      'remove-participant', 'send-message', 'create-poll', 'vote-poll', 'end-poll',
      'publish-poll-result', 'end-meeting', 'leave-room',
    ];
    for (const ev of events) {
      await sock.trigger(ev, undefined);
      await sock.trigger(ev, null);
      await sock.trigger(ev, 'not-an-object');
      await sock.trigger(ev, []);
    }
    assert.ok(true);
  });

  await t.test('signaling & host actions reject cross-room targets, remove updates DB, permissions enforced', async () => {
    const hostA = oid();
    const userA = oid();
    const hostB = oid();
    const meetingA = {
      _id: oid(),
      host: hostA,
      meetingCode: 'ROOMAA',
      status: 'live',
      maxParticipants: 10,
      participantPermissions: { canShareScreen: true, canChat: false, canUnmute: false, canEnableCamera: false },
      participants: [{ user: hostA, role: 'host' }, { user: userA, role: 'participant' }],
      removedUsers: [],
    };
    const meetingB = {
      _id: oid(),
      host: hostB,
      meetingCode: 'ROOMBB',
      status: 'live',
      maxParticipants: 10,
      participantPermissions: { canShareScreen: true, canChat: true, canUnmute: true, canEnableCamera: true },
      participants: [{ user: hostB, role: 'host' }],
      removedUsers: [],
    };

    const MeetingModel = createMockMeetingModel([meetingA, meetingB]);
    const io = createMockIo();
    setupMeetingSocket(io, {
      skipAuth: true,
      MeetingModel,
      attendanceService: { recordJoin: async () => {}, recordLeave: async () => {}, finalizeMeetingAttendance: async () => {} },
      activeRooms: new Map(),
      activePolls: new Map(),
    });

    const sockHostA = io.connectSocket('ha', { _id: hostA, name: 'HostA', role: 'Teacher' });
    const sockUserA = io.connectSocket('ua', { _id: userA, name: 'UserA', role: 'Student' });
    const sockHostB = io.connectSocket('hb', { _id: hostB, name: 'HostB', role: 'Teacher' });

    await sockHostA.trigger('join-room', { meetingCode: 'ROOMAA' });
    await sockUserA.trigger('join-room', { meetingCode: 'ROOMAA' });
    await sockHostB.trigger('join-room', { meetingCode: 'ROOMBB' });

    io._emitted.length = 0;

    // Cross-room offer & host mute MUST be blocked
    await sockHostA.trigger('offer', { to: 'hb', offer: { sdp: 'fake' } });
    await sockHostA.trigger('mute-participant', { roomId: 'ROOMAA', targetSocketId: 'hb' });
    await sockHostA.trigger('remove-participant', { roomId: 'ROOMAA', targetSocketId: 'hb' });
    assert.equal(io._emitted.filter((e) => e.target === 'hb').length, 0);

    // Permissions enforced for non-host in ROOMAA
    await sockUserA.trigger('send-message', { roomId: 'ROOMAA', message: 'blocked chat' });
    assert.equal(io._emitted.filter((e) => e.event === 'new-message').length, 0);

    await sockUserA.trigger('toggle-audio', { roomId: 'ROOMAA', enabled: true });
    assert.ok(sockUserA._emits.some((e) => e.event === 'force-mute'));

    await sockUserA.trigger('toggle-video', { roomId: 'ROOMAA', enabled: true });
    assert.ok(sockUserA._emits.some((e) => e.event === 'force-camera-off'));

    // Removing userA updates DB (pulls from participants, adds to removedUsers)
    await sockHostA.trigger('remove-participant', { roomId: 'ROOMAA', targetSocketId: 'ua' });
    assert.ok(meetingA.removedUsers.includes(userA));
    assert.equal(meetingA.participants.some((p) => String(p.user) === userA), false);
    assert.ok(MeetingModel.updates.length >= 1);
  });
});

test('Phase 1 Mock Test Server-Authoritative Timing (mocked, offline)', async (t) => {
  const origAttemptFindOne = MockTestAttempt.findOne;
  const origTestFindById = MockTest.findById;

  t.afterEach(() => {
    MockTestAttempt.findOne = origAttemptFindOne;
    MockTest.findById = origTestFindById;
  });

  await t.test('recordSessionActivity ignores spoofed remainingSeconds on session_interrupted', async () => {
    const now = Date.now();
    const fakeSession = {
      _id: oid(),
      durationMinutes: 15,
      startedAt: new Date(now - 600_000),
      deadline: new Date(now + 120_000), // 120s left on server
      status: 'in_progress',
      isPaused: false,
      activityEvents: [],
      save: async () => {},
    };
    MockTestAttempt.findOne = () => ({ sort: async () => fakeSession });

    const req = {
      params: { id: oid() },
      user: { _id: oid() },
      body: { type: 'session_interrupted', remainingSeconds: 99999 },
    };
    const res = makeMockRes();
    await recordSessionActivity(req, res);

    assert.equal(res.statusCode, 200);
    assert.ok(fakeSession.remainingSecondsAtPause <= 125 && fakeSession.remainingSecondsAtPause >= 115);
    assert.equal(computeServerRemainingSeconds(fakeSession, now), 120);
  });

  await t.test('saveSessionAnswer rejects answers while paused or past deadline', async () => {
    const pausedSession = {
      _id: oid(),
      isPaused: true,
      status: 'interrupted',
      deadline: new Date(Date.now() + 60_000),
      savedAnswers: {},
      markModified: () => {},
      save: async () => {},
    };
    MockTestAttempt.findOne = () => ({ sort: async () => pausedSession });

    const resPaused = makeMockRes();
    await saveSessionAnswer(
      { params: { id: oid() }, user: { _id: oid() }, body: { questionIndex: 0, selectedOption: 1 } },
      resPaused
    );
    assert.equal(resPaused.statusCode, 400);

    const expiredSession = {
      _id: oid(),
      isPaused: false,
      status: 'in_progress',
      deadline: new Date(Date.now() - 10_000),
      savedAnswers: {},
      markModified: () => {},
      save: async () => {},
    };
    MockTestAttempt.findOne = () => ({ sort: async () => expiredSession });

    const resExpired = makeMockRes();
    await saveSessionAnswer(
      { params: { id: oid() }, user: { _id: oid() }, body: { questionIndex: 0, selectedOption: 1 } },
      resExpired
    );
    assert.equal(resExpired.statusCode, 400);
  });

  await t.test('submitMockTest after deadline + grace window scores ONLY previously savedAnswers', async () => {
    const fakeTest = {
      _id: oid(),
      title: 'Mock',
      category: 'SSC',
      durationMinutes: 10,
      totalMarks: 4,
      passingPercentage: 50,
      questions: [
        { questionText: 'Q1', options: ['a', 'b'], correctOptionIndex: 0, marks: 2, negativeMarks: 0 },
        { questionText: 'Q2', options: ['a', 'b'], correctOptionIndex: 1, marks: 2, negativeMarks: 0 },
      ],
    };
    const lateSession = {
      _id: oid(),
      status: 'in_progress',
      isPaused: false,
      durationMinutes: 10,
      startedAt: new Date(Date.now() - 620_000),
      deadline: new Date(Date.now() - (SUBMIT_GRACE_MS + 10_000)),
      savedAnswers: { 0: 0 }, // only Q1 saved (2 marks)
      activityEvents: [],
      save: async () => {},
    };
    MockTest.findById = async () => fakeTest;
    MockTestAttempt.findOne = () => ({ sort: async () => lateSession });

    const res = makeMockRes();
    // Attacker tries to submit Q2 answer after deadline + grace
    await submitMockTest(
      { params: { id: fakeTest._id }, user: { _id: oid() }, body: { answers: { 0: 0, 1: 1 } } },
      res
    );

    assert.equal(res.statusCode, 201);
    assert.equal(lateSession.status, 'expired');
    assert.equal(lateSession.score, 2); // ONLY Q1 scored; late Q2 ignored!
    assert.equal(lateSession.unattemptedCount, 1);
  });
});
