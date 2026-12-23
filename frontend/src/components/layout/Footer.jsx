import { Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const Footer = () => {
  const { isAuthenticated } = useAuth();
  const { t } = useLanguage();

  return (
    <footer className="border-t border-border-color bg-white dark:bg-[#1c1c1c] py-8 mt-auto transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Link to="/" className="flex items-center gap-2 hover:opacity-85 transition" aria-label="StudyHub Landing Page">
              <div className="w-6 h-6 rounded bg-emerald-800 text-emerald-100 flex items-center justify-center font-bold">
                <Video size={13} />
              </div>
              <span className="font-bold text-text-primary text-sm">
                Study<span className="text-emerald-700 dark:text-emerald-400">Hub</span>
              </span>
            </Link>
            <span className="text-xs text-text-secondary ml-2">
              © {new Date().getFullYear()} StudyHub. {t('footer.rights')}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-text-secondary">
            {isAuthenticated ? (
              <>
                <Link to="/dashboard" className="hover:text-text-primary transition">{t('nav.dashboard')}</Link>
                <Link to="/meetings" className="hover:text-text-primary transition">{t('nav.meetings')}</Link>
                <Link to="/attendance" className="hover:text-text-primary transition">{t('nav.attendance')}</Link>
                <Link to="/share" className="hover:text-text-primary transition">{t('nav.textShare')}</Link>
                <Link to="/feedback" className="hover:text-text-primary transition">{t('footer.feedback')}</Link>
                <Link to="/profile" className="hover:text-text-primary transition">{t('nav.profile')}</Link>
              </>
            ) : (
              <>
                <a href="/#features" className="hover:text-text-primary transition">{t('nav.features')}</a>
                <a href="/#how-it-works" className="hover:text-text-primary transition">{t('nav.howItWorks')}</a>
                <Link to="/share" className="hover:text-text-primary transition">{t('nav.textShare')}</Link>
                <Link to="/login" className="hover:text-text-primary transition">{t('nav.login')}</Link>
                <Link to="/signup" className="hover:text-text-primary transition">{t('nav.signup')}</Link>
                <Link to="/feedback" className="hover:text-text-primary transition">{t('footer.feedbackSupport')}</Link>
              </>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};
