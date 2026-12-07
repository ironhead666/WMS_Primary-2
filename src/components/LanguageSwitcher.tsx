import { Globe } from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { Language } from '../i18n/translations';

interface LanguageSwitcherProps {
  variant?: 'header' | 'light';
}

const LANGUAGES: { code: Language; label: string; name: string }[] = [
  { code: 'id', label: 'ID', name: 'Indonesia' },
  { code: 'en', label: 'EN', name: 'English' },
  { code: 'ko', label: 'KO', name: '한국어' },
];

export function LanguageSwitcher({ variant = 'header' }: LanguageSwitcherProps) {
  const { language, setLanguage, t } = useWms();

  if (variant === 'light') {
    return (
      <div
        role="group"
        aria-label={t.common.languageLabel}
        className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant"
      >
        <Globe className="w-3.5 h-3.5 text-light-on-surface-variant ml-1.5 mr-0.5" aria-hidden="true" />
        {LANGUAGES.map((lang) => {
          const active = language === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => setLanguage(lang.code)}
              title={lang.name}
              aria-pressed={active}
              className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {lang.label}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={t.common.languageLabel}
      className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-highest/15 border border-light-outline/30"
    >
      <Globe className="w-3.5 h-3.5 text-light-inverse-primary ml-1.5 mr-0.5" aria-hidden="true" />
      {LANGUAGES.map((lang) => {
        const active = language === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            onClick={() => setLanguage(lang.code)}
            title={lang.name}
            aria-pressed={active}
            className={`px-2 py-0.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
              active
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-inverse-on-surface/80 hover:text-light-inverse-on-surface'
            }`}
          >
            {lang.label}
          </button>
        );
      })}
    </div>
  );
}
