import { useState, useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { meetingApi } from '../services/meeting.api';
import { StatusBadge } from '../components/common/StatusBadge';
import { EmptyState } from '../components/common/EmptyState';
import { PageLoader } from '../components/common/Loader';
import {
  Video,
  PlusCircle,
  Copy,
  Check,
  Calendar,
  Clock,
  Trash2,
  Share2,
  Play,
} from 'lucide-react';

export const Meetings = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'upcoming';

  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState(null);

  const { user } = useAuth();
  const { t } = useLanguage();
  const { success, error } = useToast();

  const fetchMeetings = async () => {
    setLoading(true);
    try {
      const { data } = await meetingApi.getAll({ limit: 50 });
      setMeetings(data.data.meetings || []);
    } catch (err) {
      error('Failed to load meetings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMeetings();
  }, []);

  const filteredMeetings = useMemo(() => {
    if (activeTab === 'upcoming') {
      return meetings.filter((m) => m.status === 'scheduled');
    }
    if (activeTab === 'live') {
      return meetings.filter((m) => m.status === 'live');
    }
    if (activeTab === 'completed') {
      return meetings.filter((m) => m.status === 'completed' || m.status === 'cancelled');
    }
    return meetings;
  }, [meetings, activeTab]);

  const handleCopyLink = (code) => {
    const link = `${window.location.origin}/join/${code}`;
    navigator.clipboard.writeText(link);
    setCopiedCode(code);
    success('Join link copied to clipboard!');
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleDeleteMeeting = async (id) => {
    if (!window.confirm('Are you sure you want to delete this meeting?')) return;
    try {
      await meetingApi.delete(id);
      success('Meeting deleted successfully.');
      setMeetings((prev) => prev.filter((m) => m._id !== id));
    } catch (err) {
      error(err.response?.data?.message || 'Failed to delete meeting.');
    }
  };

  const formatDate = (dateStr) => {
    try {
      return new Date(dateStr).toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return '';
    }
  };

  const formatTime = (dateStr) => {
    try {
      return new Date(dateStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  return (
    <div className="profile-canvas flex-1 w-full max-w-none px-4 sm:px-6 lg:px-8 pt-5 pb-10 space-y-6 transition-colors">
      {/* Top Header */}
      <div className="profile-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">
            {t('meetings.title')}
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-1">
            {t('meetings.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Link to="/meetings/create" className="btn btn-primary btn-sm flex items-center gap-1.5">
            <PlusCircle size={16} />
            <span>{t('meetings.createMeeting')}</span>
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border-color gap-4">
        {[
          { id: 'upcoming', label: t('meetings.upcoming') },
          { id: 'live', label: t('meetings.liveNow') },
          { id: 'completed', label: t('meetings.completed') },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setSearchParams({ tab: tab.id })}
            className={`pb-3 text-sm font-medium transition border-b-2 ${
              activeTab === tab.id
                ? 'border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300 font-bold'
                : 'border-transparent text-text-secondary hover:text-text-primary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      {loading ? (
        <PageLoader />
      ) : filteredMeetings.length === 0 ? (
        <div className="card p-8 sm:p-10">
          <EmptyState
            image="/illustrations/spot-meetings-empty.svg"
            icon={Calendar}
            title={`No ${activeTab} meetings found`}
            description={
              activeTab === 'upcoming'
                ? 'You do not have any upcoming meetings scheduled.'
                : activeTab === 'live'
                ? 'There are no active meetings currently in progress.'
                : 'No finished meetings found in your history.'
            }
            action={
              activeTab === 'upcoming' ? (
                <Link to="/meetings/create" className="btn btn-primary btn-sm">
                  Create Meeting
                </Link>
              ) : null
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredMeetings.map((mtg) => {
            const isHost = mtg.host?._id === user?._id || mtg.host === user?._id;

            return (
              <div
                key={mtg._id}
                className="card reading-surface p-0 overflow-hidden rounded-xl flex flex-col justify-between hover:border-emerald-600/60 hover:shadow-md transition-all"
              >
                <div
                  className={`h-1 w-full ${
                    mtg.status === 'live'
                      ? 'bg-emerald-500'
                      : mtg.status === 'scheduled'
                      ? 'bg-teal-500'
                      : 'bg-slate-400/60'
                  }`}
                />
                <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h2 className="font-semibold text-sm text-text-primary line-clamp-1">
                      {mtg.title}
                    </h2>
                    <StatusBadge status={mtg.status} />
                  </div>

                  {mtg.description && (
                    <p className="text-xs text-text-secondary line-clamp-2 mb-3">
                      {mtg.description}
                    </p>
                  )}

                  <div className="space-y-1.5 text-xs text-text-secondary py-2 border-y border-border-color my-2">
                    <div className="flex items-center gap-2">
                      <Calendar size={13} className="text-text-secondary" />
                      <span>{formatDate(mtg.startTime)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock size={13} className="text-text-secondary" />
                      <span>{formatTime(mtg.startTime)}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-700 text-text-primary font-bold border border-border-color">
                        {mtg.meetingCode}
                      </span>
                      <button
                        onClick={() => handleCopyLink(mtg.meetingCode)}
                        className="text-text-primary text-[11px] font-semibold flex items-center gap-1 hover:underline"
                      >
                        {copiedCode === mtg.meetingCode ? (
                          <>
                            <Check size={12} />
                            <span>{t('meetings.copied')}</span>
                          </>
                        ) : (
                          <>
                            <Share2 size={12} />
                            <span>{t('meetings.shareLink')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {mtg.status !== 'completed' && mtg.status !== 'cancelled' ? (
                      <Link
                        to={`/join/${mtg.meetingCode}`}
                        className="btn btn-primary btn-sm flex items-center gap-1.5"
                      >
                        <Play size={13} />
                        <span>{mtg.status === 'live' ? t('meetings.joinNow') : t('meetings.join')}</span>
                      </Link>
                    ) : (
                      <Link
                        to={`/attendance?meetingId=${mtg._id}`}
                        className="btn btn-secondary btn-sm text-xs"
                      >
                        {t('meetings.viewAttendance')}
                      </Link>
                    )}
                  </div>

                  {isHost && mtg.status !== 'live' && (
                    <button
                      onClick={() => handleDeleteMeeting(mtg._id)}
                      className="p-1.5 text-text-secondary hover:text-text-primary hover:bg-surface-200 dark:hover:bg-surface-700 rounded transition"
                      title="Delete meeting"
                      aria-label="Delete meeting"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
