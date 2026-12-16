import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  CheckCircle2,
  Factory,
  Package,
  Plus,
} from 'lucide-react';
import { TransactionTypeBadge } from '../components/StatusBadge';
import { useWms } from '../context/WmsContext';
import { PageId } from '../types/wms';
import {
  CHAMBER_CAPACITIES,
  CHAMBER_CODES,
  computeCropYearBalances,
  computeSlocBalances,
  computeStockStatus,
  formatSlocLabel,
  isDustCategoryItem,
  resolveTxCropYear,
} from '../utils/barcode';

interface DetailStokBarangPageProps {
  selectedItemCode: string;
  onSelectItemCode: (code: string) => void;
  onNavigate: (page: PageId) => void;
}

export function DetailStokBarangPage({
  selectedItemCode,
  onSelectItemCode,
  onNavigate,
}: DetailStokBarangPageProps) {
  const { items, references, transactions, t, canViewPage } = useWms();
  const [txFilter, setTxFilter] = useState('ALL');
  const [cropYearFilter, setCropYearFilter] = useState('ALL');

  const item =
    items.find((i) => i.code === selectedItemCode) ?? items[0];

  const itemTxs = useMemo(
    () => transactions.filter((tx) => tx.itemCode === item?.code),
    [transactions, item?.code]
  );

  const cropYearBalances = useMemo(
    () =>
      item
        ? computeCropYearBalances(transactions, item.code, references)
        : [],
    [transactions, item, references]
  );

  const slocSummary = useMemo(
    () =>
      item
        ? computeSlocBalances(
            transactions,
            item.code,
            item.stock,
            isDustCategoryItem(item) ? '8100' : '8000'
          )
        : null,
    [transactions, item]
  );

  const availableCropYears = useMemo(() => {
    const set = new Set<string>();
    cropYearBalances.forEach((b) => set.add(b.cropYear));
    itemTxs.forEach((tx) => {
      const cy = resolveTxCropYear(tx, references);
      if (cy) set.add(cy);
    });
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [cropYearBalances, itemTxs, references]);

  const [itemSwitchQuery, setItemSwitchQuery] = useState('');

  const filteredSwitchItems = useMemo(() => {
    const q = itemSwitchQuery.trim().toLowerCase();
    if (!q) return items;
    const list = items.filter(
      (opt) =>
        opt.code.toLowerCase().includes(q) ||
        opt.name.toLowerCase().includes(q) ||
        opt.category.toLowerCase().includes(q)
    );
    if (item && !list.some((opt) => opt.code === item.code)) {
      return [item, ...list];
    }
    return list;
  }, [items, itemSwitchQuery, item]);

  const metrics = useMemo(() => {
    let totalIn = 0;
    let totalProd = 0;
    for (const tx of itemTxs) {
      if (tx.reversed) continue;
      if (tx.type === 'STOCK_IN' || tx.type === 'ADJUST_ADD') {
        totalIn += Math.abs(tx.qtyDelta);
      } else if (tx.type === 'MOVE_TO_PRODUCTION') {
        totalProd += Math.abs(tx.qtyDelta);
      }
    }
    return { totalIn, totalProd };
  }, [itemTxs]);

  const filteredTxs = useMemo(
    () =>
      itemTxs.filter((tx) => {
        const matchType = txFilter === 'ALL' || tx.type === txFilter;
        const matchCy =
          cropYearFilter === 'ALL' ||
          resolveTxCropYear(tx, references) === cropYearFilter;
        return matchType && matchCy;
      }),
    [itemTxs, txFilter, cropYearFilter, references]
  );

  if (!item) return null;

  const status = computeStockStatus(item.stock, item.minThreshold);
  const lastTxTime = itemTxs[0]?.time ?? '-';

  return (
    <>
      <div className="flex flex-col gap-gutter-sm">
        <button
          type="button"
          onClick={() => onNavigate('saldo')}
          className="inline-flex items-center gap-gutter-xs text-light-primary hover:underline font-label text-label-lg w-fit"
        >
          <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
          <span>{t.detail.backToBalance}</span>
        </button>

        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2 className="font-headline text-headline-lg text-light-on-surface">
              {item.name}
            </h2>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              {item.code}
            </span>
            <span aria-hidden="true" className="text-light-outline-variant">
              ·
            </span>
            <span
              role="status"
              className={`inline-flex items-center gap-1 font-label text-label-sm whitespace-nowrap ${
                status === 'Aman'
                  ? 'text-success'
                  : status === 'Menipis'
                  ? 'text-warning'
                  : 'text-light-error'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {status === 'Aman'
                  ? t.detail.statusActive
                  : status === 'Menipis'
                  ? t.detail.statusLow
                  : t.detail.statusCritical}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <input
              type="text"
              value={itemSwitchQuery}
              onChange={(e) => setItemSwitchQuery(e.target.value)}
              placeholder={t.common.quickSearchItemPlaceholder}
              aria-label={t.common.quickSearchItemPlaceholder}
              className="px-2.5 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:outline-none w-48"
            />
            <label className="flex items-center gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                {t.detail.switchItem}
              </span>
              <select
                value={item.code}
                onChange={(e) => {
                  setCropYearFilter('ALL');
                  onSelectItemCode(e.target.value);
                }}
                className="px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              >
                {filteredSwitchItems.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.name} ({opt.code})
                  </option>
                ))}
              </select>
            </label>
            {canViewPage('transaksi') && (
              <button
                type="button"
                onClick={() => onNavigate('transaksi')}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change"
              >
                <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
                <span>{t.detail.recordTx}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <section
        aria-label={t.detail.currentStock}
        className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch"
      >
        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              {t.detail.currentStock}
            </span>
            <Package className="w-5 h-5 text-light-primary" aria-hidden="true" />
          </div>
          <p className="font-display text-display-lg text-light-on-surface tabular-nums">
            {item.stock.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.detail.categoryGrade(item.category, item.grade)}
          </p>
        </article>

        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              {t.detail.totalIn30d}
            </span>
            <ArrowDownLeft className="w-5 h-5 text-success" aria-hidden="true" />
          </div>
          <p className="font-display text-display-lg text-success tabular-nums">
            +{metrics.totalIn.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.detail.totalInDesc}
          </p>
        </article>

        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              {t.detail.movedToProd30d}
            </span>
            <Factory className="w-5 h-5 text-light-secondary" aria-hidden="true" />
          </div>
          <p className="font-display text-display-lg text-light-secondary tabular-nums">
            -{metrics.totalProd.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.detail.movedToProdDesc}
          </p>
        </article>
      </section>

      <section
        aria-label={t.detail.connectedGrade}
        className="rounded-md bg-light-surface-container-low border border-light-outline-variant p-gutter-md grid grid-cols-2 sm:grid-cols-4 gap-gutter-md"
      >
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            {t.detail.connectedGrade}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface">
            {item.grade} ({item.category})
          </span>
        </div>
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            {t.detail.qtyRule}
          </span>
          <span className="font-body text-body-md text-light-on-surface">
            {item.qtyRule}
          </span>
        </div>
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            {t.detail.unitLabel}
          </span>
          <span className="font-body text-body-md text-light-on-surface">
            {t.detail.unitValue}
          </span>
        </div>
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            {t.detail.lastTx}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
            {lastTxTime}
          </span>
        </div>
      </section>

      {slocSummary && (
        <section
          aria-label={t.detail.slocSectionTitle}
          className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-sm overflow-hidden"
        >
          <div className="px-gutter-md py-3 bg-light-surface-container-low border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-xs">
            <h3 className="font-headline text-headline-sm text-light-on-surface">
              {t.detail.slocSectionTitle}
            </h3>
            <span className="font-mono text-mono-sm text-light-primary tabular-nums">
              {t.detail.slocChambersTotal}: {slocSummary.chambersTotal.toLocaleString('id-ID')} kg ·{' '}
              {t.detail.slocWarehouse8000}: {slocSummary.warehouse8000.toLocaleString('id-ID')} kg ·{' '}
              {t.detail.slocWarehouse8100}: {slocSummary.warehouse8100.toLocaleString('id-ID')} kg
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 divide-y sm:divide-y-0 sm:divide-x divide-light-outline-variant">
            {CHAMBER_CODES.map((c) => {
              const bal = slocSummary.chambers[c];
              const cap = CHAMBER_CAPACITIES[c];
              return (
                <div
                  key={c}
                  className={`p-gutter-sm flex flex-col gap-1 ${
                    bal > 0
                      ? 'bg-light-surface-container-lowest'
                      : 'bg-light-surface-container-lowest opacity-70'
                  }`}
                >
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {formatSlocLabel(c)}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface tabular-nums font-semibold">
                    {bal.toLocaleString('id-ID')} kg
                  </span>
                  <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                    {cap.maxBoxes.toLocaleString('id-ID')} box · {cap.maxKg.toLocaleString('id-ID')} kg
                  </span>
                </div>
              );
            })}
            <div className="bg-light-primary/5 p-gutter-sm flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-primary">
                {t.detail.slocWarehouse8000}
              </span>
              <span className="font-mono text-mono-sm text-light-primary tabular-nums font-semibold">
                {slocSummary.warehouse8000.toLocaleString('id-ID')} kg
              </span>
            </div>
            <div className="bg-warning-container/30 p-gutter-sm flex flex-col gap-1">
              <span className="font-label text-label-sm text-warning">
                {t.detail.slocWarehouse8100}
              </span>
              <span className="font-mono text-mono-sm text-warning tabular-nums font-semibold">
                {slocSummary.warehouse8100.toLocaleString('id-ID')} kg
              </span>
            </div>
            <div className="bg-light-surface-container-lowest p-gutter-sm flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.detail.slocShopFloor7100}
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                {slocSummary.shopFloor7100.toLocaleString('id-ID')} kg
              </span>
            </div>
          </div>
        </section>
      )}

      <section
        aria-label={t.detail.cropYearSectionTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-sm overflow-hidden"
      >
        <div className="px-gutter-md py-3 bg-light-surface-container-low border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-xs">
          <h3 className="font-headline text-headline-sm text-light-on-surface">
            {t.detail.cropYearSectionTitle}
          </h3>
          {cropYearBalances.length > 0 && (
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {cropYearBalances.length} Crop Year
            </span>
          )}
        </div>

        {cropYearBalances.length === 0 ? (
          <p className="p-gutter-md font-body text-body-md text-light-on-surface-variant">
            {t.detail.noCropYearData}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-light-outline-variant">
            {cropYearBalances.map((entry) => {
              const pct =
                item.stock > 0
                  ? Math.min(100, Math.round((entry.stock / item.stock) * 100))
                  : 0;
              const isSelected = cropYearFilter === entry.cropYear;
              return (
                <button
                  key={entry.cropYear}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() =>
                    setCropYearFilter((prev) =>
                      prev === entry.cropYear ? 'ALL' : entry.cropYear
                    )
                  }
                  className={`text-left p-gutter-md transition-colors duration-state-change flex flex-col gap-1 ${
                    isSelected
                      ? 'bg-light-primary/8'
                      : 'bg-light-surface-container-lowest hover:bg-light-surface-container-low'
                  }`}
                >
                  <div className="flex items-center justify-between gap-gutter-xs">
                    <span
                      className={`font-mono text-mono-sm ${
                        isSelected ? 'text-light-primary font-semibold' : 'text-light-primary'
                      }`}
                    >
                      CY {entry.cropYear}
                    </span>
                    <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                      {pct}%
                    </span>
                  </div>
                  <p className="font-headline text-headline-md text-light-on-surface tabular-nums">
                    {entry.stock.toLocaleString('id-ID')} kg
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section
        aria-label={t.detail.historyTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.detail.historyTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.detail.historySubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            {availableCropYears.length > 0 && (
              <label className="flex items-center gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  {t.detail.cropYearFilter}
                </span>
                <select
                  value={cropYearFilter}
                  onChange={(e) => setCropYearFilter(e.target.value)}
                  className="px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="ALL">{t.detail.allCropYears}</option>
                  {availableCropYears.map((cy) => (
                    <option key={cy} value={cy}>
                      CY {cy}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="flex items-center gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.detail.filterType}
              </span>
              <select
                value={txFilter}
                onChange={(e) => setTxFilter(e.target.value)}
                className="px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              >
                <option value="ALL">{t.common.allTypes}</option>
                <option value="MOVE_TO_PRODUCTION">MOVE_TO_PRODUCTION</option>
                <option value="GOODS_ISSUE_MES">GOODS_ISSUE_MES</option>
                <option value="TRANSFER_WAREHOUSE">TRANSFER_WAREHOUSE</option>
                <option value="STOCK_IN">STOCK_IN</option>
                <option value="STOCK_OUT">STOCK_OUT</option>
                <option value="ADJUST_ADD">ADJUST_ADD</option>
                <option value="ADJUST_SUB">ADJUST_SUB</option>
              </select>
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.detail.colTime}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.detail.colType}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.detail.colQty}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.detail.colBefore}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.detail.colAfter}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.detail.colBarcode}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.detail.colOperator}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.detail.colNote}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
              {filteredTxs.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-3 py-8 text-center text-light-on-surface-variant"
                  >
                    {t.detail.emptyHistory}
                  </td>
                </tr>
              ) : (
                filteredTxs.map((tx) => {
                  const txCy = resolveTxCropYear(tx, references);
                  return (
                    <tr
                      key={tx.id}
                      className={`hover:bg-light-surface-container-low transition-colors duration-state-change ${
                        tx.reversed ? 'opacity-60' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {tx.time}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <TransactionTypeBadge type={tx.type} />
                          {tx.reversed && (
                            <span className="font-label text-label-sm px-1.5 py-0.5 rounded-sm bg-light-error-container text-light-on-error-container">
                              [{t.laporan.reversedTag}]
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className={`px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right ${
                          tx.reversed ? 'line-through text-light-on-surface-variant' : ''
                        }`}
                      >
                        {(tx.type === 'TRANSFER_WAREHOUSE' || tx.type === 'GOODS_ISSUE_MES') &&
                        tx.transferQty
                          ? tx.type === 'GOODS_ISSUE_MES'
                            ? `-${tx.transferQty.toLocaleString('id-ID')}`
                            : `⇄ ${tx.transferQty.toLocaleString('id-ID')}`
                          : tx.qtyDelta > 0
                          ? `+${tx.qtyDelta.toLocaleString('id-ID')}`
                          : tx.qtyDelta.toLocaleString('id-ID')}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right text-light-on-surface-variant">
                        {tx.beforeStock.toLocaleString('id-ID')}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right">
                        {tx.afterStock.toLocaleString('id-ID')}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                        {[
                          tx.fromLocation || tx.toLocation
                            ? tx.fromLocation && tx.toLocation
                              ? `${formatSlocLabel(tx.fromLocation)} → ${formatSlocLabel(tx.toLocation)}`
                              : formatSlocLabel(tx.toLocation || tx.fromLocation)
                            : '',
                          tx.barcode !== '-' && tx.cartonNo
                            ? `${tx.barcode} (#${tx.cartonNo})`
                            : tx.barcode !== '-'
                            ? tx.barcode
                            : '',
                          tx.batchNo && tx.batchNo !== '-' ? `Batch ${tx.batchNo}` : '',
                          tx.lotId && tx.lotId !== '-' ? tx.lotId : '',
                          txCy ? `CY ${txCy}` : '',
                          tx.poNo ? `PO/BL ${tx.poNo}` : '',
                          tx.blNo ? `BL ${tx.blNo}` : '',
                          tx.ajuNo ? `AJU ${tx.ajuNo}` : '',
                          tx.blockStatus ? `[${tx.blockStatus}]` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || '-'}
                      </td>
                      <td className="px-3 py-2.5">{tx.operator}</td>
                      <td className="px-3 py-2.5 text-light-on-surface-variant">
                        <div className={tx.reversed ? 'line-through' : ''}>{tx.note}</div>
                        {(tx.chamberStartDate ||
                          tx.chamberEndDate ||
                          tx.fumigationStartDate ||
                          tx.fumigationEndDate ||
                          tx.stuffingDate ||
                          tx.actualPeriodStart) && (
                          <div className="font-mono text-label-sm text-light-primary mt-0.5 tabular-nums">
                            {tx.chamberStartDate || tx.chamberEndDate
                              ? `Chamber: ${tx.chamberStartDate || '-'} → ${tx.chamberEndDate || '-'}`
                              : ''}
                            {tx.fumigationStartDate || tx.fumigationEndDate
                              ? `Fumigasi: ${tx.fumigationStartDate || '-'} → ${tx.fumigationEndDate || '-'}`
                              : ''}
                            {tx.stuffingDate ? ` · Stuffing: ${tx.stuffingDate}` : ''}
                            {tx.actualPeriodStart
                              ? `Actual Dust: ${tx.actualPeriodStart} → ${tx.actualPeriodEnd || '-'}`
                              : ''}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
