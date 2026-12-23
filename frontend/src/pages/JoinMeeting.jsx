import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { meetingApi } from '../services/meeting.api';
import { getSocket } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageLoader, ButtonLoader } from '../components/common/Loader';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  User,
  ShieldCheck,
  LogIn,
  ArrowLeft,
} from 'lucide-react';

export const JoinMeeting = () => {
  const { code } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { error } = useToast();

  const [meeting, setMeeting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [waitingStatus, setWaitingStatus] = useState('none'); // 'none' | 'waiting' | 'denied'
  const [isAudioEnabled, setIsAudioEnabled] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(false);
  const [localStream, setLocalStream] = useState(null);

  const videoRef = useRef(null);

  useEffect(() => {
    const fetchMeeting = async () => {
      try {
        const { data } = await meetingApi.getByCode(code);
        setMeeting(data.data.meeting);
      } catch (err) {
        error(err.response?.data?.message || 'This meeting could not be found. Check the code and try again.');
        navigate('/meetings');
      } finally {
        setLoading(false);
      }
    };

    if (code) {
      fetchMeeting();
    }
  }, [code, navigate, error]);

  // Handle local camera preview
  const toggleCamera = async () => {
    if (isVideoEnabled) {
      if (localStream) {
        localStream.getVideoTracks().forEach((t) => t.stop());
      }
      setIsVideoEnabled(false);
      if (videoRef.current) videoRef.current.srcObject = null;
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        setLocalStream(stream);
        setIsVideoEnabled(true);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        error('Could not access camera.');
      }
    }
  };

  const toggleMic = () => {
    setIsAudioEnabled(!isAudioEnabled);
  };

  // Cleanup tracks on leave
  useEffect(() => {
    return () => {
      if (localStream) {
        localStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [localStream]);

  // Listen for host admission / denial while in Waiting Room
  useEffect(() => {
    if (waitingStatus !== 'waiting' || !meeting) return undefined;
    const socket = getSocket();
    const joinWaiting = () => {
      socket.emit('join-waiting-room', {
        meetingCode: meeting.meetingCode,
        meetingId: meeting._id,
      });
    };
    const handleAdmitted = ({ userId }) => {
      if (!user?._id || String(userId) === String(user._id)) {
        navigate(`/meetings/${meeting._id}/room`, {
          state: {
            meeting,
            initialAudio: isAudioEnabled,
            initialVideo: isVideoEnabled,
          },
        });
      }
    };
    const handleDenied = ({ userId }) => {
      if (!user?._id || String(userId) === String(user._id)) {
        setWaitingStatus('denied');
      }
    };
    socket.on('connect', joinWaiting);
    socket.on('waiting-admitted', handleAdmitted);
    socket.on('waiting-denied', handleDenied);
    if (socket.connected) joinWaiting();

    return () => {
      socket.off('connect', joinWaiting);
      socket.off('waiting-admitted', handleAdmitted);
      socket.off('waiting-denied', handleDenied);
    };
  }, [waitingStatus, meeting, user, navigate, isAudioEnabled, isVideoEnabled]);

  const handleEnterMeeting = async () => {
    setJoining(true);
    try {
      const { data } = await meetingApi.join(code);
      if (data.data?.waiting) {
        setWaitingStatus('waiting');
        return;
      }
      navigate(`/meetings/${meeting._id}/room`, {
        state: {
          meeting,
          initialAudio: isAudioEnabled,
          initialVideo: isVideoEnabled,
        },
      });
    } catch (err) {
      error(err.response?.data?.message || 'Failed to join meeting.');
    } finally {
      setJoining(false);
    }
  };

  if (loading) return <PageLoader />;

  if (waitingStatus === 'waiting' || waitingStatus === 'denied') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-12 px-4 max-w-md mx-auto w-full text-center">
        <div className="card p-8 w-full space-y-4">
          <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center mx-auto text-emerald-700 dark:text-emerald-400">
            <ShieldCheck size={24} aria-hidden="true" />
          </div>
          <h1 className="text-lg font-bold text-text-primary">
            {waitingStatus === 'waiting' ? 'Waiting for Host Approval' : 'Entry Declined'}
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary">
            {waitingStatus === 'waiting'
              ? `You are in the waiting room for "${meeting?.title || 'this meeting'}". You will join automatically once the host admits you.`
              : 'The host declined your request to join this meeting.'}
          </p>
          {waitingStatus === 'waiting' && (
            <div className="flex items-center justify-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium pt-1">
              <span className="spinner w-4 h-4 border-2" />
              <span>Waiting for admission...</span>
            </div>
          )}
          <div className="pt-2">
            <button
              onClick={() => navigate('/meetings')}
              className="btn btn-secondary btn-sm inline-flex items-center gap-1.5"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Back to Meetings</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full">
      {/* Top Bar: Back Button & Theme Toggle */}
      <div className="mb-6 flex items-center justify-between">
        <button
          onClick={() => navigate('/meetings')}
          className="btn btn-secondary btn-sm flex items-center gap-1.5"
          aria-label="Back to Meetings"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to Meetings</span>
        </button>
      </div>

      <div className="w-full grid grid-cols-1 md:grid-cols-12 gap-7 items-center">
        {/* Left: Google Meet-style Video Preview Stage */}
        <div className="md:col-span-7 flex flex-col items-center">
          <div className="relative w-full aspect-video bg-neutral-950 rounded-2xl overflow-hidden border border-border-color shadow-lg flex items-center justify-center ring-1 ring-black/10">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover scale-x-[-1] ${
                isVideoEnabled ? 'block' : 'hidden'
              }`}
            />

            {!isVideoEnabled && (
              <div className="flex flex-col items-center text-center p-4">
                <div className="w-20 h-20 rounded-full bg-emerald-800/90 border-2 border-emerald-400/50 flex items-center justify-center text-emerald-50 text-2xl font-bold shadow-md">
                  {user?.name?.charAt(0).toUpperCase() || <User size={32} />}
                </div>
                <p className="mt-3 text-xs font-medium text-neutral-300">Camera is off</p>
              </div>
            )}

            {/* Top Name Pill */}
            <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-sm border border-white/15 text-[11px] font-medium text-white">
              {user?.name || 'You'}
            </div>

            {/* Subtle Bottom Vignette */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 to-transparent" />

            {/* Floating Circular Mic / Camera Controls */}
            <div className="absolute bottom-4 left-0 right-0 flex items-center justify-center gap-3 z-10">
              <button
                type="button"
                onClick={toggleMic}
                aria-label={isAudioEnabled ? 'Mute Mic' : 'Unmute Mic'}
                className={`p-3.5 rounded-full transition shadow-lg border backdrop-blur-sm cursor-pointer ${
                  isAudioEnabled
                    ? 'bg-emerald-600/90 hover:bg-emerald-500 text-white border-emerald-400/50'
                    : 'bg-red-600/95 hover:bg-red-500 text-white border-red-400/50'
                }`}
                title={isAudioEnabled ? 'Mute Mic' : 'Unmute Mic'}
              >
                {isAudioEnabled ? <Mic size={18} /> : <MicOff size={18} />}
              </button>

              <button
                type="button"
                onClick={toggleCamera}
                aria-label={isVideoEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
                className={`p-3.5 rounded-full transition shadow-lg border backdrop-blur-sm cursor-pointer ${
                  isVideoEnabled
                    ? 'bg-emerald-600/90 hover:bg-emerald-500 text-white border-emerald-400/50'
                    : 'bg-red-600/95 hover:bg-red-500 text-white border-red-400/50'
                }`}
                title={isVideoEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
              >
                {isVideoEnabled ? <Video size={18} /> : <VideoOff size={18} />}
              </button>
            </div>
          </div>
          <p className="text-[11px] text-text-secondary mt-2.5">
            Test your microphone and camera before entering the live room.
          </p>
        </div>

        {/* Right: Meeting Info & Join Action */}
        <div className="md:col-span-5 card reading-surface rounded-2xl p-6 sm:p-7 space-y-5 shadow-sm border border-border-color">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 mb-3 border border-emerald-200 dark:border-emerald-800/60">
              <ShieldCheck size={13} aria-hidden="true" />
              Ready to Join
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-text-primary leading-snug">
              {meeting?.title}
            </h1>
            {meeting?.description && (
              <p className="text-xs sm:text-sm text-text-secondary mt-2 leading-relaxed">
                {meeting.description}
              </p>
            )}
          </div>

          <div className="space-y-2.5 py-3.5 border-y border-border-color text-xs text-text-secondary">
            <div className="flex items-center justify-between">
              <span>Host</span>
              <strong className="text-text-primary">{meeting?.host?.name || 'Instructor'}</strong>
            </div>
            <div className="flex items-center justify-between">
              <span>Meeting Code</span>
              <span className="font-mono text-emerald-800 dark:text-emerald-300 font-bold bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/60">
                {meeting?.meetingCode}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Status</span>
              <span className="capitalize text-text-primary font-semibold inline-flex items-center gap-1.5">
                {meeting?.status === 'live' && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />}
                {meeting?.status}
              </span>
            </div>
          </div>

          <div>
            <button
              onClick={handleEnterMeeting}
              disabled={joining}
              className="btn btn-primary w-full py-3 text-sm font-semibold flex items-center justify-center gap-2 shadow-sm"
            >
              {joining ? <ButtonLoader /> : (
                <>
                  <LogIn size={16} aria-hidden="true" />
                  <span>Join Meeting</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
