import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { meetingApi } from '../services/meeting.api';
import { useToast } from '../context/ToastContext';
import { ButtonLoader } from '../components/common/Loader';
import {
  Video,
  Calendar,
  Clock,
  Users,
  ArrowRight,
  ArrowLeft,
  Sliders,
} from 'lucide-react';

export const CreateMeeting = () => {
  const [searchParams] = useSearchParams();
  const initialType = searchParams.get('type') === 'instant' ? 'instant' : 'scheduled';

  const navigate = useNavigate();
  const { success, error } = useToast();

  const [loading, setLoading] = useState(false);
  const [meetingType, setMeetingType] = useState(initialType);

  // Form State (use local timezone date and time to avoid UTC midnight drift)
  const getLocalDateStr = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const defaultStart = new Date(Date.now() + 15 * 60 * 1000);

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    startDate: getLocalDateStr(defaultStart),
    startTime: defaultStart.toTimeString().substring(0, 5),
    maxParticipants: 50,
    waitingRoom: false,
    canShareScreen: true,
    canChat: true,
    canUnmute: true,
    canEnableCamera: true,
  });

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      return error('Please enter a meeting title.');
    }

    setLoading(true);
    try {
      const scheduledDateTime = meetingType === 'scheduled'
        ? new Date(`${formData.startDate}T${formData.startTime}:00`)
        : new Date();

      const payload = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        meetingType,
        startTime: scheduledDateTime.toISOString(),
        maxParticipants: parseInt(formData.maxParticipants, 10) || 50,
        waitingRoom: formData.waitingRoom,
        participantPermissions: {
          canShareScreen: formData.canShareScreen,
          canChat: formData.canChat,
          canUnmute: formData.canUnmute,
          canEnableCamera: formData.canEnableCamera,
        },
      };

      const { data } = await meetingApi.create(payload);
      const meeting = data.data.meeting;

      success(`Meeting created successfully! Code: ${meeting.meetingCode}`);

      if (meetingType === 'instant') {
        navigate(`/join/${meeting.meetingCode}`);
      } else {
        navigate('/meetings?tab=upcoming');
      }
    } catch (err) {
      error(err.response?.data?.message || 'Failed to create meeting.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-8 w-full space-y-5">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer"
          aria-label="Back"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
      <div className="lg:col-span-2 card p-6 sm:p-8 bg-white dark:bg-surface-900 border border-border-color shadow-sm rounded-2xl">
        <div className="border-b border-border-color pb-5 mb-6">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-primary">
            {meetingType === 'instant' ? 'Start Instant Meeting' : 'Schedule a Meeting'}
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-1">
            Choose meeting timing, participant capacity, and basic permissions.
          </p>

          {/* Type Toggle Tabs */}
          <div className="flex items-center gap-2 mt-5 p-1 bg-surface-100 dark:bg-surface-700/60 rounded-lg max-w-xs border border-border-color">
            <button
              type="button"
              onClick={() => setMeetingType('instant')}
              className={`flex-1 py-1.5 px-3 rounded-md text-xs font-semibold transition ${
                meetingType === 'instant'
                  ? 'bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              Instant Meeting
            </button>
            <button
              type="button"
              onClick={() => setMeetingType('scheduled')}
              className={`flex-1 py-1.5 px-3 rounded-md text-xs font-semibold transition ${
                meetingType === 'scheduled'
                  ? 'bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              Schedule for Later
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Title & Description */}
          <div className="space-y-4">
            <div>
              <label className="label" htmlFor="title">
                Meeting Title <span className="font-bold">*</span>
              </label>
              <input
                id="title"
                name="title"
                type="text"
                required
                maxLength={200}
                placeholder="e.g. Science Class Discussion"
                value={formData.title}
                onChange={handleChange}
                className="input-field text-sm"
                autoFocus
              />
            </div>

            <div>
              <label className="label" htmlFor="description">
                Description / Notes <span className="text-text-tertiary font-normal">(Optional)</span>
              </label>
              <textarea
                id="description"
                name="description"
                rows={3}
                maxLength={1000}
                placeholder="Write any agenda or notes for participants..."
                value={formData.description}
                onChange={handleChange}
                className="input-field text-sm resize-none"
              />
            </div>
          </div>

          {/* Timing (If Scheduled) */}
          {meetingType === 'scheduled' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-surface-100/60 dark:bg-surface-700/40 border border-border-color">
              <div>
                <label className="label" htmlFor="startDate">
                  Date
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-tertiary">
                    <Calendar size={16} />
                  </div>
                  <input
                    id="startDate"
                    name="startDate"
                    type="date"
                    required
                    value={formData.startDate}
                    onChange={handleChange}
                    className="input-field pl-10 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="label" htmlFor="startTime">
                  Start Time
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-tertiary">
                    <Clock size={16} />
                  </div>
                  <input
                    id="startTime"
                    name="startTime"
                    type="time"
                    required
                    value={formData.startTime}
                    onChange={handleChange}
                    className="input-field pl-10 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Access & Capacity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="maxParticipants">
                Maximum Participants
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-tertiary">
                  <Users size={16} />
                </div>
                <input
                  id="maxParticipants"
                  name="maxParticipants"
                  type="number"
                  min={2}
                  max={100}
                  value={formData.maxParticipants}
                  onChange={handleChange}
                  className="input-field pl-10 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-start gap-3 p-3 rounded-xl border border-border-color mt-auto">
              <div>
                <p className="text-xs font-semibold text-text-primary">Waiting Room</p>
                <p className="text-[11px] text-text-secondary">Host must admit each participant</p>
              </div>
              <input
                type="checkbox"
                name="waitingRoom"
                checked={formData.waitingRoom}
                onChange={handleChange}
                className="w-4 h-4 rounded border-border-color cursor-pointer ml-auto accent-black dark:accent-white"
              />
            </div>
          </div>

          {/* Participant Permissions */}
          <div>
            <label className="label mb-2 flex items-center gap-1.5">
              <Sliders size={14} className="text-text-secondary" />
              <span>Participant Permissions</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-surface-100/50 dark:bg-surface-700/30 border border-border-color text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  name="canShareScreen"
                  checked={formData.canShareScreen}
                  onChange={handleChange}
                  className="rounded cursor-pointer accent-black dark:accent-white"
                />
                <span className="text-text-primary">Screen Share</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  name="canChat"
                  checked={formData.canChat}
                  onChange={handleChange}
                  className="rounded cursor-pointer accent-black dark:accent-white"
                />
                <span className="text-text-primary">Meeting Chat</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  name="canUnmute"
                  checked={formData.canUnmute}
                  onChange={handleChange}
                  className="rounded cursor-pointer accent-black dark:accent-white"
                />
                <span className="text-text-primary">Microphone</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  name="canEnableCamera"
                  checked={formData.canEnableCamera}
                  onChange={handleChange}
                  className="rounded cursor-pointer accent-black dark:accent-white"
                />
                <span className="text-text-primary">Video Camera</span>
              </label>
            </div>
          </div>

          {/* Submit */}
          <div className="pt-4 border-t border-border-color flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="btn btn-secondary btn-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-md flex items-center gap-2"
            >
              {loading ? <ButtonLoader /> : (
                <>
                  <span>{meetingType === 'instant' ? 'Start Meeting Now' : 'Schedule Meeting'}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Live Meeting Invite Card Preview */}
      <aside className="lg:sticky lg:top-24 space-y-4">
        <div className="image-card relative overflow-hidden rounded-2xl border border-emerald-800/30 dark:border-emerald-700/40 bg-[#053b2f] p-5 text-white shadow-md">
          <img
            src="/cards/feature-meetings.webp"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover object-right opacity-85"
          />
          <div
            className="absolute inset-0 bg-gradient-to-br from-[#03261f]/95 via-[#04362c]/88 to-[#04362c]/45"
            aria-hidden="true"
          />
          <div className="relative z-10 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white/15 border border-white/25 text-emerald-100">
                <span className={`w-1.5 h-1.5 rounded-full ${meetingType === 'instant' ? 'bg-emerald-300 animate-pulse' : 'bg-teal-300'}`} />
                {meetingType === 'instant' ? 'Live Invite Preview' : 'Scheduled Invite'}
              </span>
              <span className="text-[10px] font-mono text-emerald-100/80">
                Max {formData.maxParticipants || 50}
              </span>
            </div>

            <div>
              <h2 className="text-lg font-extrabold text-white leading-snug break-words">
                {formData.title.trim() || 'Untitled Study Session'}
              </h2>
              <p className="text-xs text-emerald-50/85 mt-1.5 line-clamp-3 leading-relaxed">
                {formData.description.trim() || 'Add a short description or agenda so students know what to prepare.'}
              </p>
            </div>

            <div className="pt-3 border-t border-white/15 space-y-2 text-xs text-emerald-100">
              <div className="flex items-center gap-2">
                <Calendar size={13} className="text-emerald-300 shrink-0" aria-hidden="true" />
                <span>{meetingType === 'instant' ? 'Starts immediately' : formData.startDate}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock size={13} className="text-emerald-300 shrink-0" aria-hidden="true" />
                <span>{meetingType === 'instant' ? 'Instant room link' : `${formData.startTime} (local time)`}</span>
              </div>
              <div className="flex items-center gap-2">
                <Video size={13} className="text-emerald-300 shrink-0" aria-hidden="true" />
                <span>{formData.waitingRoom ? 'Waiting Room Enabled' : 'Direct Entry Allowed'}</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {formData.canShareScreen && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/15 border border-white/20 text-emerald-50">Screen Share</span>
              )}
              {formData.canChat && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/15 border border-white/20 text-emerald-50">Chat</span>
              )}
              {formData.canUnmute && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/15 border border-white/20 text-emerald-50">Mic</span>
              )}
              {formData.canEnableCamera && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/15 border border-white/20 text-emerald-50">Camera</span>
              )}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-text-secondary px-1">
          A unique 6-character meeting code and shareable link are generated automatically when you create this room.
        </p>
      </aside>
      </div>
    </div>
  );
};
