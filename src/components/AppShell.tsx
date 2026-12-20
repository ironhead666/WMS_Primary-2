import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  FlaskConical,
  GitBranch,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  QrCode,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  User as UserIcon,
  Warehouse,
  Workflow,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { canAccessMasterSetting, resolveUserWorkspaceScope } from '../data/initialData';
import { PageId } from '../types/wms';
import { isSafeAvatarDataUrl } from '../utils/crypto';
import { isSecondaryScopeRevision } from '../utils/fifoTraceability';
import { AiAssistantWidget } from './AiAssistantWidget';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';
import { UserProfileModal } from './UserProfileModal';

interface AppShellProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  children: React.ReactNode;
}

export function AppShell({ activePage, onNavigate, children }: AppShellProps) {
  const {
    currentUser,
    appMode,
    resetDemoData,
    activeWorkspace,
    setWorkspace,
    logout,
    t,
    canViewPage,
    revisionRequests,
    transactions,
    items,
    aiSupportReports,
  } = useWms();
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);

  const navSection: PageId =
    activePage === 'detail'
      ? 'saldo'
      : activePage === 'tambah-stok'
      ? 'transaksi'
      : activePage === 'peringatan'
      ? 'setting'
      : activePage;

  const scopedRevisions = useMemo(() => {
    if (activeWorkspace !== 'SECONDARY') return revisionRequests;
    const txMap = new Map(transactions.map((tx) => [tx.id, tx]));
    const itemCatMap = new Map(items.map((it) => [it.code, it.category]));
    return revisionRequests.filter((r) =>
      isSecondaryScopeRevision(r, txMap, itemCatMap)
    );
  }, [activeWorkspace, revisionRequests, transactions, items]);

  const pendingManagerCount = scopedRevisions.filter(
    (r) => r.status === 'PENDING_MANAGER'
  ).length;
  const approvedAdminCount = scopedRevisions.filter(
    (r) => r.status === 'APPROVED_FOR_ADMIN'
  ).length;

  const approvalBadgeCount =
    currentUser?.role === 'MANAGER'
      ? pendingManagerCount
      : currentUser?.role === 'ADMIN'
      ? approvedAdminCount
      : 0;

  const openAiReportCount = canAccessMasterSetting(currentUser)
    ? aiSupportReports.filter((r) => r.status === 'OPEN').length
    : 0;

  const allNavItems: { id: PageId; label: string; icon: React.ReactNode; badge?: number }[] = [
    {
      id: 'dashboard',
      label:
        activeWorkspace === 'SECONDARY'
          ? t.common.navDashboardSecondary
          : t.common.navDashboard,
      icon: <LayoutDashboard className="w-[18px] h-[18px]" aria-hidden="true" />,
    },
    {
      id: 'transaksi',
      label: t.common.navTransaksi,
      icon: <QrCode className="w-[18px] h-[18px]" aria-hidden="true" />,
    },
    {
      id: 'saldo',
      label: t.common.navSaldo,
      icon: <Warehouse className="w-[18px] h-[18px]" aria-hidden="true" />,
    },
    {
      id: 'laporan',
      label:
        activeWorkspace === 'SECONDARY'
          ? t.common.navLaporanSecondary
          : t.common.navLaporan,
      icon: <History className="w-[18px] h-[18px]" aria-hidden="true" />,
    },
    {
      id: 'pembatalan',
      label: t.common.navPembatalan,
      icon: <CheckSquare className="w-[18px] h-[18px]" aria-hidden="true" />,
      badge: approvalBadgeCount,
    },
    {
      id: 'setting',
      label: t.common.navSetting,
      icon: <SlidersHorizontal className="w-[18px] h-[18px]" aria-hidden="true" />,
      badge: openAiReportCount,
    },
    {
      id: 'traceability',
      label:
        activeWorkspace === 'SECONDARY'
          ? t.common.navTraceabilitySecondary
          : t.common.navTraceability,
      icon: <GitBranch className="w-[18px] h-[18px]" aria-hidden="true" />,
    },
    {
      id: 'manual',
      label: t.common.navManual,
      icon: <Workflow className="w-[18px] h-[18px]" aria-hidden="true" />,
    },
  ];

  const navItems = allNavItems.filter((item) => {
    if (item.id === 'setting' && !canAccessMasterSetting(currentUser)) {
      return false;
    }
    if (activeWorkspace === 'SECONDARY') {
      const allowedInSecondary =
        item.id === 'dashboard' ||
        item.id === 'traceability' ||
        item.id === 'laporan' ||
        item.id === 'pembatalan' ||
        item.id === 'manual' ||
        (canAccessMasterSetting(currentUser) && item.id === 'setting');
      return allowedInSecondary && canViewPage(item.id);
    }
    return canViewPage(item.id);
  });
  const homePage: PageId = navItems[0]?.id ?? 'dashboard';
  const userScope = resolveUserWorkspaceScope(currentUser);
  const canAccessPrimary = userScope === 'ALL' || userScope === 'PRIMARY';
  const canAccessSecondary = userScope === 'ALL' || userScope === 'SECONDARY';
  const userScopeShort =
    userScope === 'ALL'
      ? t.common.workspaceAllShort
      : userScope === 'SECONDARY'
      ? t.common.workspaceSecondaryShort
      : t.common.workspacePrimaryShort;

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      {/* App Header (Shared Shell) */}
      <header className="bg-light-inverse-surface text-light-inverse-on-surface border-b border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-page-margin py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
          <button
            type="button"
            onClick={() => onNavigate(homePage)}
            className="flex items-center gap-gutter-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-inverse-primary rounded-DEFAULT"
          >
            <div className="bg-white rounded-DEFAULT px-2.5 py-1.5 shrink-0 flex items-center justify-center shadow-sm">
              <img
                src="/assets/aistudio/Logo_ktng_TSPM_16badb63.png"
                alt="KT&G TSPM"
                className="h-6 sm:h-7 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="flex flex-col">
              <h1 className="font-headline text-title-md text-light-inverse-on-surface whitespace-nowrap">
                {activeWorkspace === 'SECONDARY'
                  ? t.common.brandTitleSecondary
                  : t.common.brandTitle}
              </h1>
              <p className="font-label text-label-sm text-light-inverse-on-surface/75 truncate max-w-xs sm:max-w-md">
                {activeWorkspace === 'SECONDARY'
                  ? t.common.brandSubtitleSecondary
                  : t.common.brandSubtitle}
              </p>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-DEFAULT font-mono text-label-sm font-semibold whitespace-nowrap shrink-0 border ${
                appMode === 'LIVE'
                  ? 'bg-success-container text-on-success-container border-success/40'
                  : 'bg-warning-container text-on-warning-container border-warning/40'
              }`}
            >
              {appMode === 'LIVE' ? (
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <FlaskConical className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{appMode === 'LIVE' ? t.common.modeLive : t.common.modeDemo}</span>
            </span>

            <div
              role="group"
              aria-label={t.login.workspaceLabel}
              className="inline-flex items-center rounded-DEFAULT bg-light-surface-container-highest/10 border border-light-inverse-on-surface/20 p-0.5 shrink-0"
            >
              <button
                type="button"
                disabled={!canAccessPrimary}
                onClick={() => setWorkspace('PRIMARY')}
                aria-pressed={activeWorkspace === 'PRIMARY'}
                title={
                  !canAccessPrimary
                    ? t.login.errWorkspaceDenied(
                        currentUser?.username ?? '',
                        userScopeShort,
                        t.common.workspacePrimaryShort
                      )
                    : undefined
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm font-mono text-label-sm whitespace-nowrap transition-colors duration-state-change disabled:opacity-40 disabled:cursor-not-allowed ${
                  activeWorkspace === 'PRIMARY'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-inverse-on-surface/75 hover:text-light-inverse-on-surface'
                }`}
              >
                {!canAccessPrimary && <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />}
                <span>{t.common.workspacePrimaryShort}</span>
              </button>
              <button
                type="button"
                disabled={!canAccessSecondary}
                onClick={() => setWorkspace('SECONDARY')}
                aria-pressed={activeWorkspace === 'SECONDARY'}
                title={
                  !canAccessSecondary
                    ? t.login.errWorkspaceDenied(
                        currentUser?.username ?? '',
                        userScopeShort,
                        t.common.workspaceSecondaryShort
                      )
                    : undefined
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm font-mono text-label-sm whitespace-nowrap transition-colors duration-state-change disabled:opacity-40 disabled:cursor-not-allowed ${
                  activeWorkspace === 'SECONDARY'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'text-light-inverse-on-surface/75 hover:text-light-inverse-on-surface'
                }`}
              >
                {!canAccessSecondary && <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />}
                <span>{t.common.workspaceSecondaryShort}</span>
              </button>
            </div>

            <ThemeSwitcher variant="header" />
            <LanguageSwitcher variant="header" />

            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              title={t.profile.openTooltip}
              aria-label={t.profile.openTooltip}
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-highest/10 border border-light-inverse-on-surface/20 hover:bg-light-surface-container-highest/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-inverse-primary whitespace-nowrap shrink-0 transition-colors duration-state-change"
            >
              {isSafeAvatarDataUrl(currentUser?.avatarDataUrl) ? (
                <img
                  src={currentUser.avatarDataUrl}
                  alt={currentUser.username}
                  className="w-6 h-6 rounded-full object-cover border border-light-inverse-on-surface/30 shrink-0"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-light-inverse-primary/20 text-light-inverse-primary inline-flex items-center justify-center shrink-0">
                  <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              )}
              <span className="font-label text-label-sm text-light-inverse-on-surface">
                {currentUser?.username ?? 'admin'}
              </span>
              <span className="text-light-inverse-on-surface/45" aria-hidden="true">
                ·
              </span>
              <span
                role="status"
                className="font-mono text-label-sm text-light-inverse-primary"
              >
                {currentUser?.role ?? 'ADMIN'}
              </span>
              <span className="text-light-inverse-on-surface/45" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-label-sm text-light-inverse-on-surface/75">
                {userScopeShort}
              </span>
            </button>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-error text-light-on-error font-label text-label-lg hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error transition-opacity duration-state-change ease-state-change whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>{t.common.logout}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Primary Navigation (Shared Shell) */}
      <nav
        aria-label="Menu utama"
        className="bg-light-surface-container-lowest border-b border-light-outline-variant"
      >
        <div className="max-w-7xl mx-auto px-page-margin flex items-center gap-gutter-xs overflow-x-auto">
          {navItems.map((item) => {
            const isActive = navSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
                className={`inline-flex items-center gap-gutter-xs px-4 py-3 border-b-2 font-label text-label-lg whitespace-nowrap shrink-0 transition-colors duration-state-change ${
                  isActive
                    ? 'border-light-primary text-light-primary'
                    : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-DEFAULT bg-warning-container text-on-warning-container font-mono text-label-sm tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* DEMO Mode Banner */}
      {appMode === 'DEMO' && (
        <div
          role="region"
          aria-label={t.common.modeDemo}
          className="bg-warning-container text-on-warning-container border-b border-warning/30"
        >
          <div className="max-w-7xl mx-auto px-page-margin py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-body text-label-sm">
              <FlaskConical className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{resetFeedback ? resetFeedback.text : t.common.demoBannerText}</span>
            </div>
            {canAccessMasterSetting(currentUser) && (
              <div className="flex items-center gap-2 shrink-0">
                {!confirmingReset ? (
                  <button
                    type="button"
                    onClick={() => {
                      setResetFeedback(null);
                      setConfirmingReset(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border border-on-warning-container/30 bg-light-surface-container-lowest/70 hover:bg-light-surface-container-lowest font-label text-label-sm text-on-warning-container transition-colors duration-state-change"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.common.resetDemoBtn}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="font-label text-label-sm">
                      {t.common.resetDemoConfirm}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const res = resetDemoData();
                        setConfirmingReset(false);
                        setResetFeedback({ ok: res.ok, text: res.message });
                      }}
                      className="px-2.5 py-1 rounded-sm bg-light-error text-light-on-error font-label text-label-sm hover:opacity-90"
                    >
                      {t.common.resetDemoConfirmYes}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingReset(false)}
                      className="px-2.5 py-1 rounded-sm border border-on-warning-container/30 bg-light-surface-container-lowest/70 font-label text-label-sm text-on-warning-container hover:bg-light-surface-container-lowest"
                    >
                      {t.common.resetDemoCancel}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-page-margin py-gutter-lg pb-24 flex flex-col gap-gutter-lg">
        {children}
      </main>

      {/* In-app AI Help Assistant */}
      <AiAssistantWidget activePage={activePage} />

      {/* User Profile Modal (Avatar & Self-Service Password Reset) */}
      {profileOpen && <UserProfileModal onClose={() => setProfileOpen(false)} />}
    </div>
  );
}
