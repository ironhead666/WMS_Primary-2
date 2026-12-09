import * as XLSX from 'xlsx';
import { BulkDustStockInRow } from '../types/wms';

export interface ParsedDustUploadRow extends BulkDustStockInRow {
  rowNumber: number;
  selection: string;
  valid: boolean;
  usedFallbackWeight: boolean;
  errorReason?: string;
}

function normalizeCol(key: string): string {
  return key.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pickRawCell(row: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const found = entries.find(([k]) => normalizeCol(k) === cand);
    if (
      found &&
      found[1] !== undefined &&
      found[1] !== null &&
      String(found[1]).trim() !== ''
    ) {
      return found[1];
    }
  }
  return '';
}

function pickStr(row: Record<string, unknown>, candidates: string[]): string {
  const val = pickRawCell(row, candidates);
  return val === undefined || val === null ? '' : String(val).trim();
}

function formatDateCell(val: unknown): string {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const mm = String(parsed.m).padStart(2, '0');
      const dd = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${mm}-${dd}`;
    }
  }
  return String(val).trim();
}

function parseNum(raw: string): number {
  if (!raw) return NaN;
  const cleaned = raw.replace(/\s*kg$/i, '').replace(/,/g, '.').trim();
  return Number(cleaned);
}

export function extractBoxSeqFromDustBarcode(barcodeId: string): string {
  const clean = barcodeId.trim().toUpperCase();
  const match = clean.match(/^1ID[A-Z0-9](\d{6})(\d{2})(\d{9,10})(\d{3})([A-Z0-9]{2,6})$/);
  if (match) return match[5];
  return clean.slice(-4) || clean;
}

export function extractPackingDateFromDustBarcode(barcodeId: string): string {
  const clean = barcodeId.trim().toUpperCase();
  const match = clean.match(/^1ID[A-Z0-9](\d{6})/);
  if (!match) return '';
  const yymmdd = match[1];
  return `20${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
}

export function addMonthsIso(dateStr: string, months = 6): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function parseDustWorkbook(
  buffer: ArrayBuffer,
  options?: { defaultWeight?: number }
): ParsedDustUploadRow[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) return [];

  const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
    defval: '',
  });

  const fallbackWeight =
    options?.defaultWeight && options.defaultWeight > 0 ? options.defaultWeight : 200;

  return jsonRows.map((row, idx) => {
    const selection = pickStr(row, ['selection', 'select', 'check']) || 'Unchecked';
    const barcodeId = pickStr(row, ['barcodeid', 'barcode', 'dustbarcode', 'idbarcode']).toUpperCase();
    const rawWeight = pickStr(row, ['weight', 'qty', 'qtykg', 'weightkg', 'berat']);
    const unit = pickStr(row, ['unit', 'uom']) || 'kg';
    const materialId = pickStr(row, [
      'materialid',
      'scrapmaterialid',
      'sapcode',
      'materialcode',
      'itemcode',
      'code',
    ]);
    const materialName = pickStr(row, [
      'materialname',
      'scrapmaterialname',
      'itemname',
      'description',
      'name',
    ]);
    const materialType = pickStr(row, ['type', 'materialtype']) || 'SCRAP';
    const rawPacking = formatDateCell(
      pickRawCell(row, ['packingdate', 'packdate', 'date', 'tanggal'])
    );
    const packingDate = rawPacking || extractPackingDateFromDustBarcode(barcodeId);
    const rawBestBefore = formatDateCell(
      pickRawCell(row, ['bestbefordate', 'bestbeforedate', 'bestbefore', 'expireddate'])
    );
    const bestBeforeDate = rawBestBefore || addMonthsIso(packingDate, 6);
    const location = pickStr(row, ['location', 'sloc', 'storage']) || '8000';

    const parsedWeight = parseNum(rawWeight);
    const usedFallbackWeight = Number.isNaN(parsedWeight) || parsedWeight <= 0;
    const finalWeight = usedFallbackWeight ? fallbackWeight : parsedWeight;

    let valid = true;
    let errorReason: string | undefined;
    if (!barcodeId) {
      valid = false;
      errorReason = 'Barcode ID missing';
    } else if (!materialId) {
      valid = false;
      errorReason = 'Material ID missing';
    } else if (!materialName) {
      valid = false;
      errorReason = 'Material Name missing';
    }

    return {
      rowNumber: idx + 1,
      selection,
      barcodeId,
      weight: finalWeight,
      unit,
      materialId,
      materialName,
      materialType,
      packingDate,
      bestBeforeDate,
      location,
      valid,
      usedFallbackWeight,
      errorReason,
    };
  });
}

export const SAMPLE_DUST_UPLOAD_ROWS: ParsedDustUploadRow[] = [
  {
    rowNumber: 1,
    selection: 'Unchecked',
    barcodeId: '1ID4260302451000053817200A006',
    weight: 200,
    unit: 'kg',
    materialId: '1000053817',
    materialName: 'MIDSRC(SW)',
    materialType: 'SCRAP',
    packingDate: '2026-03-02',
    bestBeforeDate: '2026-09-02',
    location: '8000',
    valid: true,
    usedFallbackWeight: false,
  },
  {
    rowNumber: 2,
    selection: 'Unchecked',
    barcodeId: '1ID4260302451000053817200A007',
    weight: 200,
    unit: 'kg',
    materialId: '1000053817',
    materialName: 'MIDSRC(SW)',
    materialType: 'SCRAP',
    packingDate: '2026-03-02',
    bestBeforeDate: '2026-09-02',
    location: '8000',
    valid: true,
    usedFallbackWeight: false,
  },
  {
    rowNumber: 3,
    selection: 'Unchecked',
    barcodeId: '1ID4260305451000058337200A004',
    weight: 200,
    unit: 'kg',
    materialId: '1000058337',
    materialName: 'MIDSCE',
    materialType: 'SCRAP',
    packingDate: '2026-03-05',
    bestBeforeDate: '2026-09-05',
    location: '8000',
    valid: true,
    usedFallbackWeight: false,
  },
  {
    rowNumber: 4,
    selection: 'Unchecked',
    barcodeId: '1ID4260306451000056426200A004',
    weight: 200,
    unit: 'kg',
    materialId: '1000056426',
    materialName: 'MIDP2',
    materialType: 'SCRAP',
    packingDate: '2026-03-06',
    bestBeforeDate: '2026-09-06',
    location: '8000',
    valid: true,
    usedFallbackWeight: false,
  },
];

export function downloadDustTemplate(): void {
  const rows = SAMPLE_DUST_UPLOAD_ROWS.map((r) => ({
    'Barcode ID': r.barcodeId,
    Weight: r.weight,
    Unit: r.unit ?? 'kg',
    'Material ID': r.materialId,
    'Material Name': r.materialName,
    Type: r.materialType,
    'Packing Date': r.packingDate,
    'Best Befor Date': r.bestBeforeDate ?? '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Dust_Label_Print');
  XLSX.writeFile(wb, 'template_stok_masuk_dust.xlsx');
}
