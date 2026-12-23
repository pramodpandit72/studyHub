import { useState, useEffect } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

const AUTH_SLIDES = [
  {
    src: '/login-1.jpg',
    alt: 'StudyHub live online classes and interactive video learning',
  },
  {
    src: '/login-2.webp',
    alt: 'StudyHub collaborative study sessions and virtual classrooms',
  },
  {
    src: '/login-3.webp',
    alt: 'StudyHub online mock exams and automated attendance tracking',
  },
];

// Track ordered so incrementing slideIndex slides images right-to-left
// while playing login-1 -> login-2 -> login-3 -> login-1 seamlessly.
const SLIDE_TRACK = [...AUTH_SLIDES, AUTH_SLIDES[0]];

export const AuthSplitShell = ({ children, maxWidthClass = 'max-w-md' }) => {
  const { t } = useLanguage();
  const [slideIndex, setSlideIndex] = useState(0);
  const [isAnimating, setIsAnimating] = useState(true);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      setIsAnimating(true);
      setSlideIndex((prev) => (prev >= AUTH_SLIDES.length ? 1 : prev + 1));
    }, 6000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isAnimating) {
      let frame2;
      const frame1 = requestAnimationFrame(() => {
        frame2 = requestAnimationFrame(() => {
          setIsAnimating(true);
        });
      });
      return () => {
        cancelAnimationFrame(frame1);
        if (frame2) cancelAnimationFrame(frame2);
      };
    }
  }, [isAnimating]);

  const handleTransitionEnd = () => {
    if (slideIndex >= AUTH_SLIDES.length) {
      setIsAnimating(false);
      setSlideIndex(0);
    }
  };

  const activeDot = slideIndex % AUTH_SLIDES.length;

  return (
    <div className="w-full flex-1 grid grid-cols-1 lg:grid-cols-[3fr_2fr] min-h-[calc(100vh-4rem)]">
      {/* Left 60%: Full-bleed Image Slideshow (right-to-left every 6s) */}
      <div className="relative order-2 lg:order-1 min-h-[260px] sm:min-h-[340px] lg:min-h-full w-full overflow-hidden bg-emerald-950">
        <div
          onTransitionEnd={handleTransitionEnd}
          style={{ transform: `translateX(-${slideIndex * 100}%)` }}
          className={`absolute inset-0 flex h-full w-full ${
            isAnimating ? 'transition-transform duration-700 ease-in-out' : ''
          }`}
        >
          {SLIDE_TRACK.map((slide, idx) => (
            <div key={`${slide.src}-${idx}`} className="relative w-full h-full shrink-0">
              <img
                src={slide.src}
                alt={slide.alt}
                loading={idx === 0 ? 'eager' : 'lazy'}
                decoding="async"
                className="w-full h-full object-cover object-center"
              />
            </div>
          ))}
        </div>

        <div className="absolute inset-0 bg-gradient-to-t from-emerald-950/90 via-emerald-950/35 to-emerald-950/15 pointer-events-none" />
        <div className="relative z-10 h-full flex flex-col justify-end p-6 sm:p-8 lg:p-10 text-white pointer-events-none">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-800/85 border border-emerald-400/30 text-[11px] font-semibold mb-3 w-fit backdrop-blur-xs">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
            <span>{t('authShell.badge')}</span>
          </div>
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight leading-snug max-w-lg">
                {t('authShell.title')}{' '}
                <span className="block text-emerald-300 italic mt-0.5">
                  {t('authShell.highlight')}
                </span>
              </h2>
              <p className="text-xs sm:text-sm text-emerald-100/90 mt-2 max-w-md line-clamp-2">
                {t('authShell.subtitle')}
              </p>
            </div>

            <div className="flex items-center gap-1.5 pb-1 pointer-events-auto shrink-0">
              {AUTH_SLIDES.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => {
                    setIsAnimating(true);
                    setSlideIndex(idx);
                  }}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    activeDot === idx
                      ? 'w-6 bg-emerald-400'
                      : 'w-2 bg-white/50 hover:bg-white/80'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Right 40%: Centered Login / Register Card */}
      <div className="order-1 lg:order-2 w-full flex items-center justify-center px-4 sm:px-6 lg:px-8 py-8 bg-background">
        <div className={`w-full ${maxWidthClass}`}>
          {children}
        </div>
      </div>
    </div>
  );
};
