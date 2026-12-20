import {
  ChamberCode,
  MasterGrade,
  ReferenceMaps,
  StockItem,
  StockStatus,
  StockTransaction,
  StorageLocationCode,
} from '../types/wms';

export const CHAMBER_CODES: ChamberCode[] = [
  'CHAMBER_1',
  'CHAMBER_2',
  'CHAMBER_3',
  'CHAMBER_4',
  'CHAMBER_5',
  'CHAMBER_6',
];

export const C48_BOX_WEIGHT_KG = 200;

export const CHAMBER_CAPACITIES: Record<
  ChamberCode,
  { maxBoxes: number; maxKg: number; label: string }
> = {
  CHAMBER_1: { maxBoxes: 1100, maxKg: 220000, label: 'Chamber 1' },
  CHAMBER_2: { maxBoxes: 1100, maxKg: 220000, label: 'Chamber 2' },
  CHAMBER_3: { maxBoxes: 1100, maxKg: 220000, label: 'Chamber 3' },
  CHAMBER_4: { maxBoxes: 1400, maxKg: 280000, label: 'Chamber 4' },
  CHAMBER_5: { maxBoxes: 1100, maxKg: 220000, label: 'Chamber 5' },
  CHAMBER_6: { maxBoxes: 600, maxKg: 120000, label: 'Chamber 6' },
};

export const SLOC_LABELS: Record<StorageLocationCode, string> = {
  CHAMBER_1: 'Chamber 1',
  CHAMBER_2: 'Chamber 2',
  CHAMBER_3: 'Chamber 3',
  CHAMBER_4: 'Chamber 4',
  CHAMBER_5: 'Chamber 5',
  CHAMBER_6: 'Chamber 6',
  '8000': 'Gudang Besar (8000)',
  '8100': 'Gudang Dust/Scrap (8100)',
  '7100': 'Shop Floor (7100)',
};

export function isChamberCode(loc?: string): loc is ChamberCode {
  return Boolean(loc && (CHAMBER_CODES as string[]).includes(loc));
}

export function normalizeChamberCode(
  loc?: string,
  fallback: ChamberCode = 'CHAMBER_1'
): ChamberCode {
  if (!loc) return fallback;
  const upper = loc.trim().toUpperCase().replace(/\s+/g, '_');
  if ((CHAMBER_CODES as string[]).includes(upper)) {
    return upper as ChamberCode;
  }
  const match = upper.match(/CHAMBER[_\s-]*([1-6])/);
  if (match) return `CHAMBER_${match[1]}` as ChamberCode;
  return fallback;
}

export function formatSlocLabel(loc?: string): string {
  if (!loc) return '-';
  if (loc in SLOC_LABELS) {
    return SLOC_LABELS[loc as StorageLocationCode];
  }
  return loc;
}

export interface SlocBalanceSummary {
  chambers: Record<ChamberCode, number>;
  chambersTotal: number;
  warehouse8000: number;
  warehouse8100: number;
  shopFloor7100: number;
  totalWarehouse: number;
}

export interface ParsedBarcode {
  valid: boolean;
  length: number;
  formatKey: '21' | '16' | '18' | 'reclaim' | 'dust' | 'invalid';
  errorReason?: 'length' | 'crop_year';
  originCode: string;
  originName: string;
  supplierCode: string;
  supplierName: string;
  typeCode: string;
  typeName: string;
  gradeCode: string;
  cropYearCode?: string;
  cropYearLabel?: string;
  cropOrDate: string;
  cartonNo: string;
  parsedWeight: number | null;
  matchedGrade: MasterGrade | null;
  matchedItem: StockItem | null;
  finalQty: number;
}

export function parseBarcode(
  rawInput: string,
  references: ReferenceMaps,
  grades: MasterGrade[],
  items: StockItem[]
): ParsedBarcode {
  const code = rawInput.trim();
  const upperCode = code.toUpperCase();
  const length = code.length;

  let valid = false;
  let formatKey: '21' | '16' | '18' | 'reclaim' | 'dust' | 'invalid' = 'invalid';
  let errorReason: 'length' | 'crop_year' | undefined;
  let originCode = '-';
  let originName = '-';
  let supplierCode = '-';
  let supplierName = '-';
  let typeCode = '-';
  let typeName = '-';
  let gradeCode = '';
  let cropYearCode: string | undefined;
  let cropYearLabel: string | undefined;
  let cropOrDate = '-';
  let cartonNo = '-';
  let parsedWeight: number | null = null;
  let id4TargetItemCode: string | null = null;
  let id4IsDust = false;

  const id4Match = upperCode.match(
    /^1ID[A-Z0-9](\d{6})(\d{2})(\d{9,10})(\d{3})([A-Z0-9]{2,6})$/
  );

  if (id4Match) {
    valid = true;
    const [, yymmdd, subCode, materialCode, weight3, boxSeq] = id4Match;
    id4TargetItemCode = materialCode;
    const matchedByCode = items.find((i) => i.code === materialCode) ?? null;
    id4IsDust =
      subCode === '45' ||
      matchedByCode?.category.toUpperCase() === 'DUST' ||
      materialCode === '1000053817' ||
      materialCode === '1000058337' ||
      materialCode === '1000056426';

    if (id4IsDust) {
      formatKey = 'dust';
      originCode = '45';
      originName = 'INDONESIA (Dust/Scrap)';
      supplierCode = 'DUST';
      supplierName = 'Primary Dust / Scrap';
      typeCode = 'SCRAP';
      typeName = 'DUST / SCRAP';
    } else {
      formatKey = 'reclaim';
      originCode = '22';
      originName = 'INDONESIA (Reclaim)';
      supplierCode = 'RECLAIM';
      supplierName = 'Primary Reclaim';
      typeCode = 'RCM';
      typeName = 'RECLAIM';
    }
    cropOrDate = `20${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
    cartonNo = boxSeq;
    const w = Number(weight3);
    parsedWeight = Number.isFinite(w) ? w : id4IsDust ? 200 : 100;
  } else if (length === 21) {
    formatKey = '21';
    originCode = code.slice(0, 2);
    supplierCode = code.slice(2, 4);
    typeCode = code.slice(4, 6);
    gradeCode = code.slice(6, 9);
    cropYearCode = code.slice(9, 11);
    cartonNo = code.slice(11, 17);
    const w = Number(code.slice(17, 21));
    parsedWeight = Number.isFinite(w) ? w : 0;

    originName = references.origin[originCode] ?? originCode;
    supplierName = references.supplier[supplierCode] ?? supplierCode;
    typeName = references.type[typeCode] ?? typeCode;

    const mappedCy = references.crop_year[cropYearCode];
    if (mappedCy) {
      valid = true;
      cropYearLabel = mappedCy;
      cropOrDate = mappedCy;
    } else if (/^\d{2}$/.test(cropYearCode)) {
      valid = true;
      cropYearLabel = `20${cropYearCode}`;
      cropOrDate = cropYearLabel;
    } else {
      valid = false;
      errorReason = 'crop_year';
      cropOrDate = cropYearCode;
    }
  } else if (length === 16) {
    valid = true;
    formatKey = '16';
    typeCode = code.slice(0, 1);
    supplierCode = code.slice(1, 3);
    cropOrDate = code.slice(3, 9);
    gradeCode = code.slice(9, 12);
    cartonNo = code.slice(12, 16);
    typeName = references.type[typeCode] ?? typeCode;
    supplierName = references.supplier[supplierCode] ?? supplierCode;
  } else if (length === 18) {
    valid = true;
    formatKey = '18';
    typeCode = code.slice(0, 1);
    gradeCode = code.slice(1, 4);
    cropOrDate = code.slice(4, 10);
    cartonNo = code.slice(10, 14);
    const w = Number(code.slice(14, 18));
    parsedWeight = Number.isFinite(w) ? w : 0;
    typeName = references.type[typeCode] ?? `Batch ${typeCode}`;
  } else {
    errorReason = 'length';
  }

  const matchedItemFromId4 = id4TargetItemCode
    ? items.find((i) => i.code === id4TargetItemCode) ?? null
    : null;

  const matchedGrade = valid
    ? matchedItemFromId4
      ? grades.find((g) => g.targetItemCode === matchedItemFromId4.code) ?? null
      : grades.find((g) => g.code.toUpperCase() === gradeCode.toUpperCase()) ?? null
    : null;

  if (matchedItemFromId4 && !gradeCode) {
    gradeCode = matchedItemFromId4.grade || (id4IsDust ? 'DST' : 'RCM');
  }

  const matchedItem =
    matchedItemFromId4 ??
    (matchedGrade
      ? items.find((i) => i.code === matchedGrade.targetItemCode) ?? null
      : null);

  const finalQty =
    parsedWeight !== null ? parsedWeight : matchedGrade ? matchedGrade.defaultQty : 0;

  return {
    valid,
    length,
    formatKey,
    errorReason,
    originCode,
    originName,
    supplierCode,
    supplierName,
    typeCode,
    typeName,
    gradeCode,
    cropYearCode,
    cropYearLabel,
    cropOrDate,
    cartonNo,
    parsedWeight,
    matchedGrade,
    matchedItem,
    finalQty,
  };
}

export function computeStockStatus(stock: number, minThreshold: number): StockStatus {
  if (minThreshold <= 0) return stock > 0 ? 'Aman' : 'Kritis';
  if (stock <= minThreshold * 0.5) return 'Kritis';
  if (stock < minThreshold) return 'Menipis';
  return 'Aman';
}

export function isRawMaterial21DigitItem(item?: StockItem | null): boolean {
  if (!item) return false;
  if (item.qtyRule.includes('21')) return true;
  const rawCats = new Set([
    'RAJANGAN',
    'CLOVE',
    'STEM',
    'THRESHED',
    'SCRAP',
    'FCV',
    'BURLEY',
    'ORIENTAL',
    'RAW',
  ]);
  return rawCats.has(item.category.toUpperCase());
}

export function resolveTxCropYear(
  tx: StockTransaction,
  references: ReferenceMaps
): string {
  if (tx.cropYear && tx.cropYear.trim()) {
    return tx.cropYear.trim();
  }
  if (tx.barcode && tx.barcode.trim().length === 21) {
    const code = tx.barcode.trim().slice(9, 11);
    return references.crop_year[code] || (/^\d{2}$/.test(code) ? `20${code}` : '');
  }
  return '';
}

export function computeCropYearBalances(
  transactions: StockTransaction[],
  itemCode: string,
  references: ReferenceMaps
): { cropYear: string; stock: number }[] {
  const map = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.reversed || tx.itemCode !== itemCode) continue;
    const cy = resolveTxCropYear(tx, references);
    if (!cy) continue;
    map.set(cy, Number(((map.get(cy) ?? 0) + tx.qtyDelta).toFixed(2)));
  }
  return Array.from(map.entries())
    .filter(([, stock]) => stock > 0)
    .map(([cropYear, stock]) => ({ cropYear, stock }))
    .sort((a, b) => a.cropYear.localeCompare(b.cropYear, undefined, { numeric: true }));
}

export function isDustCategoryItem(item?: StockItem | null): boolean {
  if (!item) return false;
  return item.category.trim().toUpperCase() === 'DUST';
}

export function normalizeAnySloc(
  loc: string | undefined,
  fallback: StorageLocationCode
): StorageLocationCode {
  if (!loc) return fallback;
  const trimmed = loc.trim();
  if (trimmed === '8000' || trimmed === '8100' || trimmed === '7100') return trimmed;
  const upper = trimmed.toUpperCase().replace(/\s+/g, '_');
  if ((CHAMBER_CODES as string[]).includes(upper)) {
    return upper as ChamberCode;
  }
  const match = upper.match(/CHAMBER[_\s-]*([1-6])/);
  if (match) return `CHAMBER_${match[1]}` as ChamberCode;
  return fallback;
}

export function computeSlocBalances(
  transactions: StockTransaction[],
  itemCode: string,
  currentItemStock?: number,
  defaultWarehouse?: '8000' | '8100'
): SlocBalanceSummary {
  const balances: Record<StorageLocationCode, number> = {
    CHAMBER_1: 0,
    CHAMBER_2: 0,
    CHAMBER_3: 0,
    CHAMBER_4: 0,
    CHAMBER_5: 0,
    CHAMBER_6: 0,
    '8000': 0,
    '8100': 0,
    '7100': 0,
  };

  const itemTxs = transactions
    .filter((tx) => tx.itemCode === itemCode)
    .slice()
    .sort((a, b) => {
      const cmp = a.time.localeCompare(b.time);
      return cmp !== 0 ? cmp : a.id - b.id;
    });

  const inferredWarehouse: '8000' | '8100' =
    defaultWarehouse ??
    (itemTxs.some((tx) => tx.toLocation === '8100' || tx.fromLocation === '8100')
      ? '8100'
      : '8000');

  for (const tx of itemTxs) {
    if (tx.type === 'STOCK_IN') {
      const dest = normalizeAnySloc(tx.toLocation, inferredWarehouse === '8100' ? '8100' : 'CHAMBER_1');
      balances[dest] = Number((balances[dest] + tx.qtyDelta).toFixed(2));
    } else if (tx.type === 'TRANSFER_WAREHOUSE') {
      const qty = Math.abs(tx.transferQty ?? tx.qtyDelta);
      const from = normalizeAnySloc(tx.fromLocation, 'CHAMBER_1');
      const to = normalizeAnySloc(tx.toLocation, '8000');
      balances[from] = Number((balances[from] - qty).toFixed(2));
      balances[to] = Number((balances[to] + qty).toFixed(2));
    } else if (tx.type === 'MOVE_TO_PRODUCTION') {
      const qty = Math.abs(tx.qtyDelta);
      const from = normalizeAnySloc(tx.fromLocation, '8000');
      const to = normalizeAnySloc(tx.toLocation, '7100');
      balances[from] = Number((balances[from] - qty).toFixed(2));
      balances[to] = Number((balances[to] + qty).toFixed(2));
    } else if (tx.type === 'GOODS_ISSUE_MES') {
      const qty = Math.abs(tx.transferQty ?? tx.qtyDelta);
      const from = normalizeAnySloc(tx.fromLocation, '7100');
      balances[from] = Number(Math.max(0, balances[from] - qty).toFixed(2));
    } else if (tx.type === 'ADJUST_ADD') {
      if (tx.toLocation === '7100' && tx.qtyDelta === 0) {
        const restoreQty = Math.abs(tx.transferQty ?? 0);
        balances['7100'] = Number((balances['7100'] + restoreQty).toFixed(2));
      } else {
        const qty = Math.abs(tx.qtyDelta);
        const to = normalizeAnySloc(tx.toLocation, inferredWarehouse);
        balances[to] = Number((balances[to] + qty).toFixed(2));
        if (tx.fromLocation === '7100') {
          balances['7100'] = Number(Math.max(0, balances['7100'] - qty).toFixed(2));
        }
      }
    } else if (tx.type === 'ADJUST_SUB' && tx.fromLocation === '7100' && tx.qtyDelta === 0) {
      const subQty = Math.abs(tx.transferQty ?? 0);
      balances['7100'] = Number(Math.max(0, balances['7100'] - subQty).toFixed(2));
    } else if (tx.type === 'STOCK_OUT' || tx.type === 'ADJUST_SUB') {
      const qty = Math.abs(tx.qtyDelta);
      const from = normalizeAnySloc(tx.fromLocation, inferredWarehouse);
      balances[from] = Number((balances[from] - qty).toFixed(2));
    }
  }

  if (currentItemStock !== undefined) {
    const trackedWarehouse =
      balances.CHAMBER_1 +
      balances.CHAMBER_2 +
      balances.CHAMBER_3 +
      balances.CHAMBER_4 +
      balances.CHAMBER_5 +
      balances.CHAMBER_6 +
      balances['8000'] +
      balances['8100'];
    const diff = Number((currentItemStock - trackedWarehouse).toFixed(2));
    if (Math.abs(diff) > 0.001) {
      balances[inferredWarehouse] = Number((balances[inferredWarehouse] + diff).toFixed(2));
    }
  }

  const chambers: Record<ChamberCode, number> = {
    CHAMBER_1: balances.CHAMBER_1,
    CHAMBER_2: balances.CHAMBER_2,
    CHAMBER_3: balances.CHAMBER_3,
    CHAMBER_4: balances.CHAMBER_4,
    CHAMBER_5: balances.CHAMBER_5,
    CHAMBER_6: balances.CHAMBER_6,
  };
  const chambersTotal = Number(
    (
      chambers.CHAMBER_1 +
      chambers.CHAMBER_2 +
      chambers.CHAMBER_3 +
      chambers.CHAMBER_4 +
      chambers.CHAMBER_5 +
      chambers.CHAMBER_6
    ).toFixed(2)
  );
  const warehouse8000 = balances['8000'];
  const warehouse8100 = balances['8100'];
  const shopFloor7100 = balances['7100'];

  return {
    chambers,
    chambersTotal,
    warehouse8000,
    warehouse8100,
    shopFloor7100,
    totalWarehouse: Number((chambersTotal + warehouse8000 + warehouse8100).toFixed(2)),
  };
}

export interface ChamberOccupancyStat {
  chamber: ChamberCode;
  label: string;
  usedKg: number;
  maxKg: number;
  usedBoxesEq: number;
  maxBoxes: number;
  remainingKg: number;
  occupancyPct: number;
}

export function computeAllChamberOccupancy(
  items: StockItem[],
  transactions: StockTransaction[]
): Record<ChamberCode, ChamberOccupancyStat> {
  const totals: Record<ChamberCode, number> = {
    CHAMBER_1: 0,
    CHAMBER_2: 0,
    CHAMBER_3: 0,
    CHAMBER_4: 0,
    CHAMBER_5: 0,
    CHAMBER_6: 0,
  };

  for (const item of items) {
    const sloc = computeSlocBalances(
      transactions,
      item.code,
      item.stock,
      isDustCategoryItem(item) ? '8100' : '8000'
    );
    for (const ch of CHAMBER_CODES) {
      totals[ch] = Number((totals[ch] + Math.max(0, sloc.chambers[ch])).toFixed(2));
    }
  }

  const result = {} as Record<ChamberCode, ChamberOccupancyStat>;
  for (const ch of CHAMBER_CODES) {
    const cap = CHAMBER_CAPACITIES[ch];
    const usedKg = totals[ch];
    result[ch] = {
      chamber: ch,
      label: cap.label,
      usedKg,
      maxKg: cap.maxKg,
      usedBoxesEq: Math.round((usedKg / C48_BOX_WEIGHT_KG) * 10) / 10,
      maxBoxes: cap.maxBoxes,
      remainingKg: Number(Math.max(0, cap.maxKg - usedKg).toFixed(2)),
      occupancyPct: Number(((usedKg / cap.maxKg) * 100).toFixed(1)),
    };
  }
  return result;
}

export function formatNowTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const escapeCell = (cell: string | number) => {
    const rawStr = String(cell ?? '');
    const neutralized =
      typeof cell === 'string' && /^[=+\-@\t\r]/.test(rawStr) ? `'${rawStr}` : rawStr;
    if (neutralized.includes(',') || neutralized.includes('"') || neutralized.includes('\n') || neutralized.includes('\r')) {
      return `"${neutralized.replace(/"/g, '""')}"`;
    }
    return neutralized;
  };

  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join(
      '\n'
    );

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
