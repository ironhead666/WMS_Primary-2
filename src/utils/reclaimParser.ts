import * as XLSX from 'xlsx';
import { BulkReclaimStockInRow } from '../types/wms';

export interface ParsedReclaimUploadRow extends BulkReclaimStockInRow {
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

export function extractCartonFromReclaimBarcode(barcodeId: string): string {
  const clean = barcodeId.trim().toUpperCase();
  const match = clean.match(/^1ID[A-Z0-9](\d{6})\d{2}(\d{9,10})(\d{3})([A-Z0-9]{2,6})$/);
  if (match) return match[4];
  return clean.slice(-4) || clean;
}

export function parseReclaimWorkbook(
  buffer: ArrayBuffer,
  options?: { defaultWeight?: number }
): ParsedReclaimUploadRow[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) return [];

  const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
    defval: '',
  });

  const fallbackWeight =
    options?.defaultWeight && options.defaultWeight > 0 ? options.defaultWeight : 100;

  return jsonRows.map((row, idx) => {
    const selection = pickStr(row, ['selection', 'select', 'check']) || 'Unchecked';
    const barcodeId = pickStr(row, ['barcodeid', 'barcode', 'reclaimbarcode', 'idbarcode']).toUpperCase();
    const finishedGoodsCode = pickStr(row, ['finishedgoodscode', 'fgcode', 'productcode']);
    const finishedGoodsName = pickStr(row, ['finishedgoodsname', 'fgname', 'productname']);
    const rawWeight = pickStr(row, ['weight', 'qty', 'qtykg', 'weightkg', 'berat']);
    // Support both exact "ReclaimCode" and OCR/export typo "RedaimCode"
    const reclaimCode = pickStr(row, [
      'reclaimcode',
      'redaimcode',
      'sapcode',
      'materialcode',
      'itemcode',
    ]);
    const reclaimName = pickStr(row, [
      'reclaimname',
      'redaimname',
      'materialname',
      'itemname',
    ]);
    const cutRagCode = pickStr(row, ['cutragcode', 'cutragmaterial']);
    const cutRagName = pickStr(row, ['cutragname', 'cutragdesc']);
    const type = pickStr(row, ['type']);
    const packingDate = formatDateCell(
      pickRawCell(row, ['packingdate', 'packdate', 'date', 'tanggal'])
    );
    const bestBeforeDate = formatDateCell(
      pickRawCell(row, ['bestbefordate', 'bestbeforedate', 'bestbefore'])
    );
    const location = pickStr(row, ['location', 'sloc', 'storage']) || '8000';
    const cutWidth = pickStr(row, ['cutwidth']);
    const tjns = pickStr(row, ['tjns']);
    const specialLeaf = pickStr(row, ['specialleaf']) || 'N';
    const wipType = pickStr(row, ['wiptype']) || '1';
    const expiredDate = formatDateCell(pickRawCell(row, ['expireddate', 'expirydate']));
    const createDate = formatDateCell(pickRawCell(row, ['createdate', 'createdat']));
    const masterData =
      pickStr(row, ['masterdata']) ||
      `Cut-Width(${cutWidth || '-'}), TJNS(${tjns || ' '}), Special Leaf(${specialLeaf})`;

    const parsedWeight = parseNum(rawWeight);
    const usedFallbackWeight = Number.isNaN(parsedWeight) || parsedWeight <= 0;
    const finalWeight = usedFallbackWeight ? fallbackWeight : parsedWeight;

    let valid = true;
    let errorReason: string | undefined;
    if (!barcodeId) {
      valid = false;
      errorReason = 'Barcode ID missing';
    } else if (!reclaimCode) {
      valid = false;
      errorReason = 'Reclaim Code missing';
    } else if (!reclaimName) {
      valid = false;
      errorReason = 'Reclaim Name missing';
    }

    return {
      rowNumber: idx + 1,
      selection,
      barcodeId,
      finishedGoodsCode,
      finishedGoodsName,
      weight: finalWeight,
      reclaimCode,
      reclaimName,
      cutRagCode,
      cutRagName,
      type,
      packingDate,
      bestBeforeDate,
      location,
      cutWidth,
      tjns,
      specialLeaf,
      wipType,
      expiredDate,
      createDate,
      masterData,
      valid,
      usedFallbackWeight,
      errorReason,
    };
  });
}

export const SAMPLE_RECLAIM_UPLOAD_ROWS: ParsedReclaimUploadRow[] = [
  {
    rowNumber: 1,
    selection: 'Unchecked',
    barcodeId: '1ID4261206001000055936100A004',
    finishedGoodsCode: '10008813A1',
    finishedGoodsName: 'ESSE LIGHT[INA];GLOBAL;ASIA PACIFIC;100;',
    weight: 100,
    reclaimCode: '1000055936',
    reclaimName: 'RECLAIMED TOBACCO;1000051974;1;-;Y;COMMO',
    cutRagCode: '1000051974',
    cutRagName: 'CUTRAG;X;12.7;3A(INA);61(INA);GENERAL;AN',
    type: '',
    packingDate: '2026-12-06',
    bestBeforeDate: '2027-06-06',
    location: '8000',
    cutWidth: '0.75',
    tjns: '',
    specialLeaf: 'N',
    wipType: '1',
    expiredDate: '06-June-2027',
    createDate: '07-December-2026',
    masterData: 'Cut-Width(0.75), TJNS( ), Special Leaf(N)',
    valid: true,
    usedFallbackWeight: false,
  },
  {
    rowNumber: 2,
    selection: 'Unchecked',
    barcodeId: '1ID4261206001000055936100A005',
    finishedGoodsCode: '10008813A1',
    finishedGoodsName: 'ESSE LIGHT[INA];GLOBAL;ASIA PACIFIC;100;',
    weight: 100,
    reclaimCode: '1000055936',
    reclaimName: 'RECLAIMED TOBACCO;1000051974;1;-;Y;COMMO',
    cutRagCode: '1000051974',
    cutRagName: 'CUTRAG;X;12.7;3A(INA);61(INA);GENERAL;AN',
    type: '',
    packingDate: '2026-12-06',
    bestBeforeDate: '2027-06-06',
    location: '8000',
    cutWidth: '0.75',
    tjns: '',
    specialLeaf: 'N',
    wipType: '1',
    expiredDate: '06-June-2027',
    createDate: '07-December-2026',
    masterData: 'Cut-Width(0.75), TJNS( ), Special Leaf(N)',
    valid: true,
    usedFallbackWeight: false,
  },
  {
    rowNumber: 3,
    selection: 'Unchecked',
    barcodeId: '1ID4261206001000055132100A006',
    finishedGoodsCode: '10000411A4',
    finishedGoodsName: 'CARNIVAL R[INA];GLOBAL;ASIA PACIFIC;83;K',
    weight: 100,
    reclaimCode: '1000055132',
    reclaimName: 'Reclaim Tobbaco; CARNIVAL R ;10000411A4;',
    cutRagCode: '100052969',
    cutRagName: 'CUT-RAG;13;58(INA);69(INA);GENERAL;AN',
    type: '',
    packingDate: '2026-12-06',
    bestBeforeDate: '2027-06-06',
    location: '8000',
    cutWidth: '0.9',
    tjns: '',
    specialLeaf: 'N',
    wipType: '1',
    expiredDate: '06-June-2027',
    createDate: '07-December-2026',
    masterData: 'Cut-Width(0.9), TJNS( ), Special Leaf(N)',
    valid: true,
    usedFallbackWeight: false,
  },
  {
    rowNumber: 4,
    selection: 'Unchecked',
    barcodeId: '1ID4261203001000047591100A006',
    finishedGoodsCode: '10008940A0',
    finishedGoodsName: "ESSE IT'S BURBLE PURPLE[INA];GLOBAL;ASIA",
    weight: 100,
    reclaimCode: '1000047591',
    reclaimName: 'RECLAIMED TOBACCO;1000043829;1;-;Y;COMMO',
    cutRagCode: '1000043829',
    cutRagName: "CUT-RAG;ESSE IT'S BUBBLE PURPLE;13;75A;1",
    type: '',
    packingDate: '2026-12-03',
    bestBeforeDate: '2027-06-03',
    location: '8000',
    cutWidth: '0.75',
    tjns: '',
    specialLeaf: 'N',
    wipType: '1',
    expiredDate: '03-June-2027',
    createDate: '04-December-2026',
    masterData: 'Cut-Width(0.75), TJNS( ), Special Leaf(N)',
    valid: true,
    usedFallbackWeight: false,
  },
];

export function downloadReclaimTemplate(): void {
  const rows = SAMPLE_RECLAIM_UPLOAD_ROWS.map((r) => ({
    Selection: r.selection,
    'Barcode ID': r.barcodeId,
    'Finished Goods Code': r.finishedGoodsCode,
    'Finished Goods Name': r.finishedGoodsName,
    Weight: r.weight,
    'Reclaim Code': r.reclaimCode,
    'Reclaim Name': r.reclaimName,
    'Cut Rag Code': r.cutRagCode,
    'Cut Rag Name': r.cutRagName,
    Type: r.type ?? '',
    'Packing Date': r.packingDate,
    'Best Before Date': r.bestBeforeDate ?? '',
    Location: r.location ?? '8000',
    'Cut Width': r.cutWidth ?? '',
    TJNS: r.tjns ?? '',
    'Special Leaf': r.specialLeaf ?? 'N',
    'Wip Type': r.wipType ?? '1',
    'Expired Date': r.expiredDate ?? '',
    'Create Date': r.createDate ?? '',
    'Master Data': r.masterData ?? '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Reclaim_Stock_In');
  XLSX.writeFile(wb, 'template_stok_masuk_reclaim.xlsx');
}
