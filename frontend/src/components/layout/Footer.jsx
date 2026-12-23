import { Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const Footer = () => {
  const { isAuthenticated } = useAuth();
  const { t } = useLanguage();

  return (
    <footer className="border-t border-border-color bg-white dark:bg-[#1c1c1c] mt-auto transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {/* Brand Column */}
          <div className="space-y-3 sm:col-span-2 lg:col-span-1">
            <Link to="/" className="inline-flex items-center gap-2 hover:opacity-85 transition" aria-label="StudyHub Landing Page">
              <div className="w-7 h-7 rounded-lg bg-emerald-800 text-emerald-100 flex items-center justify-center font-bold shadow-xs">
                <Video size={14} aria-hidden="true" />
              </div>
              <span className="font-bold text-text-primary text-base">
                Study<span className="text-emerald-700 dark:text-emerald-400">Hub</span>
              </span>
            </Link>
            <p className="text-xs text-text-secondary leading-relaxed max-w-xs">
              Online meetings, virtual classrooms, proctored mock exams, automated attendance, and instant note sharing for students and educators.
            </p>
          </div>

          {/* Platform Column */}
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-primary mb-3">
              Platform
            </h3>
            <ul className="space-y-2 text-xs text-text-secondary">
              {isAuthenticated ? (
                <>
                  <li><Link to="/dashboard" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">{t('nav.dashboard')}</Link></li>
                  <li><Link to="/meetings" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">{t('nav.meetings')}</Link></li>
                  <li><Link to="/attendance" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">{t('nav.attendance')}</Link></li>
                  <li><Link to="/profile" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">{t('nav.profile')}</Link></li>
                </>
              ) : (
                <>
                  <li><a href="/#features" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">{t('nav.features')}</a></li>
                  <li><a href="/#how-it-works" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">{t('nav.howItWorks')}</a></li>
                  <li><Link to="/login" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">{t('nav.login')}</Link></li>
                  <li><Link to="/signup" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">{t('nav.signup')}</Link></li>
                </>
              )}
            </ul>
          </div>

          {/* Quick Tools Column */}
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-primary mb-3">
              Quick Tools
            </h3>
            <ul className="space-y-2 text-xs text-text-secondary">
              <li><Link to="/share" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">{t('nav.textShare')}</Link></li>
              {isAuthenticated ? (
                <>
                  <li><Link to="/mock-tests" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">Mock Tests</Link></li>
                  <li><Link to="/meetings/create" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">Create Meeting</Link></li>
                </>
              ) : (
                <li><Link to="/signup" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">Create Free Account</Link></li>
              )}
            </ul>
          </div>

          {/* Support Column */}
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-primary mb-3">
              Support
            </h3>
            <ul className="space-y-2 text-xs text-text-secondary">
              <li><Link to="/feedback" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition">{t('footer.feedbackSupport')}</Link></li>
              <li><span className="text-text-tertiary">Free &amp; Privacy-Friendly</span></li>
            </ul>
          </div>
        </div>

        <div className="mt-8 pt-5 border-t border-border-color flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-text-secondary">
          <span>© {new Date().getFullYear()} StudyHub. {t('footer.rights')}</span>
          <span className="text-[11px] text-text-tertiary">Built for students, educators &amp; study groups</span>
        </div>
      </div>
    </footer>
  );
};
