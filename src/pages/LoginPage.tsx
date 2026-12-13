import React, { useState } from 'react';
import { Cloud, Eye, EyeOff, Factory, Layers, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { useWms } from '../context/WmsContext';
import { ProcessStage } from '../types/wms';

const PRIMARY_TO_SECONDARY_DEMO: Record<string, { u: string; p: string }> = {
  pri_admin: { u: 'sec_admin', p: 'sec123' },
  manager1: { u: 'sec_manager', p: 'sec123' },
  operator1: { u: 'sec_operator', p: 'sec123' },
  viewer1: { u: 'sec_viewer', p: 'sec123' },
};

const SECONDARY_TO_PRIMARY_DEMO: Record<string, { u: string; p: string }> = {
  sec_admin: { u: 'pri_admin', p: 'pri123' },
  sec_manager: { u: 'manager1', p: 'mgr123' },
  sec_operator: { u: 'operator1', p: 'op123' },
  sec_viewer: { u: 'viewer1', p: 'view123' },
};

export function LoginPage() {
  const {
    login,
    t,
    authReady,
    cloudUser,
    cloudBusy,
    cloudError,
    connectGoogleCloud,
    connectMicrosoftCloud,
    disconnectGoogleCloud,
  } = useWms();
  const [workspace, setWorkspace] = useState<ProcessStage>('PRIMARY');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [showPass, setShowPass] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSelectWorkspace = (nextWs: ProcessStage) => {
    setWorkspace(nextWs);
    setFeedback(null);
    const trimmed = username.trim().toLowerCase();
    if (nextWs === 'SECONDARY' && PRIMARY_TO_SECONDARY_DEMO[trimmed]) {
      setUsername(PRIMARY_TO_SECONDARY_DEMO[trimmed].u);
      setPassword(PRIMARY_TO_SECONDARY_DEMO[trimmed].p);
    } else if (nextWs === 'PRIMARY' && SECONDARY_TO_PRIMARY_DEMO[trimmed]) {
      setUsername(SECONDARY_TO_PRIMARY_DEMO[trimmed].u);
      setPassword(SECONDARY_TO_PRIMARY_DEMO[trimmed].p);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = login(username, password, workspace);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.message });
    } else {
      setFeedback({ ok: true, text: res.message });
    }
  };

  const fillDemo = (u: string, p: string, targetWs?: ProcessStage) => {
    if (targetWs) {
      setWorkspace(targetWs);
    }
    setUsername(u);
    setPassword(p);
    setFeedback(null);
  };

  const scopedDemos =
    workspace === 'SECONDARY'
      ? [
          {
            roleLabel: `${t.common.admin} · ${t.common.workspaceSecondaryShort}`,
            roleClass: 'text-light-secondary',
            u: 'sec_admin',
            p: 'sec123',
          },
          {
            roleLabel: `${t.common.manager} · ${t.common.workspaceSecondaryShort}`,
            roleClass: 'text-warning',
            u: 'sec_manager',
            p: 'sec123',
          },
          {
            roleLabel: `${t.common.operator} · ${t.common.workspaceSecondaryShort}`,
            roleClass: 'text-light-on-surface-variant',
            u: 'sec_operator',
            p: 'sec123',
          },
          {
            roleLabel: `${t.common.viewer} · ${t.common.workspaceSecondaryShort}`,
            roleClass: 'text-light-on-surface-variant',
            u: 'sec_viewer',
            p: 'sec123',
          },
        ]
      : [
          {
            roleLabel: `${t.common.admin} · ${t.common.workspacePrimaryShort}`,
            roleClass: 'text-light-primary',
            u: 'pri_admin',
            p: 'pri123',
          },
          {
            roleLabel: `${t.common.manager} · ${t.common.workspacePrimaryShort}`,
            roleClass: 'text-warning',
            u: 'manager1',
            p: 'mgr123',
          },
          {
            roleLabel: `${t.common.operator} · ${t.common.workspacePrimaryShort}`,
            roleClass: 'text-light-on-surface-variant',
            u: 'operator1',
            p: 'op123',
          },
          {
            roleLabel: `${t.common.viewer} · ${t.common.workspacePrimaryShort}`,
            roleClass: 'text-light-on-surface-variant',
            u: 'viewer1',
            p: 'view123',
          },
        ];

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

          <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Cloud className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-label text-label-sm text-light-on-surface truncate">
                      {cloudUser
                        ? cloudUser.email || cloudUser.displayName
                        : t.login.cloudDbTitle}
                    </p>
                    {cloudUser?.email?.toLowerCase().endsWith('@ktng.co.id') && (
                      <span className="px-1.5 py-0.5 rounded-sm bg-light-primary/15 text-light-primary font-mono text-[11px] font-semibold">
                        {t.login.cloudCorpBadge}
                      </span>
                    )}
                  </div>
                  <p className="font-body text-label-sm text-light-on-surface-variant truncate">
                    {!authReady
                      ? t.login.cloudChecking
                      : cloudUser
                      ? t.login.cloudActive
                      : t.login.cloudHint}
                  </p>
                </div>
              </div>
              {cloudUser && (
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={() => void disconnectGoogleCloud()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant font-label text-label-sm hover:text-light-on-surface whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.login.cloudDisconnect}</span>
                </button>
              )}
            </div>

            {!cloudUser && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!authReady || cloudBusy}
                  onClick={async () => {
                    const res = await connectMicrosoftCloud();
                    setFeedback({ ok: res.ok, text: res.message });
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <svg
                    className="w-3.5 h-3.5 shrink-0"
                    viewBox="0 0 21 21"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                    <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                    <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                    <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
                  </svg>
                  <span>
                    {cloudBusy ? t.login.cloudMicrosoftConnecting : t.login.cloudMicrosoftBtn}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!authReady || cloudBusy}
                  onClick={async () => {
                    const res = await connectGoogleCloud();
                    if (!res.ok) {
                      setFeedback({ ok: false, text: res.message });
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-sm hover:border-light-primary transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Cloud className="w-3.5 h-3.5 text-light-primary shrink-0" aria-hidden="true" />
                  <span>{cloudBusy ? t.login.cloudGoogleConnecting : t.login.cloudGoogleBtn}</span>
                </button>
              </div>
            )}

            {!cloudUser && (
              <p className="font-body text-[11px] leading-snug text-light-on-surface-variant">
                {t.login.microsoftTeamsNote}
              </p>
            )}

            {cloudError && (
              <p className="font-body text-label-sm text-light-error break-words">
                {cloudError}
              </p>
            )}
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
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
                {workspace === 'SECONDARY' ? t.login.submitSecondary : t.login.submitPrimary}
              </span>
            </button>
          </form>

          <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.login.demoHint}
            </span>

            <button
              type="button"
              onClick={() => fillDemo('admin', 'admin123')}
              className="w-full px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-2 text-left hover:border-light-primary transition-colors duration-state-change"
            >
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-primary">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t.common.admin} ({t.common.workspaceAllShort})</span>
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                admin / admin123
              </span>
            </button>

            <div className="grid grid-cols-2 gap-gutter-xs">
              {scopedDemos.map((demo) => (
                <button
                  key={demo.u}
                  type="button"
                  onClick={() => fillDemo(demo.u, demo.p, workspace)}
                  className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-left hover:border-light-primary transition-colors duration-state-change"
                >
                  <span className={`block font-label text-label-sm ${demo.roleClass}`}>
                    {demo.roleLabel}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface">
                    {demo.u} / {demo.p}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}
