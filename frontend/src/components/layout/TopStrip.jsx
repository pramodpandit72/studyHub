import { ShieldCheck, Globe, BookOpen } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';

export const TopStrip = () => {
  const { fontScale, setFontScale, readingMode, toggleReadingMode } = useTheme();
  const { language, setLanguage, t } = useLanguage();

  const fontOptions = [
    { id: 'sm', label: 'A-', title: t('topStrip.smallText') },
    { id: 'md', label: 'A', title: t('topStrip.defaultText') },
    { id: 'lg', label: 'A+', title: t('topStrip.largeText') },
  ];

  return (
    <div className="top-strip py-1 px-4 sm:px-6 lg:px-8 border-b">
      <div className="w-full max-w-none flex items-center justify-between gap-2 text-xs font-medium">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
          <span className="tracking-wide truncate">
            {t('topStrip.tagline')}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Language Switcher (English / हिन्दी) — Same as CitySync */}
          <div
            className="flex items-center gap-1 text-neutral-200 border-l border-emerald-700/50 pl-2 sm:pl-3"
            role="group"
            aria-label="Language selection"
          >
            <Globe className="w-3 h-3 text-emerald-300 shrink-0" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setLanguage('en')}
              aria-pressed={language === 'en'}
              className={`cursor-pointer px-1 rounded transition-colors ${
                language === 'en'
                  ? 'font-bold text-white underline underline-offset-2'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              English
            </button>
            <span className="text-emerald-400/70">/</span>
            <button
              type="button"
              onClick={() => setLanguage('hi')}
              aria-pressed={language === 'hi'}
              className={`cursor-pointer px-1 rounded transition-colors ${
                language === 'hi'
                  ? 'font-bold text-white underline underline-offset-2'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              हिन्दी
            </button>
          </div>

          {/* Eye-Comfort Reading Mode Toggle */}
          <div className="flex items-center border-l border-emerald-700/50 pl-2 sm:pl-3">
            <button
              type="button"
              onClick={toggleReadingMode}
              aria-pressed={readingMode}
              title={t('topStrip.readingModeTitle')}
              className={`cursor-pointer inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] leading-none transition-colors ${
                readingMode
                  ? 'font-bold text-amber-100 bg-amber-700/60 ring-1 ring-amber-300/60'
                  : 'text-neutral-200 hover:text-white hover:bg-emerald-800/40'
              }`}
            >
              <BookOpen className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{t('topStrip.readingMode')}</span>
            </button>
          </div>

          {/* Font Size Controls */}
          <div
            className="flex items-center gap-0.5 text-neutral-200 border-l border-emerald-700/50 pl-2 sm:pl-3"
            role="group"
            aria-label="Text size controls"
          >
            {fontOptions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFontScale(item.id)}
                aria-pressed={fontScale === item.id}
                title={item.title}
                className={`cursor-pointer px-1.5 py-0.5 rounded text-[11px] leading-none transition-colors ${
                  fontScale === item.id
                    ? 'font-bold text-white bg-emerald-800/80 ring-1 ring-emerald-400/40'
                    : 'text-neutral-300 hover:text-white hover:bg-emerald-800/40'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
