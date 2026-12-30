import { useState, useEffect, useRef, useCallback } from 'react';
import { getSocket } from '../services/socket';
import { meetingApi } from '../services/meeting.api';

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const MAX_ICE_RESTART_ATTEMPTS = 2;

const getFallbackIceServers = () => {
  const servers = [...DEFAULT_ICE_SERVERS];
  const turnUrl = typeof import.meta !== 'undefined' && import.meta.env?.VITE_TURN_URL;
  const turnUsername = typeof import.meta !== 'undefined' && import.meta.env?.VITE_TURN_USERNAME;
  const turnCredential = typeof import.meta !== 'undefined' && import.meta.env?.VITE_TURN_CREDENTIAL;

  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: turnUsername || undefined,
      credential: turnCredential || undefined,
    });
  }
  return servers;
};

export const useWebRTC = (roomId, meetingId, currentUser, callbacks = {}) => {
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({}); // { socketId: MediaStream }
  const [peers, setPeers] = useState({}); // { socketId: RTCPeerConnection }
  const [isAudioEnabled, setIsAudioEnabled] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenStream, setScreenStream] = useState(null); // Local display MediaStream
  const [screenShareAllowed, setScreenShareAllowed] = useState(true);
  const [canChat, setCanChat] = useState(true);
  const [canUnmute, setCanUnmute] = useState(true);
  const [canEnableCamera, setCanEnableCamera] = useState(true);
  const [activeScreenShare, setActiveScreenShare] = useState(null); // { socketId, user }
  const [unmuteRequest, setUnmuteRequest] = useState(null); // { hostName }
  const [participants, setParticipants] = useState([]);
  const [messages, setMessages] = useState([]);
  const [waitingList, setWaitingList] = useState([]);
  const [activePoll, setActivePoll] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState('connecting'); // connecting, connected, disconnected, error
  const [mediaError, setMediaError] = useState(null);
  const [remoteFrames, setRemoteFrames] = useState({}); // { socketId: dataUrl }
  const [remoteScreenShareFrame, setRemoteScreenShareFrame] = useState(null); // dataUrl
  const [peerStates, setPeerStates] = useState({}); // { socketId: 'connecting' | 'connected' | 'failed' }
  const cameraFrameIntervalRef = useRef(null);
  const screenFrameIntervalRef = useRef(null);
  const cameraVideoElRef = useRef(null);
  const screenVideoElRef = useRef(null);
  const iceServersRef = useRef(getFallbackIceServers());
  const peerSendersRef = useRef({}); // { socketId: { audioSender, videoSender } }
  const negotiationStateRef = useRef({}); // { socketId: { makingOffer, ignoreOffer, isSettingRemoteAnswerPending, pendingRenegotiation } }
  const iceRestartAttemptsRef = useRef({}); // { socketId: number }
  const needsPeerRebuildRef = useRef(false);

  const localStreamRef = useRef(null);
  const cameraTrackRef = useRef(null);
  const audioTrackRef = useRef(null);
  const screenTrackRef = useRef(null);
  const screenStreamRef = useRef(null);
  const peersRef = useRef({});
  const remoteStreamsRef = useRef({}); // Persistent MediaStreams: { socketId: MediaStream }
  const iceCandidatesQueueRef = useRef({}); // { socketId: RTCIceCandidateInit[] }
  const isScreenSharingRef = useRef(false);
  const isVideoEnabledRef = useRef(false);
  const isAudioEnabledRef = useRef(false);
  const hasJoinedRoomRef = useRef(false);
  const canUnmuteRef = useRef(true);
  const canEnableCameraRef = useRef(true);
  const canChatRef = useRef(true);
  const activeScreenShareRef = useRef(null);
  const pendingScreenShareRef = useRef(null); // { stream, track } awaiting server approval
  const socketRef = useRef(null);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  const isScreenShareSupported =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);

  isScreenSharingRef.current = isScreenSharing;
  isVideoEnabledRef.current = isVideoEnabled;
  isAudioEnabledRef.current = isAudioEnabled;
  canUnmuteRef.current = canUnmute;
  canEnableCameraRef.current = canEnableCamera;
  canChatRef.current = canChat;
  screenStreamRef.current = screenStream;
  activeScreenShareRef.current = activeScreenShare;

  // Explicit sender lookup: prefers tracked peerSendersRef, falls back to transceivers/senders
  const getVideoSender = (peer, remoteSocketId = null) => {
    if (remoteSocketId && peerSendersRef.current[remoteSocketId]?.videoSender) {
      return peerSendersRef.current[remoteSocketId].videoSender;
    }
    if (!peer) return null;
    const transceivers = peer.getTransceivers ? peer.getTransceivers() : [];
    const vt = transceivers.find(
      (t) => t.receiver?.track?.kind === 'video' || t.sender?.track?.kind === 'video'
    );
    if (vt?.sender) return vt.sender;
    return peer.getSenders?.().find((s) => s.track && s.track.kind === 'video') || null;
  };

  const getAudioSender = (peer, remoteSocketId = null) => {
    if (remoteSocketId && peerSendersRef.current[remoteSocketId]?.audioSender) {
      return peerSendersRef.current[remoteSocketId].audioSender;
    }
    if (!peer) return null;
    const transceivers = peer.getTransceivers ? peer.getTransceivers() : [];
    const at = transceivers.find(
      (t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio'
    );
    if (at?.sender) return at.sender;
    return peer.getSenders?.().find((s) => s.track && s.track.kind === 'audio') || null;
  };

  const syncPeerSenders = useCallback((remoteSocketId, peer) => {
    if (!remoteSocketId || !peer) return;
    const transceivers = peer.getTransceivers ? peer.getTransceivers() : [];
    const audioTr = transceivers.find(
      (t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio'
    );
    const videoTr = transceivers.find(
      (t) => t.receiver?.track?.kind === 'video' || t.sender?.track?.kind === 'video'
    );
    const senders = peer.getSenders ? peer.getSenders() : [];
    peerSendersRef.current[remoteSocketId] = {
      audioSender: audioTr?.sender || senders.find((s) => s.track?.kind === 'audio') || peerSendersRef.current[remoteSocketId]?.audioSender || null,
      videoSender: videoTr?.sender || senders.find((s) => s.track?.kind === 'video') || peerSendersRef.current[remoteSocketId]?.videoSender || null,
    };
  }, []);

  const updatePeerState = useCallback((remoteSocketId, state) => {
    setPeerStates((prev) => (prev[remoteSocketId] === state ? prev : { ...prev, [remoteSocketId]: state }));
  }, []);

  // Flush queued ICE candidates after remote description is set
  const flushQueuedIceCandidates = useCallback(async (remoteSocketId, peer) => {
    const queue = iceCandidatesQueueRef.current[remoteSocketId];
    if (queue && queue.length > 0) {
      while (queue.length > 0) {
        const candidate = queue.shift();
        try {
          await peer.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.warn('Error adding queued ICE candidate:', err);
        }
      }
    }
  }, []);

  // Single audio element guarantee: VideoTile renders the one <audio> element per remote peer.
  // Kept as a no-op helper so existing call sites stay lightweight and never double-play audio.
  const playRemoteAudio = useCallback(() => {}, []);

  const startCameraFrameCapture = useCallback((stream) => {
    if (cameraFrameIntervalRef.current) clearInterval(cameraFrameIntervalRef.current);
    if (!stream) return;
    if (cameraVideoElRef.current) {
      cameraVideoElRef.current.srcObject = null;
      cameraVideoElRef.current.remove();
    }
    const vid = document.createElement("video");
    vid.srcObject = stream;
    vid.muted = true;
    vid.defaultMuted = true;
    vid.playsInline = true;
    vid.setAttribute('playsinline', '');
    vid.setAttribute('webkit-playsinline', '');
    vid.style.cssText = 'position:fixed;left:-9999px;opacity:0;pointer-events:none;width:1px;height:1px;';
    document.body.appendChild(vid);
    cameraVideoElRef.current = vid;
    vid.play().catch(() => {});

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    cameraFrameIntervalRef.current = setInterval(() => {
      if (vid.readyState >= 2 && socketRef.current?.connected && isVideoEnabledRef.current) {
        canvas.width = 240;
        canvas.height = 180;
        ctx.drawImage(vid, 0, 0, 240, 180);
        const frame = canvas.toDataURL("image/jpeg", 0.45);
        socketRef.current.emit("camera-frame", { roomId, frame });
      }
    }, 400);
  }, [roomId]);

  const stopCameraFrameCapture = useCallback(() => {
    if (cameraFrameIntervalRef.current) {
      clearInterval(cameraFrameIntervalRef.current);
      cameraFrameIntervalRef.current = null;
    }
    if (cameraVideoElRef.current) {
      cameraVideoElRef.current.srcObject = null;
      cameraVideoElRef.current.remove();
      cameraVideoElRef.current = null;
    }
  }, []);

  const startScreenFrameCapture = useCallback((stream) => {
    if (screenFrameIntervalRef.current) clearInterval(screenFrameIntervalRef.current);
    if (!stream) return;
    if (screenVideoElRef.current) {
      screenVideoElRef.current.srcObject = null;
      screenVideoElRef.current.remove();
    }
    const vid = document.createElement("video");
    vid.srcObject = stream;
    vid.muted = true;
    vid.defaultMuted = true;
    vid.playsInline = true;
    vid.setAttribute('playsinline', '');
    vid.setAttribute('webkit-playsinline', '');
    vid.style.cssText = 'position:fixed;left:-9999px;opacity:0;pointer-events:none;width:1px;height:1px;';
    document.body.appendChild(vid);
    screenVideoElRef.current = vid;
    vid.play().catch(() => {});

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    screenFrameIntervalRef.current = setInterval(() => {
      if (vid.readyState >= 2 && socketRef.current?.connected && isScreenSharingRef.current) {
        const scale = Math.min(1, 640 / (vid.videoWidth || 640));
        canvas.width = (vid.videoWidth || 640) * scale;
        canvas.height = (vid.videoHeight || 480) * scale;
        ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
        const frame = canvas.toDataURL("image/jpeg", 0.5);
        socketRef.current.emit("screen-share-frame", { roomId, frame });
      }
    }, 500);
  }, [roomId]);

  const stopScreenFrameCapture = useCallback(() => {
    if (screenFrameIntervalRef.current) {
      clearInterval(screenFrameIntervalRef.current);
      screenFrameIntervalRef.current = null;
    }
    if (screenVideoElRef.current) {
      screenVideoElRef.current.srcObject = null;
      screenVideoElRef.current.remove();
      screenVideoElRef.current = null;
    }
  }, []);

  // Close and clean up a single peer connection
  const closePeer = useCallback((remoteSocketId) => {
    if (peersRef.current[remoteSocketId]) {
      try {
        peersRef.current[remoteSocketId].onnegotiationneeded = null;
        peersRef.current[remoteSocketId].onicecandidate = null;
        peersRef.current[remoteSocketId].ontrack = null;
        peersRef.current[remoteSocketId].onconnectionstatechange = null;
        peersRef.current[remoteSocketId].oniceconnectionstatechange = null;
        peersRef.current[remoteSocketId].close();
      } catch {
        // ignore
      }
      delete peersRef.current[remoteSocketId];
      delete peerSendersRef.current[remoteSocketId];
      delete negotiationStateRef.current[remoteSocketId];
      delete iceRestartAttemptsRef.current[remoteSocketId];
      delete iceCandidatesQueueRef.current[remoteSocketId];
      delete remoteStreamsRef.current[remoteSocketId];
      setPeerStates((prev) => {
        const next = { ...prev };
        delete next[remoteSocketId];
        return next;
      });
      setRemoteFrames((prev) => {
        const next = { ...prev };
        delete next[remoteSocketId];
        return next;
      });
      setPeers((prev) => {
        const next = { ...prev };
        delete next[remoteSocketId];
        return next;
      });
      setRemoteStreams((prev) => {
        const next = { ...prev };
        delete next[remoteSocketId];
        return next;
      });
    }
  }, []);

  const closeAllPeers = useCallback(() => {
    Object.keys(peersRef.current).forEach((id) => closePeer(id));
  }, [closePeer]);

  // Perfect Negotiation helper — never silently drops renegotiation when signalingState !== 'stable'.
  const renegotiatePeer = useCallback(async (remoteSocketId, { iceRestart = false } = {}) => {
    const peer = peersRef.current[remoteSocketId];
    const socket = socketRef.current;
    if (!peer || !socket) return;

    if (!negotiationStateRef.current[remoteSocketId]) {
      negotiationStateRef.current[remoteSocketId] = {
        makingOffer: false,
        ignoreOffer: false,
        isSettingRemoteAnswerPending: false,
        pendingRenegotiation: false,
      };
    }
    const nState = negotiationStateRef.current[remoteSocketId];

    if (nState.makingOffer || peer.signalingState !== 'stable') {
      nState.pendingRenegotiation = true;
      return;
    }

    try {
      nState.makingOffer = true;
      nState.pendingRenegotiation = false;
      const offer = await peer.createOffer(iceRestart ? { iceRestart: true } : undefined);
      if (peer.signalingState !== 'stable') {
        nState.pendingRenegotiation = true;
        return;
      }
      await peer.setLocalDescription(offer);
      socket.emit('offer', { to: remoteSocketId, offer: peer.localDescription });
    } catch (err) {
      console.warn('Renegotiation failed with peer ' + remoteSocketId + ':', err);
    } finally {
      nState.makingOffer = false;
    }
  }, []);

  const renegotiateAllPeers = useCallback(async () => {
    for (const remoteSocketId of Object.keys(peersRef.current)) {
      await renegotiatePeer(remoteSocketId);
    }
  }, [renegotiatePeer]);

  // Create or retrieve Peer Connection.
  // Only the offerer (isInitiator = true) creates transceivers; answerer reuses offered transceivers.
  const createPeerConnection = useCallback((remoteSocketId, { isInitiator = false } = {}) => {
    if (peersRef.current[remoteSocketId]) {
      return peersRef.current[remoteSocketId];
    }

    const peer = new RTCPeerConnection({ iceServers: iceServersRef.current });
    peersRef.current[remoteSocketId] = peer;
    negotiationStateRef.current[remoteSocketId] = {
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      pendingRenegotiation: false,
    };
    iceRestartAttemptsRef.current[remoteSocketId] = 0;
    if (!iceCandidatesQueueRef.current[remoteSocketId]) {
      iceCandidatesQueueRef.current[remoteSocketId] = [];
    }
    setPeers((prev) => ({ ...prev, [remoteSocketId]: peer }));
    updatePeerState(remoteSocketId, 'connecting');

    if (isInitiator) {
      const audioTrack = audioTrackRef.current;
      const audioTr = peer.addTransceiver('audio', { direction: 'sendrecv' });
      if (audioTrack) {
        audioTr.sender.replaceTrack(audioTrack).catch(() => {});
      }

      const activeVideoTrack = isScreenSharingRef.current
        ? screenTrackRef.current
        : isVideoEnabledRef.current
        ? cameraTrackRef.current
        : null;
      const videoTr = peer.addTransceiver('video', { direction: 'sendrecv' });
      if (activeVideoTrack) {
        videoTr.sender.replaceTrack(activeVideoTrack).catch(() => {});
      }

      peerSendersRef.current[remoteSocketId] = {
        audioSender: audioTr.sender,
        videoSender: videoTr.sender,
      };
    } else {
      peerSendersRef.current[remoteSocketId] = { audioSender: null, videoSender: null };
    }

    // Perfect Negotiation: trigger offer cleanly whenever tracks/transceivers change
    peer.onnegotiationneeded = async () => {
      await renegotiatePeer(remoteSocketId);
    };

    // ICE Candidate generation
    peer.onicecandidate = (event) => {
      if (event.candidate && socketRef.current) {
        socketRef.current.emit('ice-candidate', {
          to: remoteSocketId,
          candidate: event.candidate,
        });
      }
    };

    // Remote Track received - update persistent MediaStream
    peer.ontrack = (event) => {
      syncPeerSenders(remoteSocketId, peer);
      let stream = remoteStreamsRef.current[remoteSocketId];
      if (!stream) {
        stream = event.streams && event.streams[0] ? event.streams[0] : new MediaStream();
        remoteStreamsRef.current[remoteSocketId] = stream;
      }

      if (!stream.getTracks().some((t) => t.id === event.track.id)) {
        stream.getTracks().forEach((oldTrack) => {
          if (oldTrack.kind === event.track.kind && oldTrack.readyState === 'ended') {
            stream.removeTrack(oldTrack);
          }
        });
        stream.addTrack(event.track);
      }

      const freshStream = new MediaStream(stream.getTracks());
      remoteStreamsRef.current[remoteSocketId] = freshStream;
      setRemoteStreams((prev) => ({
        ...prev,
        [remoteSocketId]: freshStream,
      }));

      if (event.track.kind === 'audio') {
        event.track.enabled = true;
      }

      event.track.onunmute = () => {
        event.track.enabled = true;
        const unmutedStream = new MediaStream(stream.getTracks());
        remoteStreamsRef.current[remoteSocketId] = unmutedStream;
        setRemoteStreams((prev) => ({ ...prev, [remoteSocketId]: unmutedStream }));
      };
      event.track.onended = () => {
        const endedStream = new MediaStream(stream.getTracks().filter((t) => t.readyState !== 'ended'));
        remoteStreamsRef.current[remoteSocketId] = endedStream;
        setRemoteStreams((prev) => ({ ...prev, [remoteSocketId]: endedStream }));
      };
    };

    const handleConnectionFailure = () => {
      const attempts = iceRestartAttemptsRef.current[remoteSocketId] || 0;
      if (attempts < MAX_ICE_RESTART_ATTEMPTS) {
        iceRestartAttemptsRef.current[remoteSocketId] = attempts + 1;
        updatePeerState(remoteSocketId, 'connecting');
        try {
          if (typeof peer.restartIce === 'function') {
            peer.restartIce();
          }
          renegotiatePeer(remoteSocketId, { iceRestart: true });
        } catch {
          updatePeerState(remoteSocketId, 'failed');
        }
      } else {
        updatePeerState(remoteSocketId, 'failed');
      }
    };

    peer.onconnectionstatechange = () => {
      const st = peer.connectionState;
      if (st === 'connected') {
        iceRestartAttemptsRef.current[remoteSocketId] = 0;
        updatePeerState(remoteSocketId, 'connected');
      } else if (st === 'connecting' || st === 'new') {
        updatePeerState(remoteSocketId, 'connecting');
      } else if (st === 'failed') {
        handleConnectionFailure();
      } else if (st === 'disconnected') {
        updatePeerState(remoteSocketId, 'connecting');
      }
    };

    peer.oniceconnectionstatechange = () => {
      const ist = peer.iceConnectionState;
      if (ist === 'connected' || ist === 'completed') {
        iceRestartAttemptsRef.current[remoteSocketId] = 0;
        updatePeerState(remoteSocketId, 'connected');
      } else if (ist === 'failed') {
        handleConnectionFailure();
      }
    };

    return peer;
  }, [renegotiatePeer, syncPeerSenders, updatePeerState]);

  // Manual Retry button action on failed VideoTile
  const retryPeer = useCallback((remoteSocketId) => {
    if (!remoteSocketId || !socketRef.current) return;
    closePeer(remoteSocketId);
    createPeerConnection(remoteSocketId, { isInitiator: true });
    renegotiatePeer(remoteSocketId, { iceRestart: true });
  }, [closePeer, createPeerConnection, renegotiatePeer]);

  // Initialize Local Media Stream
  const initLocalStream = useCallback(async (withVideo = false, withAudio = false) => {
    try {
      setMediaError(null);
      if (!withVideo && !withAudio) {
        return null;
      }

      const allowAudio = Boolean(withAudio) && canUnmuteRef.current;
      const allowVideo = Boolean(withVideo) && canEnableCameraRef.current;

      if (withAudio && !allowAudio) {
        setMediaError('Unmuting is currently disabled by the host.');
      }
      if (withVideo && !allowVideo) {
        setMediaError('Camera is currently disabled by the host.');
      }
      if (!allowVideo && !allowAudio) {
        return null;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: allowVideo
          ? {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              aspectRatio: { ideal: 1.7777777778 },
              facingMode: 'user',
            }
          : false,
        audio: allowAudio,
      });

      localStreamRef.current = stream;
      setLocalStream(stream);

      if (allowAudio) {
        const aTrack = stream.getAudioTracks()[0];
        audioTrackRef.current = aTrack || null;
        setIsAudioEnabled(true);
        isAudioEnabledRef.current = true;
        if (hasJoinedRoomRef.current) {
          socketRef.current?.emit('toggle-audio', { roomId, enabled: true });
        }
      }
      if (allowVideo) {
        const vTrack = stream.getVideoTracks()[0];
        cameraTrackRef.current = vTrack || null;
        setIsVideoEnabled(true);
        isVideoEnabledRef.current = true;
        startCameraFrameCapture(stream);
        if (hasJoinedRoomRef.current) {
          socketRef.current?.emit('toggle-video', { roomId, enabled: true });
        }
      }

      // Add tracks to any existing peer connections
      Object.entries(peersRef.current).forEach(([remoteSocketId, peer]) => {
        stream.getTracks().forEach((track) => {
          const transceivers = peer.getTransceivers ? peer.getTransceivers() : [];
          const tr = transceivers.find(
            (t) => t.receiver?.track?.kind === track.kind || t.sender?.track?.kind === track.kind
          );
          if (tr) {
            tr.direction = 'sendrecv';
          }
          const sender =
            track.kind === 'video'
              ? getVideoSender(peer, remoteSocketId)
              : getAudioSender(peer, remoteSocketId);
          if (sender) {
            sender.replaceTrack(track);
          } else {
            peer.addTrack(track, stream);
            syncPeerSenders(remoteSocketId, peer);
          }
        });
      });

      renegotiateAllPeers();

      return stream;
    } catch (err) {
      console.warn('getUserMedia error:', err);
      setMediaError(err.message || 'Could not access camera/microphone');
      return null;
    }
  }, [roomId, renegotiateAllPeers, startCameraFrameCapture]);

  // Fetch short-lived TURN credentials from authenticated backend route once per room session
  useEffect(() => {
    let active = true;
    if (!roomId) return undefined;
    meetingApi.getTurnCredentials?.()
      .then((res) => {
        const servers = res?.data?.data?.iceServers;
        if (active && Array.isArray(servers) && servers.length > 0) {
          iceServersRef.current = servers;
        }
      })
      .catch(() => {
        // Keep STUN/static fallback cleanly
      });
    return () => {
      active = false;
    };
  }, [roomId]);

  // Main Socket & WebRTC setup
  useEffect(() => {
    if (!roomId) return;

    const socket = getSocket();
    socketRef.current = socket;

    socket.on('connect', () => {
      hasJoinedRoomRef.current = false;
      setConnectionStatus('connected');
      // Rebuild stale peers cleanly after a reconnect
      if (Object.keys(peersRef.current).length > 0) {
        needsPeerRebuildRef.current = true;
        closeAllPeers();
      }
      // Send a single canonical identifier (meetingCode); server derives meetingId, roomId, and isHost.
      socket.emit('join-room', {
        meetingCode: roomId,
        initialAudio: canUnmuteRef.current && isAudioEnabledRef.current,
        initialVideo: canEnableCameraRef.current && isVideoEnabledRef.current,
      });
    });

    socket.on('room-joined', ({ permissions, activeScreenSharer, isHost }) => {
      hasJoinedRoomRef.current = true;
      setConnectionStatus('connected');

      const nextCanShare = isHost ? true : Boolean(permissions?.canShareScreen ?? true);
      const nextCanChat = isHost ? true : Boolean(permissions?.canChat ?? true);
      const nextCanUnmute = isHost ? true : Boolean(permissions?.canUnmute ?? true);
      const nextCanCam = isHost ? true : Boolean(permissions?.canEnableCamera ?? true);

      setScreenShareAllowed(nextCanShare);
      setCanChat(nextCanChat);
      setCanUnmute(nextCanUnmute);
      setCanEnableCamera(nextCanCam);
      canUnmuteRef.current = nextCanUnmute;
      canEnableCameraRef.current = nextCanCam;
      canChatRef.current = nextCanChat;

      if (activeScreenSharer) {
        setActiveScreenShare(activeScreenSharer);
        activeScreenShareRef.current = activeScreenSharer;
      } else {
        setActiveScreenShare(null);
        activeScreenShareRef.current = null;
        setRemoteScreenShareFrame(null);
      }

      // Enforce permissions on media already started from the join preview
      if (!nextCanUnmute && audioTrackRef.current && isAudioEnabledRef.current) {
        audioTrackRef.current.enabled = false;
        setIsAudioEnabled(false);
        isAudioEnabledRef.current = false;
        callbacksRef.current?.onMutedByHost?.();
      }
      if (!nextCanCam && cameraTrackRef.current && isVideoEnabledRef.current) {
        cameraTrackRef.current.stop();
        if (localStreamRef.current) {
          localStreamRef.current.removeTrack(cameraTrackRef.current);
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        }
        cameraTrackRef.current = null;
        stopCameraFrameCapture();
        setIsVideoEnabled(false);
        isVideoEnabledRef.current = false;
        callbacksRef.current?.onCameraDisabledByHost?.();
      }

      // Sync current mic & camera state AFTER room-joined confirmation (including after reconnects)
      socket.emit('toggle-audio', { roomId, enabled: nextCanUnmute && isAudioEnabledRef.current });
      socket.emit('toggle-video', { roomId, enabled: nextCanCam && isVideoEnabledRef.current });
    });

    socket.on('connect_error', () => {
      setConnectionStatus('error');
    });

    socket.on('disconnect', () => {
      hasJoinedRoomRef.current = false;
      needsPeerRebuildRef.current = true;
      closeAllPeers();
      setActiveScreenShare(null);
      activeScreenShareRef.current = null;
      setRemoteScreenShareFrame(null);
      setConnectionStatus('disconnected');
    });

    // Room state and participants list (rebuilds fresh offers after reconnect)
    socket.on('room-participants', (currentParticipants) => {
      setParticipants(currentParticipants);
      setConnectionStatus('connected');

      if (needsPeerRebuildRef.current) {
        needsPeerRebuildRef.current = false;
        currentParticipants.forEach((p) => {
          if (p.socketId && p.socketId !== socket.id && !peersRef.current[p.socketId]) {
            createPeerConnection(p.socketId, { isInitiator: true });
          }
        });
      }
    });

    socket.on('room-permissions', ({ permissions, activeScreenSharer, isHost }) => {
      if (isHost) {
        setScreenShareAllowed(true);
        setCanChat(true);
        setCanUnmute(true);
        setCanEnableCamera(true);
      } else {
        if (permissions?.canShareScreen !== undefined) setScreenShareAllowed(Boolean(permissions.canShareScreen));
        if (permissions?.canChat !== undefined) setCanChat(Boolean(permissions.canChat));
        if (permissions?.canUnmute !== undefined) setCanUnmute(Boolean(permissions.canUnmute));
        if (permissions?.canEnableCamera !== undefined) setCanEnableCamera(Boolean(permissions.canEnableCamera));
      }
      if (activeScreenSharer) {
        setActiveScreenShare(activeScreenSharer);
        activeScreenShareRef.current = activeScreenSharer;
      } else {
        setActiveScreenShare(null);
        activeScreenShareRef.current = null;
        setRemoteScreenShareFrame(null);
      }
    });

    socket.on('room-permissions-updated', ({ permissions, participants: updatedParticipants }) => {
      if (updatedParticipants) {
        setParticipants(updatedParticipants);
      }
      const myId = currentUser?._id?.toString();
      const me = updatedParticipants?.find((p) => p.userId === myId);
      if (me) {
        if (me.canShareScreen !== undefined) setScreenShareAllowed(Boolean(me.canShareScreen));
        if (me.canChat !== undefined) setCanChat(Boolean(me.canChat));
        if (me.canUnmute !== undefined) setCanUnmute(Boolean(me.canUnmute));
        if (me.canEnableCamera !== undefined) setCanEnableCamera(Boolean(me.canEnableCamera));
      } else if (permissions) {
        if (permissions.canShareScreen !== undefined) setScreenShareAllowed(Boolean(permissions.canShareScreen));
        if (permissions.canChat !== undefined) setCanChat(Boolean(permissions.canChat));
        if (permissions.canUnmute !== undefined) setCanUnmute(Boolean(permissions.canUnmute));
        if (permissions.canEnableCamera !== undefined) setCanEnableCamera(Boolean(permissions.canEnableCamera));
      }
    });

    socket.on('participant-permission-updated', ({ socketId, canShareScreen }) => {
      setParticipants((prev) =>
        prev.map((p) => (p.socketId === socketId ? { ...p, canShareScreen } : p))
      );
      if (socket.id === socketId) {
        setScreenShareAllowed(Boolean(canShareScreen));
      }
    });

    // When someone joins, existing users act as offerers (creating transceivers)
    socket.on('user-joined', async ({ socketId, user }) => {
      setParticipants((prev) => {
        if (prev.some((p) => p.socketId === socketId)) return prev;
        return [...prev, { ...user, socketId }];
      });

      // Creating peer as initiator adds sendrecv transceivers -> fires onnegotiationneeded
      createPeerConnection(socketId, { isInitiator: true });
    });

    // Handle Offer using Perfect Negotiation (deterministic polite/impolite roles)
    socket.on('offer', async ({ from, offer }) => {
      const peer = createPeerConnection(from, { isInitiator: false });
      const nState = negotiationStateRef.current[from] || {
        makingOffer: false,
        ignoreOffer: false,
        isSettingRemoteAnswerPending: false,
        pendingRenegotiation: false,
      };
      negotiationStateRef.current[from] = nState;

      const polite = String(socket.id) < String(from);
      const readyForOffer =
        !nState.makingOffer &&
        (peer.signalingState === 'stable' || nState.isSettingRemoteAnswerPending);
      const offerCollision = !readyForOffer;

      nState.ignoreOffer = !polite && offerCollision;
      if (nState.ignoreOffer) {
        return;
      }

      try {
        await peer.setRemoteDescription(new RTCSessionDescription(offer));
        await flushQueuedIceCandidates(from, peer);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        socket.emit('answer', { to: from, answer: peer.localDescription });

        // Attach local tracks to the offered transceivers without creating duplicate transceivers
        syncPeerSenders(from, peer);
        const senders = peerSendersRef.current[from] || {};
        if (audioTrackRef.current && senders.audioSender && !senders.audioSender.track) {
          await senders.audioSender.replaceTrack(audioTrackRef.current).catch(() => {});
        }
        const activeVideoTrack = isScreenSharingRef.current
          ? screenTrackRef.current
          : isVideoEnabledRef.current
          ? cameraTrackRef.current
          : null;
        if (activeVideoTrack && senders.videoSender && !senders.videoSender.track) {
          await senders.videoSender.replaceTrack(activeVideoTrack).catch(() => {});
        }
      } catch (err) {
        console.error('Failed to handle offer:', err);
      } finally {
        if (nState.pendingRenegotiation && peer.signalingState === 'stable') {
          nState.pendingRenegotiation = false;
          renegotiatePeer(from);
        }
      }
    });

    // Handle Answer (flushes queued ICE + triggers any pending renegotiation)
    socket.on('answer', async ({ from, answer }) => {
      const peer = peersRef.current[from];
      const nState = negotiationStateRef.current[from];
      if (!peer || peer.signalingState !== 'have-local-offer') return;

      try {
        if (nState) nState.isSettingRemoteAnswerPending = true;
        await peer.setRemoteDescription(new RTCSessionDescription(answer));
        syncPeerSenders(from, peer);
        await flushQueuedIceCandidates(from, peer);
      } catch (err) {
        console.error('Failed to set remote answer:', err);
      } finally {
        if (nState) {
          nState.isSettingRemoteAnswerPending = false;
          if (nState.pendingRenegotiation && peer.signalingState === 'stable') {
            nState.pendingRenegotiation = false;
            renegotiatePeer(from);
          }
        }
      }
    });

    // Handle ICE Candidate (ignores candidates for rejected colliding offers cleanly)
    socket.on('ice-candidate', async ({ from, candidate }) => {
      const peer = peersRef.current[from];
      const nState = negotiationStateRef.current[from];
      if (peer && peer.remoteDescription && peer.remoteDescription.type) {
        try {
          await peer.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          if (!nState?.ignoreOffer) {
            console.error('Failed to add ice candidate:', err);
          }
        }
      } else {
        if (!iceCandidatesQueueRef.current[from]) {
          iceCandidatesQueueRef.current[from] = [];
        }
        iceCandidatesQueueRef.current[from].push(candidate);
      }
    });

    // Dedicated Audio Signaling (matching reference implementation)
    socket.on('audio-offer', async ({ from, offer }) => {
      const peer = createPeerConnection(from, { isInitiator: false });
      try {
        if (peer.signalingState !== 'stable') {
          await Promise.all([
            peer.setLocalDescription({ type: 'rollback' }).catch(() => {}),
          ]);
        }
        await peer.setRemoteDescription(new RTCSessionDescription(offer));
        await flushQueuedIceCandidates(from, peer);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        socket.emit('answer', { to: from, answer });
        socket.emit('audio-answer', { to: from, answer });
      } catch (err) {
        console.error('Failed to handle audio-offer:', err);
      }
    });

    socket.on('audio-answer', async ({ from, answer }) => {
      const peer = peersRef.current[from];
      if (peer && peer.signalingState === 'have-local-offer') {
        try {
          await peer.setRemoteDescription(new RTCSessionDescription(answer));
          await flushQueuedIceCandidates(from, peer);
        } catch (err) {
          console.error('Failed to set remote audio-answer:', err);
        }
      }
    });

    socket.on('audio-ice-candidate', async ({ from, candidate }) => {
      const peer = peersRef.current[from];
      if (peer && peer.remoteDescription && peer.remoteDescription.type) {
        try {
          await peer.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.error('Failed to add audio ice candidate:', err);
        }
      } else {
        if (!iceCandidatesQueueRef.current[from]) {
          iceCandidatesQueueRef.current[from] = [];
        }
        iceCandidatesQueueRef.current[from].push(candidate);
      }
    });

    // Participant state updates
    socket.on('participant-audio-toggle', ({ socketId, enabled }) => {
      setParticipants((prev) =>
        prev.map((p) => (p.socketId === socketId ? { ...p, audio: enabled } : p))
      );
      if (remoteStreamsRef.current[socketId]) {
        const currentStream = remoteStreamsRef.current[socketId];
        currentStream.getAudioTracks().forEach((t) => {
          t.enabled = Boolean(enabled);
        });
        const refreshed = new MediaStream(currentStream.getTracks());
        remoteStreamsRef.current[socketId] = refreshed;
        setRemoteStreams((prev) => ({ ...prev, [socketId]: refreshed }));
        if (enabled) {
          playRemoteAudio(socketId, refreshed);
        }
      }
    });

    socket.on('participant-video-toggle', ({ socketId, enabled }) => {
      setParticipants((prev) =>
        prev.map((p) => (p.socketId === socketId ? { ...p, video: enabled } : p))
      );
      if (remoteStreamsRef.current[socketId]) {
        const currentStream = remoteStreamsRef.current[socketId];
        const refreshed = new MediaStream(currentStream.getTracks());
        remoteStreamsRef.current[socketId] = refreshed;
        setRemoteStreams((prev) => ({ ...prev, [socketId]: refreshed }));
      }
    });

    // Participant Left
    socket.on('participant-left', ({ socketId }) => {
      closePeer(socketId);
      setParticipants((prev) => prev.filter((p) => p.socketId !== socketId));
      setActiveScreenShare((curr) => {
        if (curr?.socketId === socketId) {
          activeScreenShareRef.current = null;
          setRemoteScreenShareFrame(null);
          return null;
        }
        return curr;
      });
    });

    // Helper: stop active or pending local share and restore live camera track if it was on
    const clearPendingShare = () => {
      const pending = pendingScreenShareRef.current;
      if (pending) {
        if (pending.track) {
          pending.track.onended = null;
          pending.track.stop();
        }
        pending.stream?.getTracks?.().forEach((t) => t.stop());
        pendingScreenShareRef.current = null;
      }
    };

    const stopShareAndRestoreCamera = async ({ notifyServer = false } = {}) => {
      clearPendingShare();
      if (screenTrackRef.current) {
        screenTrackRef.current.onended = null;
        screenTrackRef.current.stop();
        screenTrackRef.current = null;
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks?.().forEach((t) => {
          t.onended = null;
          t.stop();
        });
      }
      setScreenStream(null);
      screenStreamRef.current = null;
      setIsScreenSharing(false);
      isScreenSharingRef.current = false;
      setRemoteScreenShareFrame(null);

      const hasLiveCamera =
        isVideoEnabledRef.current &&
        cameraTrackRef.current &&
        cameraTrackRef.current.readyState === 'live';
      const restoreTrack = hasLiveCamera ? cameraTrackRef.current : null;

      for (const [remoteSocketId, peer] of Object.entries(peersRef.current)) {
        try {
          const videoSender = getVideoSender(peer, remoteSocketId);
          if (videoSender) {
            await videoSender.replaceTrack(restoreTrack);
          } else if (restoreTrack && localStreamRef.current) {
            peer.addTrack(restoreTrack, localStreamRef.current);
            syncPeerSenders(remoteSocketId, peer);
          }
        } catch (e) {
          console.warn('Error restoring camera track:', e);
        }
      }
      renegotiateAllPeers();
      stopScreenFrameCapture();
      if (hasLiveCamera && localStreamRef.current) {
        startCameraFrameCapture(localStreamRef.current);
      }
      if (notifyServer) {
        socketRef.current?.emit('screen-share-stopped', { roomId });
      }
    };

    // Server approved our screen-share request: NOW send the screen track to all peers
    socket.on('screen-share-approved', async () => {
      const pending = pendingScreenShareRef.current;
      if (!pending || !pending.track || pending.track.readyState !== 'live') {
        clearPendingShare();
        socketRef.current?.emit('screen-share-stopped', { roomId });
        return;
      }
      pendingScreenShareRef.current = null;
      const { stream: displayStream, track: screenTrack } = pending;

      screenTrackRef.current = screenTrack;
      setScreenStream(displayStream);
      screenStreamRef.current = displayStream;

      screenTrack.onended = () => {
        stopShareAndRestoreCamera({ notifyServer: true });
      };

      for (const [remoteSocketId, peer] of Object.entries(peersRef.current)) {
        try {
          const transceivers = peer.getTransceivers ? peer.getTransceivers() : [];
          const vt = transceivers.find(
            (t) => t.receiver?.track?.kind === 'video' || t.sender?.track?.kind === 'video'
          );
          if (vt) {
            vt.direction = 'sendrecv';
          }
          const videoSender = getVideoSender(peer, remoteSocketId);
          if (videoSender) {
            await videoSender.replaceTrack(screenTrack);
          } else {
            peer.addTrack(screenTrack, displayStream);
            syncPeerSenders(remoteSocketId, peer);
          }
        } catch (e) {
          console.warn('Error sending screen share track to peer:', remoteSocketId, e);
        }
      }

      setIsScreenSharing(true);
      isScreenSharingRef.current = true;
      renegotiateAllPeers();
      startScreenFrameCapture(displayStream);
    });

    // Screen Share start / stop notifications
    socket.on('screen-share-started', ({ socketId, user, userId, name }) => {
      const prevSocketId = activeScreenShareRef.current?.socketId;
      if (prevSocketId && prevSocketId !== socketId) {
        setRemoteScreenShareFrame(null);
      }
      const nextShare = {
        socketId,
        userId: userId || user?._id,
        name: name || user?.name,
        user,
      };
      activeScreenShareRef.current = nextShare;
      setActiveScreenShare(nextShare);
      if (remoteStreamsRef.current[socketId]) {
        setRemoteStreams((prev) => ({ ...prev, [socketId]: remoteStreamsRef.current[socketId] }));
      }
    });

    socket.on('screen-share-stopped', ({ socketId }) => {
      setRemoteScreenShareFrame(null);
      setActiveScreenShare((curr) => {
        if (curr?.socketId === socketId) {
          activeScreenShareRef.current = null;
          return null;
        }
        return curr;
      });
      if (remoteStreamsRef.current[socketId]) {
        setRemoteStreams((prev) => ({ ...prev, [socketId]: remoteStreamsRef.current[socketId] }));
      }
    });

    // Socket frame relays (reference pattern)
    socket.on('camera-frame', ({ socketId, frame }) => {
      setRemoteFrames((prev) => ({ ...prev, [socketId]: frame }));
    });

    socket.on('screen-share-frame', ({ socketId, frame }) => {
      if (activeScreenShareRef.current && socketId && activeScreenShareRef.current.socketId !== socketId) {
        return;
      }
      if (!activeScreenShareRef.current) return;
      setRemoteScreenShareFrame(frame);
    });

    // Force Stop Screen Share (e.g. host revoked permission or stopped share)
    socket.on('force-stop-screen-share', async () => {
      if (isScreenSharingRef.current || pendingScreenShareRef.current) {
        await stopShareAndRestoreCamera({ notifyServer: false });
      }
      setRemoteScreenShareFrame(null);
      callbacksRef.current?.onScreenShareRevoked?.();
    });

    // Screen Share Denied (abort pending capture without sending track)
    socket.on('screen-share-denied', ({ message }) => {
      clearPendingShare();
      setMediaError(message || 'Screen sharing denied.');
    });

    // Force Mute from Host
    socket.on('force-mute', () => {
      if (audioTrackRef.current) {
        audioTrackRef.current.enabled = false;
      }
      setIsAudioEnabled(false);
      isAudioEnabledRef.current = false;
      callbacksRef.current?.onMutedByHost?.();
    });

    // Force Camera Off from Host (client-side enforcement for P2P mesh)
    socket.on('force-camera-off', () => {
      if (cameraTrackRef.current) {
        cameraTrackRef.current.stop();
        if (localStreamRef.current) {
          localStreamRef.current.removeTrack(cameraTrackRef.current);
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        }
        cameraTrackRef.current = null;
      }
      stopCameraFrameCapture();
      setIsVideoEnabled(false);
      isVideoEnabledRef.current = false;
      callbacksRef.current?.onCameraDisabledByHost?.();
    });

    socket.on('join-rejected', ({ message }) => {
      setConnectionStatus('error');
      setMediaError(message || 'Unable to join this meeting room.');
      callbacksRef.current?.onJoinRejected?.(message || 'Unable to join this meeting room.');
    });

    // Request Unmute from Host
    socket.on('unmute-requested', ({ hostName }) => {
      setUnmuteRequest({ hostName: hostName || 'The host' });
    });

    // Chat message
    socket.on('new-message', (message) => {
      setMessages((prev) => [...prev, message]);
    });

    // Poll events
    socket.on('active-poll', (poll) => setActivePoll(poll));
    socket.on('poll-published', (poll) => setActivePoll(poll));
    socket.on('poll-updated', (poll) => setActivePoll(poll));
    socket.on('poll-closed', (poll) => setActivePoll(poll));
    socket.on('poll-result-published', (poll) => setActivePoll(poll));

    // Meeting lifecycle
    socket.on('meeting-ended', () => {
      callbacksRef.current?.onMeetingEnded?.();
    });

    socket.on('removed-from-meeting', () => {
      callbacksRef.current?.onRemovedFromMeeting?.();
    });

    socket.on('error-message', ({ message }) => {
      setMediaError(message);
    });

    // Waiting Room (host receives live waiting list updates)
    socket.on('waiting-list-updated', (users) => {
      setWaitingList(Array.isArray(users) ? users : []);
    });

    // Join room if already connected
    if (socket.connected) {
      hasJoinedRoomRef.current = false;
      setConnectionStatus('connected');
      socket.emit('join-room', {
        meetingCode: roomId,
        initialAudio: canUnmuteRef.current && isAudioEnabledRef.current,
        initialVideo: canEnableCameraRef.current && isVideoEnabledRef.current,
      });
    }

    return () => {
      hasJoinedRoomRef.current = false;
      if (socketRef.current) {
        socketRef.current.emit('leave-room', { roomId, meetingId });
        socketRef.current.off('connect');
        socketRef.current.off('room-joined');
        socketRef.current.off('disconnect');
        socketRef.current.off('connect_error');
        socketRef.current.off('room-participants');
        socketRef.current.off('room-permissions');
        socketRef.current.off('room-permissions-updated');
        socketRef.current.off('participant-permission-updated');
        socketRef.current.off('user-joined');
        socketRef.current.off('offer');
        socketRef.current.off('answer');
        socketRef.current.off('ice-candidate');
        socketRef.current.off('audio-offer');
        socketRef.current.off('audio-answer');
        socketRef.current.off('audio-ice-candidate');
        socketRef.current.off('participant-audio-toggle');
        socketRef.current.off('participant-video-toggle');
        socketRef.current.off('participant-left');
        socketRef.current.off('screen-share-approved');
        socketRef.current.off('screen-share-started');
        socketRef.current.off('screen-share-stopped');
        socketRef.current.off('camera-frame');
        socketRef.current.off('screen-share-frame');
        socketRef.current.off('force-stop-screen-share');
        socketRef.current.off('screen-share-denied');
        socketRef.current.off('force-mute');
        socketRef.current.off('unmute-requested');
        socketRef.current.off('new-message');
        socketRef.current.off('active-poll');
        socketRef.current.off('poll-published');
        socketRef.current.off('poll-updated');
        socketRef.current.off('poll-closed');
        socketRef.current.off('poll-result-published');
        socketRef.current.off('meeting-ended');
        socketRef.current.off('removed-from-meeting');
        socketRef.current.off('force-camera-off');
        socketRef.current.off('join-rejected');
        socketRef.current.off('error-message');
        socketRef.current.off('waiting-list-updated');
      }

      // Cleanup local tracks
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (screenTrackRef.current) {
        screenTrackRef.current.onended = null;
        screenTrackRef.current.stop();
      }
      if (pendingScreenShareRef.current) {
        if (pendingScreenShareRef.current.track) {
          pendingScreenShareRef.current.track.onended = null;
          pendingScreenShareRef.current.track.stop();
        }
        pendingScreenShareRef.current.stream?.getTracks?.().forEach((t) => t.stop());
        pendingScreenShareRef.current = null;
      }

      // Stop frame captures and clear stale presentation frame
      stopCameraFrameCapture();
      stopScreenFrameCapture();
      setRemoteScreenShareFrame(null);
      setActiveScreenShare(null);
      activeScreenShareRef.current = null;

      // Close all peer connections
      closeAllPeers();
    };
  }, [
    roomId,
    meetingId,
    currentUser,
    createPeerConnection,
    closePeer,
    closeAllPeers,
    flushQueuedIceCandidates,
    renegotiatePeer,
    renegotiateAllPeers,
    syncPeerSenders,
    playRemoteAudio,
    startCameraFrameCapture,
    stopCameraFrameCapture,
    stopScreenFrameCapture,
  ]);

  // Toggle Microphone (client-side canUnmute check for P2P mesh)
  const toggleAudio = useCallback(async () => {
    try {
      if (!isAudioEnabledRef.current && !canUnmute) {
        setMediaError('Unmuting is currently disabled by the host.');
        return;
      }
      if (!audioTrackRef.current) {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const newTrack = audioStream.getAudioTracks()[0];
        if (!newTrack) return;
        audioTrackRef.current = newTrack;

        if (!localStreamRef.current) {
          localStreamRef.current = new MediaStream([newTrack]);
        } else {
          localStreamRef.current.getAudioTracks().forEach((t) => localStreamRef.current.removeTrack(t));
          localStreamRef.current.addTrack(newTrack);
        }

        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));

        // Replace audio track on all peer senders
        for (const [remoteSocketId, peer] of Object.entries(peersRef.current)) {
          try {
            const transceivers = peer.getTransceivers ? peer.getTransceivers() : [];
            const at = transceivers.find(
              (t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio'
            );
            if (at) {
              at.direction = 'sendrecv';
            }
            const audioSender = getAudioSender(peer, remoteSocketId);
            if (audioSender) {
              await audioSender.replaceTrack(newTrack);
            } else {
              peer.addTrack(newTrack, localStreamRef.current);
              syncPeerSenders(remoteSocketId, peer);
            }
          } catch (e) {
            console.warn('Error updating audio track on peer:', remoteSocketId, e);
          }
        }

        setIsAudioEnabled(true);
        isAudioEnabledRef.current = true;
        renegotiateAllPeers();
        socketRef.current?.emit('toggle-audio', { roomId, enabled: true });
        return;
      }

      const newState = !audioTrackRef.current.enabled;
      audioTrackRef.current.enabled = newState;
      setIsAudioEnabled(newState);
      isAudioEnabledRef.current = newState;
      socketRef.current?.emit('toggle-audio', { roomId, enabled: newState });
    } catch (err) {
      console.warn('Microphone toggle failed:', err);
      setMediaError('Microphone permission denied or unavailable');
    }
  }, [roomId, renegotiateAllPeers, canUnmute]);

  // Toggle Camera (Hardware release on turn-off, fresh acquire on turn-on)
  const toggleVideo = useCallback(async () => {
    try {
      if (!isVideoEnabled && !canEnableCamera) {
        setMediaError('Camera is currently disabled by the host.');
        return;
      }
      if (isVideoEnabled && cameraTrackRef.current) {
        // Stop hardware track completely to turn off camera LED light
        cameraTrackRef.current.stop();
        if (localStreamRef.current) {
          localStreamRef.current.removeTrack(cameraTrackRef.current);
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        }
        cameraTrackRef.current = null;
        setIsVideoEnabled(false);
        isVideoEnabledRef.current = false;

        // If not screen sharing, replace video track with null on all peers
        if (!isScreenSharingRef.current) {
          for (const [remoteSocketId, peer] of Object.entries(peersRef.current)) {
            try {
              const videoSender = getVideoSender(peer, remoteSocketId);
              if (videoSender) {
                await videoSender.replaceTrack(null);
              }
            } catch (e) {
              console.warn('Error clearing video track on peer:', remoteSocketId, e);
            }
          }
          renegotiateAllPeers();
        }

        stopCameraFrameCapture();
        socketRef.current?.emit('toggle-video', { roomId, enabled: false });
        return;
      }

      // Re-acquire camera hardware track
      const videoStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          aspectRatio: { ideal: 1.7777777778 },
          facingMode: 'user',
        },
      });
      const newTrack = videoStream.getVideoTracks()[0];
      if (!newTrack) return;
      cameraTrackRef.current = newTrack;

      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream([newTrack]);
      } else {
        localStreamRef.current.getVideoTracks().forEach((t) => localStreamRef.current.removeTrack(t));
        localStreamRef.current.addTrack(newTrack);
      }

      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));

      // If not actively screen sharing, send fresh camera track to all peers
      if (!isScreenSharingRef.current) {
        for (const [remoteSocketId, peer] of Object.entries(peersRef.current)) {
          try {
            const transceivers = peer.getTransceivers ? peer.getTransceivers() : [];
            const vt = transceivers.find(
              (t) => t.receiver?.track?.kind === 'video' || t.sender?.track?.kind === 'video'
            );
            if (vt) {
              vt.direction = 'sendrecv';
            }
            const videoSender = getVideoSender(peer, remoteSocketId);
            if (videoSender) {
              await videoSender.replaceTrack(newTrack);
            } else {
              peer.addTrack(newTrack, localStreamRef.current);
              syncPeerSenders(remoteSocketId, peer);
            }
          } catch (e) {
            console.warn('Error updating video track on peer:', remoteSocketId, e);
          }
        }
        renegotiateAllPeers();
      }

      setIsVideoEnabled(true);
      isVideoEnabledRef.current = true;
      startCameraFrameCapture(localStreamRef.current);
      socketRef.current?.emit('toggle-video', { roomId, enabled: true });
    } catch (err) {
      console.warn('Camera toggle failed:', err);
      setMediaError('Camera permission denied or unavailable');
    }
  }, [roomId, isVideoEnabled, renegotiateAllPeers, startCameraFrameCapture, stopCameraFrameCapture, canEnableCamera]);

  // Stop Screen Share (button, browser bar, or unmount cleanup)
  const stopScreenShare = useCallback(async () => {
    if (pendingScreenShareRef.current) {
      const pending = pendingScreenShareRef.current;
      if (pending.track) {
        pending.track.onended = null;
        pending.track.stop();
      }
      pending.stream?.getTracks?.().forEach((t) => t.stop());
      pendingScreenShareRef.current = null;
    }
    if (screenTrackRef.current) {
      screenTrackRef.current.onended = null;
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks?.().forEach((t) => {
        t.onended = null;
        t.stop();
      });
    }
    setScreenStream(null);
    screenStreamRef.current = null;
    setIsScreenSharing(false);
    isScreenSharingRef.current = false;
    setRemoteScreenShareFrame(null);

    // Restore live camera track to peers if camera is enabled
    const hasLiveCamera =
      isVideoEnabledRef.current &&
      cameraTrackRef.current &&
      cameraTrackRef.current.readyState === 'live';
    const restoreTrack = hasLiveCamera ? cameraTrackRef.current : null;
    for (const [remoteSocketId, peer] of Object.entries(peersRef.current)) {
      try {
        const videoSender = getVideoSender(peer, remoteSocketId);
        if (videoSender) {
          await videoSender.replaceTrack(restoreTrack);
        } else if (restoreTrack && localStreamRef.current) {
          peer.addTrack(restoreTrack, localStreamRef.current);
          syncPeerSenders(remoteSocketId, peer);
        }
      } catch (e) {
        console.warn('Error restoring camera track to peer:', remoteSocketId, e);
      }
    }

    renegotiateAllPeers();
    stopScreenFrameCapture();
    if (hasLiveCamera && localStreamRef.current) {
      startCameraFrameCapture(localStreamRef.current);
    }
    socketRef.current?.emit('screen-share-stopped', { roomId });
  }, [roomId, renegotiateAllPeers, stopScreenFrameCapture, startCameraFrameCapture, syncPeerSenders]);

  // Start Screen Share: capture inside user gesture, but wait for server approval before sending track
  const startScreenShare = useCallback(async () => {
    try {
      setMediaError(null);
      if (!isScreenShareSupported) {
        setMediaError('Screen sharing is not supported on this browser or device.');
        return;
      }

      if (
        activeScreenShareRef.current &&
        activeScreenShareRef.current.socketId &&
        activeScreenShareRef.current.socketId !== socketRef.current?.id
      ) {
        const sharerName = activeScreenShareRef.current.name || 'Another participant';
        setMediaError(`${sharerName} is currently sharing their screen. Only one presenter is allowed at a time.`);
        return;
      }

      if (!socketRef.current?.connected) {
        setMediaError('Cannot start screen sharing while disconnected.');
        return;
      }

      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });

      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) {
        displayStream.getTracks().forEach((t) => t.stop());
        return;
      }

      // Hold captured track locally until server grants the single-presenter lock
      pendingScreenShareRef.current = { stream: displayStream, track: screenTrack };

      screenTrack.onended = () => {
        stopScreenShare();
      };

      socketRef.current.emit('request-screen-share', { roomId });
    } catch (err) {
      if (err.name !== 'NotAllowedError') {
        console.warn('Screen share failed:', err);
        setMediaError('Could not share screen: ' + (err.message || err.name));
      }
    }
  }, [roomId, isScreenShareSupported, stopScreenShare]);

  // Accept Unmute Request
  const acceptUnmuteRequest = useCallback(async () => {
    setUnmuteRequest(null);
    if (!isAudioEnabled) {
      await toggleAudio();
    }
  }, [isAudioEnabled, toggleAudio]);

  const declineUnmuteRequest = useCallback(() => {
    setUnmuteRequest(null);
  }, []);

  // Send Chat Message
  const sendMessage = useCallback((content, file = null) => {
    let textContent = '';
    let fileData = null;

    if (typeof content === 'object' && content !== null) {
      textContent = content.text || content.content || content.message || '';
      fileData = content.file || file || null;
    } else {
      textContent = content || '';
      fileData = file || null;
    }

    if ((!textContent.trim() && !fileData) || !socketRef.current) return;
    if (!canChat) {
      setMediaError('Chat is currently disabled by the host.');
      return;
    }

    socketRef.current.emit('send-message', {
      roomId,
      message: textContent.trim(),
      file: fileData,
    });
  }, [roomId, canChat]);

  // Host Controls: Mute Participant
  const muteParticipant = useCallback((targetSocketId) => {
    socketRef.current?.emit('mute-participant', { roomId, targetSocketId });
  }, [roomId]);

  // Host Controls: Request Participant to Unmute
  const requestUnmute = useCallback((targetSocketId) => {
    socketRef.current?.emit('request-unmute', { roomId, targetSocketId });
  }, [roomId]);

  // Host Controls: Screen Share Permission Toggle
  const setScreenSharePermission = useCallback((targetSocketId = null, allowed = true) => {
    socketRef.current?.emit('set-screen-share-permission', {
      roomId,
      targetSocketId,
      allowed: Boolean(allowed),
    });
  }, [roomId]);

  // Host Controls: Stop Participant Screen Share
  const stopParticipantScreenShare = useCallback((targetSocketId) => {
    socketRef.current?.emit('host-stop-screen-share', { roomId, targetSocketId });
  }, [roomId]);

  // Host Controls: Remove Participant
  const removeParticipant = useCallback((targetSocketId) => {
    socketRef.current?.emit('remove-participant', { roomId, targetSocketId });
  }, [roomId]);

  // Host Controls: Waiting Room Admission / Denial
  const admitWaitingUser = useCallback((userId) => {
    socketRef.current?.emit('host-admit-user', { roomId, meetingId, userId });
  }, [roomId, meetingId]);

  const denyWaitingUser = useCallback((userId) => {
    socketRef.current?.emit('host-deny-user', { roomId, meetingId, userId });
  }, [roomId, meetingId]);

  // Host Controls: End Meeting for All
  const endMeetingForAll = useCallback(() => {
    socketRef.current?.emit('end-meeting', { roomId, meetingId });
  }, [roomId, meetingId]);

  // Poll Actions
  const createPoll = useCallback((pollData) => {
    socketRef.current?.emit('create-poll', { roomId, ...pollData });
  }, [roomId]);

  const votePoll = useCallback((payload) => {
    if (payload && typeof payload === 'object') {
      socketRef.current?.emit('vote-poll', {
        roomId,
        pollId: payload.pollId,
        optionId: payload.optionId,
      });
    } else {
      socketRef.current?.emit('vote-poll', { roomId, optionId: payload });
    }
  }, [roomId]);

  const endPoll = useCallback((pollId) => {
    socketRef.current?.emit('end-poll', { roomId, pollId });
  }, [roomId]);

  const publishPollResult = useCallback((pollId) => {
    socketRef.current?.emit('publish-poll-result', { roomId, pollId });
  }, [roomId]);

  return {
    socketId: socketRef.current?.id || null,
    localStream,
    screenStream,
    remoteStreams,
    remoteFrames,
    remoteScreenShareFrame,
    peerStates,
    retryPeer,
    peers,
    participants,
    messages,
    waitingList,
    activePoll,
    isAudioEnabled,
    isVideoEnabled,
    isScreenSharing,
    isScreenShareSupported,
    screenShareAllowed,
    canChat,
    canUnmute,
    canEnableCamera,
    activeScreenShare,
    unmuteRequest,
    connectionStatus,
    mediaError,
    initLocalStream,
    toggleAudio,
    toggleVideo,
    startScreenShare,
    stopScreenShare,
    acceptUnmuteRequest,
    declineUnmuteRequest,
    sendMessage,
    muteParticipant,
    requestUnmute,
    setScreenSharePermission,
    stopParticipantScreenShare,
    removeParticipant,
    admitWaitingUser,
    denyWaitingUser,
    endMeetingForAll,
    createPoll,
    votePoll,
    endPoll,
    publishPollResult,
  };
};
