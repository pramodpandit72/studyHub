import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Video,
  ClipboardList,
  Users,
  ArrowRight,
  MessageSquare,
  BarChart3,
  GraduationCap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { SEO } from '../components/common/SEO';

export const Landing = () => {
  const [meetingCode, setMeetingCode] = useState('');
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { t } = useLanguage();

  const handleJoinByCode = (e) => {
    e.preventDefault();
    if (meetingCode.trim()) {
      navigate(`/join/${meetingCode.trim().toUpperCase()}`);
    }
  };

  return (
    <div className="flex flex-col min-h-screen">
      <SEO
        title="StudyHub — Online Meetings, Classes & Study Sessions"
        description="StudyHub delivers clear video meetings, interactive online classes, simple scheduling, automated attendance, chat, and polling for students and educators."
        canonical="https://studyhub.online"
      />

      {/* Hero Section */}
      <section className="pt-6 md:pt-8 pb-0 px-4 sm:px-6 lg:px-8 border-b border-border-color bg-surface-50 dark:bg-surface-900 overflow-hidden">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-10 items-end">
          {/* Left: Headline, Subtitle & Actions */}
          <div className="text-center lg:text-left self-center pb-6 lg:pb-10">
            <h1 className="text-3xl sm:text-4xl xl:text-5xl font-extrabold tracking-tight text-text-primary leading-tight">
              {t('landing.heroTitle1')} <br className="hidden sm:inline" />
              <span className="text-emerald-700 dark:text-emerald-400">{t('landing.heroTitle2')}</span>
            </h1>

            <p className="mt-4 text-sm sm:text-base text-text-secondary max-w-xl mx-auto lg:mx-0 leading-relaxed">
              {t('landing.heroSub')}
            </p>

            {/* Quick Actions / Join Form */}
            <div className="mt-6 flex flex-col sm:flex-row items-center lg:items-start justify-center lg:justify-start gap-3">
              {isAuthenticated ? (
                <Link
                  to="/dashboard"
                  className="btn btn-primary btn-lg w-full sm:w-auto flex items-center justify-center gap-2"
                >
                  <span>{t('landing.goToDashboard')}</span>
                  <ArrowRight size={18} />
                </Link>
              ) : (
                <Link
                  to="/signup"
                  className="btn btn-primary btn-lg w-full sm:w-auto flex items-center justify-center gap-2"
                >
                  <span>{t('landing.createFreeAccount')}</span>
                  <ArrowRight size={18} />
                </Link>
              )}

              <form onSubmit={handleJoinByCode} className="flex items-center gap-2 w-full sm:w-auto">
                <input
                  type="text"
                  placeholder={t('landing.enterCodePlaceholder')}
                  value={meetingCode}
                  onChange={(e) => setMeetingCode(e.target.value.toUpperCase())}
                  maxLength={6}
                  aria-label="6-character meeting code"
                  className="input-field text-center uppercase tracking-widest font-mono text-sm h-11 w-full sm:w-44"
                />
                <button type="submit" className="btn btn-secondary h-11 px-4 text-sm font-semibold">
                  {t('landing.joinMeeting')}
                </button>
              </form>
            </div>

            {/* Quick Anchor Navigation */}
            <div className="mt-5 flex items-center justify-center lg:justify-start gap-6 text-xs text-text-secondary">
              <a href="#features" className="hover:text-text-primary transition-colors underline decoration-border-color underline-offset-4">
                {t('landing.exploreFeatures')}
              </a>
              <span className="text-border-color">•</span>
              <a href="#how-it-works" className="hover:text-text-primary transition-colors underline decoration-border-color underline-offset-4">
                {t('landing.howItWorksLink')}
              </a>
              <span className="text-border-color">•</span>
              <Link to="/share" className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline underline-offset-4">
                {t('nav.textShare')} →
              </Link>
            </div>
          </div>

          {/* Right: Seamless Cartoon Illustration (transparent PNG — matches Light, Dark & Reading backgrounds) */}
          <div className="flex items-end justify-center lg:justify-end">
            <img
              src="/studyhub-hero-cartoon.webp"
              alt="Student attending a live online class on StudyHub"
              width="958"
              height="663"
              decoding="async"
              className="hero-cartoon-img w-full max-w-sm sm:max-w-md lg:max-w-[500px] h-auto object-contain select-none dark:drop-shadow-[0_10px_28px_rgba(16,185,129,0.16)]"
              loading="eager"
            />
          </div>
        </div>
      </section>

      {/* Core Features */}
      <section id="features" className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <h2 className="text-2xl sm:text-3xl font-bold text-text-primary">
            {t('landing.featuresTitle')}
          </h2>
          <p className="mt-3 text-sm text-text-secondary">
            {t('landing.featuresSub')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Feature 1 */}
          <div className="card p-6 flex flex-col justify-between border border-border-color">
            <div>
              <div className="w-10 h-10 rounded-lg bg-surface-100 dark:bg-surface-800 text-text-primary flex items-center justify-center mb-4 border border-border-color">
                <Video size={20} />
              </div>
              <h3 className="text-base font-semibold text-text-primary">{t('landing.f1Title')}</h3>
              <p className="mt-2 text-xs sm:text-sm text-text-secondary leading-relaxed">
                {t('landing.f1Desc')}
              </p>
            </div>
          </div>

          {/* Feature 2 */}
          <div className="card p-6 flex flex-col justify-between border border-border-color">
            <div>
              <div className="w-10 h-10 rounded-lg bg-surface-100 dark:bg-surface-800 text-text-primary flex items-center justify-center mb-4 border border-border-color">
                <GraduationCap size={20} />
              </div>
              <h3 className="text-base font-semibold text-text-primary">{t('landing.f2Title')}</h3>
              <p className="mt-2 text-xs sm:text-sm text-text-secondary leading-relaxed">
                {t('landing.f2Desc')}
              </p>
            </div>
          </div>

          {/* Feature 3 */}
          <div className="card p-6 flex flex-col justify-between border border-border-color">
            <div>
              <div className="w-10 h-10 rounded-lg bg-surface-100 dark:bg-surface-800 text-text-primary flex items-center justify-center mb-4 border border-border-color">
                <ClipboardList size={20} />
              </div>
              <h3 className="text-base font-semibold text-text-primary">{t('landing.f3Title')}</h3>
              <p className="mt-2 text-xs sm:text-sm text-text-secondary leading-relaxed">
                {t('landing.f3Desc')}
              </p>
            </div>
          </div>

          {/* Feature 4 */}
          <div className="card p-6 flex flex-col justify-between border border-border-color">
            <div>
              <div className="w-10 h-10 rounded-lg bg-surface-100 dark:bg-surface-800 text-text-primary flex items-center justify-center mb-4 border border-border-color">
                <Users size={20} />
              </div>
              <h3 className="text-base font-semibold text-text-primary">{t('landing.f4Title')}</h3>
              <p className="mt-2 text-xs sm:text-sm text-text-secondary leading-relaxed">
                {t('landing.f4Desc')}
              </p>
            </div>
          </div>

          {/* Feature 5 */}
          <div className="card p-6 flex flex-col justify-between border border-border-color">
            <div>
              <div className="w-10 h-10 rounded-lg bg-surface-100 dark:bg-surface-800 text-text-primary flex items-center justify-center mb-4 border border-border-color">
                <MessageSquare size={20} />
              </div>
              <h3 className="text-base font-semibold text-text-primary">{t('landing.f5Title')}</h3>
              <p className="mt-2 text-xs sm:text-sm text-text-secondary leading-relaxed">
                {t('landing.f5Desc')}
              </p>
            </div>
          </div>

          {/* Feature 6 */}
          <div className="card p-6 flex flex-col justify-between border border-border-color">
            <div>
              <div className="w-10 h-10 rounded-lg bg-surface-100 dark:bg-surface-800 text-text-primary flex items-center justify-center mb-4 border border-border-color">
                <BarChart3 size={20} />
              </div>
              <h3 className="text-base font-semibold text-text-primary">{t('landing.f6Title')}</h3>
              <p className="mt-2 text-xs sm:text-sm text-text-secondary leading-relaxed">
                {t('landing.f6Desc')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How it Works */}
      <section id="how-it-works" className="py-16 px-4 sm:px-6 lg:px-8 border-y border-border-color bg-surface-100/50 dark:bg-surface-800/40">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-xl sm:text-2xl font-bold text-text-primary">{t('landing.howTitle')}</h2>
            <p className="text-xs sm:text-sm text-text-secondary mt-1">{t('landing.howSub')}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="flex flex-col items-center text-center">
              <div className="w-10 h-10 rounded-full bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white font-bold flex items-center justify-center text-sm mb-4">
                1
              </div>
              <h3 className="text-sm font-semibold text-text-primary">{t('landing.s1Title')}</h3>
              <p className="text-xs text-text-secondary mt-1 max-w-xs">
                {t('landing.s1Desc')}
              </p>
            </div>

            <div className="flex flex-col items-center text-center">
              <div className="w-10 h-10 rounded-full bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white font-bold flex items-center justify-center text-sm mb-4">
                2
              </div>
              <h3 className="text-sm font-semibold text-text-primary">{t('landing.s2Title')}</h3>
              <p className="text-xs text-text-secondary mt-1 max-w-xs">
                {t('landing.s2Desc')}
              </p>
            </div>

            <div className="flex flex-col items-center text-center">
              <div className="w-10 h-10 rounded-full bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white font-bold flex items-center justify-center text-sm mb-4">
                3
              </div>
              <h3 className="text-sm font-semibold text-text-primary">{t('landing.s3Title')}</h3>
              <p className="text-xs text-text-secondary mt-1 max-w-xs">
                {t('landing.s3Desc')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 px-4 sm:px-6 lg:px-8 text-center max-w-3xl mx-auto">
        <h2 className="text-2xl sm:text-3xl font-bold text-text-primary">{t('landing.ctaTitle')}</h2>
        <p className="mt-2 text-sm text-text-secondary">
          {t('landing.ctaSub')}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-4">
          {isAuthenticated ? (
            <Link to="/dashboard" className="btn btn-primary btn-md flex items-center gap-2">
              <span>{t('landing.goToDashboard')}</span>
              <ArrowRight size={16} />
            </Link>
          ) : (
            <>
              <Link to="/signup" className="btn btn-primary btn-md flex items-center gap-2">
                <span>{t('landing.createAccount')}</span>
                <ArrowRight size={16} />
              </Link>
              <Link to="/login" className="btn btn-secondary btn-md">
                {t('nav.login')}
              </Link>
            </>
          )}
          <Link to="/feedback" className="btn btn-secondary btn-md">
            {t('landing.giveFeedback')}
          </Link>
        </div>
      </section>
    </div>
  );
};
