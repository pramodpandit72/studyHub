import { createContext, useContext, useState, useEffect, useCallback } from 'react';

const ThemeContext = createContext(null);
const THEME_KEY = 'studyhub_theme';
const FONT_SCALE_KEY = 'studyhub_font_scale';
const READING_MODE_KEY = 'studyhub_reading_mode';
const READING_THEME_KEY = 'studyhub_reading_theme';
const FONT_SCALE_PX = { sm: '14px', md: '', lg: '18px' };

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within ThemeProvider');
  return context;
};

export const ThemeProvider = ({ children }) => {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [readingMode, setReadingMode] = useState(() => {
    try {
      return localStorage.getItem(READING_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [readingTheme, setReadingThemeState] = useState(() => {
    try {
      return localStorage.getItem(READING_THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [fontScale, setFontScaleState] = useState(() => {
    try {
      const saved = localStorage.getItem(FONT_SCALE_KEY);
      if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
    } catch {
      // ignore storage errors
    }
    return 'md';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (readingMode) {
      root.classList.remove('dark');
      root.classList.add('reading');
      root.setAttribute('data-reading-mode', 'on');
      root.setAttribute('data-reading-theme', readingTheme);
    } else {
      root.classList.remove('reading');
      root.removeAttribute('data-reading-mode');
      root.removeAttribute('data-reading-theme');
      if (theme === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    }

    try {
      localStorage.setItem(THEME_KEY, theme);
      localStorage.setItem(READING_MODE_KEY, String(readingMode));
      localStorage.setItem(READING_THEME_KEY, readingTheme);
    } catch {
      // ignore storage errors
    }
  }, [theme, readingMode, readingTheme]);

  useEffect(() => {
    document.documentElement.style.fontSize = FONT_SCALE_PX[fontScale] || '';
    try {
      localStorage.setItem(FONT_SCALE_KEY, fontScale);
    } catch {
      // ignore storage errors
    }
  }, [fontScale]);

  const setFontScale = useCallback((scale) => {
    if (scale === 'sm' || scale === 'md' || scale === 'lg') {
      setFontScaleState(scale);
    }
  }, []);

  const setReadingTheme = useCallback((nextTheme) => {
    if (nextTheme === 'light' || nextTheme === 'dark') {
      setReadingThemeState(nextTheme);
    }
  }, []);

  const toggleReadingTheme = useCallback(() => {
    setReadingThemeState((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const toggleReadingMode = useCallback(() => {
    setReadingMode((prev) => !prev);
  }, []);

  // When Reading Mode is active, the existing theme toggle switches between
  // Light Reading Mode (Warm Ivory) and Dark Reading Mode (Soft Charcoal).
  const toggleTheme = useCallback(() => {
    if (readingMode) {
      setReadingThemeState((prev) => (prev === 'light' ? 'dark' : 'light'));
      return;
    }
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, [readingMode]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        readingMode,
        toggleReadingMode,
        readingTheme,
        setReadingTheme,
        toggleReadingTheme,
        fontScale,
        setFontScale,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};
