import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  MessageSquare,
  Users,
  BarChart2,
  PhoneOff,
} from 'lucide-react';

export const MeetingControls = ({
  isAudioEnabled,
  isVideoEnabled,
  isScreenSharing,
  isScreenShareSupported = true,
  screenShareAllowed = true,
  canUnmute = true,
  canEnableCamera = true,
  isChatOpen,
  isParticipantsOpen,
  isPollOpen,
  hasActivePoll = false,
  unreadCount = 0,
  participantCount = 1,
  isHost = false,
  onToggleAudio,
  onToggleVideo,
  onToggleScreenShare,
  onToggleChat,
  onToggleParticipants,
  onTogglePoll,
  onLeaveMeeting,
  onEndMeeting,
}) => {
  const canShareScreen = isHost || screenShareAllowed;
  const screenShareDisabled = !isScreenSharing && (!isScreenShareSupported || !canShareScreen);
  const screenShareTitle = isScreenSharing
    ? 'Stop Screen Share'
    : !isScreenShareSupported
    ? 'Screen sharing is not supported on this browser or device.'
    : canShareScreen
    ? 'Share Screen (Allowed)'
    : 'Screen Sharing: Not Allowed';

  return (
    <>
    <div className="flex items-center justify-between px-4 sm:px-6 py-3 bg-surface-50 dark:bg-surface-900 border-t border-border-color text-text-primary z-20">
      {/* Left: Meeting Status Indicator & Participant Screen Share Permission */}
      <div className="hidden sm:flex items-center gap-3 text-xs text-text-secondary">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Connected</span>
        </div>

        {!isHost && (
          <div
            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
              canShareScreen
                ? 'bg-surface-100 dark:bg-surface-800 text-text-primary border-border-color'
                : 'bg-surface-200 dark:bg-surface-800/80 text-text-tertiary border-border-color'
            }`}
          >
            Screen Sharing: {canShareScreen ? 'Allowed' : 'Not Allowed'}
          </div>
        )}
      </div>

      {/* Center: Audio / Video / Screen controls */}
      <div className="flex items-center gap-2 sm:gap-3 mx-auto sm:mx-0">
        {/* Microphone */}
        <button
          onClick={onToggleAudio}
          disabled={!canUnmute && !isAudioEnabled}
          className={`p-3 rounded-full transition shadow-xs border ${
            !canUnmute && !isAudioEnabled
              ? 'bg-surface-100 text-text-tertiary border-border-color opacity-60 cursor-not-allowed dark:bg-surface-900'
              : isAudioEnabled
              ? 'bg-surface-200 hover:bg-surface-300 text-text-primary border-border-color dark:bg-surface-800 dark:hover:bg-surface-700 dark:text-text-primary dark:border-border-color'
              : 'bg-red-600 text-white border-red-600 dark:bg-red-600 dark:text-white dark:border-red-500 ring-1 ring-red-500/20'
          }`}
          title={!canUnmute && !isAudioEnabled ? 'Unmuting disabled by host' : (isAudioEnabled ? 'Mute Microphone' : 'Unmute Microphone')}
          aria-label={isAudioEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
        >
          {isAudioEnabled ? <Mic size={20} /> : <MicOff size={20} />}
        </button>

        {/* Camera */}
        <button
          onClick={onToggleVideo}
          disabled={!canEnableCamera && !isVideoEnabled}
          className={`p-3 rounded-full transition shadow-xs border ${
            !canEnableCamera && !isVideoEnabled
              ? 'bg-surface-100 text-text-tertiary border-border-color opacity-60 cursor-not-allowed dark:bg-surface-900'
              : isVideoEnabled
              ? 'bg-surface-200 hover:bg-surface-300 text-text-primary border-border-color dark:bg-surface-800 dark:hover:bg-surface-700 dark:text-text-primary dark:border-border-color'
              : 'bg-red-600 text-white border-red-600 dark:bg-red-600 dark:text-white dark:border-red-500 ring-1 ring-red-500/20'
          }`}
          title={!canEnableCamera && !isVideoEnabled ? 'Camera disabled by host' : (isVideoEnabled ? 'Turn Off Camera' : 'Turn On Camera')}
          aria-label={isVideoEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
        >
          {isVideoEnabled ? <Video size={20} /> : <VideoOff size={20} />}
        </button>

        {/* Screen Share */}
        <button
          onClick={onToggleScreenShare}
          disabled={screenShareDisabled}
          className={`p-3 rounded-full transition shadow-xs border ${
            isScreenSharing
              ? 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:text-white dark:border-emerald-500'
              : screenShareDisabled
              ? 'bg-surface-100 text-text-tertiary border-border-color opacity-60 cursor-not-allowed dark:bg-surface-900 dark:text-text-tertiary'
              : 'bg-surface-200 hover:bg-surface-300 text-text-primary border-border-color dark:bg-surface-800 dark:hover:bg-surface-700 dark:text-text-primary dark:border-border-color'
          }`}
          title={screenShareTitle}
          aria-label={screenShareTitle}
        >
          <MonitorUp size={20} />
        </button>


        <div className="h-6 w-px bg-border-color mx-1 hidden sm:block" />

        {/* Participants toggle */}
        <button
          onClick={onToggleParticipants}
          className={`relative p-3 rounded-full transition border ${
            isParticipantsOpen
              ? 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:text-white dark:border-emerald-500'
              : 'bg-surface-200 hover:bg-surface-300 text-text-primary border-border-color dark:bg-surface-800 dark:hover:bg-surface-700 dark:text-text-primary dark:border-border-color'
          }`}
          title="Participants"
          aria-label="Participants"
        >
          <Users size={20} />
          {participantCount > 0 && (
            <span className="absolute -top-1 -right-1 px-1.5 py-0.2 text-[10px] font-bold bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white rounded-full border border-border-color">
              {participantCount}
            </span>
          )}
        </button>

        {/* Chat toggle */}
        <button
          onClick={onToggleChat}
          className={`relative p-3 rounded-full transition border ${
            isChatOpen
              ? 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:text-white dark:border-emerald-500'
              : 'bg-surface-200 hover:bg-surface-300 text-text-primary border-border-color dark:bg-surface-800 dark:hover:bg-surface-700 dark:text-text-primary dark:border-border-color'
          }`}
          title="Meeting Chat"
          aria-label="Meeting Chat"
        >
          <MessageSquare size={20} />
          {unreadCount > 0 && !isChatOpen && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full ring-2 ring-surface-50 dark:ring-surface-900" />
          )}
        </button>

        {/* Polls toggle */}
        <button
          onClick={onTogglePoll}
          className={`relative p-3 rounded-full transition border ${
            isPollOpen
              ? 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:text-white dark:border-emerald-500'
              : 'bg-surface-200 hover:bg-surface-300 text-text-primary border-border-color dark:bg-surface-800 dark:hover:bg-surface-700 dark:text-text-primary dark:border-border-color'
          }`}
          title="Meeting Polls"
          aria-label="Meeting Polls"
        >
          <BarChart2 size={20} />
          {hasActivePoll && !isPollOpen && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full ring-2 ring-surface-50 dark:ring-surface-900" />
          )}
        </button>

        {/* Exclusive: Host sees ONLY "End Meeting", Participants see "Leave Meeting" */}
        {isHost ? (
          <button
            onClick={onEndMeeting}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white border border-red-600 dark:bg-red-600 dark:hover:bg-red-500 dark:text-white dark:border-red-500 transition text-xs font-semibold shadow-xs ml-1"
            title="End Meeting for all participants"
            aria-label="End Meeting"
          >
            <PhoneOff size={16} />
            <span>End Meeting</span>
          </button>
        ) : (
          <button
            onClick={onLeaveMeeting}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white border border-red-600 dark:bg-red-600 dark:hover:bg-red-500 dark:text-white dark:border-red-500 transition text-xs font-semibold shadow-xs ml-1"
            title="Leave Meeting"
            aria-label="Leave Meeting"
          >
            <PhoneOff size={16} />
            <span>Leave Meeting</span>
          </button>
        )}
      </div>

      {/* Right spacer / unsupported screen-share note */}
      <div className="hidden sm:block text-xs text-text-secondary dark:text-neutral-400">
        {!isScreenShareSupported
          ? 'Screen share unsupported on this browser'
          : 'StudyHub Call'}
      </div>
    </div>
    {!isScreenShareSupported && (
      <p className="sm:hidden px-4 pb-2 -mt-1 text-center text-[11px] text-text-secondary bg-surface-50 dark:bg-surface-900">
        Screen sharing is not supported on this browser or device.
      </p>
    )}
  </>
  );
};
