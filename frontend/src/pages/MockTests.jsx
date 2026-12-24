import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { mockTestApi } from '../services/mockTest.api';
import { useAuth } from '../context/AuthContext';
import { PageLoader } from '../components/common/Loader';
import { EmptyState } from '../components/common/EmptyState';
import {
  GraduationCap,
  Clock,
  Award,
  BookOpen,
  CheckCircle2,
  ArrowRight,
  BarChart2,
  Calendar,
  Plus,
  Trash2,
  Search,
  Trophy,
  FileText,
  Target,
  ShieldCheck,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';

const CATEGORIES = [
  'All',
  'SSC',
  'Banking',
  'UPSC',
  'Railway',
  'GATE',
  'State Government Exams',
  'General / Other',
];

const getDifficultyBadge = (difficulty) => {
  switch (difficulty) {
    case 'Easy':
      return (
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
          Easy
        </span>
      );
    case 'Hard':
      return (
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300">
          Hard
        </span>
      );
    default:
      return (
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
          Medium
        </span>
      );
  }
};

export const MockTests = () => {
  const { user } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [tests, setTests] = useState([]);
  const [pastAttempts, setPastAttempts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('available'); // 'available' | 'created' | 'history'
  const [deletingId, setDeletingId] = useState(null);
  const { error, success } = useToast();

  useEffect(() => {
    fetchTestsAndAttempts();
  }, [selectedCategory]);

  const formatAttemptDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    try {
      return new Date(dateStr).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return String(dateStr);
    }
  };

  const fetchTestsAndAttempts = async () => {
    try {
      setLoading(true);
      const params = selectedCategory !== 'All' ? { category: selectedCategory } : {};
      const [testsRes, attemptsRes] = await Promise.all([
        mockTestApi.getAll(params),
        mockTestApi.getMyAttempts(),
      ]);

      setTests(testsRes.data.data.tests || []);
      setPastAttempts(attemptsRes.data.data.attempts || []);
    } catch (err) {
      console.error('Failed to load mock tests:', err);
      error('Failed to load mock tests. Please check connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteTest = async (testId, e) => {
    e.preventDefault();
    e.stopPropagation();

    if (!window.confirm('Are you sure you want to delete this custom mock test?')) {
      return;
    }

    try {
      setDeletingId(testId);
      await mockTestApi.delete(testId);
      success('Mock test deleted successfully.');
      setTests((prev) => prev.filter((t) => t._id !== testId));
    } catch (err) {
      console.error('Failed to delete mock test:', err);
      error(err.response?.data?.message || 'Failed to delete mock test.');
    } finally {
      setDeletingId(null);
    }
  };

  const myCreatedTests = useMemo(
    () => tests.filter((t) => user && t.createdBy === user._id),
    [tests, user]
  );

  const displayedTests = useMemo(() => {
    const base = activeTab === 'created' ? myCreatedTests : tests;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (t) =>
        t.title?.toLowerCase().includes(q) ||
        t.category?.toLowerCase().includes(q) ||
        t.description?.toLowerCase().includes(q)
    );
  }, [activeTab, myCreatedTests, tests, searchQuery]);

  const bestScore = useMemo(() => {
    if (pastAttempts.length === 0) return null;
    return Math.max(...pastAttempts.map((a) => Number(a.percentage) || 0));
  }, [pastAttempts]);

  const passedCount = useMemo(
    () => pastAttempts.filter((a) => a.isPassed).length,
    [pastAttempts]
  );

  // Analytics computed for the History tab (zero heavy chart libraries)
  const trendAttempts = useMemo(
    () => [...pastAttempts].slice(0, 8).reverse(),
    [pastAttempts]
  );

  const categoryStats = useMemo(() => {
    const map = {};
    pastAttempts.forEach((a) => {
      const cat = a.mockTest?.category || 'General';
      if (!map[cat]) map[cat] = { category: cat, count: 0, totalPct: 0 };
      map[cat].count += 1;
      map[cat].totalPct += Number(a.percentage) || 0;
    });
    return Object.values(map)
      .map((item) => ({
        ...item,
        avgPct: Math.round(item.totalPct / item.count),
      }))
      .sort((a, b) => b.avgPct - a.avgPct);
  }, [pastAttempts]);

  return (
    <div className="profile-canvas flex-1 w-full max-w-none px-4 sm:px-6 lg:px-8 pt-5 pb-10 space-y-6 sm:space-y-7 transition-colors">
      {/* Hero Exam Portal Banner */}
      <section className="image-card relative overflow-hidden rounded-2xl border border-emerald-800/30 dark:border-emerald-700/40 bg-[#053b2f] shadow-sm">
        <img
          src="/cards/feature-mocktest.webp"
          alt=""
          aria-hidden="true"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-right opacity-90"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#03261f]/95 via-[#04362c]/86 to-[#04362c]/35"
          aria-hidden="true"
        />

        <div className="relative z-10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/15 border border-white/25 text-emerald-100 backdrop-blur-xs">
              <ShieldCheck size={13} aria-hidden="true" />
              <span>Proctored CBT Practice Portal</span>
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Government & Competitive Mock Tests
            </h1>
            <p className="text-xs sm:text-sm text-emerald-50/90 leading-relaxed max-w-xl">
              Attempt realistic computer-based tests with server-synced countdown timers, negative marking, instant answer-key analytics, or design custom mock exams.
            </p>

            {/* Quick Stats Strip */}
            <div className="pt-2 flex flex-wrap items-center gap-3 sm:gap-5 text-xs text-emerald-100">
              <div className="inline-flex items-center gap-1.5">
                <FileText size={14} className="text-emerald-300" aria-hidden="true" />
                <span><strong className="text-white font-mono">{tests.length}</strong> Available Tests</span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <Target size={14} className="text-emerald-300" aria-hidden="true" />
                <span><strong className="text-white font-mono">{pastAttempts.length}</strong> Attempted</span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-300" aria-hidden="true" />
                <span><strong className="text-white font-mono">{passedCount}</strong> Passed</span>
              </div>
              {bestScore !== null && (
                <div className="inline-flex items-center gap-1.5">
                  <Trophy size={14} className="text-amber-300" aria-hidden="true" />
                  <span>Best: <strong className="text-white font-mono">{bestScore}%</strong></span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/mock-tests/create"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold bg-white hover:bg-emerald-50 text-emerald-950 shadow-sm transition-colors"
            >
              <Plus size={16} aria-hidden="true" />
              <span>Create Mock Test</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Navigation Tabs & Search Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-100 dark:bg-surface-800 border border-border-color w-fit">
          {[
            { id: 'available', label: `All Tests (${tests.length})` },
            { id: 'created', label: `My Created (${myCreatedTests.length})` },
            { id: 'history', label: `History (${pastAttempts.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-emerald-700 text-white dark:bg-emerald-600 shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab !== 'history' && (
          <div className="relative w-full md:w-72">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search exams by title or topic..."
              className="input-field pl-9 text-xs sm:text-sm h-10"
            />
          </div>
        )}
      </div>

      {activeTab === 'available' || activeTab === 'created' ? (
        <>
          {/* Exam Category Pills */}
          {activeTab === 'available' && (
            <div className="flex flex-wrap items-center gap-2">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`text-xs px-3.5 py-1.5 rounded-full border font-semibold transition cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:border-emerald-600 shadow-xs'
                      : 'bg-white dark:bg-surface-800 text-text-secondary border-border-color hover:border-emerald-600/60 hover:text-emerald-800 dark:hover:text-emerald-300'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {/* Test Cards Grid */}
          {loading ? (
            <PageLoader />
          ) : displayedTests.length === 0 ? (
            <div className="card p-8">
              <EmptyState
                icon={BookOpen}
                title={activeTab === 'created' ? 'No custom mock tests created yet' : 'No matching tests found'}
                description={
                  activeTab === 'created'
                    ? 'You have not created any mock tests yet. Design your own test with custom questions, time limits, and negative marking!'
                    : searchQuery
                    ? `No tests match "${searchQuery}". Try clearing your search.`
                    : `There are currently no mock tests found under category "${selectedCategory}".`
                }
                action={
                  activeTab === 'created' ? (
                    <Link to="/mock-tests/create" className="btn btn-primary btn-sm inline-flex items-center gap-1.5">
                      <Plus size={14} aria-hidden="true" />
                      <span>Create Your First Mock Test</span>
                    </Link>
                  ) : (
                    <button
                      onClick={() => {
                        setSelectedCategory('All');
                        setSearchQuery('');
                      }}
                      className="btn btn-secondary btn-sm"
                    >
                      View All Categories
                    </button>
                  )
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {displayedTests.map((test) => {
                const isMyTest = user && test.createdBy === user._id;
                const recentAttempt = pastAttempts.find(
                  (a) => (a.mockTest?._id || a.mockTest) === test._id
                );

                return (
                  <div
                    key={test._id}
                    className="card reading-surface p-0 overflow-hidden rounded-xl border border-border-color hover:border-emerald-600/60 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 group flex flex-col justify-between"
                  >
                    {/* Subtle emerald top accent bar */}
                    <div className="h-1 w-full bg-gradient-to-r from-emerald-700 via-emerald-500 to-teal-500" />

                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div className="space-y-3">
                        {/* Header tags */}
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60">
                              {test.category}
                            </span>
                            {test.isCustom && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-100 dark:bg-surface-800 text-text-secondary border border-border-color">
                                {isMyTest ? 'Yours' : `by ${test.createdByName || 'User'}`}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {getDifficultyBadge(test.difficulty)}
                            {isMyTest && (
                              <button
                                type="button"
                                onClick={(e) => handleDeleteTest(test._id, e)}
                                disabled={deletingId === test._id}
                                className="p-1 rounded text-text-tertiary hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition cursor-pointer"
                                title="Delete Test"
                                aria-label="Delete Test"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Title & Description */}
                        <div>
                          <h3 className="text-base font-bold text-text-primary leading-snug line-clamp-2 group-hover:text-emerald-800 dark:group-hover:text-emerald-300 transition-colors">
                            {test.title}
                          </h3>
                          <p className="text-xs text-text-secondary mt-1.5 leading-relaxed line-clamp-2">
                            {test.description || 'Comprehensive exam practice questions with instant evaluation.'}
                          </p>
                        </div>

                        {/* Structured Exam Specs */}
                        <div className="grid grid-cols-3 gap-2 pt-2">
                          <div className="p-2.5 rounded-lg bg-surface-100/70 dark:bg-surface-800/60 border border-border-color text-center">
                            <span className="block text-[10px] uppercase tracking-wider text-text-secondary font-semibold">Qs</span>
                            <span className="block text-sm font-bold text-text-primary font-mono mt-0.5">
                              {test.questionsCount}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-surface-100/70 dark:bg-surface-800/60 border border-border-color text-center">
                            <span className="block text-[10px] uppercase tracking-wider text-text-secondary font-semibold">Marks</span>
                            <span className="block text-sm font-bold text-text-primary font-mono mt-0.5">
                              {test.totalMarks}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-surface-100/70 dark:bg-surface-800/60 border border-border-color text-center">
                            <span className="block text-[10px] uppercase tracking-wider text-text-secondary font-semibold">Time</span>
                            <span className="block text-sm font-bold text-text-primary font-mono mt-0.5">
                              {test.durationMinutes}m
                            </span>
                          </div>
                        </div>

                        {/* Negative Marking & Last Attempt Strip */}
                        <div className="flex items-center justify-between text-[11px] pt-1 border-t border-border-color">
                          <span className="text-text-secondary">
                            Negative:{' '}
                            <strong className="font-mono text-text-primary">
                              {test.hasNegativeMarking ? `-${test.negativeMarks}` : 'None'}
                            </strong>
                          </span>
                          {recentAttempt ? (
                            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                              Last: {recentAttempt.percentage}%
                            </span>
                          ) : (
                            <span className="text-text-tertiary">Pass: {test.passingPercentage || 40}%</span>
                          )}
                        </div>
                      </div>

                      {/* Start CTA */}
                      <div className="pt-1 space-y-1.5">
                        <Link
                          to={`/mock-tests/${test._id}`}
                          className="btn btn-primary btn-sm w-full justify-center font-semibold shadow-xs"
                        >
                          <span>{recentAttempt ? 'Attempt Again' : 'Start Exam'}</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Attempt History Tab */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
              <BarChart2 size={18} className="text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              Your Previous Test Attempts
            </h2>
            <span className="text-xs font-mono text-text-secondary bg-white dark:bg-surface-900 border border-border-color px-2.5 py-1 rounded-full">
              {pastAttempts.length} {pastAttempts.length === 1 ? 'Attempt' : 'Attempts'}
            </span>
          </div>

          {loading ? (
            <PageLoader />
          ) : pastAttempts.length === 0 ? (
            <div className="card p-8">
              <EmptyState
                icon={Award}
                title="No tests attempted yet"
                description="Take your first mock test to see your score, percentage, and detailed answer-key review."
                action={
                  <button
                    onClick={() => setActiveTab('available')}
                    className="btn btn-primary btn-sm"
                  >
                    Browse Mock Tests
                  </button>
                }
              />
            </div>
          ) : (
            <div className="space-y-5">
              {/* Inline SVG Performance Analytics Panel */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Score Trend SVG Line Chart */}
                <div className="lg:col-span-7 card reading-surface rounded-xl p-5 border border-border-color">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h3 className="text-sm font-bold text-text-primary">Score Trend</h3>
                      <p className="text-[11px] text-text-secondary">
                        Last {trendAttempts.length} {trendAttempts.length === 1 ? 'attempt' : 'attempts'} (%)
                      </p>
                    </div>
                    {bestScore !== null && (
                      <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-0.5 rounded-full">
                        Peak: {bestScore}%
                      </span>
                    )}
                  </div>
                  <div className="w-full overflow-x-auto">
                    <svg viewBox="0 0 420 140" className="w-full h-36" role="img" aria-label="Mock test score trend chart">
                      {[0, 50, 100].map((v) => {
                        const y = 112 - v * 0.9;
                        return (
                          <g key={v}>
                            <line x1="30" y1={y} x2="405" y2={y} stroke="currentColor" strokeOpacity="0.12" strokeDasharray="3 3" />
                            <text x="24" y={y + 4} textAnchor="end" fontSize="9" fill="currentColor" fillOpacity="0.5">
                              {v}%
                            </text>
                          </g>
                        );
                      })}
                      {(() => {
                        const pts = trendAttempts.map((a, idx) => {
                          const x = trendAttempts.length === 1
                            ? 217
                            : 44 + (idx * 348) / (trendAttempts.length - 1);
                          const pct = Math.min(100, Math.max(0, Number(a.percentage) || 0));
                          const y = 112 - pct * 0.9;
                          return { x, y, pct };
                        });
                        const linePoints = pts.map((p) => `${p.x},${p.y}`).join(' ');
                        const areaPath =
                          pts.length > 1
                            ? `M ${pts[0].x},112 L ${pts.map((p) => `${p.x},${p.y}`).join(' L ')} L ${pts[pts.length - 1].x},112 Z`
                            : '';
                        return (
                          <>
                            {areaPath && <path d={areaPath} fill="#10b981" fillOpacity="0.14" />}
                            {pts.length > 1 && (
                              <polyline
                                points={linePoints}
                                fill="none"
                                stroke="#059669"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            )}
                            {pts.map((p, i) => (
                              <g key={i}>
                                <circle cx={p.x} cy={p.y} r="4.5" fill="#059669" stroke="#ffffff" strokeWidth="1.5" />
                                <text x={p.x} y={p.y - 9} textAnchor="middle" fontSize="9" fontWeight="700" fill="#047857">
                                  {Math.round(p.pct)}%
                                </text>
                              </g>
                            ))}
                          </>
                        );
                      })()}
                    </svg>
                  </div>
                </div>

                {/* Category Average Breakdown */}
                <div className="lg:col-span-5 card reading-surface rounded-xl p-5 border border-border-color space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-text-primary">Category Accuracy</h3>
                    <p className="text-[11px] text-text-secondary">Average score by exam category</p>
                  </div>
                  <div className="space-y-3 pt-1">
                    {categoryStats.map((cat) => (
                      <div key={cat.category} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-text-primary">{cat.category}</span>
                          <span className="font-mono text-text-secondary">
                            <strong className="text-text-primary">{cat.avgPct}%</strong> ({cat.count})
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-surface-100 dark:bg-surface-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 transition-all duration-300"
                            style={{ width: `${Math.min(100, cat.avgPct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
              {pastAttempts.map((attempt) => (
                <div
                  key={attempt._id}
                  className="card reading-surface p-4 sm:p-5 rounded-xl border border-border-color hover:border-emerald-600/50 transition flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    {/* Compact Score Badge */}
                    <div
                      className={`w-14 h-14 rounded-xl border flex flex-col items-center justify-center shrink-0 font-mono ${
                        attempt.isPassed
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800/60 dark:text-emerald-300'
                          : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/50 dark:border-amber-800/60 dark:text-amber-300'
                      }`}
                    >
                      <span className="text-sm font-extrabold leading-none">{attempt.percentage}%</span>
                      <span className="text-[9px] font-bold uppercase tracking-wider mt-1">
                        {attempt.isPassed ? 'PASS' : 'RETRY'}
                      </span>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface-100 dark:bg-surface-800 text-text-primary border border-border-color">
                          {attempt.mockTest?.category || 'Exam'}
                        </span>
                        <h3 className="font-bold text-sm text-text-primary truncate">
                          {attempt.mockTest?.title || 'Mock Test'}
                        </h3>
                      </div>

                      <div className="flex items-center gap-x-4 gap-y-1 text-[11px] text-text-secondary flex-wrap">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Calendar size={12} aria-hidden="true" />
                          <span>{formatAttemptDate(attempt.submittedAt || attempt.createdAt)}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Clock size={12} aria-hidden="true" />
                          <span>{Math.floor((attempt.timeSpentSeconds || 0) / 60)}m {(attempt.timeSpentSeconds || 0) % 60}s</span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <GraduationCap size={12} aria-hidden="true" />
                          <strong className="text-text-primary">{attempt.score} / {attempt.totalMarks}</strong> marks
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 self-end md:self-center shrink-0">
                    <Link
                      to={`/mock-tests/${attempt.mockTest?._id || attempt.mockTest}?viewAttempt=${attempt._id}`}
                      className="btn btn-secondary btn-sm text-xs inline-flex items-center gap-1.5"
                    >
                      <span>View Report</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
