import { Contrast, Moon, Sun } from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { GuiTheme } from '../types/wms';

interface ThemeSwitcherProps {
  variant?: 'header' | 'light';
}

export function ThemeSwitcher({ variant = 'header' }: ThemeSwitcherProps) {
  const { theme, setTheme, t } = useWms();

  const options: { id: GuiTheme; label: string; icon: typeof Sun }[] = [
    { id: 'light', label: t.common.themeLight, icon: Sun },
    { id: 'dark', label: t.common.themeDark, icon: Moon },
    { id: 'industrial', label: t.common.themeIndustrial, icon: Contrast },
  ];

  if (variant === 'light') {
    return (
      <div
        role="group"
        aria-label={t.common.themeLabel}
        className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant"
      >
        {options.map((opt) => {
          const Icon = opt.icon;
          const active = theme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTheme(opt.id)}
              title={`${t.common.themeLabel}: ${opt.label}`}
              aria-pressed={active}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={t.common.themeLabel}
      className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-highest/15 border border-light-outline/30"
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setTheme(opt.id)}
            title={`${t.common.themeLabel}: ${opt.label}`}
            aria-pressed={active}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
              active
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-inverse-on-surface/80 hover:text-light-inverse-on-surface'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
