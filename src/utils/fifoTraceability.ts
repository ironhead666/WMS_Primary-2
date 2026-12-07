import {
  CutragBomNode,
  MasterGrade,
  ReferenceMaps,
  StockItem,
  StockTransaction,
  WasteBomEntry,
  WasteRecord,
} from '../types/wms';
import { parseBarcode, resolveTxCropYear } from './barcode';

export interface FifoAllocation {
  txId: number;
  txTime: string;
  itemCode: string;
  itemName: string;
  batchNo: string;
  lotId: string;
  cartonNo: string;
  barcode: string;
  gradeCode: string;
  cropYear: string;
  originName: string;
  supplierName: string;
  poNumbers: string[];
  ajuNumbers: string[];
  allocatedQty: number;
  lotInitialQty: number;
  bomSharePct?: number;
  bomParentFallbackCode?: string;
}

export interface BomBreakdownItem {
  sourceItemCode: string;
  sourceItemName: string;
  processName: string;
  movedQtyInMonth?: number;
  sharePct: number;
  targetWasteQty: number;
  tracedQty: number;
  tracedViaParentCode?: string;
}

export interface TraceRow {
  waste: WasteRecord;
  tracedQty: number;
  unallocatedQty: number;
  status: 'TRACED' | 'PARTIAL' | 'UNTRACED';
  bomExploded?: boolean;
  bomBreakdown?: BomBreakdownItem[];
  allocations: FifoAllocation[];
}

export interface LotSummary {
  txId: number;
  txTime: string;
  itemCode: string;
  itemName: string;
  batchNo: string;
  lotId: string;
  cartonNo: string;
  barcode: string;
  cropYear: string;
  poNumbers: string[];
  ajuNumbers: string[];
  initialQty: number;
  allocatedWasteQty: number;
  remainingQty: number;
  status: 'CLEAN' | 'PARTIAL_WASTE' | 'FULLY_CONSUMED';
}

export interface FifoTraceabilityResult {
  totalWaste: number;
  totalTraced: number;
  totalUnallocated: number;
  impactedCartonsCount: number;
  traceRows: TraceRow[];
  lotSummaries: LotSummary[];
}

interface InternalLot {
  tx: StockTransaction;
  initialQty: number;
  remainingQty: number;
  allocatedInSelectedMonth: number;
  batchNo: string;
  lotId: string;
  cartonNo: string;
  gradeCode: string;
  cropYear: string;
  originName: string;
  supplierName: string;
  poNumbers: string[];
  ajuNumbers: string[];
}

/**
 * Hamilton (Largest-Remainder) apportionment at 0.01 kg precision.
 * Prevents rounding drift from distorting small-share BOM components.
 */
function apportionWasteTargets(
  totalWasteQty: number,
  bomEntries: WasteBomEntry[]
): { normalizedShare: number; sharePct: number; targetQty: number }[] {
  const totalShare = bomEntries.reduce((s, b) => s + Math.max(0, b.shareRatio), 0) || 1;
  const totalCents = Math.max(0, Math.round(totalWasteQty * 100));

  const exactParts = bomEntries.map((b, idx) => {
    const normalizedShare = Math.max(0, b.shareRatio) / totalShare;
    const sharePct = Number((normalizedShare * 100).toFixed(2));
    const exactCents = totalCents * normalizedShare;
    const floorCents = Math.floor(exactCents + 1e-9);
    return {
      idx,
      normalizedShare,
      sharePct,
      floorCents,
      remainder: exactCents - floorCents,
    };
  });

  const allocatedCents = exactParts.reduce((s, p) => s + p.floorCents, 0);
  const diffCents = totalCents - allocatedCents;

  if (diffCents > 0) {
    const ranked = exactParts
      .slice()
      .sort((a, b) => {
        const cmp = b.remainder - a.remainder;
        if (Math.abs(cmp) > 1e-9) return cmp;
        return b.normalizedShare - a.normalizedShare;
      });
    for (let i = 0; i < diffCents && i < ranked.length; i++) {
      ranked[i].floorCents += 1;
    }
  }

  return exactParts.map((p) => ({
    normalizedShare: p.normalizedShare,
    sharePct: p.sharePct,
    targetQty: Number((p.floorCents / 100).toFixed(2)),
  }));
}

export function computeFifoTraceability(
  transactions: StockTransaction[],
  wasteRecords: WasteRecord[],
  references: ReferenceMaps,
  grades: MasterGrade[],
  items: StockItem[],
  wasteBoms: WasteBomEntry[],
  monthFilter?: string,
  _bomHierarchy?: CutragBomNode[]
): FifoTraceabilityResult {
  // Index inbound PO/AJU by itemCode + cropYear (and fallback by itemCode)
  const inboundByItemCy = new Map<string, { pos: Set<string>; ajus: Set<string> }>();
  const inboundByItem = new Map<string, { pos: Set<string>; ajus: Set<string> }>();

  for (const tx of transactions) {
    if (tx.reversed || tx.type !== 'STOCK_IN') continue;
    const cy = resolveTxCropYear(tx, references);
    if (!inboundByItem.has(tx.itemCode)) {
      inboundByItem.set(tx.itemCode, { pos: new Set(), ajus: new Set() });
    }
    if (tx.poNo) inboundByItem.get(tx.itemCode)!.pos.add(tx.poNo);
    if (tx.ajuNo) inboundByItem.get(tx.itemCode)!.ajus.add(tx.ajuNo);

    if (cy) {
      const key = `${tx.itemCode}::${cy}`;
      if (!inboundByItemCy.has(key)) {
        inboundByItemCy.set(key, { pos: new Set(), ajus: new Set() });
      }
      if (tx.poNo) inboundByItemCy.get(key)!.pos.add(tx.poNo);
      if (tx.ajuNo) inboundByItemCy.get(key)!.ajus.add(tx.ajuNo);
    }
  }

  // Perpetual FIFO pool up through active monthFilter so unconsumed prior-month WIP carries over
  // while prior-month wastes consume prior lots first (preventing double-counting).
  const prodTxs = transactions
    .filter((tx) => {
      if (tx.reversed || tx.type !== 'MOVE_TO_PRODUCTION') return false;
      if (monthFilter && tx.time.slice(0, 7) > monthFilter) return false;
      return true;
    })
    .slice()
    .sort((a, b) => {
      const cmp = a.time.localeCompare(b.time);
      return cmp !== 0 ? cmp : a.id - b.id;
    });

  const lots: InternalLot[] = prodTxs.map((tx) => {
    const parsed =
      tx.barcode && tx.barcode !== '-'
        ? parseBarcode(tx.barcode, references, grades, items)
        : null;
    const cy = resolveTxCropYear(tx, references) || '-';
    const pos = new Set<string>();
    const ajus = new Set<string>();
    if (tx.poNo) pos.add(tx.poNo);
    if (tx.ajuNo) ajus.add(tx.ajuNo);

    if (pos.size === 0 || ajus.size === 0) {
      const cyDocs = cy !== '-' ? inboundByItemCy.get(`${tx.itemCode}::${cy}`) : undefined;
      const fallbackDocs = inboundByItem.get(tx.itemCode);
      if (cyDocs) {
        if (pos.size === 0) cyDocs.pos.forEach((p) => pos.add(p));
        if (ajus.size === 0) cyDocs.ajus.forEach((a) => ajus.add(a));
      }
      if (fallbackDocs) {
        if (pos.size === 0) fallbackDocs.pos.forEach((p) => pos.add(p));
        if (ajus.size === 0) fallbackDocs.ajus.forEach((a) => ajus.add(a));
      }
    }

    const qty = Math.abs(tx.qtyDelta);
    const resolvedCarton = tx.cartonNo || parsed?.cartonNo || '-';
    const resolvedLotId =
      tx.lotId || (resolvedCarton !== '-' ? `LOT-${resolvedCarton}` : '-');
    const resolvedBatchNo = tx.batchNo || (cy !== '-' ? cy : '-');

    return {
      tx,
      initialQty: qty,
      remainingQty: qty,
      allocatedInSelectedMonth: 0,
      batchNo: resolvedBatchNo,
      lotId: resolvedLotId,
      cartonNo: resolvedCarton,
      gradeCode: tx.gradeCode || parsed?.gradeCode || '-',
      cropYear: cy,
      originName:
        parsed?.originName && parsed.originName !== '-'
          ? parsed.originName
          : 'Primary Stock',
      supplierName:
        parsed?.supplierName && parsed.supplierName !== '-'
          ? parsed.supplierName
          : 'Warehouse',
      poNumbers: Array.from(pos),
      ajuNumbers: Array.from(ajus),
    };
  });

  // Track total moved qty per item in active month (or overall if no monthFilter)
  const movedQtyByItem = new Map<string, number>();
  for (const lot of lots) {
    if (monthFilter && !lot.tx.time.startsWith(monthFilter)) continue;
    movedQtyByItem.set(
      lot.tx.itemCode,
      Number(((movedQtyByItem.get(lot.tx.itemCode) ?? 0) + lot.initialQty).toFixed(2))
    );
  }

  // Group BOM entries by wasteCode
  const bomByWaste = new Map<string, WasteBomEntry[]>();
  for (const b of wasteBoms) {
    if (!bomByWaste.has(b.wasteCode)) bomByWaste.set(b.wasteCode, []);
    bomByWaste.get(b.wasteCode)!.push(b);
  }

  // Process all waste records up through monthFilter chronologically (FIFO)
  const wastesToSimulate = wasteRecords
    .filter((w) => {
      if (!monthFilter) return true;
      return w.wasteDate.slice(0, 7) <= monthFilter;
    })
    .slice()
    .sort((a, b) => {
      const cmp = a.wasteDate.localeCompare(b.wasteDate);
      return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
    });

  const allocateFromLots = (
    targetItemCode: string,
    targetQty: number,
    wasteDate: string,
    isTargetPeriod: boolean,
    cropYearRef?: string,
    bomSharePct?: number,
    bomParentFallbackCode?: string
  ): { allocated: number; allocations: FifoAllocation[] } => {
    let remainingNeed = Number(targetQty.toFixed(2));
    const allocations: FifoAllocation[] = [];

    const matchesLot = (lot: InternalLot, strictCy: boolean) => {
      if (lot.tx.itemCode !== targetItemCode) return false;
      if (lot.remainingQty <= 0.0001) return false;
      const lotDate = lot.tx.time.slice(0, 10);
      if (wasteDate && lotDate > wasteDate) return false;
      if (strictCy && cropYearRef && lot.cropYear !== '-' && lot.cropYear !== cropYearRef) {
        return false;
      }
      return true;
    };

    const runPass = (strictCy: boolean) => {
      for (const lot of lots) {
        if (remainingNeed <= 0.0001) break;
        if (!matchesLot(lot, strictCy)) continue;
        const take = Number(Math.min(remainingNeed, lot.remainingQty).toFixed(2));
        if (take <= 0) continue;
        lot.remainingQty = Number((lot.remainingQty - take).toFixed(2));
        if (isTargetPeriod) {
          lot.allocatedInSelectedMonth = Number(
            (lot.allocatedInSelectedMonth + take).toFixed(2)
          );
        }
        remainingNeed = Number((remainingNeed - take).toFixed(2));
        allocations.push({
          txId: lot.tx.id,
          txTime: lot.tx.time,
          itemCode: lot.tx.itemCode,
          itemName: lot.tx.itemName,
          batchNo: lot.batchNo,
          lotId: lot.lotId,
          cartonNo: lot.cartonNo,
          barcode: lot.tx.barcode,
          gradeCode: lot.gradeCode,
          cropYear: lot.cropYear,
          originName: lot.originName,
          supplierName: lot.supplierName,
          poNumbers: lot.poNumbers,
          ajuNumbers: lot.ajuNumbers,
          allocatedQty: take,
          lotInitialQty: lot.initialQty,
          bomSharePct,
          bomParentFallbackCode,
        });
      }
    };

    runPass(true);
    if (remainingNeed > 0.0001 && cropYearRef) {
      runPass(false);
    }

    const allocated = Number((targetQty - remainingNeed).toFixed(2));
    return { allocated, allocations };
  };

  const traceRows: TraceRow[] = [];
  let totalWaste = 0;
  let totalTraced = 0;
  const impactedLotIds = new Set<number>();

  for (const waste of wastesToSimulate) {
    const isTargetPeriod = !monthFilter || waste.wasteDate.startsWith(monthFilter);
    if (isTargetPeriod) {
      totalWaste = Number((totalWaste + waste.wasteQty).toFixed(2));
    }
    const bomEntries = bomByWaste.get(waste.itemCode);

    if (bomEntries && bomEntries.length > 0) {
      const apportioned = apportionWasteTargets(waste.wasteQty, bomEntries);
      const bomBreakdown: BomBreakdownItem[] = [];
      const rowAllocations: FifoAllocation[] = [];
      let rowTraced = 0;

      bomEntries.forEach((b, idx) => {
        const { sharePct, targetQty } = apportioned[idx];
        const directRes = allocateFromLots(
          b.sourceItemCode,
          targetQty,
          waste.wasteDate,
          isTargetPeriod,
          waste.cropYearRef,
          sharePct
        );

        const partAllocated = directRes.allocated;
        const partAllocations = directRes.allocations;

        if (isTargetPeriod) {
          partAllocations.forEach((a) => {
            rowAllocations.push(a);
            impactedLotIds.add(a.txId);
          });
          rowTraced = Number((rowTraced + partAllocated).toFixed(2));

          bomBreakdown.push({
            sourceItemCode: b.sourceItemCode,
            sourceItemName: b.sourceItemName,
            processName: b.processName,
            movedQtyInMonth: movedQtyByItem.get(b.sourceItemCode) ?? 0,
            sharePct,
            targetWasteQty: targetQty,
            tracedQty: partAllocated,
          });
        }
      });

      if (isTargetPeriod) {
        const unallocatedQty = Number(Math.max(0, waste.wasteQty - rowTraced).toFixed(2));
        totalTraced = Number((totalTraced + rowTraced).toFixed(2));
        const status: TraceRow['status'] =
          unallocatedQty <= 0.01
            ? 'TRACED'
            : rowTraced > 0
            ? 'PARTIAL'
            : 'UNTRACED';

        traceRows.push({
          waste,
          tracedQty: rowTraced,
          unallocatedQty,
          status,
          bomExploded: true,
          bomBreakdown,
          allocations: rowAllocations,
        });
      }
    } else {
      // Direct FIFO allocation on waste.itemCode
      const res = allocateFromLots(
        waste.itemCode,
        waste.wasteQty,
        waste.wasteDate,
        isTargetPeriod,
        waste.cropYearRef
      );
      if (isTargetPeriod) {
        res.allocations.forEach((a) => impactedLotIds.add(a.txId));
        const unallocatedQty = Number(Math.max(0, waste.wasteQty - res.allocated).toFixed(2));
        totalTraced = Number((totalTraced + res.allocated).toFixed(2));
        const status: TraceRow['status'] =
          unallocatedQty <= 0.01
            ? 'TRACED'
            : res.allocated > 0
            ? 'PARTIAL'
            : 'UNTRACED';

        traceRows.push({
          waste,
          tracedQty: res.allocated,
          unallocatedQty,
          status,
          allocations: res.allocations,
        });
      }
    }
  }

  const totalUnallocated = Number(Math.max(0, totalWaste - totalTraced).toFixed(2));

  const visibleLots = lots.filter((lot) => {
    if (!monthFilter) return true;
    return lot.tx.time.startsWith(monthFilter) || lot.allocatedInSelectedMonth > 0;
  });

  const lotSummaries: LotSummary[] = visibleLots.map((lot) => {
    const allocatedWasteQty = Number((lot.initialQty - lot.remainingQty).toFixed(2));
    const status: LotSummary['status'] =
      allocatedWasteQty <= 0.001
        ? 'CLEAN'
        : lot.remainingQty <= 0.001
        ? 'FULLY_CONSUMED'
        : 'PARTIAL_WASTE';

    return {
      txId: lot.tx.id,
      txTime: lot.tx.time,
      itemCode: lot.tx.itemCode,
      itemName: lot.tx.itemName,
      batchNo: lot.batchNo,
      lotId: lot.lotId,
      cartonNo: lot.cartonNo,
      barcode: lot.tx.barcode,
      cropYear: lot.cropYear,
      poNumbers: lot.poNumbers,
      ajuNumbers: lot.ajuNumbers,
      initialQty: lot.initialQty,
      allocatedWasteQty,
      remainingQty: lot.remainingQty,
      status,
    };
  });

  return {
    totalWaste,
    totalTraced,
    totalUnallocated,
    impactedCartonsCount: impactedLotIds.size,
    traceRows,
    lotSummaries,
  };
}
