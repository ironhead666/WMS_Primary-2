import React, { useState } from 'react';
import { Eye, EyeOff, Factory, FlaskConical, Layers, LogIn, ShieldCheck } from 'lucide-react';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { useWms } from '../context/WmsContext';
import { AppMode, ProcessStage } from '../types/wms';

export function LoginPage() {
  const { login, appMode, setAppMode, t } = useWms();
  const [workspace, setWorkspace] = useState<ProcessStage>('PRIMARY');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSelectMode = (nextMode: AppMode) => {
    setAppMode(nextMode);
    setFeedback(null);
  };

  const handleSelectWorkspace = (nextWs: ProcessStage) => {
    setWorkspace(nextWs);
    setFeedback(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = login(username, password, workspace, appMode);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.message });
    } else {
      setFeedback({ ok: true, text: res.message });
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-page-margin bg-light-surface text-light-on-surface">
      <main className="w-full max-w-md flex flex-col gap-gutter-lg">
        <div className="flex flex-wrap items-center justify-end gap-gutter-xs">
          <ThemeSwitcher variant="light" />
          <LanguageSwitcher variant="light" />
        </div>

        <div className="flex flex-col items-center text-center gap-gutter-sm">
          <div className="rounded-md bg-white border border-light-outline-variant/60 px-4 py-2.5 shadow-sm flex items-center justify-center">
            <img
              src="/assets/aistudio/Logo_ktng_TSPM_16badb63.png"
              alt="KT&G TSPM"
              className="h-9 sm:h-10 w-auto object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              {workspace === 'SECONDARY' ? t.common.brandTitleSecondary : t.common.brandTitle}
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
            <fieldset className="flex flex-col gap-gutter-xs">
              <legend className="font-label text-label-lg text-light-on-surface mb-1">
                {t.login.appModeLabel}
              </legend>
              <div className="grid grid-cols-2 gap-gutter-xs">
                <button
                  type="button"
                  onClick={() => handleSelectMode('DEMO')}
                  aria-pressed={appMode === 'DEMO'}
                  className={`p-3 rounded-DEFAULT border text-left flex flex-col gap-1 transition-colors duration-state-change ${
                    appMode === 'DEMO'
                      ? 'border-warning bg-warning-container text-on-warning-container'
                      : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant hover:border-light-outline'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-label text-label-lg">
                    <FlaskConical className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t.login.modeDemoTitle}</span>
                  </div>
                  <span
                    className={`font-body text-label-sm leading-snug ${
                      appMode === 'DEMO'
                        ? 'text-on-warning-container/85'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {t.login.modeDemoDesc}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectMode('LIVE')}
                  aria-pressed={appMode === 'LIVE'}
                  className={`p-3 rounded-DEFAULT border text-left flex flex-col gap-1 transition-colors duration-state-change ${
                    appMode === 'LIVE'
                      ? 'border-success bg-success-container text-on-success-container'
                      : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant hover:border-light-outline'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-label text-label-lg">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t.login.modeLiveTitle}</span>
                  </div>
                  <span
                    className={`font-body text-label-sm leading-snug ${
                      appMode === 'LIVE'
                        ? 'text-on-success-container/85'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {t.login.modeLiveDesc}
                  </span>
                </button>
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-gutter-xs">
              <legend className="font-label text-label-lg text-light-on-surface mb-1">
                {t.login.workspaceLabel}
              </legend>
              <div className="grid grid-cols-2 gap-gutter-xs">
                <button
                  type="button"
                  onClick={() => handleSelectWorkspace('PRIMARY')}
                  aria-pressed={workspace === 'PRIMARY'}
                  className={`p-3 rounded-DEFAULT border text-left flex flex-col gap-1 transition-colors duration-state-change ${
                    workspace === 'PRIMARY'
                      ? 'border-light-primary bg-light-primary/10 text-light-on-surface'
                      : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant hover:border-light-primary/60'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-label text-label-lg text-light-primary">
                    <Factory className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t.login.workspacePrimaryTitle}</span>
                  </div>
                  <span className="font-body text-label-sm leading-snug text-light-on-surface-variant">
                    {t.login.workspacePrimaryDesc}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectWorkspace('SECONDARY')}
                  aria-pressed={workspace === 'SECONDARY'}
                  className={`p-3 rounded-DEFAULT border text-left flex flex-col gap-1 transition-colors duration-state-change ${
                    workspace === 'SECONDARY'
                      ? 'border-light-primary bg-light-primary/10 text-light-on-surface'
                      : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant hover:border-light-primary/60'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-label text-label-lg text-light-secondary">
                    <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t.login.workspaceSecondaryTitle}</span>
                  </div>
                  <span className="font-body text-label-sm leading-snug text-light-on-surface-variant">
                    {t.login.workspaceSecondaryDesc}
                  </span>
                </button>
              </div>
            </fieldset>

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
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowForgot((v) => !v)}
                  className="font-label text-label-sm text-light-primary hover:underline"
                >
                  {t.profile.forgotLink}
                </button>
              </div>
              {showForgot && (
                <p className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-3 py-2 font-body text-label-sm text-light-on-surface-variant">
                  {t.profile.forgotHint}
                </p>
              )}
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
              <span>
                {workspace === 'SECONDARY' ? t.login.submitSecondary : t.login.submitPrimary}{' '}
                {appMode === 'LIVE' ? t.login.submitLiveSuffix : t.login.submitDemoSuffix}
              </span>
            </button>
          </form>
        </article>
      </main>
    </div>
  );
}
