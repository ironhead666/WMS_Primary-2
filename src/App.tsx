import { useEffect, useMemo, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WmsProvider, useWms } from './context/WmsContext';
import { canAccessMasterSetting } from './data/initialData';
import { DetailStokBarangPage } from './pages/DetailStokBarangPage';
import { DashboardPage } from './pages/DashboardPage';
import { LaporanMutasiStokPage } from './pages/LaporanMutasiStokPage';
import { LoginPage } from './pages/LoginPage';
import { ManualFlowPage } from './pages/ManualFlowPage';
import { MasterSettingPage } from './pages/MasterSettingPage';
import { PembatalanTransaksiPage } from './pages/PembatalanTransaksiPage';
import { PengaturanPeringatanStokPage } from './pages/PengaturanPeringatanStokPage';
import { SaldoStokPage } from './pages/SaldoStokPage';
import { TambahStokBaruPage } from './pages/TambahStokBaruPage';
import { TraceabilityFifoPage } from './pages/TraceabilityFifoPage';
import { TransaksiStokPage } from './pages/TransaksiStokPage';
import { PageId, SaldoViewMode, SlocFilterKey } from './types/wms';

const FALLBACK_PAGE_ORDER: PageId[] = [
  'dashboard',
  'transaksi',
  'saldo',
  'laporan',
  'traceability',
  'manual',
  'tambah-stok',
  'pembatalan',
  'setting',
];

const SECONDARY_ALLOWED_PAGES: PageId[] = [
  'dashboard',
  'traceability',
  'laporan',
  'pembatalan',
  'manual',
];

export interface SlocNavigationPreset {
  sloc: SlocFilterKey;
  view: SaldoViewMode;
  nonce: number;
}

function WmsAppContent() {
  const { currentUser, activeWorkspace, items, canViewPage, rolePermissions, t } = useWms();
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const prevWorkspaceRef = useRef(activeWorkspace);
  const [selectedItemCode, setSelectedItemCode] = useState<string>(
    items[0]?.code ?? '1000026302'
  );
  const [slocPreset, setSlocPreset] = useState<SlocNavigationPreset | null>(null);
  const [revisionTxPreset, setRevisionTxPreset] = useState<{
    txId: number;
    nonce: number;
  } | null>(null);

  const isPageAllowedInWorkspace = (page: PageId) => {
    if (activeWorkspace !== 'SECONDARY') return true;
    if (canAccessMasterSetting(currentUser) && (page === 'setting' || page === 'peringatan')) {
      return true;
    }
    return SECONDARY_ALLOWED_PAGES.includes(page);
  };

  const firstAllowedPage = useMemo(() => {
    if (!currentUser) return 'dashboard';
    if (activeWorkspace === 'SECONDARY') {
      return (
        SECONDARY_ALLOWED_PAGES.find((p) => canViewPage(p, currentUser.role)) ??
        'traceability'
      );
    }
    return (
      FALLBACK_PAGE_ORDER.find((p) => canViewPage(p, currentUser.role)) ?? null
    );
  }, [currentUser, activeWorkspace, canViewPage, rolePermissions]);

  const currentAllowed = currentUser
    ? canViewPage(activePage, currentUser.role) && isPageAllowedInWorkspace(activePage)
    : false;

  useEffect(() => {
    const prevWs = prevWorkspaceRef.current;
    prevWorkspaceRef.current = activeWorkspace;
    if (currentUser && prevWs !== activeWorkspace) {
      if (activeWorkspace === 'SECONDARY') {
        const target = canViewPage('dashboard', currentUser.role)
          ? 'dashboard'
          : firstAllowedPage ?? 'laporan';
        setActivePage(target);
        return;
      }
      if (firstAllowedPage) {
        setActivePage(firstAllowedPage);
        return;
      }
    }
    if (currentUser && !currentAllowed && firstAllowedPage) {
      setActivePage(firstAllowedPage);
    }
  }, [currentUser, activeWorkspace, currentAllowed, firstAllowedPage]);

  if (!currentUser) {
    return <LoginPage />;
  }

  const handleNavigate = (page: PageId) => {
    if (!canViewPage(page, currentUser.role) || !isPageAllowedInWorkspace(page)) {
      return;
    }
    setActivePage(page);
  };

  const handleOpenDetail = (itemCode: string) => {
    if (!canViewPage('saldo', currentUser.role) || activeWorkspace === 'SECONDARY') {
      return;
    }
    setSelectedItemCode(itemCode);
    setActivePage('detail');
  };

  const handleOpenSloc = (sloc: SlocFilterKey, view: SaldoViewMode = 'matrix') => {
    if (!canViewPage('saldo', currentUser.role) || activeWorkspace === 'SECONDARY') {
      return;
    }
    setSlocPreset({ sloc, view, nonce: Date.now() });
    setActivePage('saldo');
  };

  const handleRequestRevision = (txId: number) => {
    if (!canViewPage('pembatalan', currentUser.role)) {
      return;
    }
    setRevisionTxPreset({ txId, nonce: Date.now() });
    setActivePage('pembatalan');
  };

  const isMasterSettingBlocked =
    (activePage === 'setting' || activePage === 'peringatan') &&
    !canAccessMasterSetting(currentUser);

  return (
    <AppShell activePage={activePage} onNavigate={handleNavigate}>
      {!currentAllowed || isMasterSettingBlocked ? (
        <section
          role="alert"
          className="rounded-md bg-light-surface-container-lowest border border-light-error/30 p-gutter-xl shadow-sm flex flex-col items-start gap-gutter-md max-w-2xl mx-auto my-gutter-lg"
        >
          <div className="flex items-center gap-gutter-sm text-light-error">
            <ShieldAlert className="w-6 h-6 shrink-0" aria-hidden="true" />
            <h2 className="font-headline text-headline-md text-light-on-surface">
              {t.common.accessDeniedTitle}
            </h2>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.common.accessDeniedDesc}
          </p>
          {firstAllowedPage && (
            <button
              type="button"
              onClick={() => setActivePage(firstAllowedPage)}
              className="inline-flex items-center justify-center px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change"
            >
              {t.common.backToAllowed}
            </button>
          )}
        </section>
      ) : (
        <>
          {activePage === 'dashboard' && (
            <DashboardPage
              onNavigate={handleNavigate}
              onOpenDetail={handleOpenDetail}
              onOpenSloc={handleOpenSloc}
            />
          )}
          {activePage === 'transaksi' && (
            <TransaksiStokPage onNavigate={handleNavigate} />
          )}
          {activePage === 'saldo' && (
            <SaldoStokPage
              onNavigate={handleNavigate}
              onOpenDetail={handleOpenDetail}
              slocPreset={slocPreset}
            />
          )}
          {activePage === 'detail' && (
            <DetailStokBarangPage
              selectedItemCode={selectedItemCode}
              onSelectItemCode={setSelectedItemCode}
              onNavigate={handleNavigate}
            />
          )}
          {activePage === 'tambah-stok' && (
            <TambahStokBaruPage onNavigate={handleNavigate} />
          )}
          {activePage === 'laporan' && (
            <LaporanMutasiStokPage
              onNavigate={handleNavigate}
              onRequestRevision={handleRequestRevision}
            />
          )}
          {activePage === 'pembatalan' && (
            <PembatalanTransaksiPage
              key={revisionTxPreset?.nonce ?? 0}
              onNavigate={handleNavigate}
              initialTxId={revisionTxPreset?.txId ?? null}
            />
          )}
          {activePage === 'setting' && canAccessMasterSetting(currentUser) && (
            <MasterSettingPage onNavigate={handleNavigate} />
          )}
          {activePage === 'peringatan' && canAccessMasterSetting(currentUser) && (
            <PengaturanPeringatanStokPage onNavigate={handleNavigate} />
          )}
          {activePage === 'traceability' && <TraceabilityFifoPage />}
          {activePage === 'manual' && <ManualFlowPage onNavigate={handleNavigate} />}
        </>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WmsProvider>
        <WmsAppContent />
      </WmsProvider>
    </ErrorBoundary>
  );
}
