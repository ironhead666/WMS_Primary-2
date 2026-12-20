import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  GitBranch,
  PlusSquare,
  QrCode,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StockStatusBadge, TransactionTypeBadge } from '../components/StatusBadge';
import { useWms } from '../context/WmsContext';
import { canViewBom } from '../data/initialData';
import { ChamberCode, PageId, SaldoViewMode, SlocFilterKey } from '../types/wms';
import {
  C48_BOX_WEIGHT_KG,
  CHAMBER_CAPACITIES,
  CHAMBER_CODES,
  computeAllChamberOccupancy,
  computeCropYearBalances,
  computeSlocBalances,
  computeStockStatus,
  formatSlocLabel,
  isDustCategoryItem,
  resolveTxCropYear,
} from '../utils/barcode';
import {
  computeFifoTraceability,
  isSecondaryDustTransaction,
  isSecondaryScopeRevision,
} from '../utils/fifoTraceability';
import { computeNtmTraceability } from '../utils/ntmTraceability';
import {
  downloadChamberCapacityCsv,
  downloadChamberCapacityExcel,
} from '../utils/chamberReport';

interface DashboardPageProps {
  onNavigate: (page: PageId) => void;
  onOpenDetail: (itemCode: string) => void;
  onOpenSloc?: (sloc: SlocFilterKey, view?: SaldoViewMode) => void;
}

type TxQuickFilter = 'ALL' | 'IN' | 'PROD' | 'OTHER';

export function DashboardPage({
  onNavigate,
  onOpenDetail,
  onOpenSloc,
}: DashboardPageProps) {
  const {
    currentUser,
    activeWorkspace,
    items,
    grades,
    transactions,
    revisionRequests,
    references,
    wasteRecords,
    wasteBoms,
    bomHierarchy,
    secondaryBoms,
    secondaryGrRecords,
    ntmLotMappings,
    ntmConversionRules,
    ntmWasteRecords,
    ntmBomRatios,
    ntmProdGrRecords,
    ntmProdGiRecords,
    canViewPage,
    t,
  } = useWms();

  const isAdmin = currentUser?.role === 'ADMIN';
  const showBom = canViewBom(currentUser);
  const isViewer = currentUser?.role === 'VIEWER';

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      if (tx.reversed) continue;
      const m = tx.time.slice(0, 7);
      if (m) set.add(m);
    }
    for (const w of wasteRecords) {
      const m = w.wasteDate.slice(0, 7);
      if (m) set.add(m);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [transactions, wasteRecords]);

  const defaultWasteMonth = useMemo(() => {
    const wasteMonths = wasteRecords
      .map((w) => w.wasteDate.slice(0, 7))
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));
    return wasteMonths[0] ?? availableMonths[0] ?? '2026-12';
  }, [wasteRecords, availableMonths]);

  const [selectedPeriod, setSelectedPeriod] = useState<string>(() => defaultWasteMonth);
  const [txFilter, setTxFilter] = useState<TxQuickFilter>('ALL');
  const [chamberChartUnit, setChamberChartUnit] = useState<'kg' | 'boxes'>('kg');

  const activePeriod = useMemo(() => {
    if (selectedPeriod === 'ALL') return 'ALL';
    if (availableMonths.includes(selectedPeriod)) return selectedPeriod;
    return availableMonths[0] ?? 'ALL';
  }, [selectedPeriod, availableMonths]);

  const wasteTraceMonth = activePeriod === 'ALL' ? defaultWasteMonth : activePeriod;

  const canScan = canViewPage('transaksi');
  const canReport = canViewPage('laporan');
  const canBalance = canViewPage('saldo');
  const canAddStock = canViewPage('tambah-stok');
  const canTrace = canViewPage('traceability');
  const canApprovals = canViewPage('pembatalan');

  const stockSummary = useMemo(() => {
    let totalStock = 0;
    let amanCount = 0;
    let menipisCount = 0;
    let kritisCount = 0;
    const attentionList: {
      code: string;
      name: string;
      category: string;
      stock: number;
      minThreshold: number;
      status: 'Aman' | 'Menipis' | 'Kritis';
      ratio: number;
    }[] = [];

    for (const item of items) {
      totalStock += item.stock;
      const st = computeStockStatus(item.stock, item.minThreshold);
      if (st === 'Aman') {
        amanCount += 1;
      } else {
        if (st === 'Menipis') menipisCount += 1;
        else kritisCount += 1;
        attentionList.push({
          code: item.code,
          name: item.name,
          category: item.category,
          stock: item.stock,
          minThreshold: item.minThreshold,
          status: st,
          ratio: item.minThreshold > 0 ? item.stock / item.minThreshold : 1,
        });
      }
    }

    attentionList.sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'Kritis' ? -1 : 1;
      }
      return a.ratio - b.ratio;
    });

    return {
      totalStock,
      amanCount,
      menipisCount,
      kritisCount,
      attentionCount: menipisCount + kritisCount,
      attentionList,
    };
  }, [items]);

  const slocOverview = useMemo(() => {
    const zoneAcc: Record<
      ChamberCode | '8000' | '8100',
      {
        key: ChamberCode | '8000' | '8100';
        label: string;
        qty: number;
        skuCount: number;
        topItemName: string;
        topItemQty: number;
      }
    > = {
      CHAMBER_1: { key: 'CHAMBER_1', label: 'Chamber 1', qty: 0, skuCount: 0, topItemName: '', topItemQty: 0 },
      CHAMBER_2: { key: 'CHAMBER_2', label: 'Chamber 2', qty: 0, skuCount: 0, topItemName: '', topItemQty: 0 },
      CHAMBER_3: { key: 'CHAMBER_3', label: 'Chamber 3', qty: 0, skuCount: 0, topItemName: '', topItemQty: 0 },
      CHAMBER_4: { key: 'CHAMBER_4', label: 'Chamber 4', qty: 0, skuCount: 0, topItemName: '', topItemQty: 0 },
      CHAMBER_5: { key: 'CHAMBER_5', label: 'Chamber 5', qty: 0, skuCount: 0, topItemName: '', topItemQty: 0 },
      CHAMBER_6: { key: 'CHAMBER_6', label: 'Chamber 6', qty: 0, skuCount: 0, topItemName: '', topItemQty: 0 },
      '8000': { key: '8000', label: 'Gudang Besar (8000)', qty: 0, skuCount: 0, topItemName: '', topItemQty: 0 },
      '8100': { key: '8100', label: 'Gudang Dust/Scrap (8100)', qty: 0, skuCount: 0, topItemName: '', topItemQty: 0 },
    };

    let chambersTotal = 0;
    let warehouse8000Total = 0;
    let warehouse8100Total = 0;
    let shopFloor7100Total = 0;

    for (const item of items) {
      const sloc = computeSlocBalances(
        transactions,
        item.code,
        item.stock,
        isDustCategoryItem(item) ? '8100' : '8000'
      );
      chambersTotal += sloc.chambersTotal;
      warehouse8000Total += sloc.warehouse8000;
      warehouse8100Total += sloc.warehouse8100;
      shopFloor7100Total += sloc.shopFloor7100;

      for (const ch of CHAMBER_CODES) {
        const q = sloc.chambers[ch];
        if (q > 0) {
          zoneAcc[ch].qty = Number((zoneAcc[ch].qty + q).toFixed(2));
          zoneAcc[ch].skuCount += 1;
          if (q > zoneAcc[ch].topItemQty) {
            zoneAcc[ch].topItemQty = q;
            zoneAcc[ch].topItemName = item.name;
          }
        }
      }

      if (sloc.warehouse8000 > 0) {
        zoneAcc['8000'].qty = Number((zoneAcc['8000'].qty + sloc.warehouse8000).toFixed(2));
        zoneAcc['8000'].skuCount += 1;
        if (sloc.warehouse8000 > zoneAcc['8000'].topItemQty) {
          zoneAcc['8000'].topItemQty = sloc.warehouse8000;
          zoneAcc['8000'].topItemName = item.name;
        }
      }

      if (sloc.warehouse8100 > 0) {
        zoneAcc['8100'].qty = Number((zoneAcc['8100'].qty + sloc.warehouse8100).toFixed(2));
        zoneAcc['8100'].skuCount += 1;
        if (sloc.warehouse8100 > zoneAcc['8100'].topItemQty) {
          zoneAcc['8100'].topItemQty = sloc.warehouse8100;
          zoneAcc['8100'].topItemName = item.name;
        }
      }
    }

    const totalWarehouse = Number(
      (chambersTotal + warehouse8000Total + warehouse8100Total).toFixed(2)
    );
    const zones = [...CHAMBER_CODES, '8000' as const, '8100' as const].map((k) => {
      const z = zoneAcc[k];
      const sharePct =
        totalWarehouse > 0 ? ((z.qty / totalWarehouse) * 100).toFixed(1) : '0.0';
      return {
        ...z,
        sharePct,
      };
    });

    const chambersPct =
      totalWarehouse > 0 ? ((chambersTotal / totalWarehouse) * 100).toFixed(1) : '0.0';
    const warehouse8000Pct =
      totalWarehouse > 0 ? ((warehouse8000Total / totalWarehouse) * 100).toFixed(1) : '0.0';
    const warehouse8100Pct =
      totalWarehouse > 0 ? ((warehouse8100Total / totalWarehouse) * 100).toFixed(1) : '0.0';

    return {
      zones,
      chambersTotal: Number(chambersTotal.toFixed(2)),
      warehouse8000Total: Number(warehouse8000Total.toFixed(2)),
      warehouse8100Total: Number(warehouse8100Total.toFixed(2)),
      shopFloor7100Total: Number(shopFloor7100Total.toFixed(2)),
      totalWarehouse,
      chambersPct,
      warehouse8000Pct,
      warehouse8100Pct,
    };
  }, [items, transactions]);

  const chamberCapacityChart = useMemo(() => {
    const occMap = computeAllChamberOccupancy(items, transactions);
    let totalUsedKg = 0;
    let totalMaxKg = 0;
    let totalUsedBoxes = 0;
    let totalMaxBoxes = 0;

    const data = CHAMBER_CODES.map((ch) => {
      const occ = occMap[ch];
      const cap = CHAMBER_CAPACITIES[ch];
      const remainingBoxesEq = Number(
        Math.max(0, cap.maxBoxes - occ.usedBoxesEq).toFixed(1)
      );
      totalUsedKg += occ.usedKg;
      totalMaxKg += cap.maxKg;
      totalUsedBoxes += occ.usedBoxesEq;
      totalMaxBoxes += cap.maxBoxes;

      return {
        key: ch,
        name: cap.label,
        usedKg: occ.usedKg,
        remainingKg: occ.remainingKg,
        maxKg: cap.maxKg,
        usedBoxesEq: occ.usedBoxesEq,
        remainingBoxesEq,
        maxBoxes: cap.maxBoxes,
        occupancyPct: occ.occupancyPct,
        usedValue: chamberChartUnit === 'kg' ? occ.usedKg : occ.usedBoxesEq,
        remainingValue:
          chamberChartUnit === 'kg' ? occ.remainingKg : remainingBoxesEq,
      };
    });

    const totalPct =
      totalMaxKg > 0 ? ((totalUsedKg / totalMaxKg) * 100).toFixed(1) : '0.0';

    return {
      data,
      totalUsedKg: Number(totalUsedKg.toFixed(2)),
      totalMaxKg,
      totalUsedBoxes: Math.round(totalUsedBoxes * 10) / 10,
      totalMaxBoxes,
      totalPct,
    };
  }, [items, transactions, chamberChartUnit]);

  const movementSummary = useMemo(() => {
    let inboundKg = 0;
    let inboundDocs = 0;
    let prodKg = 0;
    let prodLots = 0;

    for (const tx of transactions) {
      if (tx.reversed) continue;
      if (activePeriod !== 'ALL' && !tx.time.startsWith(activePeriod)) continue;
      if (tx.type === 'STOCK_IN') {
        inboundKg += Math.abs(tx.qtyDelta);
        inboundDocs += 1;
      } else if (tx.type === 'MOVE_TO_PRODUCTION') {
        prodKg += Math.abs(tx.qtyDelta);
        prodLots += 1;
      }
    }

    return { inboundKg, inboundDocs, prodKg, prodLots };
  }, [transactions, activePeriod]);

  const monthlySeries = useMemo(() => {
    const map = new Map<
      string,
      { month: string; inbound: number; production: number; waste: number }
    >();

    for (const tx of transactions) {
      if (tx.reversed) continue;
      const m = tx.time.slice(0, 7);
      if (!m) continue;
      if (!map.has(m)) {
        map.set(m, { month: m, inbound: 0, production: 0, waste: 0 });
      }
      const row = map.get(m)!;
      if (tx.type === 'STOCK_IN') row.inbound += Math.abs(tx.qtyDelta);
      else if (tx.type === 'MOVE_TO_PRODUCTION') row.production += Math.abs(tx.qtyDelta);
    }

    for (const w of wasteRecords) {
      const m = w.wasteDate.slice(0, 7);
      if (!m) continue;
      if (!map.has(m)) {
        map.set(m, { month: m, inbound: 0, production: 0, waste: 0 });
      }
      map.get(m)!.waste += w.wasteQty;
    }

    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6);
  }, [transactions, wasteRecords]);

  const maxMonthlyFlow = useMemo(() => {
    let peak = 1;
    for (const m of monthlySeries) {
      peak = Math.max(peak, m.inbound, m.production, m.waste);
    }
    return peak;
  }, [monthlySeries]);

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, { category: string; stock: number; count: number }>();
    for (const item of items) {
      const curr = totals.get(item.category) ?? {
        category: item.category,
        stock: 0,
        count: 0,
      };
      curr.stock += item.stock;
      curr.count += 1;
      totals.set(item.category, curr);
    }
    return Array.from(totals.values())
      .sort((a, b) => b.stock - a.stock)
      .slice(0, 6);
  }, [items]);

  const cropYearSummary = useMemo(() => {
    const yearTotals = new Map<string, number>();
    const itemSplits: {
      code: string;
      name: string;
      totalCyStock: number;
      splits: { cropYear: string; stock: number }[];
    }[] = [];

    for (const item of items) {
      const splits = computeCropYearBalances(transactions, item.code, references);
      if (splits.length === 0) continue;
      let sum = 0;
      for (const s of splits) {
        sum += s.stock;
        yearTotals.set(s.cropYear, Number(((yearTotals.get(s.cropYear) ?? 0) + s.stock).toFixed(2)));
      }
      itemSplits.push({
        code: item.code,
        name: item.name,
        totalCyStock: sum,
        splits,
      });
    }

    itemSplits.sort((a, b) => b.totalCyStock - a.totalCyStock);

    const years = Array.from(yearTotals.entries())
      .map(([cropYear, stock]) => ({ cropYear, stock }))
      .sort((a, b) => a.cropYear.localeCompare(b.cropYear, undefined, { numeric: true }));

    return { years, itemSplits: itemSplits.slice(0, 5) };
  }, [items, transactions, references]);

  const wasteSnapshot = useMemo(() => {
    const result = computeFifoTraceability(
      transactions,
      wasteRecords,
      references,
      grades,
      items,
      wasteBoms,
      wasteTraceMonth,
      bomHierarchy,
      secondaryBoms,
      secondaryGrRecords
    );
    const pct =
      result.totalWaste > 0
        ? ((result.totalTraced / result.totalWaste) * 100).toFixed(1)
        : '0.0';
    return { ...result, pct };
  }, [
    transactions,
    wasteRecords,
    references,
    grades,
    items,
    wasteBoms,
    wasteTraceMonth,
    bomHierarchy,
    secondaryBoms,
    secondaryGrRecords,
  ]);

  const ntmSnapshot = useMemo(
    () =>
      computeNtmTraceability(
        ntmLotMappings,
        ntmConversionRules,
        ntmWasteRecords,
        ntmProdGrRecords,
        ntmProdGiRecords,
        ntmBomRatios,
        bomHierarchy
      ),
    [
      ntmLotMappings,
      ntmConversionRules,
      ntmWasteRecords,
      ntmProdGrRecords,
      ntmProdGiRecords,
      ntmBomRatios,
      bomHierarchy,
    ]
  );

  const primaryBlockedStockKg = useMemo(() => {
    let total = 0;
    for (const tx of transactions) {
      if (tx.reversed || tx.type !== 'STOCK_IN') continue;
      if (tx.blockStatus === 'BLOCKED' || (tx.isBlockStock && tx.blockStatus !== 'RELEASED')) {
        total += Math.abs(tx.qtyDelta);
      }
    }
    return Number(total.toFixed(2));
  }, [transactions]);

  const secondaryDustStats = useMemo(() => {
    const dustRows = wasteSnapshot.traceRows.filter(
      (r) => r.processStage === 'SECONDARY'
    );
    const totalKg = Number(
      dustRows.reduce((s, r) => s + r.waste.wasteQty, 0).toFixed(2)
    );
    const tracedKg = Number(
      dustRows.reduce((s, r) => s + r.tracedQty, 0).toFixed(2)
    );
    const untracedKg = Number(
      dustRows.reduce((s, r) => s + r.unallocatedQty, 0).toFixed(2)
    );
    const pct = totalKg > 0 ? ((tracedKg / totalKg) * 100).toFixed(1) : '0.0';

    const secDustTxs = transactions.filter(
      (tx) => !tx.reversed && isSecondaryDustTransaction(tx)
    );
    const syncKg = Number(
      secDustTxs
        .reduce(
          (s, tx) =>
            s +
            (tx.type === 'TRANSFER_WAREHOUSE'
              ? tx.transferQty ?? 0
              : Math.abs(tx.qtyDelta)),
          0
        )
        .toFixed(2)
    );

    const txMap = new Map(transactions.map((tx) => [tx.id, tx]));
    const itemCatMap = new Map(items.map((it) => [it.code, it.category]));
    const pendingRevisions = revisionRequests.filter(
      (r) =>
        (r.status === 'PENDING_MANAGER' || r.status === 'APPROVED_FOR_ADMIN') &&
        isSecondaryScopeRevision(r, txMap, itemCatMap)
    ).length;

    const totalAuditGapKg = Number(
      (untracedKg + ntmSnapshot.totalUntracedKg).toFixed(2)
    );
    const issueCount =
      pendingRevisions +
      ntmSnapshot.missingAjuCount +
      (totalAuditGapKg > 0.01 ? 1 : 0);

    const chartData = [
      {
        name: t.dashboard.secChartCatDustTrace,
        traced: tracedKg,
        untraced: untracedKg,
      },
      {
        name: t.dashboard.secChartCatDust8100,
        traced: syncKg,
        untraced: Number(Math.max(0, totalKg - syncKg).toFixed(2)),
      },
      {
        name: t.dashboard.secChartCatNtmWaste,
        traced: Number(
          ntmSnapshot.traceRows
            .filter((r) => r.status === 'TRACED')
            .reduce((s, r) => s + r.waste.wasteKg, 0)
            .toFixed(2)
        ),
        untraced: Number(
          ntmSnapshot.traceRows
            .filter((r) => r.status !== 'TRACED')
            .reduce((s, r) => s + r.waste.wasteKg, 0)
            .toFixed(2)
        ),
      },
      {
        name: t.dashboard.secChartCatNtmConv,
        traced: ntmSnapshot.totalTracedToAjuKg,
        untraced: ntmSnapshot.totalUntracedKg,
      },
      {
        name: t.dashboard.secChartCatNtmGi,
        traced: ntmSnapshot.totalGiTracedToAjuKg,
        untraced: ntmSnapshot.totalGiUntracedKg,
      },
    ];

    return {
      dustRows,
      totalKg,
      tracedKg,
      untracedKg,
      pct,
      secDustTxs,
      syncKg,
      pendingRevisions,
      totalAuditGapKg,
      issueCount,
      chartData,
    };
  }, [
    wasteSnapshot.traceRows,
    transactions,
    items,
    revisionRequests,
    ntmSnapshot,
    t.dashboard.secChartCatDustTrace,
    t.dashboard.secChartCatDust8100,
    t.dashboard.secChartCatNtmWaste,
    t.dashboard.secChartCatNtmConv,
    t.dashboard.secChartCatNtmGi,
  ]);

  const recentTransactions = useMemo(() => {
    return transactions
      .filter((tx) => {
        if (activePeriod !== 'ALL' && !tx.time.startsWith(activePeriod)) return false;
        if (txFilter === 'IN') return tx.type === 'STOCK_IN';
        if (txFilter === 'PROD') return tx.type === 'MOVE_TO_PRODUCTION';
        if (txFilter === 'OTHER') {
          return (
            tx.type === 'TRANSFER_WAREHOUSE' ||
            tx.type === 'GOODS_ISSUE_MES' ||
            tx.type === 'STOCK_OUT' ||
            tx.type === 'ADJUST_ADD' ||
            tx.type === 'ADJUST_SUB'
          );
        }
        return true;
      })
      .slice(0, 8);
  }, [transactions, activePeriod, txFilter]);

  if (activeWorkspace === 'SECONDARY') {
    return (
      <>
        {/* Secondary Workspace Header & Quick Actions */}
        <div className="flex flex-wrap items-end justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs max-w-3xl">
            <h2 className="font-headline text-headline-lg text-light-on-surface [text-wrap:balance]">
              {t.dashboard.secOnlyTitle}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.dashboard.secOnlySubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <label className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant">
              <Calendar className="w-4 h-4 text-light-on-surface-variant shrink-0" aria-hidden="true" />
              <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                {t.dashboard.periodLabel}:
              </span>
              <select
                value={activePeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                aria-label={t.dashboard.periodLabel}
                className="bg-transparent font-mono text-mono-sm text-light-on-surface focus:outline-none tabular-nums"
              >
                <option value="ALL">{t.dashboard.allPeriods}</option>
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>

            {canTrace && (
              <button
                type="button"
                onClick={() => onNavigate('traceability')}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-secondary text-light-on-primary font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap shrink-0"
              >
                <GitBranch className="w-4 h-4" aria-hidden="true" />
                <span>{t.dashboard.secCtaTrace}</span>
              </button>
            )}

            {canReport && (
              <button
                type="button"
                onClick={() => onNavigate('laporan')}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                <span>{t.dashboard.secCtaReports}</span>
              </button>
            )}

            {canApprovals && !isViewer && (
              <button
                type="button"
                onClick={() => onNavigate('pembatalan')}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>{t.dashboard.secCtaApprovals}</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Secondary KPI Cards */}
        <section
          aria-label={t.dashboard.secOnlyTitle}
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch"
        >
          <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-xs">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              {t.dashboard.secKpiDustTitle}
            </span>
            <p className="font-display text-display-lg text-light-primary tabular-nums">
              {secondaryDustStats.totalKg.toLocaleString('id-ID')} kg
            </p>
            <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
              {t.dashboard.secKpiDustDesc(
                secondaryDustStats.tracedKg.toLocaleString('id-ID'),
                secondaryDustStats.pct
              )}
            </p>
          </article>

          <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-xs">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              {t.dashboard.secKpi8100Title}
            </span>
            <p className="font-display text-display-lg text-warning tabular-nums">
              {secondaryDustStats.syncKg.toLocaleString('id-ID')} kg
            </p>
            <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
              {t.dashboard.secKpi8100Desc(
                slocOverview.warehouse8100Total.toLocaleString('id-ID'),
                secondaryDustStats.secDustTxs.length
              )}
            </p>
          </article>

          <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-xs">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              {t.dashboard.secKpiNtmTitle}
            </span>
            <p className="font-display text-display-lg text-light-secondary tabular-nums">
              {ntmSnapshot.totalWasteKg.toLocaleString('id-ID')} kg
            </p>
            <div className="flex flex-col gap-0.5 font-body text-body-md text-light-on-surface-variant tabular-nums">
              <span>
                {t.dashboard.secKpiNtmDesc(
                  ntmSnapshot.totalConvertedSourceKg.toLocaleString('id-ID'),
                  ntmSnapshot.totalMappedLots,
                  ntmLotMappings.length
                )}
              </span>
              <span className="font-mono text-label-sm text-light-primary">
                {t.dashboard.secKpiNtmGiDesc(
                  ntmSnapshot.totalGiConsumedKg.toLocaleString('id-ID'),
                  ntmSnapshot.totalRemainingPurchaseKg.toLocaleString('id-ID'),
                  ntmSnapshot.totalMappedLots,
                  ntmLotMappings.length
                )}
              </span>
            </div>
          </article>

          <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-xs">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              {t.dashboard.secKpiAuditTitle}
            </span>
            <p
              className={`font-display text-display-lg tabular-nums ${
                secondaryDustStats.issueCount === 0 ? 'text-success' : 'text-warning'
              }`}
            >
              {secondaryDustStats.issueCount === 0
                ? t.dashboard.secKpiAuditClean
                : t.dashboard.secKpiAuditPending(secondaryDustStats.issueCount)}
            </p>
            <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
              {t.dashboard.secKpiAuditDesc(
                secondaryDustStats.pendingRevisions,
                ntmSnapshot.missingAjuCount,
                secondaryDustStats.totalAuditGapKg.toLocaleString('id-ID')
              )}
            </p>
          </article>
        </section>

        {/* Secondary Chart & Cut Rag -> Tobacco Material Sources */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
          <section className="lg:col-span-6 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <header className="flex flex-col gap-gutter-xs">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.dashboard.secChartTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.dashboard.secChartSubtitle}
              </p>
            </header>

            <div className="flex flex-wrap items-center gap-gutter-md font-label text-label-sm text-light-on-surface-variant">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-light-primary" aria-hidden="true" />
                <span>{t.dashboard.secChartSeriesTraced}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-warning" aria-hidden="true" />
                <span>{t.dashboard.secChartSeriesUntraced}</span>
              </span>
            </div>

            <div className="w-full h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={secondaryDustStats.chartData}
                  margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                  barCategoryGap="26%"
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="var(--color-light-outline-variant)"
                    opacity={0.6}
                  />
                  <XAxis
                    dataKey="name"
                    tick={{
                      fill: 'var(--color-light-on-surface-variant)',
                      fontSize: 11,
                      fontFamily: 'var(--font-label)',
                    }}
                    axisLine={{ stroke: 'var(--color-light-outline-variant)' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v: number) => `${v.toLocaleString('id-ID')}`}
                    tick={{
                      fill: 'var(--color-light-on-surface-variant)',
                      fontSize: 11,
                      fontFamily: 'var(--font-mono)',
                    }}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--color-light-surface-container-low)', opacity: 0.7 }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0]?.payload as
                        | (typeof secondaryDustStats.chartData)[number]
                        | undefined;
                      if (!row) return null;
                      return (
                        <div className="rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant px-3 py-2 shadow-md flex flex-col gap-1">
                          <span className="font-headline text-title-md text-light-on-surface">
                            {row.name}
                          </span>
                          <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                            {t.dashboard.secChartSeriesTraced}:{' '}
                            {row.traced.toLocaleString('id-ID')} kg
                          </span>
                          <span className="font-mono text-mono-sm text-warning tabular-nums">
                            {t.dashboard.secChartSeriesUntraced}:{' '}
                            {row.untraced.toLocaleString('id-ID')} kg
                          </span>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="traced"
                    stackId="secVol"
                    name={t.dashboard.secChartSeriesTraced}
                    fill="var(--color-light-primary)"
                    radius={[0, 0, 4, 4]}
                  />
                  <Bar
                    dataKey="untraced"
                    stackId="secVol"
                    name={t.dashboard.secChartSeriesUntraced}
                    fill="var(--color-warning)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="lg:col-span-6 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.dashboard.secBridgeSummaryTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.dashboard.secBridgeSummarySubtitle}
                </p>
              </div>
              {canReport && (
                <button
                  type="button"
                  onClick={() => onNavigate('laporan')}
                  className="inline-flex items-center gap-1 font-label text-label-lg text-light-primary hover:underline whitespace-nowrap shrink-0"
                >
                  <span>{t.dashboard.secCtaReports}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </header>

            {wasteSnapshot.secondaryBridges.length === 0 ? (
              <p className="py-8 text-center font-body text-body-md text-light-on-surface-variant border-t border-light-outline-variant">
                {t.dashboard.secBridgeEmpty}
              </p>
            ) : (
              <div className="flex flex-col gap-gutter-sm">
                {wasteSnapshot.secondaryBridges.map((b) => (
                  <article
                    key={b.id}
                    className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-label text-label-lg text-light-on-surface">
                          {b.fgName} ({b.fgCode})
                        </div>
                        <div className="font-mono text-label-sm text-light-primary tabular-nums">
                          {b.cutRagName} ({b.cutRagCode}) · PPG {b.primaryPpgNo} · Order{' '}
                          {b.primaryProdOrder} · {b.cutRagConsumedKg.toLocaleString('id-ID')} kg
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-DEFAULT bg-success-container text-on-success-container font-mono text-label-sm whitespace-nowrap">
                        {b.status}
                      </span>
                    </div>

                    {b.tobaccoMaterials.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-light-outline-variant/60">
                        {b.tobaccoMaterials.slice(0, 6).map((tm) => (
                          <span
                            key={tm.itemCode}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm text-light-on-surface"
                          >
                            <span>{tm.itemName}</span>
                            <span className="text-light-primary">{tm.ratioPct}%</span>
                          </span>
                        ))}
                        {b.tobaccoMaterials.length > 6 && (
                          <span className="font-mono text-label-sm text-light-on-surface-variant self-center">
                            +{b.tobaccoMaterials.length - 6} mat
                          </span>
                        )}
                      </div>
                    )}

                    {b.linkedPoAju.length > 0 && (
                      <div className="font-mono text-label-sm text-light-on-surface-variant truncate">
                        {b.linkedPoAju.join(' · ')}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Secondary Waste Dust Table (Dust -> Cut Rag -> Tobacco Material) */}
        <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
            <div className="flex flex-col gap-gutter-xs">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.dashboard.secDustTableTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.dashboard.secDustTableSubtitle}
              </p>
            </div>
            {canTrace && (
              <button
                type="button"
                onClick={() => onNavigate('traceability')}
                className="inline-flex items-center gap-1 font-label text-label-lg text-light-primary hover:underline whitespace-nowrap shrink-0"
              >
                <span>{t.dashboard.secCtaTrace}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </header>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.dashboard.secColDustWaste}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.dashboard.secColCutRag}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.dashboard.secColTobaccoMaterials}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.dashboard.secColStatus}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {secondaryDustStats.dustRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-light-on-surface-variant">
                      {t.dashboard.wasteEmpty}
                    </td>
                  </tr>
                ) : (
                  secondaryDustStats.dustRows.map((row) => {
                    const sl = row.secondaryLinks?.[0];
                    const cutRagCode = sl?.viaCutRagCode || row.waste.cutRagCodeRef || '-';
                    const cutRagName = sl?.viaCutRagName || cutRagCode;
                    const ppg = sl?.viaPrimaryPpgNo || row.waste.ppgNoRef || '-';
                    const prodOrder = sl?.viaPrimaryProdOrder || '-';
                    return (
                      <tr key={row.waste.id} className="hover:bg-light-surface-container-low/60">
                        <td className="px-3 py-3">
                          <div className="font-label text-label-lg text-light-on-surface">
                            {row.waste.itemName} ({row.waste.itemCode})
                          </div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                            {row.waste.wasteDate} · Batch {row.waste.batchRef} ·{' '}
                            {row.waste.wasteQty.toLocaleString('id-ID')} kg
                          </div>
                          {(sl?.fgName || row.waste.finishedGoodName) && (
                            <div className="font-mono text-label-sm text-light-secondary">
                              FG: {sl?.fgName || row.waste.finishedGoodName} (
                              {sl?.fgCode || row.waste.finishedGoodCode || '-'})
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-label text-label-lg text-light-on-surface">
                            {cutRagName}
                          </div>
                          <div className="font-mono text-label-sm text-light-primary tabular-nums">
                            {cutRagCode} · PPG {ppg} · Order {prodOrder}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          {row.allocations.length === 0 ? (
                            <span className="font-mono text-label-sm text-light-on-surface-variant">
                              -
                            </span>
                          ) : (
                            <div className="divide-y divide-light-outline-variant/60">
                              {row.allocations.slice(0, 4).map((a, idx) => (
                                <div
                                  key={`${a.txId}-${idx}`}
                                  className="py-1 first:pt-0 last:pb-0 flex items-baseline justify-between gap-3 font-mono text-label-sm tabular-nums"
                                >
                                  <div className="min-w-0 text-light-on-surface">
                                    <span className="text-light-primary font-semibold">
                                      {a.itemName}
                                    </span>{' '}
                                    <span className="text-light-on-surface-variant">
                                      ({a.itemCode}
                                      {showBom && a.bomSharePct !== undefined
                                        ? ` · ${a.bomSharePct}%`
                                        : ''}
                                      ) ·{' '}
                                      {a.lotId} · CY {a.cropYear} ·{' '}
                                      {a.ajuNumbers[0] || a.poNumbers[0] || '-'}
                                    </span>
                                  </div>
                                  <span className="font-semibold text-light-on-surface whitespace-nowrap shrink-0">
                                    {a.allocatedQty.toLocaleString('id-ID')} kg
                                  </span>
                                </div>
                              ))}
                              {row.allocations.length > 4 && (
                                <div className="pt-1 font-mono text-label-sm text-light-on-surface-variant">
                                  +{row.allocations.length - 4} tobacco materials
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono text-label-sm whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-DEFAULT ${
                              row.status === 'TRACED'
                                ? 'bg-success-container text-on-success-container'
                                : row.status === 'PARTIAL'
                                ? 'bg-warning-container text-on-warning-container'
                                : 'bg-light-error-container text-light-on-error-container'
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Secondary Waste NTM Table */}
        <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
            <div className="flex flex-col gap-gutter-xs">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.dashboard.secNtmTableTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.dashboard.secNtmTableSubtitle}
              </p>
            </div>
            {canTrace && (
              <button
                type="button"
                onClick={() => onNavigate('traceability')}
                className="inline-flex items-center gap-1 font-label text-label-lg text-light-secondary hover:underline whitespace-nowrap shrink-0"
              >
                <span>{t.dashboard.secondaryNtmOpenBtn}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </header>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.dashboard.secColNtmWaste}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.dashboard.secColNtmUnderlying}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.dashboard.secColNtmLotAju}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.dashboard.secColStatus}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {ntmSnapshot.traceRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-light-on-surface-variant">
                      {t.traceability.ntmEmptyTrace}
                    </td>
                  </tr>
                ) : (
                  ntmSnapshot.traceRows.map((r, i) => (
                    <tr
                      key={`${r.waste.wasteDate}-${r.waste.wasteCode}-${i}`}
                      className="hover:bg-light-surface-container-low/60"
                    >
                      <td className="px-3 py-3">
                        <div className="font-label text-label-lg text-light-on-surface">
                          {r.waste.wasteName} ({r.waste.wasteCode})
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                          {r.waste.wasteDate} · {r.waste.fgName} ({r.waste.fgCode}) ·{' '}
                          {r.waste.wasteKg.toLocaleString('id-ID')} kg
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-label text-label-lg text-light-on-surface">
                          {r.resolvedNtmName} ({r.resolvedNtmCode})
                        </div>
                        <div className="font-mono text-label-sm text-light-primary tabular-nums">
                          × {r.conversionFactor} = {r.convertedSourceKg.toLocaleString('id-ID')} kg
                          ({r.convertedSourceUnits.toLocaleString('id-ID')} {r.sourceUom})
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono text-label-sm">
                        {r.allocations.length === 0 ? (
                          <span className="text-light-on-surface-variant">-</span>
                        ) : (
                          <div className="divide-y divide-light-outline-variant/60">
                            {r.allocations.map((a, idx) => (
                              <div
                                key={`${a.lotId}-${idx}`}
                                className="py-1 first:pt-0 last:pb-0 flex items-baseline justify-between gap-3 tabular-nums"
                              >
                                <span className="min-w-0">
                                  {a.matDoc101 ? `${a.matDoc101} · ` : ''}
                                  {a.originalLot} ·{' '}
                                  <span className={a.ajuNo ? 'text-success font-medium' : 'text-warning font-medium'}>
                                    {a.ajuNo || 'MISSING_AJU'}
                                  </span>
                                </span>
                                <span className="font-semibold text-light-on-surface whitespace-nowrap shrink-0">
                                  {a.allocatedSourceKg.toLocaleString('id-ID')} kg
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 font-mono text-label-sm whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-DEFAULT ${
                            r.status === 'TRACED'
                              ? 'bg-success-container text-on-success-container'
                              : r.status === 'MISSING_AJU' || r.status === 'PARTIAL'
                              ? 'bg-warning-container text-on-warning-container'
                              : 'bg-light-error-container text-light-on-error-container'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      {/* Page Header & Period Control */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs max-w-2xl">
          <h2 className="font-headline text-headline-lg text-light-on-surface [text-wrap:balance]">
            {t.dashboard.title}
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.dashboard.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <label className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant">
            <Calendar className="w-4 h-4 text-light-on-surface-variant shrink-0" aria-hidden="true" />
            <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
              {t.dashboard.periodLabel}:
            </span>
            <select
              value={activePeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              aria-label={t.dashboard.periodLabel}
              className="bg-transparent font-mono text-mono-sm text-light-on-surface focus:outline-none tabular-nums"
            >
              <option value="ALL">{t.dashboard.allPeriods}</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          {canReport && (
            <button
              type="button"
              onClick={() => onNavigate('laporan')}
              className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              <span>{t.dashboard.secondaryCtaReport}</span>
            </button>
          )}

          {canScan && (
            <button
              type="button"
              onClick={() => onNavigate('transaksi')}
              className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap shrink-0"
            >
              <QrCode className="w-4 h-4" aria-hidden="true" />
              <span>{t.dashboard.primaryCtaScan}</span>
            </button>
          )}
        </div>
      </div>


      {/* Section 1: 4-Column Executive KPI Strip */}
      <section
        aria-label={t.dashboard.title}
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch"
      >
        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.dashboard.kpiTotalStockTitle}
          </span>
          <p className="font-display text-display-lg text-light-on-surface tabular-nums">
            {stockSummary.totalStock.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {t.dashboard.kpiTotalStockDesc(items.length, cropYearSummary.years.length)}
          </p>
        </article>

        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              {t.dashboard.kpiInboundTitle}
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {activePeriod === 'ALL' ? t.dashboard.allPeriods : activePeriod}
            </span>
          </div>
          <p className="font-display text-display-lg text-success tabular-nums">
            +{movementSummary.inboundKg.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {t.dashboard.kpiInboundDesc(movementSummary.inboundDocs)}
          </p>
        </article>

        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              {t.dashboard.kpiProdTitle}
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {activePeriod === 'ALL' ? t.dashboard.allPeriods : activePeriod}
            </span>
          </div>
          <p className="font-display text-display-lg text-light-primary tabular-nums">
            {movementSummary.prodKg.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {t.dashboard.kpiProdDesc(movementSummary.prodLots)}
          </p>
        </article>

        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.dashboard.kpiAlertsTitle}
          </span>
          <p
            className={`font-display text-display-lg tabular-nums ${
              stockSummary.kritisCount > 0
                ? 'text-light-error'
                : stockSummary.attentionCount > 0
                ? 'text-warning'
                : 'text-success'
            }`}
          >
            {t.dashboard.kpiAlertsValue(stockSummary.attentionCount)}
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {t.dashboard.kpiAlertsDesc(
              stockSummary.kritisCount,
              stockSummary.menipisCount,
              wasteSnapshot.pct
            )}
          </p>
        </article>
      </section>

      {/* Section 1A: Primary Audit Readiness & Storage Location Balances Strip */}
      <section
        aria-label={t.dashboard.primaryReadinessTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h3 className="font-label text-label-lg text-light-on-surface">
            {t.dashboard.primaryReadinessTitle}
          </h3>
          {canTrace && (
            <button
              type="button"
              onClick={() => onNavigate('traceability')}
              className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary hover:underline whitespace-nowrap shrink-0"
            >
              <span>{t.dashboard.primaryReadinessInspect}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
          <button
            type="button"
            onClick={() => (onOpenSloc ? onOpenSloc('ALL', 'matrix') : onNavigate('saldo'))}
            className="text-left rounded-DEFAULT border border-light-outline-variant/80 bg-light-surface-container-low/50 px-3 py-2.5 hover:border-light-primary/60 transition-colors"
          >
            <div className="font-label text-label-sm text-light-on-surface-variant">
              {t.dashboard.primaryReadinessBlocked}
            </div>
            <div
              className={`font-mono text-title-md tabular-nums mt-0.5 ${
                primaryBlockedStockKg > 0 ? 'text-warning' : 'text-success'
              }`}
            >
              {primaryBlockedStockKg.toLocaleString('id-ID')} kg
            </div>
          </button>

          <button
            type="button"
            onClick={() => (onOpenSloc ? onOpenSloc('7100', 'matrix') : onNavigate('saldo'))}
            className="text-left rounded-DEFAULT border border-light-outline-variant/80 bg-light-surface-container-low/50 px-3 py-2.5 hover:border-light-primary/60 transition-colors"
          >
            <div className="font-label text-label-sm text-light-on-surface-variant">
              {t.dashboard.primaryReadinessWip}
            </div>
            <div className="font-mono text-title-md text-light-primary tabular-nums mt-0.5">
              {slocOverview.shopFloor7100Total.toLocaleString('id-ID')} kg
            </div>
          </button>

          <button
            type="button"
            onClick={() => (onOpenSloc ? onOpenSloc('8100', 'matrix') : onNavigate('saldo'))}
            className="text-left rounded-DEFAULT border border-light-outline-variant/80 bg-light-surface-container-low/50 px-3 py-2.5 hover:border-light-primary/60 transition-colors"
          >
            <div className="font-label text-label-sm text-light-on-surface-variant">
              {t.dashboard.primaryReadinessDust8100}
            </div>
            <div className="font-mono text-title-md text-light-secondary tabular-nums mt-0.5">
              {slocOverview.warehouse8100Total.toLocaleString('id-ID')} kg
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('traceability')}
            className="text-left rounded-DEFAULT border border-light-outline-variant/80 bg-light-surface-container-low/50 px-3 py-2.5 hover:border-light-primary/60 transition-colors"
          >
            <div className="font-label text-label-sm text-light-on-surface-variant">
              {t.dashboard.primaryReadinessFifoTraced}
            </div>
            <div
              className={`font-mono text-title-md tabular-nums mt-0.5 ${
                Number(wasteSnapshot.pct) >= 99 ? 'text-success' : 'text-warning'
              }`}
            >
              {wasteSnapshot.pct}%
            </div>
          </button>
        </div>
      </section>

      {/* Section 1B: Storage Location Distribution (Chamber 1-5 & Gudang Besar 8000) */}
      <section
        aria-label={t.dashboard.slocTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md"
      >
        <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
          <div className="flex flex-col gap-gutter-xs">
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.dashboard.slocTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.dashboard.slocSubtitle}
            </p>
          </div>
          {canBalance && (
            <button
              type="button"
              onClick={() =>
                onOpenSloc ? onOpenSloc('ALL', 'matrix') : onNavigate('saldo')
              }
              className="inline-flex items-center gap-1.5 font-label text-label-lg text-light-primary hover:underline whitespace-nowrap shrink-0"
            >
              <span>{t.dashboard.slocOpenMatrix}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </header>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-1">
              <span className="inline-flex items-center gap-1.5 text-light-on-surface">
                <span className="w-2.5 h-2.5 rounded-sm bg-light-primary shrink-0" aria-hidden="true" />
                <span>
                  {t.dashboard.slocChambersSummary(
                    slocOverview.chambersTotal.toLocaleString('id-ID'),
                    slocOverview.chambersPct
                  )}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 text-light-on-surface">
                <span className="w-2.5 h-2.5 rounded-sm bg-success shrink-0" aria-hidden="true" />
                <span>
                  {t.dashboard.slocWarehouse8000(
                    slocOverview.warehouse8000Total.toLocaleString('id-ID'),
                    slocOverview.warehouse8000Pct
                  )}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 text-light-on-surface">
                <span className="w-2.5 h-2.5 rounded-sm bg-warning shrink-0" aria-hidden="true" />
                <span>
                  {t.dashboard.slocWarehouse8100(
                    slocOverview.warehouse8100Total.toLocaleString('id-ID'),
                    slocOverview.warehouse8100Pct
                  )}
                </span>
              </span>
            </div>
            <span className="text-light-on-surface-variant">
              {t.dashboard.slocShopFloor7100(
                slocOverview.shopFloor7100Total.toLocaleString('id-ID')
              )}
            </span>
          </div>

          <svg
            viewBox="0 0 1000 10"
            preserveAspectRatio="none"
            className="w-full h-2.5 rounded-full bg-light-surface-container-high overflow-hidden"
            role="img"
            aria-label={t.dashboard.slocTitle}
          >
            {(() => {
              const total = slocOverview.totalWarehouse || 1;
              const fills: Record<ChamberCode | '8000' | '8100', string> = {
                CHAMBER_1: 'fill-light-primary',
                CHAMBER_2: 'fill-light-primary/85',
                CHAMBER_3: 'fill-light-primary/70',
                CHAMBER_4: 'fill-light-primary/55',
                CHAMBER_5: 'fill-light-primary/40',
                CHAMBER_6: 'fill-light-primary/25',
                '8000': 'fill-success',
                '8100': 'fill-warning',
              };
              let cursor = 0;
              return slocOverview.zones.map((zone) => {
                const w = (zone.qty / total) * 1000;
                const x = cursor;
                cursor += w;
                if (w <= 0) return null;
                return (
                  <rect
                    key={zone.key}
                    x={x}
                    y={0}
                    width={w}
                    height={10}
                    className={fills[zone.key]}
                  >
                    <title>{`${zone.label}: ${zone.qty.toLocaleString('id-ID')} kg (${zone.sharePct}%)`}</title>
                  </rect>
                );
              });
            })()}
          </svg>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 divide-y sm:divide-y-0 sm:divide-x divide-light-outline-variant border border-light-outline-variant rounded-DEFAULT overflow-hidden">
          {slocOverview.zones.map((zone) => {
            const swatchClass =
              zone.key === '8000'
                ? 'bg-success'
                : zone.key === '8100'
                ? 'bg-warning'
                : zone.key === 'CHAMBER_1'
                ? 'bg-light-primary'
                : zone.key === 'CHAMBER_2'
                ? 'bg-light-primary/85'
                : zone.key === 'CHAMBER_3'
                ? 'bg-light-primary/70'
                : zone.key === 'CHAMBER_4'
                ? 'bg-light-primary/55'
                : zone.key === 'CHAMBER_5'
                ? 'bg-light-primary/40'
                : 'bg-light-primary/25';

            const cap =
              zone.key !== '8000' && zone.key !== '8100'
                ? CHAMBER_CAPACITIES[zone.key]
                : null;
            const boxesEq = cap ? Math.round(zone.qty / C48_BOX_WEIGHT_KG) : null;
            const capPct = cap ? Math.min(100, (zone.qty / cap.maxKg) * 100) : null;

            return (
              <button
                key={zone.key}
                type="button"
                disabled={!canBalance}
                onClick={() =>
                  onOpenSloc ? onOpenSloc(zone.key, 'matrix') : onNavigate('saldo')
                }
                className="group p-gutter-md flex flex-col justify-between gap-2 text-left bg-light-surface-container-lowest hover:bg-light-surface-container-low transition-colors duration-state-change disabled:cursor-default disabled:hover:bg-light-surface-container-lowest"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant group-hover:text-light-primary truncate">
                    {zone.label}
                  </span>
                  <span className={`w-2 h-2 rounded-sm shrink-0 ${swatchClass}`} aria-hidden="true" />
                </div>

                <div className="flex flex-col gap-0.5">
                  <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                    {zone.qty.toLocaleString('id-ID')} kg
                  </span>
                  <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                    {zone.sharePct}% · {t.dashboard.slocSkuCount(zone.skuCount)}
                  </span>
                  {cap && boxesEq !== null && capPct !== null && (
                    <span className="font-mono text-label-sm text-light-primary tabular-nums">
                      ~{boxesEq.toLocaleString('id-ID')}/{cap.maxBoxes.toLocaleString('id-ID')} C48 ({capPct.toFixed(1)}%)
                    </span>
                  )}
                </div>

                <span className="font-body text-label-sm text-light-on-surface-variant truncate">
                  {zone.topItemName
                    ? t.dashboard.slocTopItem(
                        zone.topItemName,
                        zone.topItemQty.toLocaleString('id-ID')
                      )
                    : t.dashboard.slocEmptyCell}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 1C: Real-Time Recharts Chamber 1-6 Capacity Bar Chart */}
      <section
        aria-label={t.dashboard.chamberChartTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md"
      >
        <header className="flex flex-wrap items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.dashboard.chamberChartTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.dashboard.chamberChartSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="font-mono text-mono-sm text-light-primary tabular-nums whitespace-nowrap">
              {t.dashboard.chamberChartTotalSummary(
                chamberCapacityChart.totalUsedKg.toLocaleString('id-ID'),
                chamberCapacityChart.totalMaxKg.toLocaleString('id-ID'),
                chamberCapacityChart.totalUsedBoxes.toLocaleString('id-ID'),
                chamberCapacityChart.totalMaxBoxes.toLocaleString('id-ID'),
                chamberCapacityChart.totalPct
              )}
            </span>

            <div
              role="tablist"
              aria-label={t.dashboard.chamberChartTitle}
              className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant"
            >
              <button
                type="button"
                role="tab"
                aria-selected={chamberChartUnit === 'kg'}
                onClick={() => setChamberChartUnit('kg')}
                className={`px-3 py-1 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                  chamberChartUnit === 'kg'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.dashboard.chamberChartUnitKg}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={chamberChartUnit === 'boxes'}
                onClick={() => setChamberChartUnit('boxes')}
                className={`px-3 py-1 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                  chamberChartUnit === 'boxes'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.dashboard.chamberChartUnitBoxes}
              </button>
            </div>

            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => downloadChamberCapacityExcel(items, transactions)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t.dashboard.chamberDownloadExcel}</span>
              </button>
              <button
                type="button"
                onClick={() => downloadChamberCapacityCsv(items, transactions)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t.dashboard.chamberDownloadCsv}</span>
              </button>
            </div>
          </div>
        </header>

        <div className="flex flex-wrap items-center gap-gutter-md font-label text-label-sm text-light-on-surface-variant">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-sm bg-light-primary" aria-hidden="true" />
            <span>{t.dashboard.chamberChartUsed} (&lt;75%)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-sm bg-warning" aria-hidden="true" />
            <span>75%–89%</span>
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-sm bg-light-error" aria-hidden="true" />
            <span>≥90%</span>
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className="w-2.5 h-2.5 rounded-sm bg-light-surface-container-high border border-light-outline-variant"
              aria-hidden="true"
            />
            <span>{t.dashboard.chamberChartRemaining}</span>
          </span>
        </div>

        <div className="w-full h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chamberCapacityChart.data}
              margin={{ top: 10, right: 16, left: 8, bottom: 4 }}
              barCategoryGap="24%"
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="var(--color-light-outline-variant)"
                opacity={0.6}
              />
              <XAxis
                dataKey="name"
                tick={{
                  fill: 'var(--color-light-on-surface-variant)',
                  fontSize: 12,
                  fontFamily: 'var(--font-label)',
                }}
                axisLine={{ stroke: 'var(--color-light-outline-variant)' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v: number) =>
                  chamberChartUnit === 'kg'
                    ? `${Math.round(v / 1000).toLocaleString('id-ID')}t`
                    : v.toLocaleString('id-ID')
                }
                tick={{
                  fill: 'var(--color-light-on-surface-variant)',
                  fontSize: 12,
                  fontFamily: 'var(--font-mono)',
                }}
                axisLine={false}
                tickLine={false}
                width={58}
              />
              <Tooltip
                cursor={{ fill: 'var(--color-light-surface-container-low)', opacity: 0.7 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0]?.payload as
                    | (typeof chamberCapacityChart.data)[number]
                    | undefined;
                  if (!row) return null;

                  return (
                    <div className="rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant px-3.5 py-2.5 shadow-md flex flex-col gap-1.5 min-w-[230px]">
                      <div className="flex items-center justify-between gap-3 pb-1 border-b border-light-outline-variant">
                        <span className="font-headline text-title-md text-light-on-surface">
                          {row.name}
                        </span>
                        <span
                          className={`font-mono text-label-sm tabular-nums ${
                            row.occupancyPct >= 90
                              ? 'text-light-error'
                              : row.occupancyPct >= 75
                              ? 'text-warning'
                              : 'text-light-primary'
                          }`}
                        >
                          {row.occupancyPct}%
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4 font-body text-body-md">
                        <span className="text-light-on-surface-variant">
                          {t.dashboard.chamberChartUsed}:
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                          {row.usedKg.toLocaleString('id-ID')} kg ({row.usedBoxesEq.toLocaleString('id-ID')} C48)
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4 font-body text-body-md">
                        <span className="text-light-on-surface-variant">
                          {t.dashboard.chamberChartRemaining}:
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                          {row.remainingKg.toLocaleString('id-ID')} kg ({row.remainingBoxesEq.toLocaleString('id-ID')} C48)
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4 pt-1 border-t border-light-outline-variant/60 font-label text-label-sm">
                        <span className="text-light-on-surface-variant">
                          {t.dashboard.chamberChartMax}:
                        </span>
                        <span className="font-mono text-light-primary tabular-nums">
                          {row.maxKg.toLocaleString('id-ID')} kg ({row.maxBoxes.toLocaleString('id-ID')} C48)
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="usedValue"
                stackId="chamberCap"
                name={t.dashboard.chamberChartUsed}
                radius={[0, 0, 4, 4]}
                className={canBalance ? 'cursor-pointer' : undefined}
                onClick={(barData) => {
                  const payload = barData?.payload as
                    | (typeof chamberCapacityChart.data)[number]
                    | undefined;
                  if (canBalance && payload) {
                    if (onOpenSloc) onOpenSloc(payload.key, 'matrix');
                    else onNavigate('saldo');
                  }
                }}
              >
                {chamberCapacityChart.data.map((entry) => (
                  <Cell
                    key={entry.key}
                    fill={
                      entry.occupancyPct >= 90
                        ? 'var(--color-light-error)'
                        : entry.occupancyPct >= 75
                        ? 'var(--color-warning)'
                        : 'var(--color-light-primary)'
                    }
                  />
                ))}
              </Bar>
              <Bar
                dataKey="remainingValue"
                stackId="chamberCap"
                name={t.dashboard.chamberChartRemaining}
                fill="var(--color-light-surface-container-high)"
                stroke="var(--color-light-outline-variant)"
                strokeWidth={1}
                radius={[4, 4, 0, 0]}
                className={canBalance ? 'cursor-pointer' : undefined}
                onClick={(barData) => {
                  const payload = barData?.payload as
                    | (typeof chamberCapacityChart.data)[number]
                    | undefined;
                  if (canBalance && payload) {
                    if (onOpenSloc) onOpenSloc(payload.key, 'matrix');
                    else onNavigate('saldo');
                  }
                }}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Section 2: Monthly Flow Chart + Category Distribution (Left) & Watchlist (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        <section className="lg:col-span-7 h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.dashboard.flowChartTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.dashboard.flowChartSubtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-md font-label text-label-sm text-light-on-surface-variant">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-2.5 h-2.5 rounded-sm bg-success" aria-hidden="true" />
                  <span>{t.dashboard.legendInbound}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-2.5 h-2.5 rounded-sm bg-light-primary" aria-hidden="true" />
                  <span>{t.dashboard.legendProd}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-2.5 h-2.5 rounded-sm bg-warning" aria-hidden="true" />
                  <span>{t.dashboard.legendWaste}</span>
                </span>
              </div>
            </header>

            <div className="w-full overflow-x-auto">
              <div className="min-w-[460px] grid grid-flow-col auto-cols-fr gap-gutter-md items-end h-52 pt-4 pb-2 border-b border-light-outline-variant">
                {monthlySeries.map((row) => {
                  const inPct = Math.max(
                    row.inbound > 0 ? 4 : 0,
                    Math.round((row.inbound / maxMonthlyFlow) * 100)
                  );
                  const prodPct = Math.max(
                    row.production > 0 ? 4 : 0,
                    Math.round((row.production / maxMonthlyFlow) * 100)
                  );
                  const wastePct = Math.max(
                    row.waste > 0 ? 4 : 0,
                    Math.round((row.waste / maxMonthlyFlow) * 100)
                  );
                  const isFocused = activePeriod === row.month;
                  return (
                    <button
                      key={row.month}
                      type="button"
                      onClick={() =>
                        setSelectedPeriod(isFocused ? 'ALL' : row.month)
                      }
                      className={`group flex flex-col items-center gap-2 h-full justify-end px-2 py-1 rounded-DEFAULT transition-colors duration-state-change ${
                        isFocused
                          ? 'bg-light-surface-container-low ring-1 ring-light-primary/30'
                          : 'hover:bg-light-surface-container-low/60'
                      }`}
                    >
                      <div className="flex items-end justify-center gap-1.5 w-full h-36">
                        <svg
                          viewBox="0 0 16 100"
                          preserveAspectRatio="none"
                          className="w-4 h-full overflow-visible"
                          role="img"
                          aria-label={`${t.dashboard.legendInbound}: ${row.inbound.toLocaleString('id-ID')} kg`}
                        >
                          <title>{`${t.dashboard.legendInbound}: ${row.inbound.toLocaleString('id-ID')} kg`}</title>
                          <rect
                            x="0"
                            y={100 - inPct}
                            width="16"
                            height={inPct}
                            rx="2"
                            className="fill-success transition-opacity group-hover:opacity-90"
                          />
                        </svg>
                        <svg
                          viewBox="0 0 16 100"
                          preserveAspectRatio="none"
                          className="w-4 h-full overflow-visible"
                          role="img"
                          aria-label={`${t.dashboard.legendProd}: ${row.production.toLocaleString('id-ID')} kg`}
                        >
                          <title>{`${t.dashboard.legendProd}: ${row.production.toLocaleString('id-ID')} kg`}</title>
                          <rect
                            x="0"
                            y={100 - prodPct}
                            width="16"
                            height={prodPct}
                            rx="2"
                            className="fill-light-primary transition-opacity group-hover:opacity-90"
                          />
                        </svg>
                        <svg
                          viewBox="0 0 16 100"
                          preserveAspectRatio="none"
                          className="w-4 h-full overflow-visible"
                          role="img"
                          aria-label={`${t.dashboard.legendWaste}: ${row.waste.toLocaleString('id-ID')} kg`}
                        >
                          <title>{`${t.dashboard.legendWaste}: ${row.waste.toLocaleString('id-ID')} kg`}</title>
                          <rect
                            x="0"
                            y={100 - wastePct}
                            width="16"
                            height={wastePct}
                            rx="2"
                            className="fill-warning transition-opacity group-hover:opacity-90"
                          />
                        </svg>
                      </div>
                      <div className="flex flex-col items-center">
                        <span
                          className={`font-mono text-mono-sm tabular-nums ${
                            isFocused
                              ? 'text-light-primary font-semibold'
                              : 'text-light-on-surface'
                          }`}
                        >
                          {row.month}
                        </span>
                        <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                          {(row.inbound / 1000).toFixed(1)}t / {(row.production / 1000).toFixed(1)}t
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm">
            <div className="flex items-baseline justify-between gap-gutter-sm">
              <h4 className="font-label text-label-lg text-light-on-surface">
                {t.dashboard.categoryBreakdownTitle}
              </h4>
              <span className="font-body text-label-sm text-light-on-surface-variant">
                {t.dashboard.categoryBreakdownSubtitle}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-gutter-lg gap-y-2.5">
              {categoryBreakdown.map((cat) => {
                const share =
                  stockSummary.totalStock > 0
                    ? Math.round((cat.stock / stockSummary.totalStock) * 100)
                    : 0;
                return (
                  <div key={cat.category} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 text-body-md">
                      <span className="font-body text-light-on-surface truncate">
                        {cat.category}{' '}
                        <span className="text-light-on-surface-variant font-label text-label-sm">
                          · {cat.count} SKU
                        </span>
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface tabular-nums whitespace-nowrap">
                        {cat.stock.toLocaleString('id-ID')} kg ({share}%)
                      </span>
                    </div>
                    <svg
                      viewBox="0 0 100 6"
                      preserveAspectRatio="none"
                      className="w-full h-1.5 rounded-full bg-light-surface-container-high overflow-hidden"
                      aria-hidden="true"
                    >
                      <rect
                        x="0"
                        y="0"
                        width={Math.max(share, cat.stock > 0 ? 3 : 0)}
                        height="6"
                        rx="3"
                        className="fill-light-primary"
                      />
                    </svg>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right 5 cols: Low & Critical Stock Watchlist */}
        <section className="lg:col-span-5 h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.dashboard.watchlistTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.dashboard.watchlistSubtitle}
                </p>
              </div>
              {canBalance && (
                <button
                  type="button"
                  onClick={() => onNavigate('saldo')}
                  className="inline-flex items-center gap-1 font-label text-label-lg text-light-primary hover:underline whitespace-nowrap shrink-0"
                >
                  <span>{t.dashboard.watchlistActionBalance}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </header>

            {stockSummary.attentionList.length === 0 ? (
              <div className="py-10 flex flex-col items-center justify-center text-center gap-gutter-sm border-t border-light-outline-variant">
                <CheckCircle2 className="w-8 h-8 text-success" aria-hidden="true" />
                <p className="font-label text-label-lg text-light-on-surface">
                  {t.dashboard.watchlistEmptyTitle}
                </p>
                <p className="font-body text-body-md text-light-on-surface-variant max-w-xs">
                  {t.dashboard.watchlistEmptyDesc}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-light-outline-variant border-t border-light-outline-variant">
                {stockSummary.attentionList.slice(0, 6).map((row) => (
                  <div
                    key={row.code}
                    className="py-3 flex items-center justify-between gap-gutter-sm"
                  >
                    <div className="min-w-0 flex flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        {canBalance ? (
                          <button
                            type="button"
                            onClick={() => onOpenDetail(row.code)}
                            className="font-label text-label-lg text-light-on-surface hover:text-light-primary hover:underline truncate text-left"
                          >
                            {row.name}
                          </button>
                        ) : (
                          <span className="font-label text-label-lg text-light-on-surface truncate">
                            {row.name}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                        <span>{row.code}</span>
                        <span aria-hidden="true">·</span>
                        <span>{row.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{t.dashboard.watchlistMinLabel(row.minThreshold.toLocaleString('id-ID'))}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-gutter-sm shrink-0">
                      <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                        {row.stock.toLocaleString('id-ID')} kg
                      </span>
                      <StockStatusBadge status={row.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {canAddStock && (
            <footer className="pt-gutter-sm border-t border-light-outline-variant flex justify-end">
              <button
                type="button"
                onClick={() => onNavigate('tambah-stok')}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-surface-container-low text-light-primary border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap"
              >
                <PlusSquare className="w-4 h-4" aria-hidden="true" />
                <span>{t.dashboard.watchlistActionAdd}</span>
              </button>
            </footer>
          )}
        </section>
      </div>

      {/* Section 3: Crop Year Breakdown (Left) & Monthly FIFO Waste Snapshot (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-stretch">
        <section className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex items-start justify-between gap-gutter-sm">
            <div className="flex flex-col gap-gutter-xs">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.dashboard.cropYearTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.dashboard.cropYearSubtitle}
              </p>
            </div>
            {canBalance && (
              <button
                type="button"
                onClick={() => onNavigate('saldo')}
                className="inline-flex items-center gap-1 font-label text-label-lg text-light-primary hover:underline whitespace-nowrap shrink-0"
              >
                <span>{t.dashboard.watchlistActionBalance}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </header>

          {cropYearSummary.years.length === 0 ? (
            <p className="py-8 text-center font-body text-body-md text-light-on-surface-variant border-t border-light-outline-variant">
              {t.dashboard.cropYearItemsEmpty}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-md py-gutter-sm border-y border-light-outline-variant">
                {cropYearSummary.years.map((cy) => (
                  <div key={cy.cropYear} className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.dashboard.cropYearTotalLabel(cy.cropYear)}
                    </span>
                    <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                      {cy.stock.toLocaleString('id-ID')} kg
                    </span>
                  </div>
                ))}
              </div>

              <div className="divide-y divide-light-outline-variant">
                {cropYearSummary.itemSplits.map((entry) => (
                  <div
                    key={entry.code}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-gutter-sm"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                        {entry.code}
                      </span>
                      {canBalance ? (
                        <button
                          type="button"
                          onClick={() => onOpenDetail(entry.code)}
                          className="font-label text-label-lg text-light-on-surface hover:text-light-primary hover:underline truncate"
                        >
                          {entry.name}
                        </button>
                      ) : (
                        <span className="font-label text-label-lg text-light-on-surface truncate">
                          {entry.name}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                      {entry.splits
                        .map((s) => `${s.cropYear}: ${s.stock.toLocaleString('id-ID')} kg`)
                        .join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.dashboard.wasteTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.dashboard.wasteSubtitle(wasteTraceMonth)}
                </p>
              </div>
              {canTrace && (
                <button
                  type="button"
                  onClick={() => onNavigate('traceability')}
                  className="inline-flex items-center gap-1 font-label text-label-lg text-light-primary hover:underline whitespace-nowrap shrink-0"
                >
                  <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.dashboard.wasteActionTrace}</span>
                </button>
              )}
            </header>

            {wasteSnapshot.traceRows.length === 0 ? (
              <p className="py-8 text-center font-body text-body-md text-light-on-surface-variant border-t border-light-outline-variant">
                {t.dashboard.wasteEmpty}
              </p>
            ) : (
              <>
                <div className="flex flex-col gap-1.5 py-gutter-sm border-y border-light-outline-variant">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-body text-body-md text-light-on-surface tabular-nums">
                      {t.dashboard.wasteTracedMetric(
                        wasteSnapshot.totalTraced.toLocaleString('id-ID'),
                        wasteSnapshot.totalWaste.toLocaleString('id-ID'),
                        wasteSnapshot.pct
                      )}
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                      {wasteSnapshot.impactedCartonsCount} lots
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 100 8"
                    preserveAspectRatio="none"
                    className="w-full h-2 rounded-full bg-light-surface-container-high overflow-hidden"
                    aria-hidden="true"
                  >
                    <rect
                      x="0"
                      y="0"
                      width={Math.min(100, Number(wasteSnapshot.pct) || 0)}
                      height="8"
                      rx="4"
                      className="fill-success"
                    />
                  </svg>
                </div>

                <div className="divide-y divide-light-outline-variant">
                  {wasteSnapshot.traceRows.slice(0, 5).map((row) => {
                    const statusLabel =
                      row.status === 'TRACED'
                        ? t.dashboard.wasteStatusTraced
                        : row.status === 'PARTIAL'
                        ? t.dashboard.wasteStatusPartial
                        : t.dashboard.wasteStatusUntraced;
                    const statusColor =
                      row.status === 'TRACED'
                        ? 'text-success'
                        : row.status === 'PARTIAL'
                        ? 'text-warning'
                        : 'text-light-error';
                    return (
                      <div
                        key={row.waste.id}
                        className="py-2.5 flex items-center justify-between gap-gutter-sm"
                      >
                        <div className="min-w-0 flex flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                              {row.waste.itemCode}
                            </span>
                            <span className="font-label text-label-lg text-light-on-surface truncate">
                              {row.waste.itemName}
                            </span>
                          </div>
                          <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums truncate">
                            {row.waste.wasteDate} · Batch {row.waste.batchRef}
                            {row.waste.lotIdRef ? ` · ${row.waste.lotIdRef}` : ''}
                            {isAdmin && row.bomExploded && row.bomBreakdown
                              ? ` · BOM ${row.bomBreakdown.length} mat`
                              : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-gutter-md shrink-0 text-right">
                          <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                            {row.tracedQty.toLocaleString('id-ID')} /{' '}
                            {row.waste.wasteQty.toLocaleString('id-ID')} kg
                          </span>
                          <span className={`font-label text-label-sm ${statusColor} whitespace-nowrap`}>
                            {statusLabel}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {/* Section 4: Recent Stock Transactions Ledger */}
      <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
        <header className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.dashboard.recentTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.dashboard.recentSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <div
              role="group"
              aria-label={t.dashboard.recentTitle}
              className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant"
            >
              {(
                [
                  { id: 'ALL', label: t.dashboard.filterAll },
                  { id: 'IN', label: t.dashboard.filterIn },
                  { id: 'PROD', label: t.dashboard.filterProd },
                  { id: 'OTHER', label: t.dashboard.filterOther },
                ] as { id: TxQuickFilter; label: string }[]
              ).map((tab) => {
                const active = txFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTxFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-light-surface-container-lowest text-light-on-surface shadow-sm'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {canReport && (
              <button
                type="button"
                onClick={() => onNavigate('laporan')}
                className="inline-flex items-center gap-1 font-label text-label-lg text-light-primary hover:underline whitespace-nowrap shrink-0"
              >
                <span>{t.dashboard.openFullLedger}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.dashboard.colTime}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.dashboard.colType}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.dashboard.colItem}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.dashboard.colRef}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.dashboard.colQty}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.dashboard.colOperator}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
              {recentTransactions.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-8 text-center text-light-on-surface-variant"
                  >
                    {t.dashboard.recentEmpty}
                  </td>
                </tr>
              ) : (
                recentTransactions.map((tx) => {
                  const cy = resolveTxCropYear(tx, references);
                  const batchLabel =
                    tx.batchNo && tx.batchNo !== '-'
                      ? `Batch ${tx.batchNo}`
                      : '';
                  const lotLabel =
                    tx.lotId && tx.lotId !== '-'
                      ? tx.lotId
                      : tx.cartonNo && tx.cartonNo !== '-'
                      ? `#${tx.cartonNo}`
                      : '';
                  const slocTag =
                    tx.fromLocation && tx.toLocation
                      ? `${formatSlocLabel(tx.fromLocation)} → ${formatSlocLabel(tx.toLocation)}`
                      : tx.toLocation
                      ? formatSlocLabel(tx.toLocation)
                      : tx.fromLocation
                      ? formatSlocLabel(tx.fromLocation)
                      : '';
                  const refParts = [
                    slocTag,
                    cy ? `CY ${cy}` : '',
                    tx.poNo ? `PO/BL ${tx.poNo}` : '',
                    tx.blNo ? `BL ${tx.blNo}` : '',
                    tx.blockStatus === 'BLOCKED' ? 'BLOCKED (TM)' : '',
                    batchLabel,
                    lotLabel,
                  ].filter(Boolean);
                  const isTransfer =
                    (tx.type === 'TRANSFER_WAREHOUSE' || tx.type === 'GOODS_ISSUE_MES') &&
                    Boolean(tx.transferQty);
                  const isPositive = tx.qtyDelta >= 0;

                  return (
                    <tr
                      key={tx.id}
                      className={`h-10 hover:bg-light-surface-container-low/60 transition-colors duration-state-change ${
                        tx.reversed ? 'opacity-55' : ''
                      }`}
                    >
                      <td className="px-3 py-2 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {tx.time}
                      </td>
                      <td className="px-3 py-2">
                        <TransactionTypeBadge type={tx.type} />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                            {tx.itemCode}
                          </span>
                          {canBalance ? (
                            <button
                              type="button"
                              onClick={() => onOpenDetail(tx.itemCode)}
                              className="font-label text-label-lg text-light-on-surface hover:text-light-primary hover:underline text-left"
                            >
                              {tx.itemName}
                            </button>
                          ) : (
                            <span>{tx.itemName}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                        {refParts.length > 0 ? refParts.join(' · ') : '-'}
                      </td>
                      <td
                        className={`px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap ${
                          isTransfer
                            ? 'text-light-primary'
                            : isPositive
                            ? 'text-success'
                            : 'text-light-on-surface'
                        }`}
                      >
                        {isTransfer
                          ? `⇄ ${tx.transferQty!.toLocaleString('id-ID')} kg`
                          : `${isPositive ? '+' : ''}${tx.qtyDelta.toLocaleString('id-ID')} kg`}
                      </td>
                      <td className="px-3 py-2 text-light-on-surface-variant whitespace-nowrap">
                        {tx.operator}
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
