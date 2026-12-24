import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';
import { UserAvatar } from '../common/UserAvatar';
import {
  Video,
  Sun,
  Moon,
  LogOut,
  User,
  LayoutDashboard,
  ClipboardList,
  Menu,
  X
} from 'lucide-react';

export const Navbar = () => {
  const { user, isAuthenticated, loading, logout } = useAuth();
  const { theme, toggleTheme, readingMode, readingTheme } = useTheme();
  const { t } = useLanguage();
  const activeDisplayTheme = readingMode ? readingTheme : theme;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  // Clean, uncluttered navigation links - essential pages only
  const navLinks = [
    { name: t('nav.dashboard'), path: '/dashboard', icon: LayoutDashboard },
    { name: t('nav.meetings'), path: '/meetings', icon: Video },
    { name: t('nav.attendance'), path: '/attendance', icon: ClipboardList },
    { name: t('nav.profile'), path: '/profile', icon: User },
  ];

  return (
    <nav className="sticky top-0 z-40 bg-white/95 dark:bg-[#1c1c1c]/95 backdrop-blur-md border-b border-border-color shadow-xs transition-colors">
      <div className="w-full max-w-none px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand */}
          <div className="flex items-center gap-6">
            <Link to="/" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2.5" aria-label="StudyHub Landing Page">
              <div className="w-8 h-8 rounded-lg bg-emerald-800 text-emerald-100 flex items-center justify-center font-bold shadow-xs">
                <Video size={18} />
              </div>
              <span className="text-xl font-bold tracking-tight text-text-primary">
                Study<span className="text-emerald-700 dark:text-emerald-400">Hub</span>
              </span>
            </Link>

            {/* Desktop Navigation */}
            {isAuthenticated ? (
              <div className="hidden lg:flex items-center gap-1">
                {navLinks.map((link) => {
                  const Icon = link.icon;
                  return (
                    <NavLink
                      key={link.path}
                      to={link.path}
                      className={({ isActive }) =>
                        `flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                          isActive
                            ? 'bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white shadow-xs'
                            : 'text-text-secondary hover:text-emerald-800 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
                        }`
                      }
                    >
                      <Icon size={15} />
                      {link.name}
                    </NavLink>
                  );
                })}
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-5 text-xs font-semibold text-text-secondary">
                <a href="/#features" className="hover:text-text-primary transition-colors">
                  {t('nav.features')}
                </a>
                <a href="/#how-it-works" className="hover:text-text-primary transition-colors">
                  {t('nav.howItWorks')}
                </a>
                <Link to="/share" className="hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors">
                  {t('nav.textShare')}
                </Link>
              </div>
            )}
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-100 dark:hover:bg-surface-800 border border-border-color transition"
              title={
                readingMode
                  ? `Switch to ${readingTheme === 'light' ? 'Dark' : 'Light'} Reading Mode`
                  : `Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`
              }
              aria-label="Toggle theme"
            >
              {activeDisplayTheme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>

            {isAuthenticated ? (
              <div className="hidden sm:flex items-center gap-2.5">
                

                <Link
                  to="/profile"
                  className="flex items-center gap-2 hover:opacity-80 transition cursor-pointer"
                  title="View Profile"
                >
                  <UserAvatar
                    src={user?.avatar}
                    name={user?.name || user?.email?.split('@')[0]}
                    singleInitial
                    className="w-8 h-8 rounded-full bg-surface-200 dark:bg-surface-700 border border-border-color"
                    textClassName="text-xs font-semibold text-text-primary"
                  />
                  <div className="hidden xl:block text-left">
                    <p className="text-xs font-semibold leading-none text-text-primary truncate max-w-[140px]">
                      {user?.name?.trim() || user?.email?.split('@')[0] || 'User'}
                    </p>
                    <p className="text-[11px] text-text-secondary mt-0.5">
                      {user?.role || 'Member'}
                    </p>
                  </div>
                </Link>

                <button
                  onClick={handleLogout}
                  className="btn btn-secondary btn-sm flex items-center gap-1.5 text-xs text-text-primary"
                  title="Logout"
                  aria-label="Logout"
                >
                  <LogOut size={14} />
                  <span>{t('nav.logout')}</span>
                </button>
              </div>
            ) : loading ? (
              <div className="hidden sm:flex items-center gap-2">
                <div className="w-16 h-8 rounded-lg bg-surface-100 dark:bg-surface-800 animate-pulse" />
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <Link to="/login" className="btn btn-secondary btn-sm">
                  {t('nav.login')}
                </Link>
                <Link to="/signup" className="btn btn-primary btn-sm">
                  {t('nav.signup')}
                </Link>
              </div>
            )}

            {/* Mobile Menu Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-100 dark:hover:bg-surface-800 border border-border-color transition"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-border-color bg-white dark:bg-[#1c1c1c] px-4 pt-3 pb-5 space-y-2">
          {isAuthenticated ? (
            <>
              <Link
                to="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 pb-3 border-b border-border-color mb-3 hover:opacity-80 transition cursor-pointer"
                title="View Profile"
              >
                <UserAvatar
                  src={user?.avatar}
                  name={user?.name || user?.email?.split('@')[0]}
                  singleInitial
                  className="w-9 h-9 rounded-full bg-surface-200 dark:bg-surface-700 border border-border-color"
                  textClassName="font-bold text-sm text-text-primary"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-text-primary truncate">
                    {user?.name?.trim() || user?.email?.split('@')[0] || 'User'}
                  </p>
                  <p className="text-xs text-text-secondary truncate">{user?.role || 'Member'} • {user?.email}</p>
                </div>
              </Link>

              {navLinks.map((link) => {
                const Icon = link.icon;
                return (
                  <NavLink
                    key={link.path}
                    to={link.path}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition ${
                        isActive
                          ? 'bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white'
                          : 'text-text-secondary hover:text-emerald-800 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
                      }`
                    }
                  >
                    <Icon size={18} />
                    {link.name}
                  </NavLink>
                );
              })}

              {/* Mobile Drawer Theme Switcher */}
              <button
                onClick={toggleTheme}
                className="w-full flex items-center justify-between px-3 py-2 rounded-md text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-surface-100 dark:hover:bg-surface-800 transition border border-border-color my-1"
                aria-label="Toggle theme"
              >
                <div className="flex items-center gap-2.5">
                  {activeDisplayTheme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
                  <span>{readingMode ? 'Reading Theme' : t('nav.displayTheme')}</span>
                </div>
                <span className="text-xs font-semibold capitalize px-2 py-0.5 rounded bg-surface-200 dark:bg-surface-700 text-text-primary">
                  {activeDisplayTheme === 'light' ? t('nav.light') : t('nav.dark')} {t('nav.modeSuffix')}
                </span>
              </button>

              <div className="pt-3 border-t border-border-color flex flex-col gap-2">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="btn btn-secondary btn-sm w-full justify-center"
                >
                  <LogOut size={16} />
                  <span>{t('nav.logout')}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={toggleTheme}
                className="w-full flex items-center justify-between px-3 py-2 rounded-md text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-surface-100 dark:hover:bg-surface-800 transition border border-border-color mb-1"
                aria-label="Toggle theme"
              >
                <div className="flex items-center gap-2.5">
                  {activeDisplayTheme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
                  <span>{readingMode ? 'Reading Theme' : t('nav.displayTheme')}</span>
                </div>
                <span className="text-xs font-semibold capitalize px-2 py-0.5 rounded bg-surface-200 dark:bg-surface-700 text-text-primary">
                  {activeDisplayTheme === 'light' ? t('nav.light') : t('nav.dark')} {t('nav.modeSuffix')}
                </span>
              </button>
              <Link
                to="/share"
                onClick={() => setMobileMenuOpen(false)}
                className="btn btn-secondary w-full justify-center"
              >
                {t('nav.textShare')}
              </Link>
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="btn btn-secondary w-full justify-center"
              >
                {t('nav.login')}
              </Link>
              <Link
                to="/signup"
                onClick={() => setMobileMenuOpen(false)}
                className="btn btn-primary w-full justify-center"
              >
                {t('nav.signup')}
              </Link>
            </div>
          )}
        </div>
      )}
    </nav>
  );
};
