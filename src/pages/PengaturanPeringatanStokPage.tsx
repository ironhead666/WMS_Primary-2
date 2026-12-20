import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Save,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { StockStatusBadge } from '../components/StatusBadge';
import { useWms } from '../context/WmsContext';
import { canAccessMasterSetting } from '../data/initialData';
import { AlertSettings, PageId } from '../types/wms';
import { computeStockStatus } from '../utils/barcode';

interface PengaturanPeringatanStokPageProps {
  onNavigate: (page: PageId) => void;
}

export function PengaturanPeringatanStokPage({
  onNavigate,
}: PengaturanPeringatanStokPageProps) {
  const { currentUser, items, alertSettings, saveAlertSettings, t } = useWms();

  const [rules, setRules] = useState<AlertSettings>(alertSettings);
  const [thresholds, setThresholds] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const item of items) {
      map[item.code] = item.minThreshold;
    }
    return map;
  });
  const [savedMsg, setSavedMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'NEAR_LIMIT'>('ALL');

  const nearLimitCount = useMemo(() => {
    return items.filter((item) => {
      const th = thresholds[item.code] ?? item.minThreshold;
      return computeStockStatus(item.stock, th) !== 'Aman';
    }).length;
  }, [items, thresholds]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const th = thresholds[item.code] ?? item.minThreshold;
      const st = computeStockStatus(item.stock, th);
      if (statusFilter === 'NEAR_LIMIT' && st === 'Aman') return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [items, thresholds, searchQuery, statusFilter]);

  if (!canAccessMasterSetting(currentUser)) {
    return (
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
          {t.messages.settingAdminOnly}
        </p>
      </section>
    );
  }

  const handleSave = () => {
    const res = saveAlertSettings(rules, thresholds);
    setSavedMsg({ ok: res.ok, text: res.message });
  };

  return (
    <>
      {/* Contextual Back Link + Page Header */}
      <div className="flex flex-col gap-gutter-sm">
        <button
          type="button"
          onClick={() => onNavigate('setting')}
          className="inline-flex items-center gap-gutter-xs text-light-primary hover:underline font-label text-label-lg w-fit"
        >
          <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
          <span>{t.peringatan.backToSetting}</span>
        </button>

        <div className="flex flex-wrap items-end justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-lg text-light-on-surface">
              {t.peringatan.title}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.peringatan.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center justify-center gap-gutter-xs px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change"
          >
            <Save className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>{t.peringatan.saveBtn}</span>
          </button>
        </div>
      </div>

      {savedMsg && (
        <div
          role="status"
          className={`rounded-DEFAULT border px-3 py-2.5 font-body text-body-md flex items-center gap-gutter-xs ${
            savedMsg.ok
              ? 'bg-success-container text-on-success-container border-success/20'
              : 'bg-light-error-container text-light-on-error-container border-light-error/20'
          }`}
        >
          <CheckCircle2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          <span>{savedMsg.text}</span>
        </div>
      )}

      {/* Global Alert Rules + Threshold Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Left: Global Notification Rules (4 cols) */}
        <article className="lg:col-span-4 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-col gap-gutter-xs">
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.peringatan.rulesTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.peringatan.rulesSubtitle}
            </p>
          </header>

          <div className="flex flex-col gap-gutter-sm">
            <label className="flex items-start gap-gutter-sm p-gutter-sm rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant cursor-pointer">
              <input
                type="checkbox"
                checked={rules.bannerOnTransaction}
                onChange={(e) => {
                  setRules((r) => ({ ...r, bannerOnTransaction: e.target.checked }));
                  setSavedMsg(null);
                }}
                className="mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <div className="flex flex-col">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.peringatan.ruleBannerTitle}
                </span>
                <span className="font-body text-body-md text-light-on-surface-variant">
                  {t.peringatan.ruleBannerDesc}
                </span>
              </div>
            </label>

            <label className="flex items-start gap-gutter-sm p-gutter-sm rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant cursor-pointer">
              <input
                type="checkbox"
                checked={rules.warnDuplicateCarton}
                onChange={(e) => {
                  setRules((r) => ({ ...r, warnDuplicateCarton: e.target.checked }));
                  setSavedMsg(null);
                }}
                className="mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <div className="flex flex-col">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.peringatan.ruleDupTitle}
                </span>
                <span className="font-body text-body-md text-light-on-surface-variant">
                  {t.peringatan.ruleDupDesc}
                </span>
              </div>
            </label>

            <label className="flex items-start gap-gutter-sm p-gutter-sm rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant cursor-pointer">
              <input
                type="checkbox"
                checked={rules.blockCriticalStockOut}
                onChange={(e) => {
                  setRules((r) => ({
                    ...r,
                    blockCriticalStockOut: e.target.checked,
                  }));
                  setSavedMsg(null);
                }}
                className="mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <div className="flex flex-col">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.peringatan.ruleBlockTitle}
                </span>
                <span className="font-body text-body-md text-light-on-surface-variant">
                  {t.peringatan.ruleBlockDesc}
                </span>
              </div>
            </label>
          </div>
        </article>

        {/* Right: Per-Item Threshold Table (8 cols) */}
        <article className="lg:col-span-8 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.peringatan.thresholdTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.peringatan.thresholdSubtitle}
              </p>
            </div>
            <span
              role="status"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-DEFAULT bg-warning-container text-on-warning-container font-label text-label-sm"
            >
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.peringatan.nearLimitBadge(nearLimitCount)}</span>
            </span>
          </header>

          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="relative flex-1 min-w-[200px]">
              <Search
                className="w-4 h-4 text-light-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.peringatan.searchPlaceholder}
                className="w-full pl-8 pr-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
              />
            </div>
            <div className="inline-flex items-center rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className={`px-3 py-1 rounded-sm font-label text-label-sm whitespace-nowrap transition-colors duration-state-change ${
                  statusFilter === 'ALL'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.peringatan.filterAll} ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('NEAR_LIMIT')}
                className={`px-3 py-1 rounded-sm font-label text-label-sm whitespace-nowrap transition-colors duration-state-change ${
                  statusFilter === 'NEAR_LIMIT'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.peringatan.filterNearLimit} ({nearLimitCount})
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[540px] overflow-y-auto rounded-DEFAULT border border-light-outline-variant">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-light-surface-container-low">
                <tr className="border-b border-light-outline-variant">
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.peringatan.colCode}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.peringatan.colName}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.peringatan.colCurrentStock}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.peringatan.colMinThreshold}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.peringatan.colStatus}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-6 text-center text-light-on-surface-variant"
                    >
                      {t.peringatan.emptySearch}
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const thVal = thresholds[item.code] ?? item.minThreshold;
                    const status = computeStockStatus(item.stock, thVal);
                    return (
                      <tr key={item.code} className="hover:bg-light-surface-container-low/50">
                        <td className="px-3 py-2.5 font-mono text-mono-sm">
                          {item.code}
                        </td>
                        <td className="px-3 py-2.5">
                          {item.name} ({item.category})
                        </td>
                        <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right">
                          {item.stock.toLocaleString('id-ID')} kg
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <input
                            type="number"
                            min="0"
                            value={thVal}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value || 0));
                              setThresholds((prev) => ({
                                ...prev,
                                [item.code]: val,
                              }));
                              setSavedMsg(null);
                            }}
                            className="w-24 px-2 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm tabular-nums text-right focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <StockStatusBadge status={status} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </article>
      </div>
    </>
  );
}
