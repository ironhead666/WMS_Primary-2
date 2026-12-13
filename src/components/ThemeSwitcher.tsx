import { Layers, Moon, Palette, Sun } from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { GuiTheme } from '../types/wms';

interface ThemeSwitcherProps {
  variant?: 'header' | 'light';
}

export function ThemeSwitcher({ variant = 'header' }: ThemeSwitcherProps) {
  const { theme, setTheme, t } = useWms();

  const family: 'horizon' | 'quartz' = theme.startsWith('quartz') ? 'quartz' : 'horizon';
  const isDark = theme.endsWith('-dark');

  const selectFamily = (nextFamily: 'horizon' | 'quartz') => {
    const nextTheme: GuiTheme = `${nextFamily}-${isDark ? 'dark' : 'light'}`;
    setTheme(nextTheme);
  };

  const toggleMode = () => {
    const nextTheme: GuiTheme = `${family}-${isDark ? 'light' : 'dark'}`;
    setTheme(nextTheme);
  };

  const activeThemeLabel =
    theme === 'horizon-light'
      ? t.common.themeHorizonLight
      : theme === 'horizon-dark'
      ? t.common.themeHorizonDark
      : theme === 'quartz-light'
      ? t.common.themeQuartzLight
      : t.common.themeQuartzDark;

  const families: {
    id: 'horizon' | 'quartz';
    label: string;
    version: string;
    title: string;
    icon: typeof Palette;
  }[] = [
    {
      id: 'horizon',
      label: t.common.themeHorizon,
      version: '8.10',
      title: isDark ? t.common.themeHorizonDark : t.common.themeHorizonLight,
      icon: Palette,
    },
    {
      id: 'quartz',
      label: t.common.themeQuartz,
      version: '8.00',
      title: isDark ? t.common.themeQuartzDark : t.common.themeQuartzLight,
      icon: Layers,
    },
  ];

  if (variant === 'light') {
    return (
      <div
        role="group"
        aria-label={t.common.themeLabel}
        className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant whitespace-nowrap shrink-0"
      >
        {families.map((fam) => {
          const Icon = fam.icon;
          const active = family === fam.id;
          return (
            <button
              key={fam.id}
              type="button"
              onClick={() => selectFamily(fam.id)}
              title={fam.title}
              aria-pressed={active}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{fam.label}</span>
              <span className="font-mono opacity-80">{fam.version}</span>
            </button>
          );
        })}
        <span className="h-4 w-px bg-light-outline-variant mx-0.5 shrink-0" aria-hidden="true" />
        <button
          type="button"
          onClick={toggleMode}
          title={activeThemeLabel}
          aria-pressed={isDark}
          aria-label={`${t.common.themeLabel}: ${activeThemeLabel}`}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-sm font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change whitespace-nowrap shrink-0"
        >
          {isDark ? (
            <Moon className="w-3.5 h-3.5 text-light-primary shrink-0" aria-hidden="true" />
          ) : (
            <Sun className="w-3.5 h-3.5 text-warning shrink-0" aria-hidden="true" />
          )}
          <span>{isDark ? t.common.themeModeDark : t.common.themeModeLight}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={t.common.themeLabel}
      className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-highest/10 border border-light-inverse-on-surface/20 whitespace-nowrap shrink-0"
    >
      {families.map((fam) => {
        const Icon = fam.icon;
        const active = family === fam.id;
        return (
          <button
            key={fam.id}
            type="button"
            onClick={() => selectFamily(fam.id)}
            title={fam.title}
            aria-pressed={active}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
              active
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-inverse-on-surface/80 hover:text-light-inverse-on-surface'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{fam.label}</span>
            <span className="hidden md:inline font-mono opacity-80">{fam.version}</span>
          </button>
        );
      })}
      <span
        className="h-4 w-px bg-light-inverse-on-surface/20 mx-0.5 shrink-0"
        aria-hidden="true"
      />
      <button
        type="button"
        onClick={toggleMode}
        title={activeThemeLabel}
        aria-pressed={isDark}
        aria-label={`${t.common.themeLabel}: ${activeThemeLabel}`}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm font-label text-label-sm text-light-inverse-on-surface/85 hover:text-light-inverse-on-surface transition-colors duration-state-change whitespace-nowrap shrink-0"
      >
        {isDark ? (
          <Moon className="w-3.5 h-3.5 text-light-inverse-primary shrink-0" aria-hidden="true" />
        ) : (
          <Sun className="w-3.5 h-3.5 text-light-inverse-primary shrink-0" aria-hidden="true" />
        )}
        <span className="hidden lg:inline">
          {isDark ? t.common.themeModeDark : t.common.themeModeLight}
        </span>
      </button>
    </div>
  );
}
