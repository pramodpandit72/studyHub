import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { setupMeetingSocket } from '../src/socket/meeting.socket.js';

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

const createMockMeetingModel = (meetings) => {
  const makeQuery = (doc) => ({
    select: () => makeQuery(doc),
    populate: () => makeQuery(doc),
    lean: async () => doc || null,
    then: (resolve, reject) => Promise.resolve(doc || null).then(resolve, reject),
  });
  return {
    findById: (id) => makeQuery(meetings.find((m) => m._id.toString() === String(id))),
    findOne: (filter) => {
      const code = filter?.meetingCode?.toUpperCase?.();
      return makeQuery(meetings.find((m) => m.meetingCode.toUpperCase() === code));
    },
    findByIdAndUpdate: async () => null,
  };
};

test('Group 3 Screen Sharing — Single Presenter Lock & Lifecycle (mocked, offline)', async (t) => {
  const hostId = new mongoose.Types.ObjectId();
  const userAId = new mongoose.Types.ObjectId();
  const userBId = new mongoose.Types.ObjectId();
  const lateId = new mongoose.Types.ObjectId();
  const meetingId = new mongoose.Types.ObjectId();
  const roomCode = 'SHR123';

  const meeting = {
    _id: meetingId,
    meetingCode: roomCode,
    host: hostId,
    status: 'live',
    maxParticipants: 10,
    participants: [
      { user: userAId, role: 'participant' },
      { user: userBId, role: 'participant' },
      { user: lateId, role: 'participant' },
    ],
    waitingRoom: false,
    removedUsers: [],
    participantPermissions: {
      canShareScreen: true,
      canChat: true,
      canUnmute: true,
      canEnableCamera: true,
    },
  };

  const rooms = new Map();
  const io = createMockIo();
  const attendanceService = {
    recordJoin: async () => {},
    recordLeave: async () => {},
    finalizeMeetingAttendance: async () => {},
  };

  setupMeetingSocket(io, {
    skipAuth: true,
    MeetingModel: createMockMeetingModel([meeting]),
    attendanceService,
    activeRooms: rooms,
    activePolls: new Map(),
  });

  const host = io.connectSocket('s-host', { _id: hostId, name: 'Host', role: 'Teacher' });
  const userA = io.connectSocket('s-a', { _id: userAId, name: 'Alice', role: 'Student' });
  const userB = io.connectSocket('s-b', { _id: userBId, name: 'Bob', role: 'Student' });
  await host.trigger('join-room', { meetingCode: roomCode });
  await userA.trigger('join-room', { meetingCode: roomCode });
  await userB.trigger('join-room', { meetingCode: roomCode });

  await t.test('grants screen share to first requester and blocks second requester (no hijack)', async () => {
    io._emitted.length = 0;
    await userA.trigger('request-screen-share', { roomId: roomCode });
    assert.ok(userA._emits.some((e) => e.event === 'screen-share-approved'));
    assert.ok(
      io._emitted.some((e) => e.target === roomCode && e.event === 'screen-share-started' && e.payload.socketId === 's-a')
    );

    // Second user attempts both request-screen-share AND direct screen-share-started
    userB._emits.length = 0;
    await userB.trigger('request-screen-share', { roomId: roomCode });
    assert.ok(userB._emits.some((e) => e.event === 'screen-share-denied'));
    assert.ok(!userB._emits.some((e) => e.event === 'screen-share-approved'));

    userB._emits.length = 0;
    await userB.trigger('screen-share-started', { roomId: roomCode });
    assert.ok(userB._emits.some((e) => e.event === 'screen-share-denied'));
    assert.equal(rooms.get(roomCode).activeScreenSharer.socketId, 's-a');
  });

  await t.test('late joiner receives activeScreenSharer on room-joined', async () => {
    const lateUser = io.connectSocket('s-late', { _id: lateId, name: 'Late', role: 'Student' });
    await lateUser.trigger('join-room', { meetingCode: roomCode });
    const joined = lateUser._emits.find((e) => e.event === 'room-joined');
    assert.ok(joined);
    assert.equal(joined.payload.activeScreenSharer?.socketId, 's-a');
  });

  await t.test('non-presenter cannot emit screen-share-stopped to clear active presenter', async () => {
    io._emitted.length = 0;
    await userB.trigger('screen-share-stopped', { roomId: roomCode });
    assert.equal(rooms.get(roomCode).activeScreenSharer.socketId, 's-a');
    assert.ok(!io._emitted.some((e) => e.event === 'screen-share-stopped'));
  });

  await t.test('stopping releases lock so another participant can share', async () => {
    io._emitted.length = 0;
    await userA.trigger('screen-share-stopped', { roomId: roomCode });
    assert.equal(rooms.get(roomCode).activeScreenSharer, null);
    assert.ok(io._emitted.some((e) => e.target === roomCode && e.event === 'screen-share-stopped' && e.payload.socketId === 's-a'));

    userB._emits.length = 0;
    await userB.trigger('request-screen-share', { roomId: roomCode });
    assert.ok(userB._emits.some((e) => e.event === 'screen-share-approved'));
    assert.equal(rooms.get(roomCode).activeScreenSharer.socketId, 's-b');
  });

  await t.test('host-stop-screen-share clears lock and notifies presenter', async () => {
    io._emitted.length = 0;
    await host.trigger('host-stop-screen-share', { roomId: roomCode, targetSocketId: 's-b' });
    assert.equal(rooms.get(roomCode).activeScreenSharer, null);
    assert.ok(io._emitted.some((e) => e.target === 's-b' && e.event === 'force-stop-screen-share'));
    assert.ok(io._emitted.some((e) => e.target === roomCode && e.event === 'screen-share-stopped' && e.payload.socketId === 's-b'));
  });

  await t.test('presenter disconnect clears active screen share lock', async () => {
    await userA.trigger('request-screen-share', { roomId: roomCode });
    assert.equal(rooms.get(roomCode).activeScreenSharer.socketId, 's-a');
    io._emitted.length = 0;
    await userA.trigger('disconnect');
    assert.equal(rooms.get(roomCode).activeScreenSharer, null);
    assert.ok(io._emitted.some((e) => e.target === roomCode && e.event === 'screen-share-stopped' && e.payload.socketId === 's-a'));
  });

  await t.test('denies screen share when canShareScreen permission is revoked', async () => {
    await host.trigger('set-screen-share-permission', { roomId: roomCode, targetSocketId: 's-b', allowed: false });
    userB._emits.length = 0;
    await userB.trigger('request-screen-share', { roomId: roomCode });
    assert.ok(userB._emits.some((e) => e.event === 'screen-share-denied'));
    assert.equal(rooms.get(roomCode).activeScreenSharer, null);
  });
});
