import {
  CutragBomNode,
  MasterGrade,
  ProcessStage,
  ReferenceMaps,
  RevisionRequest,
  SecondaryBomEntry,
  SecondaryProductionRecord,
  StockItem,
  StockTransaction,
  WasteBomEntry,
  WasteRecord,
} from '../types/wms';
import { getFgNonPackagingBreakdown } from '../data/secondarySapBoms';
import {
  computeSlocBalances,
  isDustCategoryItem,
  parseBarcode,
  resolveTxCropYear,
} from './barcode';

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

export interface SecondaryTraceLink {
  fgCode: string;
  fgName: string;
  viaCutRagCode: string;
  viaCutRagName: string;
  viaPrimaryPpgNo?: string;
  viaPrimaryProdOrder?: string;
  stdWastePct?: number;
}

export interface PrimaryGrLotSummary {
  txId: number;
  prodDate: string;
  itemCode: string;
  itemName: string;
  ppgNo: string;
  prodOrder: string;
  batchNo: string;
  sapStorageLocation: string;
  grQtyKg: number;
  consumedBySecondaryKg: number;
  remainingKg: number;
  linkedFgCodes: string[];
}

export interface TobaccoMaterialSource {
  itemCode: string;
  itemName: string;
  ratioPct: number;
  lotIds: string[];
  batchNos: string[];
  cropYears: string[];
  poNumbers: string[];
  ajuNumbers: string[];
}

export interface SecondaryBridgeSummary {
  id: string;
  prodDate: string;
  prodOrder: string;
  batchNo: string;
  fgCode: string;
  fgName: string;
  fgQty: number;
  fgUom: string;
  cutRagCode: string;
  cutRagName: string;
  cutRagConsumedKg: number;
  primaryPpgNo: string;
  primaryProdOrder: string;
  primaryGrDate: string;
  sharedWasteCodes: string[];
  tobaccoMaterials: TobaccoMaterialSource[];
  linkedPoAju: string[];
  status: 'CONNECTED' | 'PARTIAL_LINK' | 'UNLINKED';
}

export interface TraceRow {
  waste: WasteRecord;
  processStage: ProcessStage;
  tracedQty: number;
  unallocatedQty: number;
  status: 'TRACED' | 'PARTIAL' | 'UNTRACED';
  bomExploded?: boolean;
  bomBreakdown?: BomBreakdownItem[];
  secondaryLinks?: SecondaryTraceLink[];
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

export interface FifoQuotaItemSummary {
  itemCode: string;
  itemName: string;
  availableQuotaKg: number;
  consumedWasteKg: number;
  remainingQuotaKg: number;
  overQuotaKg: number;
  utilizationPct: number;
  lotCount: number;
  status: 'WITHIN_QUOTA' | 'NEAR_LIMIT' | 'OVER_QUOTA';
}

export interface FifoTraceabilityResult {
  totalWaste: number;
  totalTraced: number;
  totalUnallocated: number;
  primaryWasteTotalKg: number;
  secondaryWasteTotalKg: number;
  impactedCartonsCount: number;
  traceRows: TraceRow[];
  lotSummaries: LotSummary[];
  fifoQuotas: FifoQuotaItemSummary[];
  primaryGrLots: PrimaryGrLotSummary[];
  secondaryBridges: SecondaryBridgeSummary[];
  quotaTotals: {
    availableQuotaKg: number;
    consumedWasteKg: number;
    remainingQuotaKg: number;
    overQuotaKg: number;
    utilizationPct: number;
  };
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

function resolveWasteStage(waste: WasteRecord): ProcessStage {
  if (waste.processStage === 'PRIMARY' || waste.processStage === 'SECONDARY') {
    return waste.processStage;
  }
  if (waste.finishedGoodCode) {
    return 'SECONDARY';
  }
  if (/(secondary|maker|packer|finish\s*good|cigarette|esse)/i.test(waste.lineOrReason || '')) {
    return 'SECONDARY';
  }
  return 'PRIMARY';
}

function extractPpgFromTx(tx: StockTransaction): string {
  if (tx.ppgNo) return tx.ppgNo;
  const lotMatch = (tx.lotId || '').match(/^([A-Z]\d{6})-/i);
  if (lotMatch) return lotMatch[1].toUpperCase();
  const batchMatch = (tx.batchNo || '').match(/\(([A-Z]\d{6})\)/i);
  if (batchMatch) return batchMatch[1].toUpperCase();
  return tx.lotId || '-';
}

export function computeFifoTraceability(
  transactions: StockTransaction[],
  wasteRecords: WasteRecord[],
  references: ReferenceMaps,
  grades: MasterGrade[],
  items: StockItem[],
  wasteBoms: WasteBomEntry[],
  monthFilter?: string,
  bomHierarchy?: CutragBomNode[],
  secondaryBoms: SecondaryBomEntry[] = [],
  secondaryGrRecords: SecondaryProductionRecord[] = []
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

  // Collect Primary GR Produksi Lots (Cut Rag, DIET, Toast from SAP/MES GR)
  const itemByCode = new Map(items.map((it) => [it.code, it]));
  const primaryGrPool = transactions
    .filter((tx) => {
      if (tx.reversed || tx.type !== 'STOCK_IN') return false;
      if (monthFilter && tx.time.slice(0, 7) > monthFilter) return false;
      const itemCat = (itemByCode.get(tx.itemCode)?.category || '').toUpperCase();
      const isPrimaryProdCategory =
        itemCat.includes('CUTRAG') ||
        itemCat === 'DIET' ||
        itemCat === 'TOAST';
      const isSapOrMesProd =
        tx.processStage === 'PRIMARY' ||
        Boolean(tx.ppgNo) ||
        /\[(SAP|MES)\]/i.test(tx.note) ||
        /MES\/SAP Semi-Product/i.test(tx.note);
      return isPrimaryProdCategory && isSapOrMesProd;
    })
    .slice()
    .sort((a, b) => {
      const cmp = a.time.localeCompare(b.time);
      return cmp !== 0 ? cmp : a.id - b.id;
    })
    .map((tx) => ({
      tx,
      prodDate: tx.time.slice(0, 10),
      itemCode: tx.itemCode,
      itemName: tx.itemName,
      ppgNo: extractPpgFromTx(tx),
      prodOrder: tx.poNo || '-',
      batchNo: tx.batchNo || '-',
      sapStorageLocation: tx.toLocation || '7100',
      grQtyKg: Math.abs(tx.qtyDelta),
      remainingKg: Math.abs(tx.qtyDelta),
      consumedBySecondaryKg: 0,
      linkedFgCodes: new Set<string>(),
    }));

  // Index Raw Leaf docs & Tobacco Materials per Cut Rag via BOM raw leaves + FIFO lots
  const rawMaterialNodesAll = (bomHierarchy ?? []).filter(
    (n) => !n.isGroupHeader && !n.isWaste && n.uom === 'KG' && n.nodeType === 'RAW_MATERIAL'
  );
  const lotsByItemCode = new Map<string, InternalLot[]>();
  for (const lot of lots) {
    const arr = lotsByItemCode.get(lot.tx.itemCode) ?? [];
    arr.push(lot);
    lotsByItemCode.set(lot.tx.itemCode, arr);
  }

  const getTobaccoMaterialsForCutRag = (cutRagCode: string): TobaccoMaterialSource[] => {
    const exactNodes = rawMaterialNodesAll.filter((n) => n.fgCode === cutRagCode);
    const nodesToUse = exactNodes.length > 0 ? exactNodes : rawMaterialNodesAll;
    const totalRatio =
      nodesToUse.reduce((s, n) => s + Math.max(0, n.ratioPer100KgPct), 0) || 1;
    const byMaterial = new Map<string, TobaccoMaterialSource>();

    for (const n of nodesToUse) {
      const matchedLots = lotsByItemCode.get(n.componentCode) ?? [];
      const cur = byMaterial.get(n.componentCode) ?? {
        itemCode: n.componentCode,
        itemName: n.description,
        ratioPct: 0,
        lotIds: [],
        batchNos: [],
        cropYears: [],
        poNumbers: [],
        ajuNumbers: [],
      };
      cur.ratioPct = Number(
        (cur.ratioPct + (Math.max(0, n.ratioPer100KgPct) / totalRatio) * 100).toFixed(2)
      );
      for (const l of matchedLots) {
        if (l.lotId && l.lotId !== '-' && !cur.lotIds.includes(l.lotId)) {
          cur.lotIds.push(l.lotId);
        }
        if (l.batchNo && l.batchNo !== '-' && !cur.batchNos.includes(l.batchNo)) {
          cur.batchNos.push(l.batchNo);
        }
        if (l.cropYear && l.cropYear !== '-' && !cur.cropYears.includes(l.cropYear)) {
          cur.cropYears.push(l.cropYear);
        }
        l.poNumbers.forEach((p) => {
          if (!cur.poNumbers.includes(p)) cur.poNumbers.push(p);
        });
        l.ajuNumbers.forEach((a) => {
          if (!cur.ajuNumbers.includes(a)) cur.ajuNumbers.push(a);
        });
      }
      byMaterial.set(n.componentCode, cur);
    }

    return Array.from(byMaterial.values()).sort((a, b) => b.ratioPct - a.ratioPct);
  };

  // Bridge Secondary Production GR -> Primary Cut Rag GR FIFO
  const secGrSorted = secondaryGrRecords
    .filter((rec) => !monthFilter || rec.prodDate.slice(0, 7) <= monthFilter)
    .slice()
    .sort((a, b) => a.prodDate.localeCompare(b.prodDate) || a.id.localeCompare(b.id));

  const secondaryBridges: SecondaryBridgeSummary[] = secGrSorted.map((rec) => {
    let remainingNeed = rec.cutRagConsumedKg;
    const matchedPpgs: string[] = [];
    const matchedOrders: string[] = [];
    const matchedDates: string[] = [];

    const takeFromPrimaryPool = (preferExact: boolean) => {
      for (const pLot of primaryGrPool) {
        if (remainingNeed <= 0.01) break;
        if (pLot.itemCode !== rec.cutRagCode || pLot.remainingKg <= 0.01) continue;
        if (pLot.prodDate > rec.prodDate) continue;
        if (preferExact) {
          const matchPpg = rec.primaryPpgNo && pLot.ppgNo === rec.primaryPpgNo;
          const matchOrd = rec.primaryProdOrder && pLot.prodOrder === rec.primaryProdOrder;
          if (!matchPpg && !matchOrd) continue;
        }
        const take = Number(Math.min(remainingNeed, pLot.remainingKg).toFixed(2));
        if (take <= 0) continue;
        pLot.remainingKg = Number((pLot.remainingKg - take).toFixed(2));
        pLot.consumedBySecondaryKg = Number((pLot.consumedBySecondaryKg + take).toFixed(2));
        pLot.linkedFgCodes.add(rec.fgCode);
        remainingNeed = Number((remainingNeed - take).toFixed(2));
        if (pLot.ppgNo && pLot.ppgNo !== '-' && !matchedPpgs.includes(pLot.ppgNo)) {
          matchedPpgs.push(pLot.ppgNo);
        }
        if (pLot.prodOrder && pLot.prodOrder !== '-' && !matchedOrders.includes(pLot.prodOrder)) {
          matchedOrders.push(pLot.prodOrder);
        }
        if (!matchedDates.includes(pLot.prodDate)) {
          matchedDates.push(pLot.prodDate);
        }
      }
    };

    if (rec.primaryPpgNo || rec.primaryProdOrder) {
      takeFromPrimaryPool(true);
    }
    if (remainingNeed > 0.01) {
      takeFromPrimaryPool(false);
    }

    const sharedWasteCodes = Array.from(
      new Set(
        secondaryBoms
          .filter((b) => b.fgCode === rec.fgCode && b.cutRagCode === rec.cutRagCode)
          .map((b) => `${b.wasteName} (${b.wasteCode})`)
      )
    );
    const tobaccoMaterials = getTobaccoMaterialsForCutRag(rec.cutRagCode);
    const docSet = new Set<string>();
    tobaccoMaterials.forEach((tm) => {
      tm.poNumbers.forEach((p) => docSet.add(`PO:${p}`));
      tm.ajuNumbers.forEach((a) => docSet.add(`AJU:${a}`));
    });
    const linkedPoAju = Array.from(docSet).slice(0, 8);
    const status: SecondaryBridgeSummary['status'] =
      remainingNeed <= 0.01
        ? 'CONNECTED'
        : matchedPpgs.length > 0 || matchedOrders.length > 0
        ? 'PARTIAL_LINK'
        : 'UNLINKED';

    return {
      id: rec.id,
      prodDate: rec.prodDate,
      prodOrder: rec.prodOrder,
      batchNo: rec.batchNo,
      fgCode: rec.fgCode,
      fgName: rec.fgName,
      fgQty: rec.fgQty,
      fgUom: rec.fgUom,
      cutRagCode: rec.cutRagCode,
      cutRagName: rec.cutRagName,
      cutRagConsumedKg: rec.cutRagConsumedKg,
      primaryPpgNo: matchedPpgs.join(', ') || rec.primaryPpgNo || '-',
      primaryProdOrder: matchedOrders.join(', ') || rec.primaryProdOrder || '-',
      primaryGrDate: matchedDates.join(', ') || '-',
      sharedWasteCodes,
      tobaccoMaterials,
      linkedPoAju,
      status,
    };
  });

  const primaryGrLots: PrimaryGrLotSummary[] = primaryGrPool.map((p) => ({
    txId: p.tx.id,
    prodDate: p.prodDate,
    itemCode: p.itemCode,
    itemName: p.itemName,
    ppgNo: p.ppgNo,
    prodOrder: p.prodOrder,
    batchNo: p.batchNo,
    sapStorageLocation: p.sapStorageLocation,
    grQtyKg: p.grQtyKg,
    consumedBySecondaryKg: p.consumedBySecondaryKg,
    remainingKg: p.remainingKg,
    linkedFgCodes: Array.from(p.linkedFgCodes),
  }));

  const traceRows: TraceRow[] = [];
  let totalWaste = 0;
  let totalTraced = 0;
  let primaryWasteTotalKg = 0;
  let secondaryWasteTotalKg = 0;
  const impactedLotIds = new Set<number>();

  // Helper: collect fallback raw materials from bomHierarchy if a dust code isn't in wasteBoms
  const rawMaterialNodesFallback = (bomHierarchy ?? []).filter(
    (n) => !n.isGroupHeader && !n.isWaste && n.uom === 'KG' && n.nodeType === 'RAW_MATERIAL'
  );

  for (const waste of wastesToSimulate) {
    const processStage = resolveWasteStage(waste);
    const isTargetPeriod = !monthFilter || waste.wasteDate.startsWith(monthFilter);
    if (isTargetPeriod) {
      totalWaste = Number((totalWaste + waste.wasteQty).toFixed(2));
      if (processStage === 'SECONDARY') {
        secondaryWasteTotalKg = Number((secondaryWasteTotalKg + waste.wasteQty).toFixed(2));
      } else {
        primaryWasteTotalKg = Number((primaryWasteTotalKg + waste.wasteQty).toFixed(2));
      }
    }

    // Resolve Secondary Finish Product -> Primary Cut Rag links when Secondary stage
    const secondaryLinks: SecondaryTraceLink[] = [];
    if (processStage === 'SECONDARY') {
      const matchedSecBoms = secondaryBoms.filter(
        (b) =>
          b.wasteCode === waste.itemCode &&
          (!waste.finishedGoodCode || b.fgCode === waste.finishedGoodCode)
      );
      const seenLinks = new Set<string>();
      for (const sb of matchedSecBoms) {
        const linkedPrimaryLot = primaryGrPool.find(
          (p) =>
            p.itemCode === sb.cutRagCode &&
            (!waste.ppgNoRef || p.ppgNo === waste.ppgNoRef) &&
            p.prodDate <= waste.wasteDate
        );
        const linkKey = `${sb.fgCode}::${sb.cutRagCode}`;
        if (!seenLinks.has(linkKey)) {
          seenLinks.add(linkKey);
          secondaryLinks.push({
            fgCode: sb.fgCode,
            fgName: sb.fgName,
            viaCutRagCode: sb.cutRagCode,
            viaCutRagName: sb.cutRagName,
            viaPrimaryPpgNo: linkedPrimaryLot?.ppgNo || waste.ppgNoRef,
            viaPrimaryProdOrder: linkedPrimaryLot?.prodOrder,
            stdWastePct: sb.stdWastePct,
          });
        }
      }

      if (secondaryLinks.length === 0 && (waste.cutRagCodeRef || waste.ppgNoRef || waste.finishedGoodCode)) {
        const fgBreakdownFallback = waste.finishedGoodCode
          ? getFgNonPackagingBreakdown(waste.finishedGoodCode, waste.wasteQty)
          : null;
        const refCutRagCode =
          waste.cutRagCodeRef || fgBreakdownFallback?.cutRagCode || '1000051968';
        const linkedPrimaryLot = primaryGrPool.find(
          (p) =>
            p.itemCode === refCutRagCode &&
            (!waste.ppgNoRef || p.ppgNo === waste.ppgNoRef) &&
            p.prodDate <= waste.wasteDate
        );
        const cutRagItem = itemByCode.get(refCutRagCode);
        secondaryLinks.push({
          fgCode: waste.finishedGoodCode || '-',
          fgName:
            waste.finishedGoodName ||
            fgBreakdownFallback?.fg.fgName ||
            waste.finishedGoodCode ||
            'Secondary Finish Product',
          viaCutRagCode: refCutRagCode,
          viaCutRagName:
            linkedPrimaryLot?.itemName ||
            fgBreakdownFallback?.cutRagName ||
            cutRagItem?.name ||
            refCutRagCode,
          viaPrimaryPpgNo: linkedPrimaryLot?.ppgNo || waste.ppgNoRef,
          viaPrimaryProdOrder: linkedPrimaryLot?.prodOrder,
        });
      }
    }

    // Secondary composite non-packaging wastes (e.g. 1000056454 WASTE_CIG. AVAL_RECLAIM)
    // contain both Cut-Rag Tobacco (~70%) and Non-Packaging NTM (~30% Paper/Filter/Tipping/Glue).
    const matchedSecBomForRatio =
      processStage === 'SECONDARY'
        ? secondaryBoms.find(
            (b) =>
              b.wasteCode === waste.itemCode &&
              (!waste.finishedGoodCode || b.fgCode === waste.finishedGoodCode)
          )
        : undefined;
    let tobaccoShareRatio =
      matchedSecBomForRatio?.cutRagShareRatio &&
      matchedSecBomForRatio.cutRagShareRatio > 0 &&
      matchedSecBomForRatio.cutRagShareRatio < 0.999
        ? matchedSecBomForRatio.cutRagShareRatio
        : 1;
    if (
      tobaccoShareRatio >= 0.999 &&
      waste.itemCode === '1000056454' &&
      waste.finishedGoodCode
    ) {
      const bd = getFgNonPackagingBreakdown(waste.finishedGoodCode, waste.wasteQty);
      if (bd && bd.cutRagSharePct > 0 && bd.cutRagSharePct < 100) {
        tobaccoShareRatio = Number((bd.cutRagSharePct / 100).toFixed(4));
      }
    }
    const effectiveTobaccoTargetKg = Number(
      (waste.wasteQty * tobaccoShareRatio).toFixed(2)
    );

    let bomEntries = bomByWaste.get(waste.itemCode);
    if ((!bomEntries || bomEntries.length === 0) && processStage === 'SECONDARY' && rawMaterialNodesFallback.length > 0) {
      // Fall back to Raw Material share in Primary BOM so any shared dust traces to Raw Leaf FIFO lots
      const targetCutRagCode = secondaryLinks[0]?.viaCutRagCode;
      const matchingRawNodes = targetCutRagCode
        ? rawMaterialNodesFallback.filter((n) => n.fgCode === targetCutRagCode)
        : [];
      const activeRawNodes =
        matchingRawNodes.length > 0 ? matchingRawNodes : rawMaterialNodesFallback;
      const totalRawKg = activeRawNodes.reduce((s, n) => s + n.compQtyPer100Kg, 0) || 1;
      bomEntries = activeRawNodes.map((n, idx) => ({
        id: `sec-fallback-${idx}-${n.componentCode}`,
        finishedGoodCode: waste.finishedGoodCode || n.fgCode,
        finishedGoodName: waste.finishedGoodName || n.fgName,
        wasteCode: waste.itemCode,
        wasteName: waste.itemName,
        processName: `Secondary → Cut Rag (${targetCutRagCode || n.fgCode})`,
        sourceItemCode: n.componentCode,
        sourceItemName: n.description,
        bomQty: n.compQtyPer100Kg,
        shareRatio: Number((n.compQtyPer100Kg / totalRawKg).toFixed(6)),
      }));
    }

    if (bomEntries && bomEntries.length > 0) {
      const apportioned = apportionWasteTargets(effectiveTobaccoTargetKg, bomEntries);
      const bomBreakdown: BomBreakdownItem[] = [];
      const rowAllocations: FifoAllocation[] = [];
      let rowTraced = 0;

      bomEntries.forEach((b, idx) => {
        const { sharePct, targetQty } = apportioned[idx];
        const viaParent =
          processStage === 'SECONDARY' && secondaryLinks.length > 0
            ? `${secondaryLinks[0].fgCode} → ${secondaryLinks[0].viaCutRagCode}`
            : undefined;
        const directRes = allocateFromLots(
          b.sourceItemCode,
          targetQty,
          waste.wasteDate,
          isTargetPeriod,
          waste.cropYearRef,
          sharePct,
          viaParent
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
            processName:
              processStage === 'SECONDARY' && secondaryLinks.length > 0
                ? tobaccoShareRatio < 0.999
                  ? `Secondary ${secondaryLinks[0].fgCode} · Cut Rag ${secondaryLinks[0].viaCutRagCode} (${Number(
                      (tobaccoShareRatio * 100).toFixed(2)
                    )}% Non-Pkg)`
                  : `Secondary ${secondaryLinks[0].fgCode} · Cut Rag ${secondaryLinks[0].viaCutRagCode}`
                : b.processName,
            movedQtyInMonth: movedQtyByItem.get(b.sourceItemCode) ?? 0,
            sharePct,
            targetWasteQty: targetQty,
            tracedQty: partAllocated,
            tracedViaParentCode: viaParent,
          });
        }
      });

      if (isTargetPeriod) {
        const unallocatedQty = Number(
          Math.max(0, effectiveTobaccoTargetKg - rowTraced).toFixed(2)
        );
        totalTraced = Number((totalTraced + rowTraced).toFixed(2));
        const status: TraceRow['status'] =
          unallocatedQty <= 0.01
            ? 'TRACED'
            : rowTraced > 0
            ? 'PARTIAL'
            : 'UNTRACED';

        traceRows.push({
          waste,
          processStage,
          tracedQty: rowTraced,
          unallocatedQty,
          status,
          bomExploded: true,
          bomBreakdown,
          secondaryLinks: secondaryLinks.length > 0 ? secondaryLinks : undefined,
          allocations: rowAllocations,
        });
      }
    } else {
      // Direct FIFO allocation on waste.itemCode
      const res = allocateFromLots(
        waste.itemCode,
        effectiveTobaccoTargetKg,
        waste.wasteDate,
        isTargetPeriod,
        waste.cropYearRef
      );
      if (isTargetPeriod) {
        res.allocations.forEach((a) => impactedLotIds.add(a.txId));
        const unallocatedQty = Number(
          Math.max(0, effectiveTobaccoTargetKg - res.allocated).toFixed(2)
        );
        totalTraced = Number((totalTraced + res.allocated).toFixed(2));
        const status: TraceRow['status'] =
          unallocatedQty <= 0.01
            ? 'TRACED'
            : res.allocated > 0
            ? 'PARTIAL'
            : 'UNTRACED';

        traceRows.push({
          waste,
          processStage,
          tracedQty: res.allocated,
          unallocatedQty,
          status,
          secondaryLinks: secondaryLinks.length > 0 ? secondaryLinks : undefined,
          allocations: res.allocations,
        });
      }
    }
  }

  const totalUnallocated = Number(
    traceRows.reduce((s, r) => s + Math.max(0, r.unallocatedQty), 0).toFixed(2)
  );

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

  const quotaMap = new Map<
    string,
    { itemName: string; availableQuotaKg: number; consumedWasteKg: number; overQuotaKg: number; lotCount: number }
  >();

  for (const lot of lots) {
    const cur = quotaMap.get(lot.tx.itemCode) ?? {
      itemName: lot.tx.itemName,
      availableQuotaKg: 0,
      consumedWasteKg: 0,
      overQuotaKg: 0,
      lotCount: 0,
    };
    const allocatedFromLot = Number((lot.initialQty - lot.remainingQty).toFixed(2));
    cur.availableQuotaKg = Number((cur.availableQuotaKg + lot.initialQty).toFixed(2));
    cur.consumedWasteKg = Number((cur.consumedWasteKg + allocatedFromLot).toFixed(2));
    cur.lotCount += 1;
    quotaMap.set(lot.tx.itemCode, cur);
  }

  for (const row of traceRows) {
    if (row.unallocatedQty <= 0.01) continue;
    if (row.bomBreakdown && row.bomBreakdown.length > 0) {
      for (const part of row.bomBreakdown) {
        const shortfall = Number(Math.max(0, part.targetWasteQty - part.tracedQty).toFixed(2));
        if (shortfall <= 0.01) continue;
        const cur = quotaMap.get(part.sourceItemCode) ?? {
          itemName: part.sourceItemName,
          availableQuotaKg: 0,
          consumedWasteKg: 0,
          overQuotaKg: 0,
          lotCount: 0,
        };
        cur.overQuotaKg = Number((cur.overQuotaKg + shortfall).toFixed(2));
        quotaMap.set(part.sourceItemCode, cur);
      }
    } else {
      const cur = quotaMap.get(row.waste.itemCode) ?? {
        itemName: row.waste.itemName,
        availableQuotaKg: 0,
        consumedWasteKg: 0,
        overQuotaKg: 0,
        lotCount: 0,
      };
      cur.overQuotaKg = Number((cur.overQuotaKg + row.unallocatedQty).toFixed(2));
      quotaMap.set(row.waste.itemCode, cur);
    }
  }

  const fifoQuotas: FifoQuotaItemSummary[] = Array.from(quotaMap.entries())
    .map(([itemCode, q]) => {
      const remainingQuotaKg = Number(Math.max(0, q.availableQuotaKg - q.consumedWasteKg).toFixed(2));
      const totalRequested = q.consumedWasteKg + q.overQuotaKg;
      const utilizationPct =
        q.availableQuotaKg > 0
          ? Number(((totalRequested / q.availableQuotaKg) * 100).toFixed(1))
          : totalRequested > 0
          ? 100
          : 0;
      const status: FifoQuotaItemSummary['status'] =
        q.overQuotaKg > 0.01
          ? 'OVER_QUOTA'
          : utilizationPct >= 80
          ? 'NEAR_LIMIT'
          : 'WITHIN_QUOTA';
      return {
        itemCode,
        itemName: q.itemName,
        availableQuotaKg: q.availableQuotaKg,
        consumedWasteKg: q.consumedWasteKg,
        remainingQuotaKg,
        overQuotaKg: q.overQuotaKg,
        utilizationPct,
        lotCount: q.lotCount,
        status,
      };
    })
    .sort((a, b) => b.utilizationPct - a.utilizationPct || b.consumedWasteKg - a.consumedWasteKg);

  const totalAvailQuota = Number(
    fifoQuotas.reduce((s, q) => s + q.availableQuotaKg, 0).toFixed(2)
  );
  const totalConsumedQuota = Number(
    fifoQuotas.reduce((s, q) => s + q.consumedWasteKg, 0).toFixed(2)
  );
  const totalRemainQuota = Number(
    fifoQuotas.reduce((s, q) => s + q.remainingQuotaKg, 0).toFixed(2)
  );
  const totalOverQuota = Number(
    fifoQuotas.reduce((s, q) => s + q.overQuotaKg, 0).toFixed(2)
  );

  return {
    totalWaste,
    totalTraced,
    totalUnallocated,
    primaryWasteTotalKg,
    secondaryWasteTotalKg,
    impactedCartonsCount: impactedLotIds.size,
    traceRows,
    lotSummaries,
    fifoQuotas,
    primaryGrLots,
    secondaryBridges,
    quotaTotals: {
      availableQuotaKg: totalAvailQuota,
      consumedWasteKg: totalConsumedQuota,
      remainingQuotaKg: totalRemainQuota,
      overQuotaKg: totalOverQuota,
      utilizationPct:
        totalAvailQuota > 0
          ? Number((((totalConsumedQuota + totalOverQuota) / totalAvailQuota) * 100).toFixed(1))
          : 0,
    },
  };
}

/**
 * Matches transactions explicitly originating from Secondary Dust / Secondary Waste uploads.
 */
export function isSecondaryDustTransaction(tx: StockTransaction): boolean {
  if (tx.processStage === 'SECONDARY') return true;
  const hay = `${tx.note} ${tx.docRef ?? ''} ${tx.lotId ?? ''}`;
  return /secondary|sec[\s_-]|dst-sec/i.test(hay);
}

/**
 * Matches all transactions relevant to Secondary Workspace approvals & revisions:
 * Secondary-tagged uploads as well as 8100 Dust/Scrap ledger movements connected to Primary.
 */
export function isSecondaryScopeTransaction(
  tx: StockTransaction,
  itemCategory?: string
): boolean {
  if (isSecondaryDustTransaction(tx)) return true;
  if (tx.toLocation === '8100' || tx.fromLocation === '8100') return true;
  if (itemCategory && itemCategory.toUpperCase() === 'DUST') return true;
  return false;
}

/**
 * Matches RevisionRequest entries relevant to Secondary Workspace.
 */
export function isSecondaryScopeRevision(
  rev: RevisionRequest,
  txMap: Map<number, StockTransaction>,
  itemCatMap?: Map<string, string>
): boolean {
  const tx = txMap.get(rev.txId);
  if (tx) {
    const cat = itemCatMap?.get(tx.itemCode);
    if (isSecondaryScopeTransaction(tx, cat)) return true;
  }
  const hay = `${rev.reason} ${rev.proposedNote ?? ''} ${rev.originalNote} ${rev.proposedLotId ?? ''}`;
  return /secondary|dust|ntm|8100|dst-sec|\[sec\]/i.test(hay);
}

/**
 * Pure deterministic date-age calculation relative to explicit reference date (YYYY-MM-DD).
 * Avoids impure render-time Date.now() jitter when refDateStr is supplied from dataset max date.
 */
export function calcDaysAge(dateStr: string, refDateStr?: string): number {
  const d1 = (dateStr || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d1)) return 0;
  const d2 =
    refDateStr && /^\d{4}-\d{2}-\d{2}$/.test(refDateStr.slice(0, 10))
      ? refDateStr.slice(0, 10)
      : d1;
  const t1 = Date.parse(`${d1}T00:00:00Z`);
  const t2 = Date.parse(`${d2}T00:00:00Z`);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 0;
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}

export interface TobaccoMassBalance {
  inboundGrKg: number;
  movedToProdKg: number;
  mesGiConsumedKg: number;
  shopFloorWip7100Kg: number;
  warehouseStorageKg: number;
  blockedStockKg: number;
  dust8100Kg: number;
  outflowSalesDisposeKg: number;
  wasteTotalKg: number;
  wasteTracedKg: number;
  wasteUntracedKg: number;
  wasteTracedPct: number;
  remainingFifoQuotaKg: number;
  referenceDate: string;
}

export function computeTobaccoMassBalance(
  transactions: StockTransaction[],
  items: StockItem[],
  fifoResult: FifoTraceabilityResult,
  activeMonth: string
): TobaccoMassBalance {
  const activeTxs = transactions.filter((t) => !t.reversed);
  const monthTxs =
    !activeMonth || activeMonth === 'ALL'
      ? activeTxs
      : activeTxs.filter((t) => t.time.slice(0, 7) === activeMonth);

  const txAmount = (t: StockTransaction) =>
    Math.abs(t.transferQty ?? t.qtyDelta ?? 0);

  const inboundGrKg = Number(
    monthTxs
      .filter((t) => t.type === 'STOCK_IN')
      .reduce((s, t) => s + txAmount(t), 0)
      .toFixed(2)
  );
  const movedToProdKg = Number(
    monthTxs
      .filter((t) => t.type === 'MOVE_TO_PRODUCTION')
      .reduce((s, t) => s + txAmount(t), 0)
      .toFixed(2)
  );
  const mesGiConsumedKg = Number(
    monthTxs
      .filter((t) => t.type === 'GOODS_ISSUE_MES')
      .reduce((s, t) => s + txAmount(t), 0)
      .toFixed(2)
  );
  const outflowSalesDisposeKg = Number(
    monthTxs
      .filter((t) => t.type === 'STOCK_OUT')
      .reduce((s, t) => s + txAmount(t), 0)
      .toFixed(2)
  );

  // Live balances across locations via computeSlocBalances
  const blockedStockKg = Number(
    activeTxs
      .filter(
        (t) =>
          t.type === 'STOCK_IN' &&
          (t.blockStatus === 'BLOCKED' ||
            (t.isBlockStock && t.blockStatus !== 'RELEASED'))
      )
      .reduce((s, t) => s + txAmount(t), 0)
      .toFixed(2)
  );

  let warehouseStorageKg = 0;
  let dust8100Kg = 0;
  let shopFloorWip7100Kg = 0;

  for (const item of items) {
    const isDust = isDustCategoryItem(item);
    const sloc = computeSlocBalances(
      transactions,
      item.code,
      item.stock,
      isDust ? '8100' : '8000'
    );
    const chamberSum = Object.values(sloc.chambers).reduce((a, b) => a + b, 0);
    warehouseStorageKg += Math.max(0, chamberSum + sloc.warehouse8000);
    dust8100Kg += Math.max(0, sloc.warehouse8100);
    shopFloorWip7100Kg += Math.max(0, sloc.shopFloor7100);
  }

  let maxDate = '';
  for (const tx of activeTxs) {
    const d = tx.time.slice(0, 10);
    if (d > maxDate) maxDate = d;
  }
  for (const row of fifoResult.traceRows) {
    const d = (row.waste.wasteDate || '').slice(0, 10);
    if (d > maxDate) maxDate = d;
  }

  const wasteTracedPct =
    fifoResult.totalWaste > 0
      ? Number(((fifoResult.totalTraced / fifoResult.totalWaste) * 100).toFixed(1))
      : 100;

  return {
    inboundGrKg,
    movedToProdKg,
    mesGiConsumedKg,
    shopFloorWip7100Kg: Number(shopFloorWip7100Kg.toFixed(2)),
    warehouseStorageKg: Number(warehouseStorageKg.toFixed(2)),
    blockedStockKg,
    dust8100Kg: Number(dust8100Kg.toFixed(2)),
    outflowSalesDisposeKg,
    wasteTotalKg: fifoResult.totalWaste,
    wasteTracedKg: fifoResult.totalTraced,
    wasteUntracedKg: fifoResult.totalUnallocated,
    wasteTracedPct,
    remainingFifoQuotaKg: fifoResult.quotaTotals.remainingQuotaKg,
    referenceDate: maxDate || '2026-04-15',
  };
}

export interface TobaccoAuditChain {
  query: string;
  inboundReceipts: StockTransaction[];
  productionLots: LotSummary[];
  mesGiRecords: StockTransaction[];
  wasteRows: TraceRow[];
  secondaryBridges: SecondaryBridgeSummary[];
}

export function searchTobaccoAuditChain(
  query: string,
  transactions: StockTransaction[],
  fifoResult: FifoTraceabilityResult
): TobaccoAuditChain {
  const q = query.trim().toLowerCase();
  if (!q) {
    return {
      query: '',
      inboundReceipts: [],
      productionLots: [],
      mesGiRecords: [],
      wasteRows: [],
      secondaryBridges: [],
    };
  }

  const activeTxs = transactions.filter((t) => !t.reversed);
  const matchesStr = (...vals: (string | undefined | null)[]) =>
    vals.some((v) => v && v.toLowerCase().includes(q));

  const productionLots = fifoResult.lotSummaries.filter((l) =>
    matchesStr(
      l.lotId,
      l.batchNo,
      l.cartonNo,
      l.barcode,
      l.itemCode,
      l.itemName,
      ...l.poNumbers,
      ...l.ajuNumbers
    )
  );

  const wasteRows = fifoResult.traceRows.filter(
    (r) =>
      matchesStr(
        r.waste.batchRef,
        r.waste.itemCode,
        r.waste.itemName,
        r.waste.finishedGoodCode,
        r.waste.finishedGoodName,
        r.waste.lineOrReason
      ) ||
      r.allocations.some((a) =>
        matchesStr(
          a.lotId,
          a.batchNo,
          a.cartonNo,
          a.barcode,
          ...a.poNumbers,
          ...a.ajuNumbers
        )
      )
  );

  const matchedItemCodes = new Set<string>();
  const matchedPos = new Set<string>();
  const matchedAjus = new Set<string>();

  productionLots.forEach((l) => {
    matchedItemCodes.add(l.itemCode);
    l.poNumbers.forEach((p) => matchedPos.add(p.toLowerCase()));
    l.ajuNumbers.forEach((a) => matchedAjus.add(a.toLowerCase()));
  });
  wasteRows.forEach((w) => {
    w.allocations.forEach((a) => {
      matchedItemCodes.add(a.itemCode);
      a.poNumbers.forEach((p) => matchedPos.add(p.toLowerCase()));
      a.ajuNumbers.forEach((aj) => matchedAjus.add(aj.toLowerCase()));
    });
  });

  const inboundReceipts = activeTxs.filter(
    (t) =>
      t.type === 'STOCK_IN' &&
      (matchesStr(
        t.poNo,
        t.ajuNo,
        t.blNo,
        t.lotId,
        t.batchNo,
        t.itemCode,
        t.docRef,
        t.tmDocNo
      ) ||
        (t.poNo && matchedPos.has(t.poNo.toLowerCase())) ||
        (t.ajuNo && matchedAjus.has(t.ajuNo.toLowerCase())))
  );

  const mesGiRecords = activeTxs.filter(
    (t) =>
      t.type === 'GOODS_ISSUE_MES' &&
      (matchesStr(t.ppgNo, t.lotId, t.batchNo, t.itemCode, t.docRef, t.note) ||
        matchedItemCodes.has(t.itemCode))
  );

  const secondaryBridges = fifoResult.secondaryBridges.filter(
    (b) =>
      matchesStr(
        b.prodOrder,
        b.batchNo,
        b.fgCode,
        b.cutRagCode,
        b.primaryPpgNo,
        b.primaryProdOrder,
        ...b.linkedPoAju
      ) ||
      b.tobaccoMaterials.some((m) =>
        matchesStr(m.itemCode, ...m.lotIds, ...m.poNumbers, ...m.ajuNumbers)
      )
  );

  return {
    query: query.trim(),
    inboundReceipts: inboundReceipts.slice(0, 12),
    productionLots: productionLots.slice(0, 12),
    mesGiRecords: mesGiRecords.slice(0, 12),
    wasteRows: wasteRows.slice(0, 12),
    secondaryBridges: secondaryBridges.slice(0, 8),
  };
}

