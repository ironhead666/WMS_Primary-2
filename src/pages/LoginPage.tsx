import React, { useState } from 'react';
import { Eye, EyeOff, LogIn, Package } from 'lucide-react';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { useWms } from '../context/WmsContext';

export function LoginPage() {
  const { login, t } = useWms();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [showPass, setShowPass] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = login(username, password);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.message });
    } else {
      setFeedback({ ok: true, text: res.message });
    }
  };

  const fillDemo = (u: string, p: string) => {
    setUsername(u);
    setPassword(p);
    setFeedback(null);
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-page-margin bg-light-surface text-light-on-surface">
      <main className="w-full max-w-md flex flex-col gap-gutter-lg">
        <div className="flex flex-wrap items-center justify-end gap-gutter-xs">
          <ThemeSwitcher variant="light" />
          <LanguageSwitcher variant="light" />
        </div>

        <div className="flex flex-col items-center text-center gap-gutter-sm">
          <div className="w-12 h-12 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shadow-sm">
            <Package className="w-[26px] h-[26px]" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              {t.common.brandTitle}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.login.brandSubtitle}
            </p>
          </div>
        </div>

        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              {t.login.cardTitle}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.login.cardSubtitle}
            </p>
          </header>

          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-lg text-light-on-surface">
                {t.login.username}
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder={t.login.usernamePlaceholder}
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-lg text-light-on-surface">
                {t.login.password}
              </span>
              <div className="relative flex items-center">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder={t.login.passwordPlaceholder}
                  className="w-full pl-3 pr-10 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? t.login.hidePassword : t.login.showPassword}
                  className="absolute right-2 inline-flex items-center justify-center w-7 h-7 rounded-sm text-light-on-surface-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  {showPass ? (
                    <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
                  )}
                </button>
              </div>
            </label>

            {feedback && (
              <div
                role="alert"
                className={`rounded-DEFAULT px-3 py-2 font-body text-body-md ${
                  feedback.ok
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-error-container text-light-on-error-container'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-gutter-xs px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change"
            >
              <LogIn className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>{t.login.submit}</span>
            </button>
          </form>

          <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.login.demoHint}
            </span>
            <div className="grid grid-cols-2 gap-gutter-xs">
              <button
                type="button"
                onClick={() => fillDemo('admin', 'admin123')}
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-left hover:border-light-primary transition-colors duration-state-change"
              >
                <span className="block font-label text-label-sm text-light-primary">
                  {t.common.admin}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  admin / admin123
                </span>
              </button>
              <button
                type="button"
                onClick={() => fillDemo('manager1', 'mgr123')}
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-left hover:border-light-primary transition-colors duration-state-change"
              >
                <span className="block font-label text-label-sm text-warning">
                  {t.common.manager}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  manager1 / mgr123
                </span>
              </button>
              <button
                type="button"
                onClick={() => fillDemo('operator1', 'op123')}
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-left hover:border-light-primary transition-colors duration-state-change"
              >
                <span className="block font-label text-label-sm text-light-on-surface-variant">
                  {t.common.operator}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  operator1 / op123
                </span>
              </button>
              <button
                type="button"
                onClick={() => fillDemo('viewer1', 'view123')}
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-left hover:border-light-primary transition-colors duration-state-change"
              >
                <span className="block font-label text-label-sm text-light-on-surface-variant">
                  {t.common.viewer}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  viewer1 / view123
                </span>
              </button>
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}
