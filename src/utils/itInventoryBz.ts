import * as XLSX from 'xlsx';

/**
 * Unified 43-column SAP -> IT Inventory BZ Excel schema.
 * Shared identically across Primary (Purchase GR, Production GR, GI, Waste)
 * and Secondary (NTM Purchase GR, Production GR, Production GI, Waste).
 */
export const IT_INVENTORY_BZ_HEADERS: readonly string[] = [
  'IF Date',
  'IF Time',
  'Mat.Document',
  'Doc.Year',
  'Document date',
  'Posting Date',
  'Entry Date',
  'Entry time',
  'Entered By',
  'Header Text',
  'B/L No.',
  'Doc.Item',
  'Type',
  'Reg.Number',
  'Reg.Date',
  'Movement Type',
  'In/Out Tytpe',
  'Material',
  'Material Desc.',
  'Val. Class',
  'Plant',
  'Location',
  'Batch No',
  'Vendor',
  'Vendor Nmae',
  'Debit/Credit',
  'Currency',
  'Amount',
  'Unit',
  'Qty in entry',
  'Qty in entry',
  'Unit of entry',
  'Purchase order',
  'Item',
  'SO Doc.',
  'Ref.Doc',
  'Item',
  'PM Oder',
  'Item Text',
  'To Material',
  'To Plant',
  'To S.Loc',
  'To Batch',
] as const;

export type ItInventoryBzFlowKind =
  | 'GR_PUR'
  | 'GR_PROD'
  | 'GI_PROD'
  | 'WASTE_PROD'
  | 'TF_SLOC'
  | 'OTHER';

export interface ItInventoryBzRow {
  rowIndex: number;
  ifDate: string;
  ifTime: string;
  matDocument: string;
  docYear: string;
  documentDate: string;
  postingDate: string;
  entryDate: string;
  entryTime: string;
  enteredBy: string;
  headerText: string;
  blNo: string;
  docItem: string;
  customsType: string;
  regNumber: string;
  regDate: string;
  movementType: string;
  inOutType: string;
  material: string;
  materialDesc: string;
  valClass: string;
  plant: string;
  location: string;
  batchNo: string;
  vendor: string;
  vendorName: string;
  debitCredit: 'S' | 'H' | '';
  currency: string;
  amount: number;
  unit: string;
  qtyBase: number;
  qtyInEntry: number;
  unitOfEntry: string;
  purchaseOrder: string;
  poItem: string;
  soDoc: string;
  refDoc: string;
  refDocItem: string;
  pmOrder: string;
  itemText: string;
  toMaterial: string;
  toPlant: string;
  toSloc: string;
  toBatch: string;
  /** Derived classification (`GR_PUR` | `GR_PROD` | `GI_PROD` | `WASTE_PROD` | `TF_SLOC` | `OTHER`) */
  flowKind: ItInventoryBzFlowKind;
  /** Signed qty (`S` => positive, `H` => negative) based on Qty in entry or Qty Base */
  signedQty: number;
  /** Absolute entry quantity preferring qtyInEntry > qtyBase */
  effectiveQty: number;
  /** Effective unit preferring unitOfEntry > unit */
  effectiveUom: string;
}

function normHeader(val: unknown): string {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function parseBzNumber(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = String(raw ?? '').trim();
  if (!s) return 0;

  let negative = false;
  let cleaned = s;
  if (cleaned.endsWith('-')) {
    negative = true;
    cleaned = cleaned.slice(0, -1).trim();
  } else if (cleaned.startsWith('-')) {
    negative = true;
    cleaned = cleaned.slice(1).trim();
  }

  cleaned = cleaned.replace(/[^\d.,]/g, '');
  if (!cleaned) return 0;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf('.') > cleaned.lastIndexOf(',')) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    }
  } else if (hasDot) {
    // SAP IDR amounts often use dot as thousands separator (e.g. "680.000.000")
    if (/^\d{1,3}(\.\d{3}){2,}$/.test(cleaned)) {
      cleaned = cleaned.replace(/\./g, '');
    }
  } else if (hasComma) {
    if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(',', '.');
    }
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return 0;
  return negative ? -parsed : parsed;
}

export function formatBzDate(val: unknown): string {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = String(val).trim();
  if (!s) return '';
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const slash = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slash) {
    const [, p1, p2, yyyy] = slash;
    const n1 = Number(p1);
    const n2 = Number(p2);
    // SAP M/D/YYYY vs D/M/YYYY heuristic: if p2 > 12 => M/D/YYYY; if p1 > 12 => D/M/YYYY
    let mm = p1;
    let dd = p2;
    if (n1 > 12) {
      dd = p1;
      mm = p2;
    } else if (n2 > 12) {
      mm = p1;
      dd = p2;
    }
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return s;
}

export function formatBzTime(val: unknown): string {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    const totalSecs = Math.round((val % 1) * 86400);
    const hh = String(Math.floor(totalSecs / 3600) % 24).padStart(2, '0');
    const mm = String(Math.floor((totalSecs % 3600) / 60)).padStart(2, '0');
    const ss = String(totalSecs % 60).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }
  return String(val).trim();
}

function isPureNumericToken(val: unknown): boolean {
  if (typeof val === 'number' && Number.isFinite(val)) return true;
  const s = String(val ?? '').trim();
  if (!s) return false;
  return /^-?[\d.,]+-?$/.test(s);
}

/**
 * Checks whether a 2D AOA header row matches the unified SAP IT Inventory BZ format.
 */
export function isItInventoryBzHeaderRow(headerRow: unknown[]): boolean {
  if (!Array.isArray(headerRow) || headerRow.length < 10) return false;
  const normalized = new Set(headerRow.map(normHeader).filter(Boolean));
  const hasMatDoc = normalized.has('matdocument') || normalized.has('matdoc');
  const hasMaterial = normalized.has('material');
  const hasInOut =
    normalized.has('inouttytpe') ||
    normalized.has('inouttype') ||
    normalized.has('movementtype');
  const hasPostingOrIf = normalized.has('ifdate') || normalized.has('postingdate');
  const hasQtyInEntry = normalized.has('qtyinentry') || normalized.has('unitofentry');
  return hasMatDoc && hasMaterial && hasInOut && (hasPostingOrIf || hasQtyInEntry);
}

export function classifyBzFlow(row: {
  inOutType: string;
  movementType: string;
  debitCredit: string;
  materialDesc: string;
  toSloc?: string;
  toMaterial?: string;
}): ItInventoryBzFlowKind {
  const io = row.inOutType.trim().toUpperCase().replace(/[\s-]+/g, '_');
  const desc = row.materialDesc.trim().toUpperCase();
  const dc = row.debitCredit.trim().toUpperCase();
  const mvt = row.movementType.trim();

  if (io.includes('WASTE') || io === 'BYPRODUCT' || io === 'SCRAP') return 'WASTE_PROD';
  if (io === 'GR_PUR' || io === 'GR_PO' || io === 'IN_PUR' || io === 'PURCHASE') return 'GR_PUR';
  if (io === 'GR_PROD' || io === 'GR_PP' || io === 'IN_PROD') return 'GR_PROD';
  if (io === 'GI_PROD' || io === 'GI_PP' || io === 'OUT_PROD') return 'GI_PROD';
  if (io === 'TF_SLOC' || io === 'TRANSFER') return 'TF_SLOC';

  if (desc.includes('WASTE') || mvt === '531' || mvt === '532') return 'WASTE_PROD';
  if (mvt === '101' || mvt === '102') {
    return io.includes('PROD') ? 'GR_PROD' : 'GR_PUR';
  }
  if (mvt === '261' || mvt === '262') return 'GI_PROD';
  if (mvt === '311' || mvt === '312') return 'TF_SLOC';
  if (dc === 'H') return 'GI_PROD';
  if (dc === 'S') return 'GR_PUR';
  return 'OTHER';
}

interface BzColumnIndexMap {
  ifDate: number;
  ifTime: number;
  matDocument: number;
  docYear: number;
  documentDate: number;
  postingDate: number;
  entryDate: number;
  entryTime: number;
  enteredBy: number;
  headerText: number;
  blNo: number;
  docItem: number;
  customsType: number;
  regNumber: number;
  regDate: number;
  movementType: number;
  inOutType: number;
  material: number;
  materialDesc: number;
  valClass: number;
  plant: number;
  location: number;
  batchNo: number;
  vendor: number;
  vendorName: number;
  debitCredit: number;
  currency: number;
  amount: number;
  unit: number;
  qtyFirst: number;
  qtySecond: number;
  unitOfEntry: number;
  purchaseOrder: number;
  poItem: number;
  soDoc: number;
  refDoc: number;
  refDocItem: number;
  pmOrder: number;
  itemText: number;
  toMaterial: number;
  toPlant: number;
  toSloc: number;
  toBatch: number;
}

function buildBzColumnMap(headerRow: unknown[]): BzColumnIndexMap {
  const normalizedCols = headerRow.map(normHeader);

  const findNth = (aliases: string[], occurrence = 0): number => {
    let seen = 0;
    for (let i = 0; i < normalizedCols.length; i += 1) {
      if (aliases.includes(normalizedCols[i])) {
        if (seen === occurrence) return i;
        seen += 1;
      }
    }
    return -1;
  };

  const qtyFirst = findNth(['qtyinentry', 'qtybase', 'baseqty'], 0);
  const qtySecond = findNth(['qtyinentry', 'entryqty'], 1);

  const poCol = findNth(['purchaseorder', 'pono', 'po']);
  const firstItem = findNth(['item', 'poitem'], 0);
  const secondItem = findNth(['item', 'refitem', 'refdocitem'], 1);

  return {
    ifDate: findNth(['ifdate']),
    ifTime: findNth(['iftime']),
    matDocument: findNth(['matdocument', 'matdoc', 'materialdocument']),
    docYear: findNth(['docyear', 'documentyear']),
    documentDate: findNth(['documentdate', 'docdate']),
    postingDate: findNth(['postingdate', 'postdate']),
    entryDate: findNth(['entrydate']),
    entryTime: findNth(['entrytime']),
    enteredBy: findNth(['enteredby', 'username']),
    headerText: findNth(['headertext']),
    blNo: findNth(['blno', 'bl']),
    docItem: findNth(['docitem']),
    customsType: findNth(['type', 'customstype', 'doctype']),
    regNumber: findNth(['regnumber', 'regno', 'ajuno']),
    regDate: findNth(['regdate']),
    movementType: findNth(['movementtype', 'mvttype']),
    inOutType: findNth(['inouttytpe', 'inouttype', 'flowtype']),
    material: findNth(['material', 'materialcode', 'itemcode']),
    materialDesc: findNth(['materialdesc', 'materialdescription', 'itemname']),
    valClass: findNth(['valclass', 'valuationclass']),
    plant: findNth(['plant']),
    location: findNth(['location', 'sloc', 'storagelocation']),
    batchNo: findNth(['batchno', 'batch', 'lotno']),
    vendor: findNth(['vendor', 'suppliercode']),
    vendorName: findNth(['vendornmae', 'vendorname', 'suppliername']),
    debitCredit: findNth(['debitcredit', 'shkzg', 'dc']),
    currency: findNth(['currency', 'curr']),
    amount: findNth(['amount', 'amt']),
    unit: findNth(['unit', 'baseunit', 'uom']),
    qtyFirst,
    qtySecond,
    unitOfEntry: findNth(['unitofentry', 'entryunit']),
    purchaseOrder: poCol,
    poItem: firstItem,
    soDoc: findNth(['sodoc', 'salesorder']),
    refDoc: findNth(['refdoc', 'referencedoc']),
    refDocItem: secondItem,
    pmOrder: findNth([
      'pmorder',
      'pmodr',
      'pmodre',
      'pmodor',
      'pmorderno',
      'pmoder',
      'prodorder',
      'workorder',
    ]),
    itemText: findNth(['itemtext', 'text', 'remark']),
    toMaterial: findNth(['tomaterial', 'targetmaterial']),
    toPlant: findNth(['toplant']),
    toSloc: findNth(['tosloc', 'tolocation']),
    toBatch: findNth(['tobatch', 'wmslot']),
  };
}

function cellStr(row: unknown[], colIdx: number): string {
  if (colIdx < 0 || colIdx >= row.length) return '';
  const v = row[colIdx];
  return v === undefined || v === null ? '' : String(v).trim();
}

/**
 * Parses an XLSX worksheet formatted as SAP IT Inventory BZ (43 columns).
 * Handles duplicate headers (`Qty in entry`, `Item`), SAP typos (`In/Out Tytpe`,
 * `Vendor Nmae`, `PM Oder`), and screenshot-style shifted Unit/Qty pairs.
 */
export function parseItInventoryBzSheet(ws: XLSX.WorkSheet): ItInventoryBzRow[] {
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: true,
    defval: '',
  });
  if (!aoa || aoa.length < 2) return [];

  // Find header row in first 10 rows
  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(10, aoa.length); i += 1) {
    if (isItInventoryBzHeaderRow(aoa[i])) {
      headerRowIdx = i;
      break;
    }
  }
  if (headerRowIdx < 0) return [];

  const map = buildBzColumnMap(aoa[headerRowIdx]);
  const results: ItInventoryBzRow[] = [];

  for (let r = headerRowIdx + 1; r < aoa.length; r += 1) {
    const row = aoa[r];
    if (!Array.isArray(row)) continue;

    const material = cellStr(row, map.material);
    const matDocument = cellStr(row, map.matDocument);
    if (!material && !matDocument) continue;

    // Smart handling of columns 28..31 (`Unit`, `Qty in entry`, `Qty in entry`, `Unit of entry`)
    const rawCUnit = map.unit >= 0 ? row[map.unit] : '';
    const rawCQ1 = map.qtyFirst >= 0 ? row[map.qtyFirst] : '';
    const rawCQ2 = map.qtySecond >= 0 ? row[map.qtySecond] : '';
    const rawCUEntry = map.unitOfEntry >= 0 ? row[map.unitOfEntry] : '';

    let unit = '';
    let qtyBase = 0;
    let qtyInEntry = 0;
    let unitOfEntry = '';

    // Case A: SAP screenshot shift -> `Unit` col has numeric qty and first `Qty in entry` has UOM text
    if (isPureNumericToken(rawCUnit) && !isPureNumericToken(rawCQ1) && String(rawCQ1 ?? '').trim()) {
      qtyBase = parseBzNumber(rawCUnit);
      unit = String(rawCQ1).trim().toUpperCase();
    } else {
      unit = isPureNumericToken(rawCUnit) ? '' : String(rawCUnit ?? '').trim().toUpperCase();
      qtyBase = parseBzNumber(rawCQ1);
    }

    if (isPureNumericToken(rawCQ2)) {
      qtyInEntry = parseBzNumber(rawCQ2);
    } else if (!unitOfEntry && String(rawCQ2 ?? '').trim()) {
      unitOfEntry = String(rawCQ2).trim().toUpperCase();
    }

    if (!unitOfEntry && !isPureNumericToken(rawCUEntry) && String(rawCUEntry ?? '').trim()) {
      unitOfEntry = String(rawCUEntry).trim().toUpperCase();
    } else if (qtyInEntry === 0 && isPureNumericToken(rawCUEntry)) {
      qtyInEntry = parseBzNumber(rawCUEntry);
    }

    // Standard fallback when second Qty in entry wasn't populated separately
    if (qtyInEntry === 0 && qtyBase !== 0) qtyInEntry = qtyBase;
    if (qtyBase === 0 && qtyInEntry !== 0) qtyBase = qtyInEntry;
    if (!unit && unitOfEntry) unit = unitOfEntry;
    if (!unitOfEntry && unit) unitOfEntry = unit;

    const dcRaw = cellStr(row, map.debitCredit).toUpperCase();
    const debitCredit: 'S' | 'H' | '' = dcRaw === 'H' ? 'H' : dcRaw === 'S' ? 'S' : '';

    const rawEffective = Math.abs(qtyInEntry || qtyBase);
    const signedQty =
      debitCredit === 'H' ? -rawEffective : debitCredit === 'S' ? rawEffective : qtyInEntry || qtyBase;

    const inOutType = cellStr(row, map.inOutType);
    const movementType = cellStr(row, map.movementType);
    const materialDesc = cellStr(row, map.materialDesc);
    const toSloc = cellStr(row, map.toSloc);
    const toMaterial = cellStr(row, map.toMaterial);

    const flowKind = classifyBzFlow({
      inOutType,
      movementType,
      debitCredit,
      materialDesc,
      toSloc,
      toMaterial,
    });

    results.push({
      rowIndex: r + 1,
      ifDate: formatBzDate(map.ifDate >= 0 ? row[map.ifDate] : ''),
      ifTime: formatBzTime(map.ifTime >= 0 ? row[map.ifTime] : ''),
      matDocument,
      docYear: cellStr(row, map.docYear),
      documentDate: formatBzDate(map.documentDate >= 0 ? row[map.documentDate] : ''),
      postingDate: formatBzDate(map.postingDate >= 0 ? row[map.postingDate] : ''),
      entryDate: formatBzDate(map.entryDate >= 0 ? row[map.entryDate] : ''),
      entryTime: formatBzTime(map.entryTime >= 0 ? row[map.entryTime] : ''),
      enteredBy: cellStr(row, map.enteredBy),
      headerText: cellStr(row, map.headerText),
      blNo: cellStr(row, map.blNo),
      docItem: cellStr(row, map.docItem),
      customsType: cellStr(row, map.customsType),
      regNumber: cellStr(row, map.regNumber),
      regDate: formatBzDate(map.regDate >= 0 ? row[map.regDate] : ''),
      movementType,
      inOutType,
      material,
      materialDesc: materialDesc || material,
      valClass: cellStr(row, map.valClass),
      plant: cellStr(row, map.plant) || '1ID4',
      location: cellStr(row, map.location),
      batchNo: cellStr(row, map.batchNo),
      vendor: cellStr(row, map.vendor),
      vendorName: cellStr(row, map.vendorName),
      debitCredit,
      currency: cellStr(row, map.currency),
      amount: parseBzNumber(map.amount >= 0 ? row[map.amount] : 0),
      unit,
      qtyBase: Math.abs(qtyBase),
      qtyInEntry: Math.abs(qtyInEntry),
      unitOfEntry,
      purchaseOrder: cellStr(row, map.purchaseOrder),
      poItem: cellStr(row, map.poItem),
      soDoc: cellStr(row, map.soDoc),
      refDoc: cellStr(row, map.refDoc),
      refDocItem: cellStr(row, map.refDocItem),
      pmOrder: cellStr(row, map.pmOrder),
      itemText: cellStr(row, map.itemText),
      toMaterial,
      toPlant: cellStr(row, map.toPlant),
      toSloc,
      toBatch: cellStr(row, map.toBatch),
      flowKind,
      signedQty,
      effectiveQty: rawEffective,
      effectiveUom: unitOfEntry || unit || 'KG',
    });
  }

  return results;
}

export interface ParsedItInventoryBzWorkbook {
  isBzFormat: boolean;
  rows: ItInventoryBzRow[];
  sheetNames: string[];
}

export function parseItInventoryBzWorkbook(buffer: ArrayBuffer): ParsedItInventoryBzWorkbook {
  const wb = XLSX.read(buffer, { type: 'array' });
  const allRows: ItInventoryBzRow[] = [];
  let isBzFormat = false;

  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const rows = parseItInventoryBzSheet(ws);
    if (rows.length > 0) {
      isBzFormat = true;
      allRows.push(...rows);
    } else {
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
      if (aoa.slice(0, 10).some((r) => isItInventoryBzHeaderRow(r))) {
        isBzFormat = true;
      }
    }
  }

  return {
    isBzFormat,
    rows: allRows,
    sheetNames: wb.SheetNames,
  };
}

export interface ItInventoryBzExportInput {
  ifDate?: string;
  ifTime?: string;
  matDocument?: string;
  docYear?: string;
  documentDate?: string;
  postingDate?: string;
  entryDate?: string;
  entryTime?: string;
  enteredBy?: string;
  headerText?: string;
  blNo?: string;
  docItem?: string;
  customsType?: string;
  regNumber?: string;
  regDate?: string;
  movementType?: string;
  inOutType?: string;
  material: string;
  materialDesc: string;
  valClass?: string;
  plant?: string;
  location?: string;
  batchNo?: string;
  vendor?: string;
  vendorName?: string;
  debitCredit?: 'S' | 'H' | '';
  currency?: string;
  amount?: number | string;
  unit?: string;
  qtyBase?: number;
  qtyInEntry?: number;
  unitOfEntry?: string;
  purchaseOrder?: string;
  poItem?: string;
  soDoc?: string;
  refDoc?: string;
  refDocItem?: string;
  pmOrder?: string;
  itemText?: string;
  toMaterial?: string;
  toPlant?: string;
  toSloc?: string;
  toBatch?: string;
}

export function bzRowToAoaRow(r: ItInventoryBzExportInput): (string | number)[] {
  const qtyBase = r.qtyBase ?? r.qtyInEntry ?? 0;
  const qtyEntry = r.qtyInEntry ?? qtyBase;
  const unit = (r.unit ?? r.unitOfEntry ?? 'KG').toUpperCase();
  const unitEntry = (r.unitOfEntry ?? unit).toUpperCase();
  const posting = r.postingDate ?? '2026-12-09';
  return [
    r.ifDate ?? posting,
    r.ifTime ?? '08:00:00',
    r.matDocument ?? '',
    r.docYear ?? (posting.slice(0, 4) || '2026'),
    r.documentDate ?? posting,
    posting,
    r.entryDate ?? posting,
    r.entryTime ?? '08:00:00',
    r.enteredBy ?? 'SAP_IF',
    r.headerText ?? '',
    r.blNo ?? '',
    r.docItem ?? '1',
    r.customsType ?? '',
    r.regNumber ?? '',
    r.regDate ?? '',
    r.movementType ?? '',
    r.inOutType ?? '',
    r.material,
    r.materialDesc,
    r.valClass ?? '',
    r.plant ?? '1ID4',
    r.location ?? '',
    r.batchNo ?? '',
    r.vendor ?? '',
    r.vendorName ?? '',
    r.debitCredit ?? 'S',
    r.currency ?? '',
    r.amount ?? '',
    unit,
    qtyBase,
    qtyEntry,
    unitEntry,
    r.purchaseOrder ?? '',
    r.poItem ?? '',
    r.soDoc ?? '',
    r.refDoc ?? '',
    r.refDocItem ?? '',
    r.pmOrder ?? '',
    r.itemText ?? '',
    r.toMaterial ?? '',
    r.toPlant ?? '',
    r.toSloc ?? '',
    r.toBatch ?? '',
  ];
}

export function buildBzWorksheet(rows: ItInventoryBzExportInput[]): XLSX.WorkSheet {
  const aoa: (string | number)[][] = [
    [...IT_INVENTORY_BZ_HEADERS],
    ...rows.map(bzRowToAoaRow),
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = IT_INVENTORY_BZ_HEADERS.map((h) => ({
    wch: Math.max(11, Math.min(34, h.length + 4)),
  }));
  return ws;
}

export function downloadUnifiedItInventoryBzWorkbook(
  filename: string,
  sheetName: string,
  rows: ItInventoryBzExportInput[],
  extraSheets?: { name: string; rows: Record<string, unknown>[] }[]
): void {
  const wb = XLSX.utils.book_new();
  const safeMainName = sheetName.slice(0, 31);
  XLSX.utils.book_append_sheet(wb, buildBzWorksheet(rows), safeMainName);

  if (Array.isArray(extraSheets)) {
    for (const extra of extraSheets) {
      if (!extra.rows.length) continue;
      const wsExtra = XLSX.utils.json_to_sheet(extra.rows);
      XLSX.utils.book_append_sheet(wb, wsExtra, extra.name.slice(0, 31));
    }
  }

  XLSX.writeFile(wb, filename);
}
