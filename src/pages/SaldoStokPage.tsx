import { useEffect, useMemo, useState } from 'react';
import { BellRing, Download, PlusSquare, RotateCcw } from 'lucide-react';
import { SlocNavigationPreset } from '../App';
import { StockStatusBadge } from '../components/StatusBadge';
import { useWms } from '../context/WmsContext';
import { ChamberCode, PageId, SaldoViewMode, SlocFilterKey } from '../types/wms';
import {
  C48_BOX_WEIGHT_KG,
  CHAMBER_CAPACITIES,
  CHAMBER_CODES,
  computeCropYearBalances,
  computeSlocBalances,
  computeStockStatus,
  exportToCsv,
  formatSlocLabel,
  isDustCategoryItem,
} from '../utils/barcode';

interface SaldoStokPageProps {
  onNavigate: (page: PageId) => void;
  onOpenDetail: (itemCode: string) => void;
  slocPreset?: SlocNavigationPreset | null;
}

export function SaldoStokPage({
  onNavigate,
  onOpenDetail,
  slocPreset,
}: SaldoStokPageProps) {
  const { items, transactions, references, t, canViewPage } = useWms();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [slocFilter, setSlocFilter] = useState<SlocFilterKey>(
    () => slocPreset?.sloc ?? 'ALL'
  );
  const [viewMode, setViewMode] = useState<SaldoViewMode>(
    () => slocPreset?.view ?? 'matrix'
  );

  useEffect(() => {
    if (!slocPreset) return;
    setSlocFilter(slocPreset.sloc);
    setViewMode(slocPreset.view);
  }, [slocPreset?.nonce]);

  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => i.category))),
    [items]
  );

  const flow7100ByCode = useMemo(() => {
    const map = new Map<string, { moved: number; giMes: number }>();
    for (const tx of transactions) {
      if (tx.reversed) continue;
      if (tx.type === 'MOVE_TO_PRODUCTION') {
        const entry = map.get(tx.itemCode) ?? { moved: 0, giMes: 0 };
        entry.moved = Number((entry.moved + Math.abs(tx.qtyDelta)).toFixed(2));
        map.set(tx.itemCode, entry);
      } else if (tx.type === 'GOODS_ISSUE_MES') {
        const entry = map.get(tx.itemCode) ?? { moved: 0, giMes: 0 };
        entry.giMes = Number((entry.giMes + Math.abs(tx.transferQty ?? tx.qtyDelta)).toFixed(2));
        map.set(tx.itemCode, entry);
      }
    }
    return map;
  }, [transactions]);

  const enrichedItems = useMemo(() => {
    return items.map((item) => {
      const status = computeStockStatus(item.stock, item.minThreshold);
      const sloc = computeSlocBalances(
        transactions,
        item.code,
        item.stock,
        isDustCategoryItem(item) ? '8100' : '8000'
      );
      const cySplits = computeCropYearBalances(transactions, item.code, references);
      const flow7100 = flow7100ByCode.get(item.code) ?? { moved: 0, giMes: 0 };
      return { item, status, sloc, cySplits, flow7100 };
    });
  }, [items, transactions, references, flow7100ByCode]);

  const summary = useMemo(() => {
    let totalStock = 0;
    let amanCount = 0;
    let menipisCount = 0;
    let kritisCount = 0;

    const byZone: Record<
      ChamberCode | '8000' | '8100' | '7100',
      { qty: number; skuCount: number }
    > = {
      CHAMBER_1: { qty: 0, skuCount: 0 },
      CHAMBER_2: { qty: 0, skuCount: 0 },
      CHAMBER_3: { qty: 0, skuCount: 0 },
      CHAMBER_4: { qty: 0, skuCount: 0 },
      CHAMBER_5: { qty: 0, skuCount: 0 },
      CHAMBER_6: { qty: 0, skuCount: 0 },
      '8000': { qty: 0, skuCount: 0 },
      '8100': { qty: 0, skuCount: 0 },
      '7100': { qty: 0, skuCount: 0 },
    };

    let chambersTotal = 0;
    let chambersSkuCount = 0;
    let shopFloor7100Total = 0;

    for (const row of enrichedItems) {
      totalStock += row.item.stock;
      if (row.status === 'Aman') amanCount += 1;
      else if (row.status === 'Menipis') menipisCount += 1;
      else kritisCount += 1;

      if (row.sloc.chambersTotal > 0) {
        chambersTotal += row.sloc.chambersTotal;
        chambersSkuCount += 1;
      }
      if (row.sloc.shopFloor7100 > 0) {
        shopFloor7100Total += row.sloc.shopFloor7100;
        byZone['7100'].qty = Number((byZone['7100'].qty + row.sloc.shopFloor7100).toFixed(2));
        byZone['7100'].skuCount += 1;
      }

      for (const ch of CHAMBER_CODES) {
        const q = row.sloc.chambers[ch];
        if (q > 0) {
          byZone[ch].qty = Number((byZone[ch].qty + q).toFixed(2));
          byZone[ch].skuCount += 1;
        }
      }
      if (row.sloc.warehouse8000 > 0) {
        byZone['8000'].qty = Number((byZone['8000'].qty + row.sloc.warehouse8000).toFixed(2));
        byZone['8000'].skuCount += 1;
      }
      if (row.sloc.warehouse8100 > 0) {
        byZone['8100'].qty = Number((byZone['8100'].qty + row.sloc.warehouse8100).toFixed(2));
        byZone['8100'].skuCount += 1;
      }
    }

    return {
      totalStock: Number(totalStock.toFixed(2)),
      amanCount,
      menipisCount,
      kritisCount,
      attentionCount: menipisCount + kritisCount,
      chambersTotal: Number(chambersTotal.toFixed(2)),
      chambersSkuCount,
      warehouse8000Total: byZone['8000'].qty,
      warehouse8100Total: byZone['8100'].qty,
      shopFloor7100Total: Number(shopFloor7100Total.toFixed(2)),
      byZone,
    };
  }, [enrichedItems]);

  const filteredRows = useMemo(() => {
    const q = search.toLowerCase().trim();
    const list = enrichedItems.filter(({ item, sloc }) => {
      const matchQ =
        !q ||
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q);
      const matchC = !categoryFilter || item.category === categoryFilter;
      if (!matchQ || !matchC) return false;

      if (slocFilter === 'ALL') return true;
      if (slocFilter === 'CHAMBERS_ALL') return sloc.chambersTotal > 0;
      if (slocFilter === '8000') return sloc.warehouse8000 > 0;
      if (slocFilter === '8100') return sloc.warehouse8100 > 0;
      if (slocFilter === '7100') return sloc.shopFloor7100 > 0;
      return sloc.chambers[slocFilter] > 0;
    });

    if (slocFilter === 'ALL') return list;

    return list.slice().sort((a, b) => {
      const getLocQty = (r: (typeof list)[number]) => {
        if (slocFilter === 'CHAMBERS_ALL') return r.sloc.chambersTotal;
        if (slocFilter === '8000') return r.sloc.warehouse8000;
        if (slocFilter === '8100') return r.sloc.warehouse8100;
        if (slocFilter === '7100') return r.sloc.shopFloor7100;
        return r.sloc.chambers[slocFilter];
      };
      return getLocQty(b) - getLocQty(a);
    });
  }, [enrichedItems, search, categoryFilter, slocFilter]);

  const filteredTotals = useMemo(() => {
    const chTotals: Record<ChamberCode, number> = {
      CHAMBER_1: 0,
      CHAMBER_2: 0,
      CHAMBER_3: 0,
      CHAMBER_4: 0,
      CHAMBER_5: 0,
      CHAMBER_6: 0,
    };
    let chambersSum = 0;
    let warehouse8000Sum = 0;
    let warehouse8100Sum = 0;
    let shopFloor7100Sum = 0;
    let totalStockSum = 0;

    for (const row of filteredRows) {
      for (const ch of CHAMBER_CODES) {
        chTotals[ch] = Number((chTotals[ch] + row.sloc.chambers[ch]).toFixed(2));
      }
      chambersSum = Number((chambersSum + row.sloc.chambersTotal).toFixed(2));
      warehouse8000Sum = Number((warehouse8000Sum + row.sloc.warehouse8000).toFixed(2));
      warehouse8100Sum = Number((warehouse8100Sum + row.sloc.warehouse8100).toFixed(2));
      shopFloor7100Sum = Number((shopFloor7100Sum + row.sloc.shopFloor7100).toFixed(2));
      totalStockSum = Number((totalStockSum + row.item.stock).toFixed(2));
    }

    return {
      chTotals,
      chambersSum,
      warehouse8000Sum,
      warehouse8100Sum,
      shopFloor7100Sum,
      totalStockSum,
    };
  }, [filteredRows]);

  const getSlocFilterLabel = (key: SlocFilterKey): string => {
    if (key === 'ALL') return t.saldo.slocAll;
    if (key === 'CHAMBERS_ALL') return t.saldo.slocChambersOnly;
    if (key === '8000') return t.saldo.slocWarehouse8000;
    if (key === '8100') return t.saldo.slocWarehouse8100;
    if (key === '7100') return t.saldo.slocShopFloor7100;
    return formatSlocLabel(key);
  };

  const activeFilterTotalKg = useMemo(() => {
    if (slocFilter === 'ALL') return filteredTotals.totalStockSum;
    if (slocFilter === 'CHAMBERS_ALL') return filteredTotals.chambersSum;
    if (slocFilter === '8000') return filteredTotals.warehouse8000Sum;
    if (slocFilter === '8100') return filteredTotals.warehouse8100Sum;
    if (slocFilter === '7100') return filteredTotals.shopFloor7100Sum;
    return filteredTotals.chTotals[slocFilter];
  }, [slocFilter, filteredTotals]);

  const zoneTiles: {
    key: SlocFilterKey;
    label: string;
    qty: number;
    skuCount: number;
    accentDot?: string;
  }[] = useMemo(() => {
    return [
      {
        key: 'ALL',
        label: t.saldo.slocAll,
        qty: summary.totalStock,
        skuCount: items.length,
      },
      {
        key: 'CHAMBERS_ALL',
        label: t.saldo.slocChambersOnly,
        qty: summary.chambersTotal,
        skuCount: summary.chambersSkuCount,
        accentDot: 'bg-light-primary',
      },
      {
        key: 'CHAMBER_1',
        label: 'Chamber 1',
        qty: summary.byZone.CHAMBER_1.qty,
        skuCount: summary.byZone.CHAMBER_1.skuCount,
        accentDot: 'bg-light-primary',
      },
      {
        key: 'CHAMBER_2',
        label: 'Chamber 2',
        qty: summary.byZone.CHAMBER_2.qty,
        skuCount: summary.byZone.CHAMBER_2.skuCount,
        accentDot: 'bg-light-primary/80',
      },
      {
        key: 'CHAMBER_3',
        label: 'Chamber 3',
        qty: summary.byZone.CHAMBER_3.qty,
        skuCount: summary.byZone.CHAMBER_3.skuCount,
        accentDot: 'bg-light-primary/65',
      },
      {
        key: 'CHAMBER_4',
        label: 'Chamber 4',
        qty: summary.byZone.CHAMBER_4.qty,
        skuCount: summary.byZone.CHAMBER_4.skuCount,
        accentDot: 'bg-light-primary/55',
      },
      {
        key: 'CHAMBER_5',
        label: 'Chamber 5',
        qty: summary.byZone.CHAMBER_5.qty,
        skuCount: summary.byZone.CHAMBER_5.skuCount,
        accentDot: 'bg-light-primary/40',
      },
      {
        key: 'CHAMBER_6',
        label: 'Chamber 6',
        qty: summary.byZone.CHAMBER_6.qty,
        skuCount: summary.byZone.CHAMBER_6.skuCount,
        accentDot: 'bg-light-primary/25',
      },
      {
        key: '8000',
        label: t.saldo.slocWarehouse8000,
        qty: summary.warehouse8000Total,
        skuCount: summary.byZone['8000'].skuCount,
        accentDot: 'bg-success',
      },
      {
        key: '8100',
        label: t.saldo.slocWarehouse8100,
        qty: summary.warehouse8100Total,
        skuCount: summary.byZone['8100'].skuCount,
        accentDot: 'bg-warning',
      },
      {
        key: '7100',
        label: t.saldo.slocShopFloor7100,
        qty: summary.shopFloor7100Total,
        skuCount: summary.byZone['7100'].skuCount,
        accentDot: 'bg-light-secondary',
      },
    ];
  }, [summary, items.length, t]);

  const wip7100Rows = useMemo(
    () =>
      enrichedItems
        .filter(
          (r) =>
            r.sloc.shopFloor7100 > 0 || r.flow7100.moved > 0 || r.flow7100.giMes > 0
        )
        .filter((r) => {
          const q = search.toLowerCase().trim();
          const matchQ =
            !q ||
            r.item.code.toLowerCase().includes(q) ||
            r.item.name.toLowerCase().includes(q);
          const matchC = !categoryFilter || r.item.category === categoryFilter;
          return matchQ && matchC;
        })
        .sort((a, b) => b.sloc.shopFloor7100 - a.sloc.shopFloor7100),
    [enrichedItems, search, categoryFilter]
  );

  const hasActiveFilter = Boolean(search.trim() || categoryFilter || slocFilter !== 'ALL');

  const handleResetFilters = () => {
    setSearch('');
    setCategoryFilter('');
    setSlocFilter('ALL');
  };

  const handleExportSlocCsv = () => {
    const headers = [
      'SAP_Code',
      'Material_Name',
      'Category',
      'Grade',
      'Chamber_1_kg',
      'Chamber_2_kg',
      'Chamber_3_kg',
      'Chamber_4_kg',
      'Chamber_5_kg',
      'Chamber_6_kg',
      'Total_Chambers_kg',
      'Gudang_Besar_8000_kg',
      'Gudang_Dust_8100_kg',
      'Total_Balance_kg',
      'Shop_Floor_7100_Active_kg',
      'Status',
    ];
    const rows = filteredRows.map(({ item, sloc, status }) => [
      item.code,
      item.name,
      item.category,
      item.grade,
      sloc.chambers.CHAMBER_1,
      sloc.chambers.CHAMBER_2,
      sloc.chambers.CHAMBER_3,
      sloc.chambers.CHAMBER_4,
      sloc.chambers.CHAMBER_5,
      sloc.chambers.CHAMBER_6,
      sloc.chambersTotal,
      sloc.warehouse8000,
      sloc.warehouse8100,
      item.stock,
      sloc.shopFloor7100,
      status,
    ]);
    const suffix = slocFilter === 'ALL' ? 'all' : slocFilter.toLowerCase();
    exportToCsv(`wms-stok-lokasi-${suffix}.csv`, headers, rows);
  };

  const handleExportWip7100Csv = () => {
    exportToCsv(
      'wms-warehouse-list-7100.csv',
      [
        'SAP_Code',
        'Material_Name',
        'Category',
        'Grade',
        'Masuk_7100_kg',
        'GI_MES_Consumed_kg',
        'Sisa_Qty_7100_kg',
      ],
      wip7100Rows.map(({ item, sloc, flow7100 }) => [
        item.code,
        item.name,
        item.category,
        item.grade,
        flow7100.moved,
        flow7100.giMes,
        sloc.shopFloor7100,
      ])
    );
  };

  const renderNumberCell = (val: number, highlight = false) => {
    if (val <= 0) {
      return (
        <span className="font-mono text-mono-sm text-light-outline tabular-nums">
          -
        </span>
      );
    }
    return (
      <span
        className={`font-mono text-mono-sm tabular-nums ${
          highlight ? 'font-semibold text-light-primary' : 'text-light-on-surface'
        }`}
      >
        {val.toLocaleString('id-ID')}
      </span>
    );
  };

  return (
    <>
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            {t.saldo.title}
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.saldo.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {canViewPage('peringatan') && (
            <button
              type="button"
              onClick={() => onNavigate('peringatan')}
              className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap shrink-0"
            >
              <BellRing className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>{t.saldo.manageAlerts}</span>
            </button>
          )}
          {canViewPage('tambah-stok') && (
            <button
              type="button"
              onClick={() => onNavigate('tambah-stok')}
              className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap shrink-0"
            >
              <PlusSquare className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>{t.saldo.addNewStock}</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Strip (3 Equal Cards) */}
      <section
        aria-label={t.saldo.title}
        className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch"
      >
        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.saldo.totalStockTitle}
          </span>
          <p className="font-display text-display-lg text-light-on-surface tabular-nums">
            {summary.totalStock.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.saldo.totalStockDesc(items.length)}
          </p>
        </article>

        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.saldo.safeStatusTitle}
          </span>
          <p className="font-display text-display-lg text-success tabular-nums">
            {summary.amanCount} Item
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.saldo.safeStatusDesc}
          </p>
        </article>

        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.saldo.attentionTitle}
          </span>
          <p className="font-display text-display-lg text-warning tabular-nums">
            {summary.attentionCount} Item
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.saldo.attentionDesc(summary.menipisCount, summary.kritisCount)}
          </p>
        </article>
      </section>

      {/* Interactive SLOC Zone Strip (Chamber 1-5 & Gudang Besar 8000) */}
      <section
        aria-label={t.detail.slocSectionTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-sm overflow-hidden"
      >
        <div className="px-gutter-lg py-2.5 bg-light-surface-container-low border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-lg text-light-on-surface">
            {t.detail.slocSectionTitle}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            {t.saldo.slocShopFloorOutflow(
              summary.shopFloor7100Total.toLocaleString('id-ID')
            )}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-11 divide-y sm:divide-y-0 sm:divide-x divide-light-outline-variant">
          {zoneTiles.map((tile) => {
            const isSelected = slocFilter === tile.key;
            const sharePct =
              summary.totalStock > 0
                ? ((tile.qty / summary.totalStock) * 100).toFixed(0)
                : '0';
            const chamberCap =
              tile.key !== 'ALL' &&
              tile.key !== 'CHAMBERS_ALL' &&
              tile.key !== '8000' &&
              tile.key !== '8100' &&
              tile.key !== '7100'
                ? CHAMBER_CAPACITIES[tile.key]
                : null;
            const boxesEq = chamberCap ? Math.round(tile.qty / C48_BOX_WEIGHT_KG) : null;

            return (
              <button
                key={tile.key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  if (tile.key === '7100') {
                    setViewMode('wip-7100');
                  }
                  setSlocFilter((prev) =>
                    prev === tile.key && tile.key !== 'ALL' ? 'ALL' : tile.key
                  );
                }}
                className={`px-3 py-3 flex flex-col justify-between gap-1 text-left transition-colors duration-state-change ${
                  isSelected
                    ? 'bg-light-primary/8'
                    : 'bg-light-surface-container-lowest hover:bg-light-surface-container-low'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`font-label text-label-sm truncate ${
                      isSelected
                        ? 'text-light-primary font-semibold'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {tile.label}
                  </span>
                  {tile.accentDot && (
                    <span
                      className={`w-2 h-2 rounded-sm shrink-0 ${tile.accentDot}`}
                      aria-hidden="true"
                    />
                  )}
                </div>

                <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                  {tile.qty.toLocaleString('id-ID')} kg
                </span>

                <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                  {chamberCap && boxesEq !== null
                    ? `${boxesEq.toLocaleString('id-ID')}/${chamberCap.maxBoxes.toLocaleString('id-ID')} C48`
                    : `${sharePct}% · ${tile.skuCount} SKU`}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Stock Table Card */}
      <section
        aria-label={t.saldo.title}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        {/* Toolbar: Filters + View Switcher + CSV */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <label className="flex items-center">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.saldo.searchPlaceholder}
                className="w-64 sm:w-72 px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <label className="flex items-center">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label={t.saldo.colCategory}
                className="px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              >
                <option value="">{t.saldo.allCategories}</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center">
              <select
                value={slocFilter}
                onChange={(e) => setSlocFilter(e.target.value as SlocFilterKey)}
                aria-label={t.saldo.colLocations}
                className="px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              >
                <option value="ALL">{t.saldo.slocAll}</option>
                <option value="CHAMBERS_ALL">{t.saldo.slocChambersOnly}</option>
                {CHAMBER_CODES.map((ch) => (
                  <option key={ch} value={ch}>
                    {formatSlocLabel(ch)}
                  </option>
                ))}
                <option value="8000">{t.saldo.slocWarehouse8000}</option>
                <option value="8100">{t.saldo.slocWarehouse8100}</option>
                <option value="7100">{t.saldo.slocShopFloor7100}</option>
              </select>
            </label>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-DEFAULT border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.saldo.resetLocationFilter}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <div
              role="group"
              aria-label={t.saldo.colLocations}
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant"
            >
              <button
                type="button"
                onClick={() => setViewMode('summary')}
                className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
                  viewMode === 'summary'
                    ? 'bg-light-surface-container-lowest text-light-on-surface shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.saldo.viewSummary}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('matrix')}
                className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
                  viewMode === 'matrix'
                    ? 'bg-light-surface-container-lowest text-light-on-surface shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.saldo.viewMatrix}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('wip-7100')}
                className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
                  viewMode === 'wip-7100'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.saldo.viewWip7100}
              </button>
            </div>

            <button
              type="button"
              onClick={viewMode === 'wip-7100' ? handleExportWip7100Csv : handleExportSlocCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>
                {viewMode === 'wip-7100'
                  ? t.saldo.wip7100ExportCsv
                  : t.saldo.exportLocationCsv}
              </span>
            </button>
          </div>
        </div>

        {/* Active Count / Location Meta Line */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm text-light-on-surface-variant font-mono text-label-sm tabular-nums">
          <span>
            {viewMode === 'wip-7100'
              ? t.saldo.wip7100Subtitle
              : slocFilter === 'ALL'
              ? t.saldo.showingCount(filteredRows.length)
              : t.saldo.activeLocationSummary(
                  getSlocFilterLabel(slocFilter),
                  filteredRows.length,
                  activeFilterTotalKg.toLocaleString('id-ID')
                )}
          </span>
          {viewMode === 'matrix' && (
            <span className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-sm bg-light-primary" aria-hidden="true" />
                <span>{t.saldo.slocChambersOnly}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-sm bg-success" aria-hidden="true" />
                <span>{t.saldo.slocWarehouse8000}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-sm bg-warning" aria-hidden="true" />
                <span>{t.saldo.slocWarehouse8100}</span>
              </span>
            </span>
          )}
        </div>

        {/* Table Area */}
        <div className="overflow-x-auto">
          {viewMode === 'matrix' ? (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                    {t.saldo.colCode}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant min-w-[180px]">
                    {t.saldo.colName}
                  </th>
                  {CHAMBER_CODES.map((ch, idx) => {
                    const labels = [
                      t.saldo.colCh1,
                      t.saldo.colCh2,
                      t.saldo.colCh3,
                      t.saldo.colCh4,
                      t.saldo.colCh5,
                      t.saldo.colCh6,
                    ];
                    const activeCol = slocFilter === ch;
                    return (
                      <th
                        key={ch}
                        className={`px-2.5 py-2.5 font-label text-label-sm text-right whitespace-nowrap ${
                          activeCol
                            ? 'text-light-primary bg-light-primary/8'
                            : 'text-light-on-surface-variant'
                        }`}
                      >
                        {labels[idx]}
                      </th>
                    );
                  })}
                  <th
                    className={`px-3 py-2.5 font-label text-label-sm text-right whitespace-nowrap ${
                      slocFilter === 'CHAMBERS_ALL'
                        ? 'text-light-primary bg-light-primary/8'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {t.saldo.colChTotal}
                  </th>
                  <th
                    className={`px-3 py-2.5 font-label text-label-sm text-right whitespace-nowrap ${
                      slocFilter === '8000'
                        ? 'text-light-primary bg-light-primary/8'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {t.saldo.colWarehouse8000}
                  </th>
                  <th
                    className={`px-3 py-2.5 font-label text-label-sm text-right whitespace-nowrap ${
                      slocFilter === '8100'
                        ? 'text-light-primary bg-light-primary/8'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {t.saldo.colWarehouse8100}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right whitespace-nowrap">
                    {t.saldo.colStock}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap min-w-[110px]">
                    {t.saldo.colMixBar}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right whitespace-nowrap">
                    {t.saldo.colAction}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="px-3 py-10 text-center">
                      <div className="flex flex-col items-center gap-gutter-sm">
                        <span className="text-light-on-surface-variant">
                          {t.saldo.emptyTable}
                        </span>
                        {hasActiveFilter && (
                          <button
                            type="button"
                            onClick={handleResetFilters}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT border border-light-outline-variant text-light-primary font-label text-label-sm hover:bg-light-surface-container-low"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.saldo.resetLocationFilter}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRows.map(({ item, sloc }) => {
                    const totalLoc =
                      sloc.chambersTotal + sloc.warehouse8000 + sloc.warehouse8100;
                    const chPct = totalLoc > 0 ? (sloc.chambersTotal / totalLoc) * 100 : 0;
                    const wh8000Pct =
                      totalLoc > 0 ? (sloc.warehouse8000 / totalLoc) * 100 : 0;
                    const wh8100Pct =
                      totalLoc > 0 ? (sloc.warehouse8100 / totalLoc) * 100 : 0;

                    return (
                      <tr
                        key={item.code}
                        className="hover:bg-light-surface-container-low/70 transition-colors duration-state-change"
                      >
                        <td className="px-3 py-2.5 font-mono text-mono-sm whitespace-nowrap">
                          {item.code}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-col">
                            <button
                              type="button"
                              onClick={() => onOpenDetail(item.code)}
                              className="font-label text-label-lg text-light-on-surface hover:text-light-primary hover:underline text-left"
                            >
                              {item.name}
                            </button>
                            <span className="font-body text-label-sm text-light-on-surface-variant">
                              {item.category} · {item.grade}
                            </span>
                          </div>
                        </td>
                        {CHAMBER_CODES.map((ch) => (
                          <td
                            key={ch}
                            className={`px-2.5 py-2.5 text-right whitespace-nowrap ${
                              slocFilter === ch ? 'bg-light-primary/5' : ''
                            }`}
                          >
                            {renderNumberCell(sloc.chambers[ch], slocFilter === ch)}
                          </td>
                        ))}
                        <td
                          className={`px-3 py-2.5 text-right whitespace-nowrap ${
                            slocFilter === 'CHAMBERS_ALL' ? 'bg-light-primary/5' : ''
                          }`}
                        >
                          {renderNumberCell(sloc.chambersTotal, slocFilter === 'CHAMBERS_ALL')}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right whitespace-nowrap ${
                            slocFilter === '8000' ? 'bg-light-primary/5' : ''
                          }`}
                        >
                          {renderNumberCell(sloc.warehouse8000, slocFilter === '8000')}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right whitespace-nowrap ${
                            slocFilter === '8100' ? 'bg-light-primary/5' : ''
                          }`}
                        >
                          {renderNumberCell(sloc.warehouse8100, slocFilter === '8100')}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-mono-sm font-semibold tabular-nums text-right whitespace-nowrap">
                          {item.stock.toLocaleString('id-ID')} kg
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <svg
                              viewBox="0 0 100 8"
                              preserveAspectRatio="none"
                              className="w-20 h-2 rounded-full bg-light-surface-container-high overflow-hidden shrink-0"
                              role="img"
                              aria-label={`${item.name}: Chamber ${sloc.chambersTotal} kg, 8000 ${sloc.warehouse8000} kg, 8100 ${sloc.warehouse8100} kg`}
                            >
                              <title>{`Chambers: ${sloc.chambersTotal.toLocaleString('id-ID')} kg · 8000: ${sloc.warehouse8000.toLocaleString('id-ID')} kg · 8100: ${sloc.warehouse8100.toLocaleString('id-ID')} kg`}</title>
                              {chPct > 0 && (
                                <rect
                                  x={0}
                                  y={0}
                                  width={chPct}
                                  height={8}
                                  className="fill-light-primary"
                                />
                              )}
                              {wh8000Pct > 0 && (
                                <rect
                                  x={chPct}
                                  y={0}
                                  width={wh8000Pct}
                                  height={8}
                                  className="fill-success"
                                />
                              )}
                              {wh8100Pct > 0 && (
                                <rect
                                  x={chPct + wh8000Pct}
                                  y={0}
                                  width={wh8100Pct}
                                  height={8}
                                  className="fill-warning"
                                />
                              )}
                            </svg>
                            <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                              {Math.round(chPct)}/{Math.round(wh8000Pct + wh8100Pct)}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenDetail(item.code)}
                            className="font-label text-label-lg text-light-primary hover:underline whitespace-nowrap"
                          >
                            {t.saldo.viewDetail}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {filteredRows.length > 0 && (
                <tfoot>
                  <tr className="bg-light-surface-container-low border-t-2 border-light-outline-variant font-mono text-mono-sm font-semibold text-light-on-surface tabular-nums">
                    <td colSpan={2} className="px-3 py-2.5 font-label text-label-lg">
                      {t.saldo.totalFooter(filteredRows.length)}
                    </td>
                    {CHAMBER_CODES.map((ch) => (
                      <td
                        key={ch}
                        className={`px-2.5 py-2.5 text-right whitespace-nowrap ${
                          slocFilter === ch ? 'text-light-primary bg-light-primary/8' : ''
                        }`}
                      >
                        {filteredTotals.chTotals[ch].toLocaleString('id-ID')}
                      </td>
                    ))}
                    <td
                      className={`px-3 py-2.5 text-right whitespace-nowrap ${
                        slocFilter === 'CHAMBERS_ALL'
                          ? 'text-light-primary bg-light-primary/8'
                          : ''
                      }`}
                    >
                      {filteredTotals.chambersSum.toLocaleString('id-ID')}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right whitespace-nowrap ${
                        slocFilter === '8000'
                          ? 'text-light-primary bg-light-primary/8'
                          : ''
                      }`}
                    >
                      {filteredTotals.warehouse8000Sum.toLocaleString('id-ID')}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right whitespace-nowrap ${
                        slocFilter === '8100'
                          ? 'text-light-primary bg-light-primary/8'
                          : ''
                      }`}
                    >
                      {filteredTotals.warehouse8100Sum.toLocaleString('id-ID')}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      {filteredTotals.totalStockSum.toLocaleString('id-ID')} kg
                    </td>
                    <td colSpan={2} className="px-3 py-2.5" />
                  </tr>
                </tfoot>
              )}
            </table>
          ) : viewMode === 'wip-7100' ? (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.saldo.colCode}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.saldo.colName}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.saldo.colCategory}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.saldo.colMoved7100}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.saldo.colGiMesConsumed}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.saldo.colRemaining7100}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.saldo.colAction}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {wip7100Rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-10 text-center text-light-on-surface-variant">
                      {t.saldo.emptyTable}
                    </td>
                  </tr>
                ) : (
                  wip7100Rows.map(({ item, sloc, flow7100 }) => (
                    <tr
                      key={item.code}
                      className="hover:bg-light-surface-container-low transition-colors duration-state-change"
                    >
                      <td className="px-3 py-2.5 font-mono text-mono-sm whitespace-nowrap">
                        {item.code}
                      </td>
                      <td className="px-3 py-2.5 font-medium">{item.name}</td>
                      <td className="px-3 py-2.5 text-light-on-surface-variant">
                        {item.category} · {item.grade}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm text-right tabular-nums whitespace-nowrap">
                        +{flow7100.moved.toLocaleString('id-ID')} kg
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm text-right tabular-nums whitespace-nowrap text-light-error">
                        -{flow7100.giMes.toLocaleString('id-ID')} kg
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm font-semibold text-right tabular-nums whitespace-nowrap text-light-primary">
                        {sloc.shopFloor7100.toLocaleString('id-ID')} kg
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenDetail(item.code)}
                          className="font-label text-label-lg text-light-primary hover:underline whitespace-nowrap"
                        >
                          {t.saldo.viewDetail}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {wip7100Rows.length > 0 && (
                <tfoot>
                  <tr className="bg-light-surface-container-low border-t-2 border-light-outline-variant font-mono text-mono-sm font-semibold text-light-on-surface tabular-nums">
                    <td colSpan={3} className="px-3 py-2.5 font-label text-label-lg">
                      {t.saldo.totalFooter(wip7100Rows.length)}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      +{wip7100Rows.reduce((s, r) => s + r.flow7100.moved, 0).toLocaleString('id-ID')} kg
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap text-light-error">
                      -{wip7100Rows.reduce((s, r) => s + r.flow7100.giMes, 0).toLocaleString('id-ID')} kg
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap text-light-primary">
                      {wip7100Rows.reduce((s, r) => s + r.sloc.shopFloor7100, 0).toLocaleString('id-ID')} kg
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.saldo.colCode}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.saldo.colName}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.saldo.colCategory}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.saldo.colGrade}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.saldo.colLocations}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.saldo.colCropYears}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.saldo.colStock}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.saldo.colStatus}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.saldo.colAction}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-3 py-10 text-center">
                      <div className="flex flex-col items-center gap-gutter-sm">
                        <span className="text-light-on-surface-variant">
                          {t.saldo.emptyTable}
                        </span>
                        {hasActiveFilter && (
                          <button
                            type="button"
                            onClick={handleResetFilters}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT border border-light-outline-variant text-light-primary font-label text-label-sm hover:bg-light-surface-container-low"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.saldo.resetLocationFilter}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRows.map(({ item, status, sloc, cySplits }) => {
                    const activeChambers = CHAMBER_CODES.filter(
                      (ch) => sloc.chambers[ch] > 0
                    ).map(
                      (ch) =>
                        `Ch${ch.replace('CHAMBER_', '')}: ${sloc.chambers[ch].toLocaleString('id-ID')}`
                    );
                    return (
                      <tr
                        key={item.code}
                        className="hover:bg-light-surface-container-low transition-colors duration-state-change"
                      >
                        <td className="px-3 py-2.5 font-mono text-mono-sm whitespace-nowrap">
                          {item.code}
                        </td>
                        <td className="px-3 py-2.5">{item.name}</td>
                        <td className="px-3 py-2.5 text-light-on-surface-variant">
                          {item.category}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-mono-sm">{item.grade}</td>
                        <td className="px-3 py-2.5 font-mono text-label-sm tabular-nums">
                          <div className="flex flex-col gap-0.5">
                            <span className="text-light-on-surface">
                              {activeChambers.length > 0
                                ? activeChambers.join(' · ')
                                : 'Ch: 0'}
                            </span>
                            <span className="text-success">
                              8000: {sloc.warehouse8000.toLocaleString('id-ID')} kg
                              {sloc.warehouse8100 > 0
                                ? ` · 8100: ${sloc.warehouse8100.toLocaleString('id-ID')} kg`
                                : ''}
                              {sloc.shopFloor7100 > 0
                                ? ` · 7100: ${sloc.shopFloor7100.toLocaleString('id-ID')} kg`
                                : ''}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                          {cySplits.length === 0
                            ? '-'
                            : cySplits
                                .map(
                                  (cy) =>
                                    `${cy.cropYear}: ${cy.stock.toLocaleString('id-ID')} kg`
                                )
                                .join(' · ')}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                          {item.stock.toLocaleString('id-ID')} kg
                        </td>
                        <td className="px-3 py-2.5">
                          <StockStatusBadge status={status} />
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenDetail(item.code)}
                            className="font-label text-label-lg text-light-primary hover:underline whitespace-nowrap"
                          >
                            {t.saldo.viewDetail}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </>
  );
}
