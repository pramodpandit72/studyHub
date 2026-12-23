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
          {[
            { icon: Video, title: t('landing.f1Title'), desc: t('landing.f1Desc'), img: '/cards/feature-meetings.webp' },
            { icon: GraduationCap, title: t('landing.f2Title'), desc: t('landing.f2Desc'), img: '/cards/feature-classroom.webp' },
            { icon: ClipboardList, title: t('landing.f3Title'), desc: t('landing.f3Desc'), img: '/cards/feature-attendance.webp' },
            { icon: Users, title: t('landing.f4Title'), desc: t('landing.f4Desc'), img: '/cards/feature-moderation.webp' },
            { icon: MessageSquare, title: t('landing.f5Title'), desc: t('landing.f5Desc'), img: '/cards/feature-chat.webp' },
            { icon: BarChart3, title: t('landing.f6Title'), desc: t('landing.f6Desc'), img: '/cards/feature-polls.webp' },
          ].map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.img}
                className="image-card relative overflow-hidden rounded-xl border border-emerald-800/30 dark:border-emerald-700/40 bg-[#053b2f] p-6 min-h-[210px] flex flex-col justify-between shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 group"
              >
                <img
                  src={feature.img}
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
                <div className="relative z-10 max-w-[78%]">
                  <div className="w-10 h-10 rounded-lg bg-white/15 border border-white/25 backdrop-blur-xs text-emerald-100 flex items-center justify-center mb-4">
                    <Icon size={20} aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-bold text-white leading-snug drop-shadow-xs">
                    {feature.title}
                  </h3>
                  <p className="mt-2 text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
                    {feature.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How it Works */}
      <section id="how-it-works" className="py-16 px-4 sm:px-6 lg:px-8 border-y border-border-color bg-surface-100/50 dark:bg-surface-800/40">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-xl sm:text-2xl font-bold text-text-primary">{t('landing.howTitle')}</h2>
            <p className="text-xs sm:text-sm text-text-secondary mt-1">{t('landing.howSub')}</p>
          </div>

          <div className="relative grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            {/* Desktop connecting dashed workflow line */}
            <div
              aria-hidden="true"
              className="hidden md:block absolute top-11 left-[18%] right-[18%] border-t-2 border-dashed border-emerald-500/45 z-0"
            />

            {[
              { n: '1', title: t('landing.s1Title'), desc: t('landing.s1Desc') },
              { n: '2', title: t('landing.s2Title'), desc: t('landing.s2Desc') },
              { n: '3', title: t('landing.s3Title'), desc: t('landing.s3Desc') },
            ].map((step) => (
              <div
                key={step.n}
                className="relative z-10 card reading-surface p-6 rounded-xl border border-border-color flex flex-col items-center text-center shadow-xs hover:shadow-md hover:border-emerald-500/50 transition-all"
              >
                <div className="w-11 h-11 rounded-full bg-emerald-700 text-white dark:bg-emerald-600 font-bold flex items-center justify-center text-sm mb-4 ring-4 ring-emerald-100 dark:ring-emerald-950/60 shadow-xs">
                  {step.n}
                </div>
                <h3 className="text-sm font-bold text-text-primary">{step.title}</h3>
                <p className="text-xs text-text-secondary mt-1.5 max-w-xs leading-relaxed">
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Quick Try: Temporary Text Sharing Spotlight */}
      <section className="pt-12 pb-2 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto w-full">
        <div className="rounded-2xl border border-border-color bg-white dark:bg-surface-900 p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xs">
          <div className="text-center md:text-left max-w-xl space-y-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60">
              No Login Required • Auto-Expires in 30m
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-text-primary">
              Instant Temporary Text Sharing
            </h2>
            <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
              Share class notes, links, or code snippets between devices with a simple 4-character code — stored strictly in RAM, never in a database.
            </p>
            <div className="pt-2">
              <Link to="/share" className="btn btn-primary btn-sm inline-flex items-center gap-1.5">
                <span>Open Text Share</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="shrink-0 w-full sm:w-64 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 text-center space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-text-secondary">
              Example Sharing Code
            </p>
            <p className="font-mono text-3xl font-extrabold tracking-[0.3em] text-emerald-800 dark:text-emerald-300 select-none">
              A7K9
            </p>
            <p className="text-[11px] text-text-secondary">
              Enter on any device to copy notes instantly
            </p>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-14 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto w-full">
        <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/50 bg-emerald-50/70 dark:bg-emerald-950/25 p-6 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="text-center md:text-left max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-text-primary">{t('landing.ctaTitle')}</h2>
            <p className="mt-2 text-sm text-text-secondary leading-relaxed">
              {t('landing.ctaSub')}
            </p>
            <div className="mt-6 flex flex-wrap justify-center md:justify-start gap-3">
              {isAuthenticated ? (
                <Link to="/dashboard" className="btn btn-primary btn-md flex items-center gap-2">
                  <span>{t('landing.goToDashboard')}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link to="/signup" className="btn btn-primary btn-md flex items-center gap-2">
                    <span>{t('landing.createAccount')}</span>
                    <ArrowRight size={16} aria-hidden="true" />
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
          </div>

          <img
            src="/illustrations/spot-cta.svg"
            alt=""
            aria-hidden="true"
            loading="lazy"
            className="w-56 sm:w-64 lg:w-72 h-auto select-none shrink-0"
          />
        </div>
      </section>
    </div>
  );
};
