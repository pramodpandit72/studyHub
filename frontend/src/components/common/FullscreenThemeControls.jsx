import { Sun, Moon } from 'lucide-react';

const FONT_OPTIONS = [
  { id: 'sm', label: 'A-', title: 'Small text size' },
  { id: 'md', label: 'A', title: 'Default text size' },
  { id: 'lg', label: 'A+', title: 'Large text size' },
];

export const FullscreenThemeControls = ({
  show = true,
  fontScale,
  setFontScale,
  activeDisplayTheme,
  toggleTheme,
  className = '',
}) => {
  if (!show) return null;

  return (
    <div className={`flex items-center gap-1.5 shrink-0 ${className}`}>
      <div
        className="flex items-center gap-0.5 p-0.5 rounded-md border border-border-color bg-surface-100 dark:bg-surface-800"
        role="group"
        aria-label="Text size controls"
      >
        {FONT_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setFontScale(opt.id)}
            aria-pressed={fontScale === opt.id}
            title={opt.title}
            className={`px-1.5 py-1 rounded text-[11px] leading-none transition cursor-pointer ${
              fontScale === opt.id
                ? 'font-bold bg-emerald-700 text-white dark:bg-emerald-600'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Toggle light or dark mode"
        title={activeDisplayTheme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        className="p-1.5 rounded-md border border-border-color bg-surface-100 dark:bg-surface-800 text-text-secondary hover:text-text-primary transition cursor-pointer"
      >
        {activeDisplayTheme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
      </button>
    </div>
  );
};
