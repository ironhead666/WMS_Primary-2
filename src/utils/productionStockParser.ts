import * as XLSX from 'xlsx';
import { SemiProductCategory } from '../types/wms';

export type CategoryOverrideOption = 'AUTO' | SemiProductCategory;

export interface ParsedProductionUploadRow {
  rowNumber: number;
  sapCode: string;
  itemName: string;
  batchNo: string;
  lotId: string;
  qty: number;
  category: SemiProductCategory;
  workOrder: string;
  workDate: string;
  worker: string;
  operationId: string;
  valid: boolean;
  usedFallbackQty: boolean;
  errorReason?: string;
}

export function detectSemiProductCategory(
  itemName: string,
  override: CategoryOverrideOption = 'AUTO'
): SemiProductCategory {
  if (override !== 'AUTO') return override;
  const upper = itemName.toUpperCase();
  if (upper.includes('DIET') || upper.includes('EXP') || upper.includes('MIDSCE')) {
    return 'DIET';
  }
  if (upper.includes('TOAST') || upper.includes('BURLEY')) {
    return 'TOAST';
  }
  return 'CUTRAG PRODUKSI';
}

function normalizeCol(key: string): string {
  return key.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pickCell(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const found = entries.find(([k]) => normalizeCol(k) === cand);
    if (found && found[1] !== undefined && found[1] !== null && String(found[1]).trim() !== '') {
      return String(found[1]).trim();
    }
  }
  return '';
}

function parseNum(raw: string): number {
  if (!raw) return NaN;
  const cleaned = raw.replace(/\s*kg$/i, '').replace(/,/g, '.').trim();
  return Number(cleaned);
}

export function parseProductionStockWorkbook(
  buffer: ArrayBuffer,
  options?: { defaultQty?: number; categoryOverride?: CategoryOverrideOption }
): ParsedProductionUploadRow[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) return [];

  const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
    defval: '',
  });

  const fallbackQty =
    options?.defaultQty && options.defaultQty > 0 ? options.defaultQty : 80;
  const override = options?.categoryOverride ?? 'AUTO';

  return jsonRows.map((row, idx) => {
    const sapCode = pickCell(row, ['sapcode', 'material', 'itemcode', 'kodeitem', 'code']);
    const itemName = pickCell(row, [
      'itemname',
      'materialdesc',
      'namaitem',
      'description',
      'name',
    ]);
    const batchNo = pickCell(row, ['batchno', 'batch', 'sapbatch', 'nomorbatch', 'nobatch']);
    const lotId = pickCell(row, [
      'lotid',
      'lotno',
      'lot',
      'idlot',
      'packlot',
      'cartonno',
      'serialno',
    ]);
    const rawQty = pickCell(row, ['qty', 'qtykg', 'weight', 'berat', 'netweight']);
    const rawCat = pickCell(row, ['category', 'kategori', 'type']);
    const workOrder = pickCell(row, ['workorder', 'wo', 'po', 'orderno']);
    const workDate = pickCell(row, ['workdate', 'date', 'tanggal', 'timestamp']);
    const worker = pickCell(row, ['worker', 'operator', 'pic']);
    const operationId = pickCell(row, ['operationid', 'opid', 'line']);

    const parsedQty = parseNum(rawQty);
    const usedFallbackQty = Number.isNaN(parsedQty) || parsedQty <= 0;
    const finalQty = usedFallbackQty ? fallbackQty : parsedQty;

    const effectiveOverride =
      override !== 'AUTO'
        ? override
        : rawCat.toUpperCase() === 'DIET'
        ? 'DIET'
        : rawCat.toUpperCase() === 'TOAST'
        ? 'TOAST'
        : 'AUTO';

    const category = detectSemiProductCategory(itemName || rawCat, effectiveOverride);

    let valid = true;
    let errorReason: string | undefined;
    if (!sapCode) {
      valid = false;
      errorReason = 'SAP Code missing';
    } else if (!itemName) {
      valid = false;
      errorReason = 'Item Name missing';
    } else if (!lotId) {
      valid = false;
      errorReason = 'Lot ID missing';
    }

    return {
      rowNumber: idx + 1,
      sapCode,
      itemName,
      batchNo,
      lotId,
      qty: finalQty,
      category,
      workOrder,
      workDate,
      worker,
      operationId,
      valid,
      usedFallbackQty,
      errorReason,
    };
  });
}

export const SAMPLE_PRODUCTION_MES_ROWS: ParsedProductionUploadRow[] = [
  {
    rowNumber: 1,
    sapCode: '1000051968',
    itemName: 'CUTRAG BLEND PRIMARY A',
    batchNo: 'B-CT261204',
    lotId: 'LOT-CT261204-001',
    qty: 420,
    category: 'CUTRAG PRODUKSI',
    workOrder: 'WO-2026-9910',
    workDate: '2026-12-04 08:15',
    worker: 'operator1',
    operationId: 'OP-CUT-01',
    valid: true,
    usedFallbackQty: false,
  },
  {
    rowNumber: 2,
    sapCode: '1000051968',
    itemName: 'CUTRAG BLEND PRIMARY A',
    batchNo: 'B-CT261204',
    lotId: 'LOT-CT261204-002',
    qty: 380,
    category: 'CUTRAG PRODUKSI',
    workOrder: 'WO-2026-9910',
    workDate: '2026-12-04 08:40',
    worker: 'operator1',
    operationId: 'OP-CUT-01',
    valid: true,
    usedFallbackQty: false,
  },
  {
    rowNumber: 3,
    sapCode: '1000052067',
    itemName: 'DIET EXPANDED TOBACCO',
    batchNo: 'B-DT261204',
    lotId: 'LOT-DT261204-001',
    qty: 280,
    category: 'DIET',
    workOrder: 'WO-2026-9911',
    workDate: '2026-12-04 09:00',
    worker: 'operator1',
    operationId: 'OP-DIET-02',
    valid: true,
    usedFallbackQty: false,
  },
  {
    rowNumber: 4,
    sapCode: '1000052180',
    itemName: 'TOAST BURLEY BLEND',
    batchNo: 'B-TS261204',
    lotId: 'LOT-TS261204-001',
    qty: 195,
    category: 'TOAST',
    workOrder: 'WO-2026-9912',
    workDate: '2026-12-04 09:40',
    worker: 'admin',
    operationId: 'OP-TST-01',
    valid: true,
    usedFallbackQty: false,
  },
];

export function downloadProductionStockTemplate(): void {
  const rows = SAMPLE_PRODUCTION_MES_ROWS.map((r) => ({
    SAP_Code: r.sapCode,
    Item_Name: r.itemName,
    Batch_No: r.batchNo,
    Lot_ID: r.lotId,
    Qty_Kg: r.qty,
    Category: r.category,
    Work_Order: r.workOrder,
    Work_Date: r.workDate,
    Worker: r.worker,
    Operation_ID: r.operationId,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MES_Semi_Packing');
  XLSX.writeFile(wb, 'template_stok_masuk_produksi_mes.xlsx');
}
