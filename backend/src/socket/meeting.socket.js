import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import env from '../config/env.js';
import User from '../models/User.js';
import Meeting from '../models/Meeting.js';
import attendanceService from '../services/attendance.service.js';

const activeRooms = new Map(); // roomId -> { roomId, meetingId, hostUserId, maxParticipants, participants: Map, permissions, activeScreenSharer }
const activePolls = new Map();

const ALLOWED_CHAT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const ALLOWED_CHAT_EXT_REGEX = /\.(png|jpe?g|webp|gif|pdf|docx?)$/i;
const MAX_CHAT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB raw file size cap
const MAX_CHAT_DATA_URL_LEN = Math.ceil(MAX_CHAT_FILE_BYTES * 1.4) + 256;

const isPlainObject = (val) => Boolean(val && typeof val === 'object' && !Array.isArray(val));
const isNonEmptyString = (val) => typeof val === 'string' && val.trim().length > 0;
const isObjectIdString = (val) => typeof val === 'string' && mongoose.Types.ObjectId.isValid(val);

const validateChatFile = (file) => {
  if (!isPlainObject(file)) return { ok: false, reason: 'Invalid file attachment.' };
  const name = typeof file.name === 'string' ? file.name.trim() : '';
  const type = typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';
  const dataUrl = typeof file.dataUrl === 'string' ? file.dataUrl : '';
  const size = Number(file.size) || 0;

  if (!name || !dataUrl.startsWith('data:')) {
    return { ok: false, reason: 'Invalid file payload.' };
  }
  if (/\.svgz?$|\.html?$/i.test(name) || type.includes('svg') || type.includes('html')) {
    return { ok: false, reason: 'SVG and HTML files are not allowed for security reasons.' };
  }
  if (!ALLOWED_CHAT_MIME_TYPES.has(type) || !ALLOWED_CHAT_EXT_REGEX.test(name)) {
    return { ok: false, reason: 'Only PNG, JPG, WebP, GIF, PDF, DOC, and DOCX files are allowed.' };
  }
  if (!dataUrl.startsWith(`data:${type};base64,`)) {
    return { ok: false, reason: 'File content header does not match declared file type.' };
  }
  if (size > MAX_CHAT_FILE_BYTES || dataUrl.length > MAX_CHAT_DATA_URL_LEN) {
    return { ok: false, reason: 'File size exceeds the 5 MB limit.' };
  }
  return { ok: true, sanitized: { name: name.slice(0, 180), size, type, dataUrl } };
};

const extractPermissions = (meeting) => ({
  canShareScreen: meeting?.participantPermissions?.canShareScreen ?? true,
  canChat: meeting?.participantPermissions?.canChat ?? true,
  canUnmute: meeting?.participantPermissions?.canUnmute ?? true,
  canEnableCamera: meeting?.participantPermissions?.canEnableCamera ?? true,
});

const getIdString = (ref) => {
  if (!ref) return '';
  if (typeof ref === 'string') return ref;
  return (ref._id || ref).toString();
};

const isMeetingHost = (meeting, userId) => {
  if (!meeting?.host || !userId) return false;
  return getIdString(meeting.host) === userId.toString();
};

const isMeetingParticipant = (meeting, userId) => {
  if (!Array.isArray(meeting?.participants) || !userId) return false;
  const uid = userId.toString();
  return meeting.participants.some((p) => getIdString(p?.user) === uid);
};

const isMeetingRemoved = (meeting, userId) => {
  if (!Array.isArray(meeting?.removedUsers) || !userId) return false;
  const uid = userId.toString();
  return meeting.removedUsers.some((id) => getIdString(id) === uid);
};

export const setupMeetingSocket = (io, deps = {}) => {
  const UserModel = deps.UserModel || User;
  const MeetingModel = deps.MeetingModel || Meeting;
  const attendanceSvc = deps.attendanceService || attendanceService;
  const rooms = deps.activeRooms || activeRooms;
  const polls = deps.activePolls || activePolls;

  if (!deps.skipAuth) {
    io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
        if (!token) return next(new Error('Authentication required'));

        const decoded = jwt.verify(token, env.JWT_SECRET);
        const user = await UserModel.findById(decoded.id).select('-password').lean();
        if (!user) return next(new Error('User not found'));
        if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
          return next(new Error('Authentication failed'));
        }

        socket.user = user;
        next();
      } catch (error) {
        next(new Error('Authentication failed'));
      }
    });
  }

  io.on('connection', (socket) => {
    const userIdStr = socket.user?._id?.toString?.() || '';
    const userName = socket.user?.name || 'User';
    console.log(`User connected: ${userName} (${socket.id})`);

    const safeOn = (event, handler) => {
      socket.on(event, async (rawPayload) => {
        try {
          const payload = isPlainObject(rawPayload) ? rawPayload : {};
          await handler(payload);
        } catch (err) {
          console.error(`Socket handler error [${event}]:`, err?.message || err);
          socket.emit('error-message', { message: 'Unable to process request right now.' });
        }
      });
    };

    const getCurrentRoom = () => {
      if (!socket.currentRoomId) return null;
      const room = rooms.get(socket.currentRoomId);
      if (!room || !room.participants.has(socket.id)) return null;
      return room;
    };

    const resolveAuthorizedRoom = (requestedRoomId) => {
      const room = getCurrentRoom();
      if (!room) return null;
      if (requestedRoomId !== undefined && requestedRoomId !== room.roomId) {
        return null;
      }
      return room;
    };

    const verifyHost = (requestedRoomId) => {
      const room = resolveAuthorizedRoom(requestedRoomId);
      if (!room) return null;
      if (!room.hostUserId || room.hostUserId !== userIdStr) return null;
      return room;
    };

    const isTargetInRoom = (room, targetSocketId) => {
      if (!room || !isNonEmptyString(targetSocketId)) return false;
      return room.participants.has(targetSocketId);
    };

    const findTargetSocketInRoom = (room, targetId) => {
      if (!room || !isNonEmptyString(targetId)) return null;
      if (room.participants.has(targetId)) {
        return io.sockets.sockets.get(targetId) || null;
      }
      for (const [sid, p] of room.participants.entries()) {
        if (p.userId === targetId) {
          return io.sockets.sockets.get(sid) || null;
        }
      }
      return null;
    };

    const emitWaitingListToHost = async (roomId, meetingId) => {
      const room = rooms.get(roomId);
      if (!room) return;
      try {
        const query = isObjectIdString(meetingId)
          ? MeetingModel.findById(meetingId)
          : MeetingModel.findOne({ meetingCode: String(roomId).toUpperCase() });
        const mtg = await query.select('waitingList').populate('waitingList.user', 'name role').lean();
        const waitingUsers = (mtg?.waitingList || []).map((w) => ({
          userId: getIdString(w.user),
          name: w.user?.name || 'Participant',
          role: w.user?.role || 'Participant',
          requestedAt: w.requestedAt,
        }));
        for (const [sid, p] of room.participants.entries()) {
          if (p.isHost) {
            io.to(sid).emit('waiting-list-updated', waitingUsers);
          }
        }
      } catch (err) {
        console.warn('Error fetching waiting list:', err.message);
      }
    };

    const rejectJoin = (reason) => {
      socket.emit('join-rejected', { message: reason });
      socket.emit('error-message', { message: reason });
    };

    // Load meeting strictly by ONE identifier (never trust both meetingId & meetingCode separately).
    const loadMeetingBySingleIdentifier = async ({ meetingCode, meetingId }) => {
      const hasCode = isNonEmptyString(meetingCode);
      const hasId = isNonEmptyString(meetingId);

      if (hasCode && hasId) {
        return { error: 'Provide either meetingCode or meetingId, not both.' };
      }
      if (!hasCode && !hasId) {
        return { error: 'A valid meeting code or meeting ID is required.' };
      }

      let meeting = null;
      if (hasCode) {
        const normalizedCode = meetingCode.trim().toUpperCase();
        if (!/^[A-Z0-9]{4,12}$/.test(normalizedCode)) {
          return { error: 'Invalid meeting code format.' };
        }
        meeting = await MeetingModel.findOne({ meetingCode: normalizedCode })
          .select('host meetingCode status maxParticipants participants waitingRoom participantPermissions removedUsers')
          .lean();
      } else {
        if (!isObjectIdString(meetingId)) {
          return { error: 'Invalid meeting ID format.' };
        }
        meeting = await MeetingModel.findById(meetingId)
          .select('host meetingCode status maxParticipants participants waitingRoom participantPermissions removedUsers')
          .lean();
      }

      if (!meeting) return { error: 'Meeting not found.' };
      return { meeting };
    };

    safeOn('join-room', async ({ meetingId, meetingCode, initialAudio = false, initialVideo = false }) => {
      if (!userIdStr) {
        rejectJoin('Authentication required.');
        return;
      }

      const { meeting, error } = await loadMeetingBySingleIdentifier({ meetingCode, meetingId });
      if (error || !meeting) {
        rejectJoin(error || 'Meeting not found.');
        return;
      }

      if (meeting.status === 'completed') {
        rejectJoin('This meeting has already ended.');
        return;
      }
      if (meeting.status === 'cancelled') {
        rejectJoin('This meeting has been cancelled.');
        return;
      }

      const serverIsHost = isMeetingHost(meeting, userIdStr);
      const serverIsAdmitted = serverIsHost || isMeetingParticipant(meeting, userIdStr);

      if (!serverIsHost && isMeetingRemoved(meeting, userIdStr)) {
        rejectJoin('You have been removed from this meeting.');
        return;
      }

      if (!serverIsAdmitted) {
        rejectJoin('Please join the meeting first before entering the room.');
        return;
      }

      // Derive canonical roomId, meetingId, and isHost strictly on the server
      const roomId = meeting.meetingCode.toUpperCase();
      const canonicalMeetingId = meeting._id.toString();
      const hostUserId = getIdString(meeting.host);
      const maxParticipants = Number(meeting.maxParticipants) || 50;

      if (!rooms.has(roomId)) {
        rooms.set(roomId, {
          roomId,
          meetingId: canonicalMeetingId,
          hostUserId,
          maxParticipants,
          participants: new Map(),
          permissions: extractPermissions(meeting),
          activeScreenSharer: null,
        });
      }

      const room = rooms.get(roomId);
      room.meetingId = canonicalMeetingId;
      room.hostUserId = hostUserId;
      room.maxParticipants = maxParticipants;

      // Cleanup stale/previous sockets for this same user before checking room capacity
      for (const [prevSocketId, p] of room.participants) {
        if (p.userId === userIdStr && prevSocketId !== socket.id) {
          const prevSocket = io.sockets.sockets.get(prevSocketId);
          if (!prevSocket || !prevSocket.connected) {
            room.participants.delete(prevSocketId);
            socket.to(roomId).emit('participant-left', { socketId: prevSocketId });
          }
        }
      }

      // Enforce maxParticipants strictly (count distinct users currently in the room)
      const activeUserIds = new Set([...room.participants.values()].map((p) => p.userId));
      if (!activeUserIds.has(userIdStr) && activeUserIds.size >= room.maxParticipants) {
        rejectJoin('This meeting room is full.');
        return;
      }

      // Leave previous room cleanly if switching rooms
      if (socket.currentRoomId && socket.currentRoomId !== roomId) {
        socket.leave(socket.currentRoomId);
      }

      socket.join(roomId);
      socket.currentRoomId = roomId;
      socket.currentMeetingId = canonicalMeetingId;

      const canShareScreen = serverIsHost ? true : Boolean(room.permissions.canShareScreen);
      const canChat = serverIsHost ? true : Boolean(room.permissions.canChat);
      const canUnmute = serverIsHost ? true : Boolean(room.permissions.canUnmute);
      const canEnableCamera = serverIsHost ? true : Boolean(room.permissions.canEnableCamera);

      const participant = {
        userId: userIdStr,
        name: userName,
        role: serverIsHost ? 'host' : socket.user.role,
        socketId: socket.id,
        audio: canUnmute ? Boolean(initialAudio) : false,
        video: canEnableCamera ? Boolean(initialVideo) : false,
        isHost: serverIsHost,
        canShareScreen,
        canChat,
        canUnmute,
        canEnableCamera,
      };

      room.participants.set(socket.id, participant);

      try {
        await attendanceSvc.recordJoin(canonicalMeetingId, socket.user._id);
      } catch (e) {
        console.warn('Record join error:', e.message);
      }

      // Notify existing users of new join
      socket.to(roomId).emit('user-joined', {
        socketId: socket.id,
        user: participant,
      });

      // Send authoritative join confirmation + participant list + room state
      socket.emit('room-joined', {
        roomId,
        meetingId: canonicalMeetingId,
        socketId: socket.id,
        permissions: room.permissions,
        activeScreenSharer: room.activeScreenSharer,
        isHost: serverIsHost,
      });
      const participantsList = Array.from(room.participants.values());
      socket.emit('room-participants', participantsList);
      socket.emit('room-permissions', {
        roomId,
        meetingId: canonicalMeetingId,
        permissions: room.permissions,
        activeScreenSharer: room.activeScreenSharer,
        isHost: serverIsHost,
      });

      if (polls.has(roomId)) {
        socket.emit('active-poll', polls.get(roomId));
      }

      if (serverIsHost) {
        await emitWaitingListToHost(roomId, canonicalMeetingId);
      }
    });

    // Waiting Room: Participant joins waiting channel while awaiting host admission
    safeOn('join-waiting-room', async ({ meetingCode, meetingId }) => {
      const { meeting, error } = await loadMeetingBySingleIdentifier({ meetingCode, meetingId });
      if (error || !meeting) {
        socket.emit('error-message', { message: error || 'Meeting not found.' });
        return;
      }
      if (meeting.status === 'completed' || meeting.status === 'cancelled') {
        socket.emit('error-message', { message: `This meeting has ${meeting.status}.` });
        return;
      }
      if (isMeetingRemoved(meeting, userIdStr)) {
        socket.emit('waiting-denied', { userId: userIdStr });
        return;
      }
      const roomId = meeting.meetingCode.toUpperCase();
      socket.join(`waiting:${roomId}`);
      socket.waitingRoomId = roomId;
      await emitWaitingListToHost(roomId, meeting._id.toString());
    });

    // Waiting Room: Host admits a waiting participant
    safeOn('host-admit-user', async ({ roomId, userId }) => {
      const room = verifyHost(roomId);
      if (!room) {
        socket.emit('error-message', { message: 'Host permission required to admit participants.' });
        return;
      }
      if (!isObjectIdString(userId)) return;

      const mtg = await MeetingModel.findById(room.meetingId);
      if (!mtg) return;
      const idx = (mtg.waitingList || []).findIndex((w) => getIdString(w.user) === userId);
      if (idx === -1) return;

      mtg.waitingList.splice(idx, 1);
      if (Array.isArray(mtg.removedUsers)) {
        mtg.removedUsers = mtg.removedUsers.filter((id) => getIdString(id) !== userId);
      }
      if (!isMeetingParticipant(mtg, userId)) {
        mtg.participants.push({ user: userId, role: 'participant' });
      }
      await mtg.save();

      io.to(`waiting:${room.roomId}`).emit('waiting-admitted', {
        userId,
        meetingId: mtg._id.toString(),
      });
      await emitWaitingListToHost(room.roomId, mtg._id.toString());
    });

    // Waiting Room: Host denies a waiting participant
    safeOn('host-deny-user', async ({ roomId, userId }) => {
      const room = verifyHost(roomId);
      if (!room) {
        socket.emit('error-message', { message: 'Host permission required to manage waiting room.' });
        return;
      }
      if (!isObjectIdString(userId)) return;

      const mtg = await MeetingModel.findById(room.meetingId);
      if (!mtg) return;
      mtg.waitingList = (mtg.waitingList || []).filter((w) => getIdString(w.user) !== userId);
      await mtg.save();

      io.to(`waiting:${room.roomId}`).emit('waiting-denied', { userId });
      await emitWaitingListToHost(room.roomId, mtg._id.toString());
    });

    // WebRTC Signaling — sender and target MUST belong to the exact same active room
    safeOn('offer', ({ to, offer }) => {
      const room = getCurrentRoom();
      if (!room || !offer || !isTargetInRoom(room, to) || to === socket.id) return;
      io.to(to).emit('offer', { from: socket.id, offer });
    });

    safeOn('answer', ({ to, answer }) => {
      const room = getCurrentRoom();
      if (!room || !answer || !isTargetInRoom(room, to) || to === socket.id) return;
      io.to(to).emit('answer', { from: socket.id, answer });
    });

    safeOn('ice-candidate', ({ to, candidate }) => {
      const room = getCurrentRoom();
      if (!room || !candidate || !isTargetInRoom(room, to) || to === socket.id) return;
      io.to(to).emit('ice-candidate', { from: socket.id, candidate });
    });

    safeOn('audio-offer', ({ offer, targetUserId, to }) => {
      const room = getCurrentRoom();
      if (!room || !offer) return;
      const targetId = to || targetUserId;
      if (targetId) {
        const targetSocket = findTargetSocketInRoom(room, targetId);
        if (!targetSocket || targetSocket.id === socket.id) return;
        targetSocket.emit('audio-offer', {
          offer,
          from: socket.id,
          fromUserId: userIdStr,
          fromUsername: userName,
        });
      } else {
        socket.to(room.roomId).emit('audio-offer', {
          offer,
          from: socket.id,
          fromUserId: userIdStr,
          fromUsername: userName,
        });
      }
    });

    safeOn('audio-answer', ({ answer, targetUserId, to }) => {
      const room = getCurrentRoom();
      if (!room || !answer) return;
      const targetId = to || targetUserId;
      if (targetId) {
        const targetSocket = findTargetSocketInRoom(room, targetId);
        if (!targetSocket || targetSocket.id === socket.id) return;
        targetSocket.emit('audio-answer', {
          answer,
          from: socket.id,
          fromUserId: userIdStr,
        });
      } else {
        socket.to(room.roomId).emit('audio-answer', {
          answer,
          from: socket.id,
          fromUserId: userIdStr,
        });
      }
    });

    safeOn('audio-ice-candidate', ({ candidate, targetUserId, to }) => {
      const room = getCurrentRoom();
      if (!room || !candidate) return;
      const targetId = to || targetUserId;
      if (targetId) {
        const targetSocket = findTargetSocketInRoom(room, targetId);
        if (!targetSocket || targetSocket.id === socket.id) return;
        targetSocket.emit('audio-ice-candidate', {
          candidate,
          from: socket.id,
          fromUserId: userIdStr,
        });
      } else {
        socket.to(room.roomId).emit('audio-ice-candidate', {
          candidate,
          from: socket.id,
          fromUserId: userIdStr,
        });
      }
    });

    // Participant Media Toggles (enforce canUnmute & canEnableCamera for non-hosts)
    safeOn('toggle-audio', ({ roomId, enabled }) => {
      const room = resolveAuthorizedRoom(roomId);
      if (!room) return;
      const participant = room.participants.get(socket.id);
      if (!participant) return;

      const wantOn = Boolean(enabled);
      if (wantOn && !participant.isHost && !participant.canUnmute) {
        participant.audio = false;
        socket.emit('force-mute');
        socket.emit('error-message', { message: 'Unmuting is disabled by the host.' });
        return;
      }

      participant.audio = wantOn;
      socket.to(room.roomId).emit('participant-audio-toggle', { socketId: socket.id, enabled: wantOn });
    });

    safeOn('toggle-video', ({ roomId, enabled }) => {
      const room = resolveAuthorizedRoom(roomId);
      if (!room) return;
      const participant = room.participants.get(socket.id);
      if (!participant) return;

      const wantOn = Boolean(enabled);
      if (wantOn && !participant.isHost && !participant.canEnableCamera) {
        participant.video = false;
        socket.emit('force-camera-off');
        socket.emit('error-message', { message: 'Camera is disabled by the host.' });
        return;
      }

      participant.video = wantOn;
      socket.to(room.roomId).emit('participant-video-toggle', { socketId: socket.id, enabled: wantOn });
    });

    // Screen Share Events (strict single-presenter lock enforced on server)
    const grantScreenShare = (room, participant) => {
      const sharer = {
        socketId: socket.id,
        userId: userIdStr,
        name: userName,
        isHost: participant.isHost,
        user: {
          _id: userIdStr,
          name: userName,
          role: socket.user.role,
        },
      };
      room.activeScreenSharer = sharer;
      socket.emit('screen-share-approved', { roomId: room.roomId, socketId: socket.id });
      io.to(room.roomId).emit('screen-share-started', sharer);
    };

    const denyScreenShareIfBlocked = (room, participant) => {
      if (!participant.isHost && !participant.canShareScreen) {
        socket.emit('screen-share-denied', { message: 'Screen sharing is not permitted by host.' });
        return true;
      }
      if (room.activeScreenSharer && room.activeScreenSharer.socketId !== socket.id) {
        const sharerName = room.activeScreenSharer.name || 'Another participant';
        socket.emit('screen-share-denied', {
          message: `${sharerName} is currently sharing their screen. Only one presenter is allowed at a time.`,
        });
        return true;
      }
      return false;
    };

    safeOn('request-screen-share', ({ roomId }) => {
      const room = resolveAuthorizedRoom(roomId);
      if (!room) return;
      const participant = room.participants.get(socket.id);
      if (!participant) return;
      if (denyScreenShareIfBlocked(room, participant)) return;
      grantScreenShare(room, participant);
    });

    safeOn('screen-share-started', ({ roomId }) => {
      const room = resolveAuthorizedRoom(roomId);
      if (!room) return;
      const participant = room.participants.get(socket.id);
      if (!participant) return;
      if (denyScreenShareIfBlocked(room, participant)) return;
      if (room.activeScreenSharer?.socketId === socket.id) return;
      grantScreenShare(room, participant);
    });

    safeOn('screen-share-stopped', ({ roomId }) => {
      const room = resolveAuthorizedRoom(roomId);
      if (!room) return;
      if (room.activeScreenSharer?.socketId === socket.id) {
        room.activeScreenSharer = null;
        io.to(room.roomId).emit('screen-share-stopped', { socketId: socket.id });
      }
    });

    // Screen share frame relay (restricted to active screen sharer)
    safeOn('screen-share-frame', ({ roomId, frame }) => {
      if (typeof frame !== 'string' || !frame.startsWith('data:image/jpeg;base64,')) return;
      const room = resolveAuthorizedRoom(roomId);
      if (!room || room.activeScreenSharer?.socketId !== socket.id) return;
      socket.to(room.roomId).emit('screen-share-frame', {
        socketId: socket.id,
        userId: userIdStr,
        name: userName,
        frame,
      });
    });

    // Camera frame relay (requires room membership)
    safeOn('camera-frame', ({ roomId, frame }) => {
      if (typeof frame !== 'string' || !frame.startsWith('data:image/jpeg;base64,')) return;
      const room = resolveAuthorizedRoom(roomId);
      if (!room) return;
      socket.to(room.roomId).emit('camera-frame', {
        socketId: socket.id,
        userId: userIdStr,
        name: userName,
        frame,
      });
    });

    // Host Controls: Mute Participant (must be in same room)
    safeOn('mute-participant', ({ roomId, targetSocketId }) => {
      const room = verifyHost(roomId);
      if (!room) {
        socket.emit('error-message', { message: 'Host permission required to mute participants.' });
        return;
      }
      if (!isTargetInRoom(room, targetSocketId)) return;

      room.participants.get(targetSocketId).audio = false;
      io.to(targetSocketId).emit('force-mute');
      io.to(room.roomId).emit('participant-audio-toggle', { socketId: targetSocketId, enabled: false });
    });

    // Host Controls: Request Participant to Unmute (must be in same room)
    safeOn('request-unmute', ({ roomId, targetSocketId }) => {
      const room = verifyHost(roomId);
      if (!room) {
        socket.emit('error-message', { message: 'Host permission required to request unmute.' });
        return;
      }
      if (!isTargetInRoom(room, targetSocketId)) return;

      io.to(targetSocketId).emit('unmute-requested', { hostName: userName });
    });

    // Host Controls: Permissions (canShareScreen, canChat, canUnmute, canEnableCamera)
    safeOn('set-screen-share-permission', async ({ roomId, targetSocketId, allowed }) => {
      const room = verifyHost(roomId);
      if (!room) {
        socket.emit('error-message', { message: 'Host permission required to manage screen sharing.' });
        return;
      }
      const isAllowed = Boolean(allowed);

      if (targetSocketId !== undefined && targetSocketId !== null) {
        if (!isTargetInRoom(room, targetSocketId)) return;
        const participant = room.participants.get(targetSocketId);
        participant.canShareScreen = isAllowed;
        io.to(room.roomId).emit('participant-permission-updated', {
          socketId: targetSocketId,
          canShareScreen: isAllowed,
        });

        if (!isAllowed && room.activeScreenSharer?.socketId === targetSocketId) {
          io.to(targetSocketId).emit('force-stop-screen-share');
          room.activeScreenSharer = null;
          io.to(room.roomId).emit('screen-share-stopped', { socketId: targetSocketId });
        }
      } else {
        room.permissions.canShareScreen = isAllowed;
        for (const p of room.participants.values()) {
          if (!p.isHost) p.canShareScreen = isAllowed;
        }
        io.to(room.roomId).emit('room-permissions-updated', {
          permissions: room.permissions,
          participants: Array.from(room.participants.values()),
        });
        if (!isAllowed && room.activeScreenSharer && !room.activeScreenSharer.isHost) {
          const target = room.activeScreenSharer.socketId;
          io.to(target).emit('force-stop-screen-share');
          room.activeScreenSharer = null;
          io.to(room.roomId).emit('screen-share-stopped', { socketId: target });
        }
      }
    });

    safeOn('set-room-permissions', async ({ roomId, permissions }) => {
      const room = verifyHost(roomId);
      if (!room || !isPlainObject(permissions)) {
        socket.emit('error-message', { message: 'Host permission required to update room permissions.' });
        return;
      }

      for (const key of ['canShareScreen', 'canChat', 'canUnmute', 'canEnableCamera']) {
        if (typeof permissions[key] === 'boolean') {
          room.permissions[key] = permissions[key];
        }
      }

      for (const [sid, p] of room.participants.entries()) {
        if (p.isHost) continue;
        p.canShareScreen = room.permissions.canShareScreen;
        p.canChat = room.permissions.canChat;
        p.canUnmute = room.permissions.canUnmute;
        p.canEnableCamera = room.permissions.canEnableCamera;

        if (!p.canUnmute && p.audio) {
          p.audio = false;
          io.to(sid).emit('force-mute');
          io.to(room.roomId).emit('participant-audio-toggle', { socketId: sid, enabled: false });
        }
        if (!p.canEnableCamera && p.video) {
          p.video = false;
          io.to(sid).emit('force-camera-off');
          io.to(room.roomId).emit('participant-video-toggle', { socketId: sid, enabled: false });
        }
      }

      if (!room.permissions.canShareScreen && room.activeScreenSharer && !room.activeScreenSharer.isHost) {
        const target = room.activeScreenSharer.socketId;
        io.to(target).emit('force-stop-screen-share');
        room.activeScreenSharer = null;
        io.to(room.roomId).emit('screen-share-stopped', { socketId: target });
      }

      if (isObjectIdString(room.meetingId)) {
        try {
          await MeetingModel.findByIdAndUpdate(room.meetingId, {
            $set: { participantPermissions: { ...room.permissions } },
          });
        } catch (err) {
          console.warn('Persist room permissions error:', err.message);
        }
      }

      io.to(room.roomId).emit('room-permissions-updated', {
        permissions: room.permissions,
        participants: Array.from(room.participants.values()),
      });
    });

    // Host Controls: Stop active participant's screen share directly (must be in same room)
    safeOn('host-stop-screen-share', ({ roomId, targetSocketId }) => {
      const room = verifyHost(roomId);
      if (!room) {
        socket.emit('error-message', { message: 'Host permission required to stop screen sharing.' });
        return;
      }
      if (!isTargetInRoom(room, targetSocketId)) return;

      io.to(targetSocketId).emit('force-stop-screen-share');
      if (room.activeScreenSharer?.socketId === targetSocketId) {
        room.activeScreenSharer = null;
      }
      io.to(room.roomId).emit('screen-share-stopped', { socketId: targetSocketId });
    });

    // Host Controls: Remove Participant (same room + remove from DB + block rejoin)
    safeOn('remove-participant', async ({ roomId, targetSocketId }) => {
      const room = verifyHost(roomId);
      if (!room) {
        socket.emit('error-message', { message: 'Host permission required to remove participants.' });
        return;
      }
      if (!isTargetInRoom(room, targetSocketId) || targetSocketId === socket.id) return;

      const targetParticipant = room.participants.get(targetSocketId);
      const targetUserId = targetParticipant?.userId;

      if (isObjectIdString(room.meetingId) && isObjectIdString(targetUserId)) {
        try {
          await MeetingModel.findByIdAndUpdate(room.meetingId, {
            $pull: { participants: { user: targetUserId } },
            $addToSet: { removedUsers: targetUserId },
          });
          await attendanceSvc.recordLeave(room.meetingId, targetUserId);
        } catch (err) {
          console.warn('DB remove participant error:', err.message);
        }
      }

      io.to(targetSocketId).emit('removed-from-meeting');
      const targetSocket = io.sockets.sockets.get(targetSocketId);
      if (targetSocket) {
        targetSocket.leave(room.roomId);
        targetSocket.currentRoomId = null;
        targetSocket.currentMeetingId = null;
      }

      if (room.activeScreenSharer?.socketId === targetSocketId) {
        room.activeScreenSharer = null;
        io.to(room.roomId).emit('screen-share-stopped', { socketId: targetSocketId });
      }
      room.participants.delete(targetSocketId);
      io.to(room.roomId).emit('participant-left', { socketId: targetSocketId });
    });

    // Chat (enforces room membership, canChat, & strict file attachment validation)
    safeOn('send-message', ({ roomId, message, file }) => {
      const room = resolveAuthorizedRoom(roomId);
      if (!room) return;
      const participant = room.participants.get(socket.id);
      if (!participant) return;

      if (!participant.isHost && !participant.canChat) {
        socket.emit('error-message', { message: 'Chat is disabled by the host.' });
        return;
      }

      const textMessage = typeof message === 'string'
        ? message
        : (isPlainObject(message) ? (message.content || message.message || message.text || '') : '');
      const safeText = typeof textMessage === 'string' ? textMessage.slice(0, 4000) : '';
      const rawFile = file || (isPlainObject(message) ? message.file : null);

      let attachedFile = null;
      if (rawFile) {
        const check = validateChatFile(rawFile);
        if (!check.ok) {
          socket.emit('error-message', { message: check.reason });
          return;
        }
        attachedFile = check.sanitized;
      }

      if (!safeText.trim() && !attachedFile) return;

      io.to(room.roomId).emit('new-message', {
        id: `${Date.now()}-${socket.id.slice(-4)}`,
        sender: { _id: socket.user._id, name: userName },
        message: safeText,
        file: attachedFile,
        timestamp: new Date().toISOString(),
      });
    });

    // Polling Socket Events
    safeOn('create-poll', ({ roomId, question, options }) => {
      const room = verifyHost(roomId);
      if (!room) {
        socket.emit('error-message', { message: 'Host permission required to create polls.' });
        return;
      }
      if (!isNonEmptyString(question) || !Array.isArray(options)) return;
      const validOptions = options
        .map((opt) => (typeof opt === 'string' ? opt.trim() : ''))
        .filter(Boolean);

      if (validOptions.length < 2) return;

      const poll = {
        id: Date.now().toString(),
        roomId: room.roomId,
        question: question.trim().slice(0, 500),
        options: validOptions.slice(0, 10).map((text, idx) => ({ id: idx, text: text.slice(0, 200), votes: 0 })),
        createdBy: { id: userIdStr, name: userName },
        voters: {},
        totalVotes: 0,
        isActive: true,
        isResultPublished: false,
        createdAt: new Date().toISOString(),
      };

      polls.set(room.roomId, poll);
      io.to(room.roomId).emit('poll-published', poll);
    });

    safeOn('vote-poll', ({ roomId, pollId, optionId }) => {
      const room = resolveAuthorizedRoom(roomId);
      if (!room) return;
      const poll = polls.get(room.roomId);
      if (!poll || poll.id !== String(pollId) || !poll.isActive) return;

      if (poll.voters[userIdStr] !== undefined) return;
      const optionIndex = poll.options.findIndex((opt) => opt.id === Number(optionId));
      if (optionIndex === -1) return;

      poll.options[optionIndex].votes += 1;
      poll.totalVotes += 1;
      poll.voters[userIdStr] = Number(optionId);

      io.to(room.roomId).emit('poll-updated', poll);
    });

    safeOn('end-poll', ({ roomId, pollId }) => {
      const room = verifyHost(roomId);
      if (!room) {
        socket.emit('error-message', { message: 'Host permission required to end polls.' });
        return;
      }
      const poll = polls.get(room.roomId);
      if (!poll || poll.id !== String(pollId)) return;

      poll.isActive = false;
      io.to(room.roomId).emit('poll-closed', poll);
    });

    safeOn('publish-poll-result', ({ roomId, pollId }) => {
      const room = verifyHost(roomId);
      if (!room) {
        socket.emit('error-message', { message: 'Host permission required to publish poll results.' });
        return;
      }
      const poll = polls.get(room.roomId);
      if (!poll || poll.id !== String(pollId)) return;

      poll.isResultPublished = true;
      io.to(room.roomId).emit('poll-result-published', poll);
    });

    // Host End Meeting
    safeOn('end-meeting', async ({ roomId }) => {
      const room = verifyHost(roomId);
      if (!room) {
        socket.emit('error-message', { message: 'Only host can end the meeting.' });
        return;
      }

      io.to(room.roomId).emit('meeting-ended');
      const mId = room.meetingId;
      rooms.delete(room.roomId);
      polls.delete(room.roomId);

      if (isObjectIdString(mId)) {
        try {
          await attendanceSvc.finalizeMeetingAttendance(mId);
        } catch (e) {
          console.warn('Finalize attendance error:', e.message);
        }
      }
    });

    // Leave Room
    safeOn('leave-room', async () => {
      const roomId = socket.currentRoomId;
      const mId = socket.currentMeetingId;
      if (!roomId) return;

      const room = rooms.get(roomId);
      if (room) {
        if (room.activeScreenSharer?.socketId === socket.id) {
          room.activeScreenSharer = null;
          io.to(roomId).emit('screen-share-stopped', { socketId: socket.id });
        }
        room.participants.delete(socket.id);
        io.to(roomId).emit('participant-left', { socketId: socket.id });
        if (room.participants.size === 0) {
          rooms.delete(roomId);
          polls.delete(roomId);
        }
      }
      socket.leave(roomId);
      socket.currentRoomId = null;
      socket.currentMeetingId = null;

      if (isObjectIdString(mId)) {
        try {
          await attendanceSvc.recordLeave(mId, socket.user._id);
        } catch (e) {
          console.warn('Record leave error:', e.message);
        }
      }
    });

    // Disconnect
    safeOn('disconnect', async () => {
      console.log(`User disconnected: ${userName} (${socket.id})`);
      if (isObjectIdString(socket.currentMeetingId)) {
        try {
          await attendanceSvc.recordLeave(socket.currentMeetingId, socket.user._id);
        } catch {
          // ignore
        }
      }

      for (const [roomId, room] of rooms) {
        if (room.participants.has(socket.id)) {
          if (room.activeScreenSharer?.socketId === socket.id) {
            room.activeScreenSharer = null;
            io.to(roomId).emit('screen-share-stopped', { socketId: socket.id });
          }
          room.participants.delete(socket.id);
          io.to(roomId).emit('participant-left', { socketId: socket.id });
          if (room.participants.size === 0) {
            rooms.delete(roomId);
            polls.delete(roomId);
          }
        }
      }
    });
  });
};
