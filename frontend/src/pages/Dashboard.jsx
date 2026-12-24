import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { meetingApi } from '../services/meeting.api';
import { StatusBadge } from '../components/common/StatusBadge';
import { EmptyState } from '../components/common/EmptyState';
import { PageLoader } from '../components/common/Loader';
import {
  Video,
  Calendar,
  Clock,
  Copy,
  Check,
  ArrowRight,
  GraduationCap,
  ClipboardList,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';

export const Dashboard = () => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { success } = useToast();
  const navigate = useNavigate();

  const [upcomingMeetings, setUpcomingMeetings] = useState([]);
  const [recentMeetings, setRecentMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const [upRes, histRes] = await Promise.all([
          meetingApi.upcoming(),
          meetingApi.history({ limit: 5 }),
        ]);
        setUpcomingMeetings(upRes.data.data.meetings || []);
        setRecentMeetings(histRes.data.data.meetings || []);
      } catch (err) {
        console.error('Failed to load dashboard:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchDashboardData();
  }, []);

  const handleCopyCode = (code) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    success(`Copied meeting code: ${code}`);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleJoinByCode = (e) => {
    e.preventDefault();
    if (joinCodeInput.trim()) {
      navigate(`/join/${joinCodeInput.trim().toUpperCase()}`);
    }
  };

  const formatDate = (dateStr) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString([], {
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
      const d = new Date(dateStr);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  if (loading) return <PageLoader />;

  const liveCount = upcomingMeetings.filter((m) => m.status === 'live').length;
  const scheduledCount = upcomingMeetings.filter((m) => m.status === 'scheduled').length;
  const completedCount = recentMeetings.length;
  const totalShown = upcomingMeetings.length + completedCount;

  return (
    <div className="profile-canvas flex-1 w-full max-w-none px-4 sm:px-6 lg:px-8 pt-5 pb-10 space-y-6 transition-colors">
      {/* Welcome Header Bar */}
      <div className="profile-card p-5 sm:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">
            {t('dashboard.welcome')}, {user?.name}
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-1">
            {user?.role} • {user?.institution || t('dashboard.classroom')}
          </p>
        </div>

        {/* Quick Join Input */}
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleJoinByCode} className="flex items-center gap-2">
            <input
              type="text"
              placeholder={t('dashboard.codePlaceholder')}
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              maxLength={6}
              className="input-field text-xs sm:text-sm uppercase tracking-wider font-mono h-9 w-40 sm:w-48"
            />
            <button type="submit" className="btn btn-primary btn-sm h-9 px-4">
              {t('dashboard.joinMeeting')}
            </button>
          </form>
        </div>
      </div>

      {/* Subtle Quick Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="stat-tile flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">Live Now</p>
            <p className="text-xl font-extrabold text-text-primary mt-0.5 tabular-nums">{liveCount}</p>
          </div>
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-500/15" aria-hidden="true" />
        </div>
        <div className="stat-tile flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">Upcoming</p>
            <p className="text-xl font-extrabold text-text-primary mt-0.5 tabular-nums">{scheduledCount}</p>
          </div>
          <span className="w-2.5 h-2.5 rounded-full bg-teal-500 ring-4 ring-teal-500/15" aria-hidden="true" />
        </div>
        <div className="stat-tile flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">Recent Completed</p>
            <p className="text-xl font-extrabold text-text-primary mt-0.5 tabular-nums">{completedCount}</p>
          </div>
          <span className="w-2.5 h-2.5 rounded-full bg-slate-500 ring-4 ring-slate-500/15" aria-hidden="true" />
        </div>
        <div className="stat-tile flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">Total Activity</p>
            <p className="text-xl font-extrabold text-text-primary mt-0.5 tabular-nums">{totalShown}</p>
          </div>
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 ring-4 ring-amber-500/15" aria-hidden="true" />
        </div>
      </div>

      {/* Primary Action Section: Exactly Three Main Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {[
          {
            icon: Calendar,
            title: t('dashboard.scheduleTitle'),
            desc: t('dashboard.scheduleDesc'),
            btnText: t('dashboard.scheduleBtn'),
            to: '/meetings/create?type=scheduled',
            img: '/cards/feature-meetings.webp',
          },
          {
            icon: GraduationCap,
            title: t('dashboard.mockTestTitle'),
            desc: t('dashboard.mockTestDesc'),
            btnText: t('dashboard.mockTestBtn'),
            to: '/mock-tests',
            img: '/cards/feature-mocktest.webp',
          },
          {
            icon: ClipboardList,
            title: t('dashboard.attendanceTitle'),
            desc: t('dashboard.attendanceDesc'),
            btnText: t('dashboard.attendanceBtn'),
            to: '/attendance',
            img: '/cards/feature-attendance.webp',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.to}
              className="image-card relative overflow-hidden rounded-xl border border-emerald-800/30 dark:border-emerald-700/40 bg-[#053b2f] p-5 min-h-[196px] flex flex-col justify-between shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 group"
            >
              <img
                src={card.img}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover object-right transition-transform duration-500 group-hover:scale-105"
              />
              <div
                className="absolute inset-0 bg-gradient-to-r from-[#03261f]/95 via-[#04362c]/82 to-[#04362c]/25"
                aria-hidden="true"
              />
              <div className="relative z-10 flex items-start gap-3.5 max-w-[82%]">
                <div className="p-2.5 rounded-lg bg-white/15 border border-white/25 backdrop-blur-xs text-emerald-100 shrink-0 group-hover:scale-105 transition-transform">
                  <Icon size={20} aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white leading-snug drop-shadow-xs">
                    {card.title}
                  </h2>
                  <p className="text-xs text-emerald-50/90 mt-1.5 leading-relaxed">
                    {card.desc}
                  </p>
                </div>
              </div>
              <div className="relative z-10 mt-5 pt-3 border-t border-white/15">
                <Link
                  to={card.to}
                  className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg text-xs font-bold bg-white/95 hover:bg-white text-emerald-950 shadow-xs transition-colors"
                >
                  <span>{card.btnText}</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {/* Grid: Upcoming Meetings & Recent Sessions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Upcoming / Live Meetings */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-text-primary flex items-center gap-2">
              <Clock size={16} className="text-text-primary" />
              {t('dashboard.upcomingTitle')}
            </h2>
            <Link
              to="/meetings"
              className="text-xs font-semibold text-text-primary hover:underline flex items-center gap-1"
            >
              <span>{t('dashboard.viewAll')}</span>
              <ArrowRight size={12} />
            </Link>
          </div>

          {upcomingMeetings.length === 0 ? (
            <div className="card p-6">
              <EmptyState
                image="/illustrations/spot-meetings-empty.svg"
                icon={Calendar}
                title={t('dashboard.noUpcomingTitle')}
                description={t('dashboard.noUpcomingDesc')}
                action={
                  <Link to="/meetings/create" className="btn btn-primary btn-sm">
                    {t('dashboard.createMeeting')}
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="space-y-3">
              {upcomingMeetings.map((mtg) => (
                <div
                  key={mtg._id}
                  className="card p-4 hover:border-border-focus transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-text-primary">
                        {mtg.title}
                      </span>
                      <StatusBadge status={mtg.status} />
                    </div>
                    <p className="text-xs text-text-secondary">
                      {formatDate(mtg.startTime)} at {formatTime(mtg.startTime)} • {t('dashboard.host')}: {mtg.host?.name || t('dashboard.you')}
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-700 text-text-primary font-bold border border-border-color">
                        {mtg.meetingCode}
                      </span>
                      <button
                        onClick={() => handleCopyCode(mtg.meetingCode)}
                        className="text-text-secondary hover:text-text-primary transition"
                        title="Copy code"
                        aria-label="Copy code"
                      >
                        {copiedCode === mtg.meetingCode ? (
                          <Check size={13} />
                        ) : (
                          <Copy size={13} />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:self-center">
                    <Link
                      to={`/join/${mtg.meetingCode}`}
                      className="btn btn-primary btn-sm w-full sm:w-auto justify-center"
                    >
                      {mtg.status === 'live' ? t('dashboard.joinNow') : t('dashboard.startJoin')}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Past Meetings */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-text-primary flex items-center gap-2">
              <Calendar size={16} className="text-text-secondary" />
              {t('dashboard.completedTitle')}
            </h2>
            <Link
              to="/meetings?tab=completed"
              className="text-xs font-semibold text-text-primary hover:underline flex items-center gap-1"
            >
              <span>{t('dashboard.viewAll')}</span>
              <ArrowRight size={12} />
            </Link>
          </div>

          {recentMeetings.length === 0 ? (
            <div className="card p-6">
              <EmptyState
                image="/illustrations/spot-attendance-empty.svg"
                icon={Video}
                title={t('dashboard.noCompletedTitle')}
                description={t('dashboard.noCompletedDesc')}
              />
            </div>
          ) : (
            <div className="space-y-3">
              {recentMeetings.map((mtg) => (
                <div
                  key={mtg._id}
                  className="card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-text-primary">
                        {mtg.title}
                      </span>
                      <StatusBadge status={mtg.status} />
                    </div>
                    <p className="text-xs text-text-secondary">
                      {t('dashboard.heldOn')} {formatDate(mtg.startTime)} • {t('dashboard.host')}: {mtg.host?.name || t('dashboard.you')}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/attendance?meetingId=${mtg._id}`}
                      className="btn btn-secondary btn-sm text-xs"
                    >
                      {t('dashboard.attendanceBtn')}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
