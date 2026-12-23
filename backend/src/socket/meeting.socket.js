import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import User from '../models/User.js';
import Meeting from '../models/Meeting.js';
import attendanceService from '../services/attendance.service.js';

const activeRooms = new Map(); // roomId -> { roomId, meetingId, hostUserId, participants: Map, permissions, activeScreenSharer }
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

const validateChatFile = (file) => {
  if (!file || typeof file !== 'object') return { ok: false, reason: 'Invalid file attachment.' };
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

export const setupMeetingSocket = (io) => {
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
      if (!token) return next(new Error('Authentication required'));

      const decoded = jwt.verify(token, env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('-password').lean();
      if (!user) return next(new Error('User not found'));

      socket.user = user;
      next();
    } catch (error) {
      next(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`User connected: ${socket.user.name} (${socket.id})`);

    const verifyHost = (roomId) => {
      const room = activeRooms.get(roomId);
      if (!room) return false;
      return Boolean(room.hostUserId && room.hostUserId === socket.user._id.toString());
    };

    const isInRoom = (roomId) => {
      const room = activeRooms.get(roomId);
      return Boolean(room?.participants?.has(socket.id));
    };

    const emitWaitingListToHost = async (roomId, meetingId) => {
      const room = activeRooms.get(roomId);
      if (!room) return;
      try {
        const lookup = meetingId
          ? Meeting.findById(meetingId)
          : Meeting.findOne({ meetingCode: String(roomId).toUpperCase() });
        const mtg = await lookup.select('waitingList').populate('waitingList.user', 'name role').lean();
        const waitingUsers = (mtg?.waitingList || []).map((w) => ({
          userId: (w.user?._id || w.user)?.toString(),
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

    socket.on('join-room', async ({ meetingId, meetingCode, initialAudio = false, initialVideo = false }) => {
      const roomId = meetingCode || meetingId;
      if (!roomId) return;

      socket.join(roomId);
      socket.currentRoomId = roomId;
      socket.currentMeetingId = meetingId;

      // Look up meeting in DB to identify the host and default permissions
      let meeting = null;
      try {
        if (meetingId) {
          meeting = await Meeting.findById(meetingId).select('host participantPermissions').lean();
        }
        if (!meeting && meetingCode) {
          meeting = await Meeting.findOne({ meetingCode: meetingCode.toUpperCase() }).select('host participantPermissions').lean();
        }
      } catch (err) {
        console.warn('Error fetching meeting info in socket:', err.message);
      }

      const hostUserId = meeting?.host?.toString() || '';
      const isHost = Boolean(hostUserId && hostUserId === socket.user._id.toString());

      if (!activeRooms.has(roomId)) {
        activeRooms.set(roomId, {
          roomId,
          meetingId: meeting?._id?.toString() || meetingId,
          hostUserId,
          participants: new Map(),
          permissions: {
            canShareScreen: meeting?.participantPermissions?.canShareScreen ?? true,
          },
          activeScreenSharer: null,
        });
      }

      const room = activeRooms.get(roomId);
      if (hostUserId && !room.hostUserId) {
        room.hostUserId = hostUserId;
      }

      // Cleanup any previous socket connection for the same user (handles refreshes / reconnects without ghosts)
      for (const [prevSocketId, p] of room.participants) {
        if (p.userId === socket.user._id.toString() && prevSocketId !== socket.id) {
          const prevSocket = io.sockets.sockets.get(prevSocketId);
          if (!prevSocket || !prevSocket.connected) {
            room.participants.delete(prevSocketId);
            socket.to(roomId).emit('participant-left', { socketId: prevSocketId });
          }
        }
      }

      const canShareScreen = isHost ? true : Boolean(room.permissions.canShareScreen);

      const participant = {
        userId: socket.user._id.toString(),
        name: socket.user.name,
        role: isHost ? 'host' : socket.user.role,
        socketId: socket.id,
        audio: Boolean(initialAudio),
        video: Boolean(initialVideo),
        isHost,
        canShareScreen,
      };

      room.participants.set(socket.id, participant);

      if (meetingId) {
        try {
          await attendanceService.recordJoin(meetingId, socket.user._id);
        } catch (e) {
          console.warn('Record join error:', e.message);
        }
      }

      // Notify existing users of new join
      socket.to(roomId).emit('user-joined', {
        socketId: socket.id,
        user: participant,
      });

      // Send participant list and room state to newly joined user
      const participantsList = Array.from(room.participants.values());
      socket.emit('room-participants', participantsList);
      socket.emit('room-permissions', {
        permissions: room.permissions,
        activeScreenSharer: room.activeScreenSharer,
        isHost,
      });

      if (activePolls.has(roomId)) {
        socket.emit('active-poll', activePolls.get(roomId));
      }

      if (isHost) {
        await emitWaitingListToHost(roomId, meeting?._id || meetingId);
      }
    });

    // Waiting Room: Participant joins waiting channel while awaiting host admission
    socket.on('join-waiting-room', async ({ meetingCode, meetingId }) => {
      const roomId = meetingCode ? meetingCode.toUpperCase() : meetingId;
      if (!roomId) return;
      socket.join(`waiting:${roomId}`);
      socket.waitingRoomId = roomId;
      await emitWaitingListToHost(roomId, meetingId);
    });

    // Waiting Room: Host admits a waiting participant
    socket.on('host-admit-user', async ({ roomId, meetingId, userId }) => {
      if (!verifyHost(roomId)) {
        socket.emit('error-message', { message: 'Host permission required to admit participants.' });
        return;
      }
      if (!userId) return;
      try {
        const lookup = meetingId
          ? Meeting.findById(meetingId)
          : Meeting.findOne({ meetingCode: String(roomId).toUpperCase() });
        const mtg = await lookup;
        if (!mtg) return;
        const idx = mtg.waitingList.findIndex((w) => (w.user?._id || w.user)?.toString() === String(userId));
        if (idx === -1) return;
        mtg.waitingList.splice(idx, 1);
        if (!mtg.isParticipant(userId)) {
          mtg.participants.push({ user: userId, role: 'participant' });
        }
        await mtg.save();
        io.to(`waiting:${String(roomId).toUpperCase()}`).emit('waiting-admitted', { userId: String(userId), meetingId: mtg._id.toString() });
        await emitWaitingListToHost(roomId, mtg._id);
      } catch (err) {
        console.warn('Host admit error:', err.message);
      }
    });

    // Waiting Room: Host denies a waiting participant
    socket.on('host-deny-user', async ({ roomId, meetingId, userId }) => {
      if (!verifyHost(roomId)) {
        socket.emit('error-message', { message: 'Host permission required to manage waiting room.' });
        return;
      }
      if (!userId) return;
      try {
        const lookup = meetingId
          ? Meeting.findById(meetingId)
          : Meeting.findOne({ meetingCode: String(roomId).toUpperCase() });
        const mtg = await lookup;
        if (!mtg) return;
        mtg.waitingList = mtg.waitingList.filter((w) => (w.user?._id || w.user)?.toString() !== String(userId));
        await mtg.save();
        io.to(`waiting:${String(roomId).toUpperCase()}`).emit('waiting-denied', { userId: String(userId) });
        await emitWaitingListToHost(roomId, mtg._id);
      } catch (err) {
        console.warn('Host deny error:', err.message);
      }
    });

    // WebRTC Signaling (General & Dedicated Audio matching reference implementation)
    socket.on('offer', ({ to, offer }) => {
      io.to(to).emit('offer', { from: socket.id, offer });
    });

    socket.on('answer', ({ to, answer }) => {
      io.to(to).emit('answer', { from: socket.id, answer });
    });

    socket.on('ice-candidate', ({ to, candidate }) => {
      io.to(to).emit('ice-candidate', { from: socket.id, candidate });
    });

    socket.on('audio-offer', (data) => {
      const { roomId, offer, targetUserId, to } = data;
      const targetId = to || targetUserId;
      if (targetId) {
        const targetSocket = io.sockets.sockets.get(targetId) || [...io.sockets.sockets.values()].find(
          (s) => s.user?._id?.toString() === targetId || s.id === targetId
        );
        if (targetSocket) {
          targetSocket.emit('audio-offer', {
            offer,
            from: socket.id,
            fromUserId: socket.user?._id?.toString(),
            fromUsername: socket.user?.name,
          });
        }
      } else if (roomId) {
        socket.to(roomId).emit('audio-offer', {
          offer,
          from: socket.id,
          fromUserId: socket.user?._id?.toString(),
          fromUsername: socket.user?.name,
        });
      }
    });

    socket.on('audio-answer', (data) => {
      const { roomId, answer, targetUserId, to } = data;
      const targetId = to || targetUserId;
      if (targetId) {
        const targetSocket = io.sockets.sockets.get(targetId) || [...io.sockets.sockets.values()].find(
          (s) => s.user?._id?.toString() === targetId || s.id === targetId
        );
        if (targetSocket) {
          targetSocket.emit('audio-answer', {
            answer,
            from: socket.id,
            fromUserId: socket.user?._id?.toString(),
          });
        }
      } else if (roomId) {
        socket.to(roomId).emit('audio-answer', {
          answer,
          from: socket.id,
          fromUserId: socket.user?._id?.toString(),
        });
      }
    });

    socket.on('audio-ice-candidate', (data) => {
      const { roomId, candidate, targetUserId, to } = data;
      const targetId = to || targetUserId;
      if (targetId) {
        const targetSocket = io.sockets.sockets.get(targetId) || [...io.sockets.sockets.values()].find(
          (s) => s.user?._id?.toString() === targetId || s.id === targetId
        );
        if (targetSocket) {
          targetSocket.emit('audio-ice-candidate', {
            candidate,
            from: socket.id,
            fromUserId: socket.user?._id?.toString(),
          });
        }
      } else if (roomId) {
        socket.to(roomId).emit('audio-ice-candidate', {
          candidate,
          from: socket.id,
          fromUserId: socket.user?._id?.toString(),
        });
      }
    });

    // Participant Media Toggles
    socket.on('toggle-audio', ({ roomId, enabled }) => {
      if (!isInRoom(roomId)) return;
      const room = activeRooms.get(roomId);
      if (room?.participants?.has(socket.id)) {
        room.participants.get(socket.id).audio = Boolean(enabled);
        socket.to(roomId).emit('participant-audio-toggle', { socketId: socket.id, enabled: Boolean(enabled) });
      }
    });

    socket.on('toggle-video', ({ roomId, enabled }) => {
      if (!isInRoom(roomId)) return;
      const room = activeRooms.get(roomId);
      if (room?.participants?.has(socket.id)) {
        room.participants.get(socket.id).video = Boolean(enabled);
        socket.to(roomId).emit('participant-video-toggle', { socketId: socket.id, enabled: Boolean(enabled) });
      }
    });

    // Screen Share Events
    socket.on('screen-share-started', ({ roomId }) => {
      const room = activeRooms.get(roomId);
      if (!room) return;

      const participant = room.participants.get(socket.id);
      if (!participant) return;

      // Check permission
      if (!participant.isHost && !participant.canShareScreen) {
        socket.emit('screen-share-denied', { message: 'Screen sharing is not permitted by host.' });
        return;
      }

      room.activeScreenSharer = {
        socketId: socket.id,
        userId: socket.user._id.toString(),
        name: socket.user.name,
        isHost: participant.isHost,
        user: {
          _id: socket.user._id.toString(),
          name: socket.user.name,
          role: socket.user.role,
        },
      };

      io.to(roomId).emit('screen-share-started', {
        socketId: socket.id,
        userId: socket.user._id.toString(),
        name: socket.user.name,
        user: {
          _id: socket.user._id.toString(),
          name: socket.user.name,
          role: socket.user.role,
        },
      });
    });

    socket.on('screen-share-stopped', ({ roomId }) => {
      const room = activeRooms.get(roomId);
      if (room?.activeScreenSharer?.socketId === socket.id) {
        room.activeScreenSharer = null;
      }
      io.to(roomId).emit('screen-share-stopped', { socketId: socket.id });
    });

    // Screen share frame relay (restricted to active screen sharer)
    socket.on('screen-share-frame', ({ roomId, frame }) => {
      if (!roomId || !frame) return;
      const room = activeRooms.get(roomId);
      if (room?.activeScreenSharer?.socketId !== socket.id) return;
      socket.to(roomId).emit('screen-share-frame', {
        socketId: socket.id,
        userId: socket.user?._id?.toString(),
        name: socket.user?.name,
        frame,
      });
    });

    // Camera frame relay (requires room membership)
    socket.on('camera-frame', ({ roomId, frame }) => {
      if (!roomId || !frame || !isInRoom(roomId)) return;
      socket.to(roomId).emit('camera-frame', {
        socketId: socket.id,
        userId: socket.user?._id?.toString(),
        name: socket.user?.name,
        frame,
      });
    });

    // Host Controls: Mute Participant
    socket.on('mute-participant', ({ roomId, targetSocketId }) => {
      if (!verifyHost(roomId)) {
        socket.emit('error-message', { message: 'Host permission required to mute participants.' });
        return;
      }

      const room = activeRooms.get(roomId);
      if (room?.participants?.has(targetSocketId)) {
        room.participants.get(targetSocketId).audio = false;
      }

      io.to(targetSocketId).emit('force-mute');
      io.to(roomId).emit('participant-audio-toggle', { socketId: targetSocketId, enabled: false });
    });

    // Host Controls: Request Participant to Unmute
    socket.on('request-unmute', ({ roomId, targetSocketId }) => {
      if (!verifyHost(roomId)) {
        socket.emit('error-message', { message: 'Host permission required to request unmute.' });
        return;
      }

      io.to(targetSocketId).emit('unmute-requested', {
        hostName: socket.user.name,
      });
    });

    // Host Controls: Screen Sharing Permissions
    socket.on('set-screen-share-permission', ({ roomId, targetSocketId, allowed }) => {
      if (!verifyHost(roomId)) {
        socket.emit('error-message', { message: 'Host permission required to manage screen sharing.' });
        return;
      }

      const room = activeRooms.get(roomId);
      if (!room) return;

      const isAllowed = Boolean(allowed);

      if (targetSocketId) {
        // Per-participant permission
        const participant = room.participants.get(targetSocketId);
        if (participant) {
          participant.canShareScreen = isAllowed;
          io.to(roomId).emit('participant-permission-updated', {
            socketId: targetSocketId,
            canShareScreen: isAllowed,
          });

          // If active screen sharer was revoked, stop their share immediately
          if (!isAllowed && room.activeScreenSharer?.socketId === targetSocketId) {
            io.to(targetSocketId).emit('force-stop-screen-share');
            room.activeScreenSharer = null;
            io.to(roomId).emit('screen-share-stopped', { socketId: targetSocketId });
          }
        }
      } else {
        // Room-wide permission
        room.permissions.canShareScreen = isAllowed;
        for (const p of room.participants.values()) {
          if (!p.isHost) {
            p.canShareScreen = isAllowed;
          }
        }

        io.to(roomId).emit('room-permissions-updated', {
          permissions: room.permissions,
          participants: Array.from(room.participants.values()),
        });

        // Revoke active share if participant is sharing and no longer allowed
        if (!isAllowed && room.activeScreenSharer && !room.activeScreenSharer.isHost) {
          const target = room.activeScreenSharer.socketId;
          io.to(target).emit('force-stop-screen-share');
          room.activeScreenSharer = null;
          io.to(roomId).emit('screen-share-stopped', { socketId: target });
        }
      }
    });

    // Host Controls: Stop active participant's screen share directly
    socket.on('host-stop-screen-share', ({ roomId, targetSocketId }) => {
      if (!verifyHost(roomId)) {
        socket.emit('error-message', { message: 'Host permission required to stop screen sharing.' });
        return;
      }

      const room = activeRooms.get(roomId);
      if (!room) return;

      io.to(targetSocketId).emit('force-stop-screen-share');
      if (room.activeScreenSharer?.socketId === targetSocketId) {
        room.activeScreenSharer = null;
      }
      io.to(roomId).emit('screen-share-stopped', { socketId: targetSocketId });
    });

    // Host Controls: Remove Participant
    socket.on('remove-participant', ({ roomId, targetSocketId }) => {
      if (!verifyHost(roomId)) {
        socket.emit('error-message', { message: 'Host permission required to remove participants.' });
        return;
      }

      io.to(targetSocketId).emit('removed-from-meeting');
      const targetSocket = io.sockets.sockets.get(targetSocketId);
      if (targetSocket) {
        targetSocket.leave(roomId);
      }

      const room = activeRooms.get(roomId);
      if (room) {
        if (room.activeScreenSharer?.socketId === targetSocketId) {
          room.activeScreenSharer = null;
          io.to(roomId).emit('screen-share-stopped', { socketId: targetSocketId });
        }
        room.participants.delete(targetSocketId);
        io.to(roomId).emit('participant-left', { socketId: targetSocketId });
      }
    });

    // Chat (enforces room membership & strict file attachment validation)
    socket.on('send-message', ({ roomId, message, file }) => {
      if (!isInRoom(roomId)) return;
      const textMessage = typeof message === 'string'
        ? message
        : (message?.content || message?.message || message?.text || '');
      const safeText = typeof textMessage === 'string' ? textMessage.slice(0, 4000) : '';
      const rawFile = file || (typeof message === 'object' ? message?.file : null);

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

      io.to(roomId).emit('new-message', {
        id: `${Date.now()}-${socket.id.slice(-4)}`,
        sender: { _id: socket.user._id, name: socket.user.name },
        message: safeText,
        file: attachedFile,
        timestamp: new Date().toISOString(),
      });
    });

    // Polling Socket Events
    socket.on('create-poll', ({ roomId, question, options }) => {
      if (!verifyHost(roomId)) {
        socket.emit('error-message', { message: 'Host permission required to create polls.' });
        return;
      }
      if (!roomId || !question?.trim() || !Array.isArray(options)) return;
      const validOptions = options
        .map((opt) => (typeof opt === 'string' ? opt.trim() : ''))
        .filter(Boolean);

      if (validOptions.length < 2) return;

      const poll = {
        id: Date.now().toString(),
        roomId,
        question: question.trim(),
        options: validOptions.map((text, idx) => ({ id: idx, text, votes: 0 })),
        createdBy: {
          id: socket.user._id.toString(),
          name: socket.user.name,
        },
        voters: {},
        totalVotes: 0,
        isActive: true,
        isResultPublished: false,
        createdAt: new Date().toISOString(),
      };

      activePolls.set(roomId, poll);
      io.to(roomId).emit('poll-published', poll);
    });

    socket.on('vote-poll', ({ roomId, pollId, optionId }) => {
      if (!isInRoom(roomId)) return;
      const poll = activePolls.get(roomId);
      if (!poll || poll.id !== pollId || !poll.isActive) return;

      const userId = socket.user._id.toString();
      if (poll.voters[userId] !== undefined) return;

      const optionIndex = poll.options.findIndex((opt) => opt.id === optionId);
      if (optionIndex === -1) return;

      poll.options[optionIndex].votes += 1;
      poll.totalVotes += 1;
      poll.voters[userId] = optionId;

      io.to(roomId).emit('poll-updated', poll);
    });

    socket.on('end-poll', ({ roomId, pollId }) => {
      if (!verifyHost(roomId)) {
        socket.emit('error-message', { message: 'Host permission required to end polls.' });
        return;
      }
      const poll = activePolls.get(roomId);
      if (!poll || poll.id !== pollId) return;

      poll.isActive = false;
      io.to(roomId).emit('poll-closed', poll);
    });

    socket.on('publish-poll-result', ({ roomId, pollId }) => {
      if (!verifyHost(roomId)) {
        socket.emit('error-message', { message: 'Host permission required to publish poll results.' });
        return;
      }
      const poll = activePolls.get(roomId);
      if (!poll || poll.id !== pollId) return;

      poll.isResultPublished = true;
      io.to(roomId).emit('poll-result-published', poll);
    });

    // Host End Meeting
    socket.on('end-meeting', async ({ roomId, meetingId }) => {
      if (!verifyHost(roomId)) {
        socket.emit('error-message', { message: 'Only host can end the meeting.' });
        return;
      }

      io.to(roomId).emit('meeting-ended');
      activeRooms.delete(roomId);
      activePolls.delete(roomId);

      const mId = meetingId || socket.currentMeetingId;
      if (mId) {
        try {
          await attendanceService.finalizeMeetingAttendance(mId);
        } catch (e) {
          console.warn('Finalize attendance error:', e.message);
        }
      }
    });

    // Leave Room
    socket.on('leave-room', async ({ roomId, meetingId }) => {
      const room = activeRooms.get(roomId);
      if (room) {
        if (room.activeScreenSharer?.socketId === socket.id) {
          room.activeScreenSharer = null;
          io.to(roomId).emit('screen-share-stopped', { socketId: socket.id });
        }
        room.participants.delete(socket.id);
        io.to(roomId).emit('participant-left', { socketId: socket.id });
        if (room.participants.size === 0) {
          activeRooms.delete(roomId);
          activePolls.delete(roomId);
        }
      }
      socket.leave(roomId);

      const mId = meetingId || socket.currentMeetingId;
      if (mId) {
        try {
          await attendanceService.recordLeave(mId, socket.user._id);
        } catch (e) {
          console.warn('Record leave error:', e.message);
        }
      }
      socket.currentRoomId = null;
      socket.currentMeetingId = null;
    });

    // Disconnect
    socket.on('disconnect', async () => {
      console.log(`User disconnected: ${socket.user.name} (${socket.id})`);
      if (socket.currentMeetingId) {
        try {
          await attendanceService.recordLeave(socket.currentMeetingId, socket.user._id);
        } catch (e) {
          // ignore
        }
      }

      for (const [roomId, room] of activeRooms) {
        if (room.participants.has(socket.id)) {
          if (room.activeScreenSharer?.socketId === socket.id) {
            room.activeScreenSharer = null;
            io.to(roomId).emit('screen-share-stopped', { socketId: socket.id });
          }
          room.participants.delete(socket.id);
          io.to(roomId).emit('participant-left', { socketId: socket.id });
          if (room.participants.size === 0) {
            activeRooms.delete(roomId);
            activePolls.delete(roomId);
          }
        }
      }
    });



  });
};


