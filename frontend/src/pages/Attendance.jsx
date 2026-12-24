import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { attendanceApi, meetingApi } from '../services/meeting.api';
import { EmptyState } from '../components/common/EmptyState';
import { PageLoader } from '../components/common/Loader';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import {
  ClipboardList,
  Search,
  Download,
} from 'lucide-react';

const getStatusBadgeClass = (status) => {
  if (status === 'Present') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60';
  }
  if (status === 'Late') {
    return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60';
  }
  if (status === 'Left Early') {
    return 'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/60';
  }
  return 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60';
};

export const Attendance = () => {
  const [searchParams] = useSearchParams();
  const meetingIdParam = searchParams.get('meetingId');

  const { error } = useToast();
  const { t } = useLanguage();

  const [meetings, setMeetings] = useState([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState(meetingIdParam || '');
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [summary, setSummary] = useState(null);
  const [myAttendance, setMyAttendance] = useState([]);
  const [activeTab, setActiveTab] = useState(meetingIdParam ? 'host' : 'my');
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Fetch host meetings & user attendance records
  useEffect(() => {
    const fetchInitialData = async () => {
      setLoading(true);
      try {
        const [mtgRes, myRes] = await Promise.all([
          meetingApi.getAll({ limit: 50 }),
          attendanceApi.getMyAttendance(),
        ]);

        const allMtgs = mtgRes.data.data.meetings || [];
        setMeetings(allMtgs);
        setMyAttendance(myRes.data.data.attendance || []);

        if (meetingIdParam) {
          setSelectedMeetingId(meetingIdParam);
        } else if (allMtgs.length > 0) {
          setSelectedMeetingId(allMtgs[0]._id);
        }
      } catch (err) {
        error('Failed to load attendance details.');
      } finally {
        setLoading(false);
      }
    };

    fetchInitialData();
  }, [meetingIdParam, error]);

  // Fetch specific meeting attendance when selected
  useEffect(() => {
    if (!selectedMeetingId || activeTab !== 'host') return;

    const fetchMeetingAttendance = async () => {
      setLoading(true);
      try {
        const { data } = await attendanceApi.getMeetingAttendance(selectedMeetingId);
        setAttendanceRecords(data.data.attendance || []);
        setSummary(data.data.summary || null);
      } catch (err) {
        console.warn('Could not fetch host attendance:', err);
        setAttendanceRecords([]);
        setSummary(null);
      } finally {
        setLoading(false);
      }
    };

    fetchMeetingAttendance();
  }, [selectedMeetingId, activeTab]);

  const filteredRecords = attendanceRecords.filter((rec) =>
    rec.user?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    rec.user?.email?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const formatDateTime = (dateStr) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    } catch {
      return '—';
    }
  };

  const handleExportCsv = () => {
    if (filteredRecords.length === 0) return;
    const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const headers = ['Name', 'Email', 'Role', 'Joined At', 'Left At', 'Duration (mins)', 'Status'];
    const lines = [
      headers.map(escapeCell).join(','),
      ...filteredRecords.map((rec) =>
        [
          rec.user?.name || 'User',
          rec.user?.email || '',
          rec.user?.role || 'Student',
          rec.joinedAt ? new Date(rec.joinedAt).toISOString() : '',
          rec.leftAt ? new Date(rec.leftAt).toISOString() : '',
          rec.duration ?? 0,
          rec.status || '',
        ]
          .map(escapeCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `studyhub-attendance-${selectedMeetingId || 'report'}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="profile-canvas flex-1 w-full max-w-none px-4 sm:px-6 lg:px-8 pt-5 pb-10 space-y-6 transition-colors">
      {/* Page Title */}
      <div className="profile-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">
            {t('attendance.title')}
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-1">
            {t('attendance.subtitle')}
          </p>
        </div>

        {/* View Toggle */}
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center gap-1 p-1 bg-surface-100 dark:bg-surface-800 rounded-lg border border-border-color">
            <button
              onClick={() => setActiveTab('host')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition ${
                activeTab === 'host'
                  ? 'bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {t('attendance.hostView')}
            </button>
            <button
              onClick={() => setActiveTab('my')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition ${
                activeTab === 'my'
                  ? 'bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {t('attendance.myHistory')}
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <PageLoader />
      ) : activeTab === 'host' ? (
        /* Host Session View */
        <div className="space-y-6">
          {/* Meeting Selector & Search Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <label htmlFor="meetingSelect" className="text-xs font-semibold text-text-primary shrink-0">
                {t('attendance.selectMeeting')}
              </label>
              <select
                id="meetingSelect"
                value={selectedMeetingId}
                onChange={(e) => setSelectedMeetingId(e.target.value)}
                className="input-field text-xs sm:text-sm max-w-xs"
              >
                {meetings.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.title} ({m.meetingCode})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search size={15} className="absolute left-3 top-2.5 text-text-tertiary" aria-hidden="true" />
                <input
                  type="text"
                  placeholder={t('attendance.searchPlaceholder')}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="input-field pl-9 text-xs"
                />
              </div>
              {filteredRecords.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="btn btn-secondary btn-sm inline-flex items-center gap-1.5 text-xs shrink-0"
                  title="Export attendance table to CSV"
                >
                  <Download size={13} aria-hidden="true" />
                  <span className="hidden sm:inline">CSV</span>
                </button>
              )}
            </div>
          </div>

          {/* Metric Summary Cards */}
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="card p-4 border border-border-color border-l-4 border-l-slate-400">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">{t('attendance.totalLogged')}</span>
                <p className="text-2xl font-extrabold font-mono text-text-primary mt-1">{summary.total}</p>
              </div>
              <div className="card p-4 border border-border-color border-l-4 border-l-emerald-500">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">{t('attendance.present')}</span>
                <p className="text-2xl font-extrabold font-mono text-text-primary mt-1">{summary.present}</p>
              </div>
              <div className="card p-4 border border-border-color border-l-4 border-l-amber-500">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">{t('attendance.lateLeftEarly')}</span>
                <p className="text-2xl font-extrabold font-mono text-text-primary mt-1">{summary.late + summary.leftEarly}</p>
              </div>
              <div className="card p-4 border border-border-color border-l-4 border-l-teal-500">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">{t('attendance.avgDuration')}</span>
                <p className="text-2xl font-extrabold font-mono text-text-primary mt-1">
                  {summary.averageDuration} <span className="text-xs font-normal text-text-secondary">mins</span>
                </p>
              </div>
            </div>
          )}

          {/* Attendance Table */}
          {filteredRecords.length === 0 ? (
            <div className="card p-8 border border-border-color">
              <EmptyState
                image="/illustrations/spot-attendance-empty.svg"
                icon={ClipboardList}
                title="No attendance records found"
                description="Participants who join this meeting will automatically be logged here."
              />
            </div>
          ) : (
            <div className="card overflow-hidden p-0 border border-border-color">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-100 dark:bg-surface-800 text-text-secondary border-b border-border-color font-semibold uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="py-3 px-4">Participant</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Joined At</th>
                      <th className="py-3 px-4">Left At</th>
                      <th className="py-3 px-4">Duration</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-color">
                    {filteredRecords.map((rec) => (
                      <tr key={rec._id} className="hover:bg-surface-50 dark:hover:bg-surface-800/50">
                        <td className="py-3 px-4">
                          <span className="font-semibold text-text-primary">{rec.user?.name || 'User'}</span>
                          <span className="block text-[11px] text-text-secondary">{rec.user?.email}</span>
                        </td>
                        <td className="py-3 px-4 text-text-secondary capitalize">{rec.user?.role || 'Student'}</td>
                        <td className="py-3 px-4 text-text-secondary">{formatDateTime(rec.joinedAt)}</td>
                        <td className="py-3 px-4 text-text-secondary">{formatDateTime(rec.leftAt)}</td>
                        <td className="py-3 px-4 font-medium text-text-primary">
                          {rec.duration ? `${rec.duration} mins` : 'Active'}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getStatusBadgeClass(rec.status)}`}>
                            {rec.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* User's Personal Attendance History */
        <div className="space-y-4">
          {myAttendance.length === 0 ? (
            <div className="card p-8 border border-border-color">
              <EmptyState
                image="/illustrations/spot-attendance-empty.svg"
                icon={ClipboardList}
                title="No personal attendance recorded"
                description="Meetings you attend will be recorded here automatically."
              />
            </div>
          ) : (
            <div className="card overflow-hidden p-0 border border-border-color">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-100 dark:bg-surface-800 text-text-secondary border-b border-border-color font-semibold uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="py-3 px-4">Meeting Title</th>
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Joined At</th>
                      <th className="py-3 px-4">Duration</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-color">
                    {myAttendance.map((rec) => (
                      <tr key={rec._id} className="hover:bg-surface-50 dark:hover:bg-surface-800/50">
                        <td className="py-3 px-4 font-semibold text-text-primary">
                          {rec.meeting?.title || 'Meeting Session'}
                        </td>
                        <td className="py-3 px-4 font-mono text-text-primary font-bold">{rec.meeting?.meetingCode}</td>
                        <td className="py-3 px-4 text-text-secondary">{formatDateTime(rec.joinedAt)}</td>
                        <td className="py-3 px-4 font-medium text-text-primary">
                          {rec.duration ? `${rec.duration} mins` : 'In Progress'}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getStatusBadgeClass(rec.status)}`}>
                            {rec.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
