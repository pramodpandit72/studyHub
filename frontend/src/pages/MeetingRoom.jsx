import { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../context/ThemeContext';
import { meetingApi } from '../services/meeting.api';
import { useWebRTC } from '../hooks/useWebRTC';
import { VideoTile } from '../components/meeting/VideoTile';
import { MeetingControls } from '../components/meeting/MeetingControls';
import { ChatPanel } from '../components/meeting/ChatPanel';
import { ParticipantsPanel } from '../components/meeting/ParticipantsPanel';
import { PollPanel } from '../components/meeting/PollPanel';
import { PageLoader } from '../components/common/Loader';
import {
  Copy,
  Check,
  Users,
  Shield,
  ArrowLeft,
  Sun,
  Moon,
  Mic,
  MonitorUp,
  MonitorOff,
  Radio,
  X,
} from 'lucide-react';

export const MeetingRoom = () => {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { success, error } = useToast();
  const { theme, toggleTheme, readingMode, readingTheme } = useTheme();
  const activeDisplayTheme = readingMode ? readingTheme : theme;

  const [meeting, setMeeting] = useState(location.state?.meeting || null);
  const [loading, setLoading] = useState(!meeting);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isParticipantsOpen, setIsParticipantsOpen] = useState(false);
  const [isPollOpen, setIsPollOpen] = useState(false);
  const [showPollNotification, setShowPollNotification] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Initial media preference passed from preview screen
  const initialAudio = location.state?.initialAudio || false;
  const initialVideo = location.state?.initialVideo || false;

  // Ensure REST join runs before socket join-room when entering directly by URL.
  // If getById returns 403 for a non-participant, call POST /meetings/:id/join which
  // enforces waiting room, removed-user blocks, status checks, and capacity.
  useEffect(() => {
    if (!id || !user?._id) return;
    let cancelled = false;

    const loadAndEnsureJoined = async () => {
      try {
        let currentMeeting = meeting;
        if (!currentMeeting) {
          try {
            const { data } = await meetingApi.getById(id);
            currentMeeting = data?.data?.meeting;
          } catch (getErr) {
            if (getErr?.response?.status === 403) {
              const joinRes = await meetingApi.joinById(id);
              if (joinRes.data?.data?.waiting) {
                const waitingCode = joinRes.data?.data?.meetingCode;
                if (!cancelled) {
                  error('Please wait in the waiting room for host approval.');
                  navigate(waitingCode ? `/join/${waitingCode}` : '/meetings', { replace: true });
                }
                return;
              }
              currentMeeting = joinRes.data?.data?.meeting;
            } else {
              throw getErr;
            }
          }
        }
        if (!currentMeeting) throw new Error('Meeting not found.');

        const isUserHost =
          String(currentMeeting.host?._id || currentMeeting.host) === String(user._id);
        const alreadyParticipant = Array.isArray(currentMeeting.participants) &&
          currentMeeting.participants.some(
            (p) => String(p.user?._id || p.user) === String(user._id)
          );

        if (!isUserHost && !alreadyParticipant && currentMeeting.meetingCode) {
          const joinRes = await meetingApi.join(currentMeeting.meetingCode);
          if (joinRes.data?.data?.waiting) {
            if (!cancelled) navigate(`/join/${currentMeeting.meetingCode}`, { replace: true });
            return;
          }
          currentMeeting = joinRes.data?.data?.meeting || currentMeeting;
        }

        if (!cancelled) setMeeting(currentMeeting);
      } catch (err) {
        if (!cancelled) {
          error(err.response?.data?.message || 'Unable to join this meeting.');
          navigate('/meetings', { replace: true });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    if (!meeting) {
      loadAndEnsureJoined();
    } else {
      setLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [id, user?._id, meeting, navigate, error]);

  const meetingCode = meeting?.meetingCode;
  const isHost = meeting?.host?._id === user?._id || meeting?.host === user?._id;

  // WebRTC Hook
  const {
    socketId,
    localStream,
    screenStream,
    remoteStreams,
    remoteFrames,
    remoteScreenShareFrame,
    peerStates,
    retryPeer,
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
  } = useWebRTC(meetingCode, id, user, {
    onMeetingEnded: () => {
      error('The host has ended this meeting.');
      navigate('/dashboard');
    },
    onRemovedFromMeeting: () => {
      error('You have been removed from this meeting by the host.');
      navigate('/dashboard');
    },
    onMutedByHost: () => {
      error('You have been muted by the host.');
    },
    onCameraDisabledByHost: () => {
      error('Camera has been disabled by the host.');
    },
    onJoinRejected: (reason) => {
      error(reason || 'Unable to join this meeting room.');
      navigate('/meetings', { replace: true });
    },
    onScreenShareRevoked: () => {
      error('Screen sharing was disabled or stopped by the host.');
    },
  });

  // Handle participant requesting screen share toggle
  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      stopScreenShare();
    } else {
      if (!isScreenShareSupported) {
        error('Screen sharing is not supported on this browser or device.');
        return;
      }
      if (!isHost && !screenShareAllowed) {
        error('Screen sharing is not permitted by the host.');
        return;
      }
      if (activeScreenShare?.socketId && activeScreenShare.socketId !== socketId) {
        error(`${activeScreenShare.name || 'Another participant'} is already sharing their screen.`);
        return;
      }
      await startScreenShare();
    }
  };

  // Initialize media based on preview preferences
  useEffect(() => {
    if (meetingCode && (initialAudio || initialVideo)) {
      initLocalStream(initialVideo, initialAudio);
    }
  }, [meetingCode, initLocalStream, initialAudio, initialVideo]);

  // Display media error toast if any
  useEffect(() => {
    if (mediaError) {
      error(mediaError);
    }
  }, [mediaError, error]);

  // Trigger poll notification for participants when host publishes a poll
  useEffect(() => {
    if (activePoll?.isActive && !isHost && !isPollOpen) {
      setShowPollNotification(true);
    }
    if (!activePoll?.isActive) {
      setShowPollNotification(false);
    }
  }, [activePoll, isHost, isPollOpen]);

  // Keyboard shortcuts: M = mute/unmute, V = camera on/off, C = toggle chat
  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'm') {
        e.preventDefault();
        toggleAudio();
      } else if (key === 'v') {
        e.preventDefault();
        toggleVideo();
      } else if (key === 'c') {
        e.preventDefault();
        setIsChatOpen((prev) => {
          const next = !prev;
          if (next) {
            setIsParticipantsOpen(false);
            setIsPollOpen(false);
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleAudio, toggleVideo]);

  const handleCopyLink = () => {
    const link = `${window.location.origin}/join/${meetingCode}`;
    navigator.clipboard.writeText(link);
    setCopiedLink(true);
    success('Meeting invite link copied!');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleLeaveMeeting = async () => {
    try {
      await meetingApi.leave(id);
    } catch {
      // ignore
    }
    navigate('/meetings');
  };

  const handleEndMeeting = async () => {
    if (!window.confirm('Are you sure you want to end this meeting for everyone?')) return;
    try {
      endMeetingForAll();
      await meetingApi.end(id);
      success('Meeting ended for all participants.');
      navigate(`/attendance?meetingId=${id}`);
    } catch (err) {
      error('Failed to end meeting.');
    }
  };

  if (loading || !meeting) return <PageLoader />;

  // Filter remote participants based on actual participant list
  const remoteParticipants = participants.filter((p) => {
    if (socketId && p.socketId === socketId) return false;
    if (user?._id && p.userId && String(p.userId) !== String(user._id)) return true;
    if (socketId && p.socketId !== socketId) return true;
    return false;
  });

  const activeSharerId = activeScreenShare?.userId || activeScreenShare?.user?._id;
  const isRemoteScreenSharing = Boolean(
    activeScreenShare &&
      activeScreenShare.socketId &&
      !isScreenSharing &&
      (activeSharerId ? activeSharerId.toString() !== user?._id?.toString() : true)
  );
  const isSomeoneScreenSharing = isScreenSharing || isRemoteScreenSharing;

  // Calculate dynamic grid columns for normal mode
  const totalTiles = 1 + remoteParticipants.length;
  const gridClass =
    totalTiles === 1
      ? 'grid-cols-1'
      : totalTiles === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : totalTiles <= 4
      ? 'grid-cols-1 sm:grid-cols-2'
      : totalTiles <= 6
      ? 'grid-cols-2 lg:grid-cols-3'
      : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4';

  return (
    <div className="flex flex-col h-screen bg-surface-50 dark:bg-surface-950 text-text-primary transition-colors overflow-hidden">
      {/* Top Header */}
      <header className="h-14 px-4 bg-surface-50/95 dark:bg-surface-900/95 border-b border-border-color flex items-center justify-between shrink-0 z-10 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div>
            <h2 className="text-sm font-semibold truncate max-w-xs sm:max-w-md text-text-primary">
              {meeting.title}
            </h2>
            <div className="flex items-center gap-2 text-[11px] text-text-secondary">
              <span className="font-mono bg-surface-100 dark:bg-surface-800 px-1.5 py-0.2 rounded text-text-primary border border-border-color">
                {meeting.meetingCode}
              </span>
              <span>•</span>
              <span className="capitalize">{meeting.status}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Visible Light/Dark Mode toggle inside Meeting Room */}
          <button
            onClick={toggleTheme}
            className="btn btn-secondary btn-sm text-xs flex items-center gap-1.5"
            title={
              readingMode
                ? `Switch to ${readingTheme === 'light' ? 'Dark' : 'Light'} Reading Mode`
                : `Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`
            }
            aria-label="Toggle theme"
          >
            {activeDisplayTheme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
            <span className="hidden sm:inline">
              {readingMode
                ? activeDisplayTheme === 'light'
                  ? 'Dark Reading'
                  : 'Light Reading'
                : activeDisplayTheme === 'light'
                ? 'Dark Mode'
                : 'Light Mode'}
            </span>
          </button>

          <button
            onClick={handleCopyLink}
            className="btn btn-secondary btn-sm text-xs flex items-center gap-1.5"
          >
            {copiedLink ? <Check size={13} /> : <Copy size={13} />}
            <span className="hidden sm:inline">Copy Link</span>
          </button>
        </div>
      </header>

      {/* Main Call Area */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Floating Real-Time Poll Notification Banner */}
        {showPollNotification && activePoll?.isActive && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-40 bg-surface-50 dark:bg-surface-800 border border-border-color shadow-xl rounded-xl px-4 py-2.5 flex items-center gap-3 animate-in fade-in slide-in-from-top duration-200">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <span className="text-xs font-semibold text-text-primary">New Poll:</span>
              <span className="text-xs text-text-secondary truncate max-w-xs">{activePoll.question}</span>
            </div>
            <button
              onClick={() => {
                setIsPollOpen(true);
                setShowPollNotification(false);
                if (isChatOpen) setIsChatOpen(false);
                if (isParticipantsOpen) setIsParticipantsOpen(false);
              }}
              className="btn btn-primary btn-sm text-xs py-1 px-3"
            >
              Participate
            </button>
            <button
              onClick={() => setShowPollNotification(false)}
              className="p-1 rounded text-text-tertiary hover:text-text-primary transition"
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Unmute Request Modal */}
        {unmuteRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in">
            <div className="bg-surface dark:bg-surface border border-border-color rounded-2xl p-6 max-w-sm w-full shadow-2xl text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white flex items-center justify-center mx-auto shadow-md">
                <Mic size={24} />
              </div>
              <div>
                <h3 className="text-base font-semibold text-text-primary">
                  Host Requested Unmute
                </h3>
                <p className="text-xs text-text-secondary mt-1">
                  {unmuteRequest.hostName} wants you to unmute your microphone.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={declineUnmuteRequest}
                  className="btn btn-secondary flex-1 text-xs py-2"
                >
                  Stay Muted
                </button>
                <button
                  onClick={acceptUnmuteRequest}
                  className="btn btn-primary flex-1 text-xs py-2"
                >
                  Unmute
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Video Area */}
        <div className="flex-1 p-3 sm:p-4 overflow-y-auto flex flex-col items-center justify-center">
          {/* Active Screen Sharing Layout */}
          {isSomeoneScreenSharing ? (
            <div className="w-full h-full flex flex-col lg:flex-row gap-3">
              {/* Featured Screen Share Tile */}
              <div className="flex-1 relative bg-neutral-950 rounded-xl overflow-hidden border border-neutral-800 flex items-center justify-center min-h-[350px]">
                {isScreenSharing ? (
                  /* Local user presenting live screen */
                  <div className="relative w-full h-full flex items-center justify-center">
                    <VideoTile
                      stream={screenStream}
                      name="Your Screen (Presenting)"
                      role="presenter"
                      isAudioEnabled={false}
                      isVideoEnabled={true}
                      isLocal={true}
                      isHost={isHost}
                    />
                    {/* Top presentation label */}
                    <div className="absolute top-3 left-3 flex items-center gap-2 z-20">
                      <span className="px-2.5 py-1 bg-emerald-950/90 text-white rounded-md text-xs font-semibold flex items-center gap-1.5 border border-emerald-600/50 backdrop-blur-xs">
                        <Radio size={12} className="animate-pulse text-emerald-400" />
                        You are presenting
                      </span>
                    </div>

                    {/* Stop sharing button */}
                    <div className="absolute top-3 right-3 z-20">
                      <button
                        onClick={stopScreenShare}
                        className="px-3 py-1.5 bg-red-600/90 hover:bg-red-700 text-white text-xs font-semibold rounded-md border border-red-500 flex items-center gap-1.5 shadow-md transition"
                        title="Stop sharing your screen"
                      >
                        <MonitorOff size={14} />
                        <span>Stop Sharing</span>
                      </button>
                    </div>
                  </div>
                ) : (

                  /* Remote user presenting */
                  <div className="relative w-full h-full flex items-center justify-center">
                    <VideoTile
                      stream={remoteStreams[activeScreenShare.socketId]}
                      frame={remoteScreenShareFrame}
                      name={`${activeScreenShare.user?.name || activeScreenShare.name || 'Participant'}'s Screen`}
                      role="presenter"
                      isAudioEnabled={
                        participants.find((p) => p.socketId === activeScreenShare.socketId)?.audio || false
                      }
                      isVideoEnabled={true}
                      isLocal={false}
                      isHost={
                        participants.find((p) => p.socketId === activeScreenShare.socketId)?.isHost || false
                      }
                      connectionState={peerStates?.[activeScreenShare.socketId] || 'connected'}
                      onRetry={() => retryPeer(activeScreenShare.socketId)}
                    />
                    {/* Top presentation label */}
                    <div className="absolute top-3 left-3 flex items-center gap-2 z-20">
                      <span className="px-2.5 py-1 bg-emerald-950/90 text-white rounded-md text-xs font-semibold flex items-center gap-1.5 border border-emerald-600/50 backdrop-blur-xs">
                        <Radio size={12} className="animate-pulse text-emerald-400" />
                        {activeScreenShare.user?.name || activeScreenShare.name || 'Participant'}'s Screen
                      </span>
                    </div>

                    {/* Host action to stop remote share */}
                    {isHost && (
                      <div className="absolute top-3 right-3 z-20">
                        <button
                          onClick={() => stopParticipantScreenShare(activeScreenShare.socketId)}
                          className="px-2.5 py-1 bg-red-600/90 hover:bg-red-700 text-white text-xs font-medium rounded-md border border-red-500 flex items-center gap-1.5"
                          title="Stop this participant's screen share"
                        >
                          <MonitorOff size={12} />
                          <span>Stop Share</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Side Filmstrip of Participant Cameras */}
              <div className="lg:w-64 flex lg:flex-col gap-3 overflow-x-auto lg:overflow-y-auto shrink-0 max-h-[220px] lg:max-h-full">
                {/* Local Camera Tile */}
                <div className="w-48 lg:w-full aspect-video shrink-0">
                  <VideoTile
                    stream={localStream}
                    name={user?.name || 'You'}
                    role={user?.role}
                    isAudioEnabled={isAudioEnabled}
                    isVideoEnabled={isVideoEnabled}
                    isLocal={true}
                    isHost={isHost}
                  />
                </div>

                {/* Remote Participant Tiles (exclude active presenter to prevent duplicate tile and audio echo) */}
                {remoteParticipants
                  .filter((p) => !activeScreenShare || activeScreenShare.socketId !== p.socketId)
                  .map((participant) => (
                    <div key={participant.socketId} className="w-48 lg:w-full aspect-video shrink-0">
                      <VideoTile
                        stream={remoteStreams[participant.socketId] || null}
                        frame={remoteFrames[participant.socketId] || null}
                        name={participant.name || 'Participant'}
                        role={participant.role || 'participant'}
                        isAudioEnabled={participant.audio || false}
                        isVideoEnabled={participant.video || false}
                        isLocal={false}
                        isHost={participant.isHost || participant.role === 'host' || participant.role === 'Teacher'}
                        connectionState={peerStates?.[participant.socketId] || 'connected'}
                        onRetry={() => retryPeer(participant.socketId)}
                      />
                    </div>
                  ))}
              </div>
            </div>
          ) : (
            /* Standard Grid Layout */
            <div className="w-full h-full flex items-center justify-center min-h-0 overflow-hidden">
              {totalTiles === 1 ? (
                /* Single Tile (When meeting starts: Host or Local User) - Windows Laptop 16:9 Screen Ratio */
                <div className="w-full h-full max-h-[calc(100vh-9.5rem)] flex items-center justify-center p-2 sm:p-4">
                  <div
                    className="w-full aspect-video max-h-[calc(100vh-9.5rem)] max-w-[calc((100vh-9.5rem)*16/9)] flex items-center justify-center"
                    data-testid="single-meeting-video-container"
                  >
                    <VideoTile
                      stream={localStream}
                      name={user?.name || 'You'}
                      role={user?.role}
                      isAudioEnabled={isAudioEnabled}
                      isVideoEnabled={isVideoEnabled}
                      isLocal={true}
                      isHost={isHost}
                    />
                  </div>
                </div>
              ) : (
                /* Multi-participant Grid Layout - All tiles maintain 16:9 Windows laptop ratio with zero crop */
                <div
                  className={`grid ${gridClass} gap-3 sm:gap-4 w-full h-full max-h-[85vh] place-items-center overflow-y-auto p-2`}
                >
                  <div className="w-full aspect-video flex items-center justify-center">
                    <VideoTile
                      stream={localStream}
                      name={user?.name || 'You'}
                      role={user?.role}
                      isAudioEnabled={isAudioEnabled}
                      isVideoEnabled={isVideoEnabled}
                      isLocal={true}
                      isHost={isHost}
                    />
                  </div>

                  {remoteParticipants.map((participant) => (
                    <div
                      key={participant.socketId}
                      className="w-full aspect-video flex items-center justify-center"
                    >
                      <VideoTile
                        stream={remoteStreams[participant.socketId] || null}
                        frame={remoteFrames[participant.socketId] || null}
                        name={participant.name || 'Participant'}
                        role={participant.role || 'participant'}
                        isAudioEnabled={participant.audio || false}
                        isVideoEnabled={participant.video || false}
                        isLocal={false}
                        isHost={
                          participant.isHost ||
                          participant.role === 'host' ||
                          participant.role === 'Teacher'
                        }
                        connectionState={peerStates?.[participant.socketId] || 'connected'}
                        onRetry={() => retryPeer(participant.socketId)}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Side Drawers */}
        <ChatPanel
          isOpen={isChatOpen}
          onClose={() => setIsChatOpen(false)}
          messages={messages}
          onSendMessage={sendMessage}
          currentUserId={user?._id}
          canChat={isHost || canChat}
        />

        <ParticipantsPanel
          isOpen={isParticipantsOpen}
          onClose={() => setIsParticipantsOpen(false)}
          participants={[
            {
              socketId: 'local',
              userId: user?._id,
              name: user?.name,
              role: isHost ? 'host' : user?.role,
              audio: isAudioEnabled,
              video: isVideoEnabled,
              isHost,
              canShareScreen: isHost || screenShareAllowed,
            },
            ...participants.filter((p) => p.userId !== user?._id),
          ]}
          waitingList={waitingList}
          currentUserId={user?._id}
          isHost={isHost}
          activeScreenSharer={activeScreenShare}
          roomScreenShareAllowed={screenShareAllowed}
          onMuteParticipant={muteParticipant}
          onRequestUnmute={requestUnmute}
          onToggleScreenSharePermission={setScreenSharePermission}
          onStopParticipantScreenShare={stopParticipantScreenShare}
          onRemoveParticipant={removeParticipant}
          onAdmitWaitingUser={admitWaitingUser}
          onDenyWaitingUser={denyWaitingUser}
        />

        <PollPanel
          isOpen={isPollOpen}
          onClose={() => setIsPollOpen(false)}
          isHost={isHost}
          activePoll={activePoll}
          onCreatePoll={createPoll}
          onVotePoll={votePoll}
          onEndPoll={endPoll}
          onPublishResult={publishPollResult}
          currentUserId={user?._id}
        />
      </div>

      {/* Bottom Meeting Controls */}
      <MeetingControls
        isAudioEnabled={isAudioEnabled}
        isVideoEnabled={isVideoEnabled}
        isScreenSharing={isScreenSharing}
        isScreenShareSupported={isScreenShareSupported}
        screenShareAllowed={screenShareAllowed}
        canUnmute={isHost || canUnmute}
        canEnableCamera={isHost || canEnableCamera}
        isChatOpen={isChatOpen}
        isParticipantsOpen={isParticipantsOpen}
        isPollOpen={isPollOpen}
        hasActivePoll={Boolean(activePoll?.isActive)}
        participantCount={Math.max(1, participants.length)}
        isHost={isHost}
        onToggleAudio={toggleAudio}
        onToggleVideo={toggleVideo}
        onToggleScreenShare={handleToggleScreenShare}
        onToggleChat={() => {
          setIsChatOpen(!isChatOpen);
          if (isParticipantsOpen) setIsParticipantsOpen(false);
          if (isPollOpen) setIsPollOpen(false);
        }}
        onToggleParticipants={() => {
          setIsParticipantsOpen(!isParticipantsOpen);
          if (isChatOpen) setIsChatOpen(false);
          if (isPollOpen) setIsPollOpen(false);
        }}
        onTogglePoll={() => {
          setIsPollOpen(!isPollOpen);
          if (isChatOpen) setIsChatOpen(false);
          if (isParticipantsOpen) setIsParticipantsOpen(false);
        }}
        onLeaveMeeting={handleLeaveMeeting}
        onEndMeeting={handleEndMeeting}
      />
    </div>
  );
};

