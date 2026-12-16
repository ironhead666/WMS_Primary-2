import * as XLSX from 'xlsx';
import { StockItem, StockTransaction, StorageLocationCode } from '../types/wms';
import { computeSlocBalances } from './barcode';

/**
 * Exact 17-column SAP MB51 Material Document List history export schema.
 */
export const MB51_HISTORY_HEADERS: readonly string[] = [
  'Material',
  'Material description',
  'Plant',
  'Storage location',
  'Movement type',
  'Movement Type Text',
  'Batch',
  'Quantity',
  'Order',
  'Base Unit of Measure',
  'Amt.in Loc.Cur.',
  'Posting Date',
  'Purchase order',
  'Material Document',
  'Entry Date',
  'Time of Entry',
  'User Name',
] as const;

export interface Mb51HistoryRow {
  rowIndex: number;
  material: string;
  materialDescription: string;
  plant: string;
  storageLocation: string;
  movementType: string;
  movementTypeText: string;
  batch: string;
  quantity: number;
  order: string;
  baseUom: string;
  amountLocal: number;
  postingDate: string;
  purchaseOrder: string;
  materialDocument: string;
  entryDate: string;
  timeOfEntry: string;
  userName: string;
  direction: 'IN' | 'OUT' | 'ZERO';
  valid: boolean;
}

export type Mb51SlocTarget = StorageLocationCode | 'IGNORE';

export type Mb51SlocTargetMap = Record<string, Mb51SlocTarget>;

export interface Mb51ValidationRow {
  key: string;
  material: string;
  materialDescription: string;
  plant: string;
  sapSloc: string;
  mappedSloc: Mb51SlocTarget;
  baseUom: string;
  inQty: number;
  outQty: number;
  netMb51Qty: number;
  docCount: number;
  sampleDocs: string[];
  sampleOrders: string[];
  sampleBatches: string[];
  movementTexts: string[];
  itemExistsInWms: boolean;
  currentWmsSlocQty: number;
  currentWmsTotalQty: number;
  varianceQty: number;
  status: 'MATCHED' | 'MISSING_IN_WMS' | 'QTY_VARIANCE' | 'NEGATIVE_MB51' | 'IGNORED';
}

export interface Mb51DocCheckRow {
  materialDocument: string;
  postingDate: string;
  movementTypeText: string;
  lineCount: number;
  netQty: number;
  sapSlocs: string[];
  foundInWms: boolean;
  matchedTxCount: number;
}

export interface Mb51ValidationReport {
  totalRows: number;
  validRows: number;
  uniqueMaterials: number;
  uniqueDocuments: number;
  totalInQty: number;
  totalOutQty: number;
  netQty: number;
  matchedGroups: number;
  discrepancyGroups: number;
  missingItemGroups: number;
  negativeNetGroups: number;
  matchedDocCount: number;
  unmatchedDocCount: number;
  distinctSapSlocs: string[];
  materialRows: Mb51ValidationRow[];
  docRows: Mb51DocCheckRow[];
}

export interface Mb51BeginningBalanceEntry {
  material: string;
  materialDescription: string;
  sapSloc: string;
  targetSloc: StorageLocationCode;
  baseUom: string;
  targetQty: number;
  inQty: number;
  outQty: number;
  sampleDocs: string[];
  sampleBatches: string[];
  sampleOrders: string[];
}

export interface Mb51BeginningBalanceApplyOptions {
  mode: 'SET_EXACT' | 'SEED_POSITIVE_ONLY';
  autoCreateMissingItems: boolean;
  skipMatched: boolean;
  sourceFile: string;
  cutoverDate: string;
  uploadSignature: string;
  allowReapplyDuplicateSignature?: boolean;
}

function normCol(v: unknown): string {
  return String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function parseMb51SignedNumber(raw: unknown): number {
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

function formatMb51Date(val: unknown): string {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = String(val).trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const slash = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slash) {
    const [, p1, p2, yyyy] = slash;
    const n1 = Number(p1);
    const n2 = Number(p2);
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

function formatMb51Time(val: unknown): string {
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

export function getDefaultMb51SlocTarget(sapSloc: string): Mb51SlocTarget {
  const s = sapSloc.trim().toUpperCase();
  if (s === '7100' || s === '7000') return '7100';
  if (s === '8100') return '8100';
  if (s === 'CHAMBER_1' || s === 'CHAMBER 1' || s === 'CH1') return 'CHAMBER_1';
  if (s === 'CHAMBER_2' || s === 'CHAMBER 2' || s === 'CH2') return 'CHAMBER_2';
  if (s === 'CHAMBER_3' || s === 'CHAMBER 3' || s === 'CH3') return 'CHAMBER_3';
  if (s === 'CHAMBER_4' || s === 'CHAMBER 4' || s === 'CH4') return 'CHAMBER_4';
  if (s === 'CHAMBER_5' || s === 'CHAMBER 5' || s === 'CH5') return 'CHAMBER_5';
  if (s === 'CHAMBER_6' || s === 'CHAMBER 6' || s === 'CH6') return 'CHAMBER_6';
  // Raw/Secondary WH 6000, Main WH 8000, Eng WH 9020 map to WMS Main Warehouse 8000 by default
  return '8000';
}

export function getSlocQtyFromSummary(
  summary: ReturnType<typeof computeSlocBalances>,
  target: StorageLocationCode
): number {
  if (target === '8000') return summary.warehouse8000;
  if (target === '8100') return summary.warehouse8100;
  if (target === '7100') return summary.shopFloor7100;
  return summary.chambers[target] ?? 0;
}

export function parseMb51Workbook(buffer: ArrayBuffer): Mb51HistoryRow[] {
  const wb = XLSX.read(buffer, { type: 'array' });
  const rowsOut: Mb51HistoryRow[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: '',
    });
    if (!aoa || aoa.length < 2) continue;

    let headerIdx = -1;
    for (let i = 0; i < Math.min(10, aoa.length); i += 1) {
      const normalized = new Set((aoa[i] || []).map(normCol).filter(Boolean));
      const hasMat = normalized.has('material');
      const hasQty = normalized.has('quantity') || normalized.has('qtyinune') || normalized.has('qty');
      const hasDoc = normalized.has('materialdocument') || normalized.has('matdoc') || normalized.has('matdocument');
      if (hasMat && (hasQty || hasDoc)) {
        headerIdx = i;
        break;
      }
    }
    if (headerIdx < 0) continue;

    const hdrs = (aoa[headerIdx] || []).map(normCol);
    const colOf = (aliases: string[]): number => {
      for (let i = 0; i < hdrs.length; i += 1) {
        if (aliases.includes(hdrs[i])) return i;
      }
      return -1;
    };

    const idxMat = colOf(['material', 'materialcode', 'itemcode']);
    const idxDesc = colOf(['materialdescription', 'materialdesc', 'description', 'itemname']);
    const idxPlant = colOf(['plant']);
    const idxSloc = colOf(['storagelocation', 'sloc', 'location', 'stloc']);
    const idxMvt = colOf(['movementtype', 'mvttype', 'mvt']);
    const idxMvtText = colOf(['movementtypetext', 'mvttext', 'movementtext']);
    const idxBatch = colOf(['batch', 'batchno', 'lotno']);
    const idxQty = colOf(['quantity', 'qty', 'qtyinune', 'qtyinentry']);
    const idxOrder = colOf(['order', 'prodorder', 'pmorder', 'workorder']);
    const idxUom = colOf(['baseunitofmeasure', 'unit', 'uom', 'bun']);
    const idxAmt = colOf(['amtinloccur', 'amount', 'localamount']);
    const idxPostDate = colOf(['postingdate', 'postdate', 'date']);
    const idxPo = colOf(['purchaseorder', 'pono', 'po']);
    const idxMatDoc = colOf(['materialdocument', 'matdocument', 'matdoc']);
    const idxEntryDate = colOf(['entrydate']);
    const idxEntryTime = colOf(['timeofentry', 'entrytime']);
    const idxUser = colOf(['username', 'enteredby', 'user']);

    const strAt = (r: unknown[], c: number): string =>
      c >= 0 && c < r.length && r[c] !== undefined && r[c] !== null
        ? String(r[c]).trim()
        : '';

    for (let r = headerIdx + 1; r < aoa.length; r += 1) {
      const row = aoa[r];
      if (!Array.isArray(row)) continue;
      const material = strAt(row, idxMat);
      if (!material) continue;

      const quantity = parseMb51SignedNumber(idxQty >= 0 ? row[idxQty] : 0);
      const storageLocation = strAt(row, idxSloc) || '8000';
      const direction: 'IN' | 'OUT' | 'ZERO' =
        quantity > 0 ? 'IN' : quantity < 0 ? 'OUT' : 'ZERO';

      rowsOut.push({
        rowIndex: r + 1,
        material,
        materialDescription: strAt(row, idxDesc) || material,
        plant: strAt(row, idxPlant) || '1ID4',
        storageLocation,
        movementType: strAt(row, idxMvt),
        movementTypeText: strAt(row, idxMvtText),
        batch: strAt(row, idxBatch),
        quantity: Number(quantity.toFixed(4)),
        order: strAt(row, idxOrder),
        baseUom: (strAt(row, idxUom) || 'KG').toUpperCase(),
        amountLocal: parseMb51SignedNumber(idxAmt >= 0 ? row[idxAmt] : 0),
        postingDate: formatMb51Date(idxPostDate >= 0 ? row[idxPostDate] : ''),
        purchaseOrder: strAt(row, idxPo),
        materialDocument: strAt(row, idxMatDoc),
        entryDate: formatMb51Date(idxEntryDate >= 0 ? row[idxEntryDate] : ''),
        timeOfEntry: formatMb51Time(idxEntryTime >= 0 ? row[idxEntryTime] : ''),
        userName: strAt(row, idxUser),
        direction,
        valid: Boolean(material && storageLocation),
      });
    }
  }

  return rowsOut;
}

export function buildMb51UploadSignature(rows: Mb51HistoryRow[]): string {
  const docSet = new Set<string>();
  let totalAbs = 0;
  for (const r of rows) {
    if (r.materialDocument) docSet.add(r.materialDocument);
    totalAbs += Math.abs(r.quantity);
  }
  const minDate = rows.map((r) => r.postingDate).filter(Boolean).sort()[0] ?? 'na';
  const maxDate = rows.map((r) => r.postingDate).filter(Boolean).sort().slice(-1)[0] ?? 'na';
  return `MB51:${rows.length}:${docSet.size}:${Number(totalAbs.toFixed(2))}:${minDate}:${maxDate}`;
}

export function validateMb51AgainstWms(
  rows: Mb51HistoryRow[],
  items: StockItem[],
  transactions: StockTransaction[],
  slocMap: Mb51SlocTargetMap = {}
): Mb51ValidationReport {
  const itemByCode = new Map<string, StockItem>();
  for (const it of items) {
    itemByCode.set(it.code.trim().toUpperCase(), it);
  }

  interface AggBucket {
    material: string;
    materialDescription: string;
    plant: string;
    sapSloc: string;
    baseUom: string;
    inQty: number;
    outQty: number;
    netMb51Qty: number;
    docs: Set<string>;
    orders: Set<string>;
    batches: Set<string>;
    mvtTexts: Set<string>;
  }

  const groupMap = new Map<string, AggBucket>();
  const sapSlocSet = new Set<string>();
  const uniqueMaterialsSet = new Set<string>();
  const docAgg = new Map<
    string,
    {
      materialDocument: string;
      postingDate: string;
      mvtText: string;
      lineCount: number;
      netQty: number;
      slocs: Set<string>;
    }
  >();

  let validRows = 0;
  let totalInQty = 0;
  let totalOutQty = 0;

  for (const r of rows) {
    if (!r.valid) continue;
    validRows += 1;

    const normMat = r.material.trim();
    const normSloc = r.storageLocation.trim() || '8000';
    uniqueMaterialsSet.add(normMat.toUpperCase());
    sapSlocSet.add(normSloc);

    const gKey = `${normMat.toUpperCase()}::${r.plant}::${normSloc}`;
    const existing = groupMap.get(gKey) ?? {
      material: normMat,
      materialDescription: r.materialDescription,
      plant: r.plant,
      sapSloc: normSloc,
      baseUom: r.baseUom,
      inQty: 0,
      outQty: 0,
      netMb51Qty: 0,
      docs: new Set<string>(),
      orders: new Set<string>(),
      batches: new Set<string>(),
      mvtTexts: new Set<string>(),
    };

    if (r.quantity > 0) {
      existing.inQty += r.quantity;
      totalInQty += r.quantity;
    } else if (r.quantity < 0) {
      const absOut = Math.abs(r.quantity);
      existing.outQty += absOut;
      totalOutQty += absOut;
    }
    existing.netMb51Qty += r.quantity;
    if (r.materialDocument) existing.docs.add(r.materialDocument);
    if (r.order) existing.orders.add(r.order);
    if (r.batch) existing.batches.add(r.batch);
    if (r.movementTypeText) existing.mvtTexts.add(r.movementTypeText);
    groupMap.set(gKey, existing);

    if (r.materialDocument) {
      const d = docAgg.get(r.materialDocument) ?? {
        materialDocument: r.materialDocument,
        postingDate: r.postingDate,
        mvtText: r.movementTypeText,
        lineCount: 0,
        netQty: 0,
        slocs: new Set<string>(),
      };
      d.lineCount += 1;
      d.netQty += r.quantity;
      d.slocs.add(normSloc);
      docAgg.set(r.materialDocument, d);
    }
  }

  // Index existing WMS transactions by material document references
  const txDocIndex = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.reversed) continue;
    const refs = [tx.poNo, tx.docRef, tx.blNo, tx.lotId, tx.barcode];
    for (const ref of refs) {
      const token = String(ref ?? '').trim().toUpperCase();
      if (!token || token === '-') continue;
      txDocIndex.set(token, (txDocIndex.get(token) ?? 0) + 1);
    }
  }

  const materialRows: Mb51ValidationRow[] = [];
  let matchedGroups = 0;
  let discrepancyGroups = 0;
  let missingItemGroups = 0;
  let negativeNetGroups = 0;

  for (const [key, b] of groupMap.entries()) {
    const mappedSloc: Mb51SlocTarget =
      slocMap[b.sapSloc] ?? getDefaultMb51SlocTarget(b.sapSloc);
    const wmsItem = itemByCode.get(b.material.toUpperCase());

    let currentWmsSlocQty = 0;
    let currentWmsTotalQty = wmsItem ? wmsItem.stock : 0;
    if (wmsItem && mappedSloc !== 'IGNORE') {
      const slocBals = computeSlocBalances(
        transactions,
        wmsItem.code,
        wmsItem.stock,
        mappedSloc === '8100' ? '8100' : '8000'
      );
      currentWmsSlocQty = Number(getSlocQtyFromSummary(slocBals, mappedSloc).toFixed(4));
      currentWmsTotalQty = Number(wmsItem.stock.toFixed(4));
    }

    const netMb51Qty = Number(b.netMb51Qty.toFixed(4));
    const varianceQty =
      mappedSloc === 'IGNORE' ? 0 : Number((netMb51Qty - currentWmsSlocQty).toFixed(4));

    let status: Mb51ValidationRow['status'];
    if (mappedSloc === 'IGNORE') {
      status = 'IGNORED';
    } else if (netMb51Qty < -0.001) {
      status = 'NEGATIVE_MB51';
      negativeNetGroups += 1;
      discrepancyGroups += 1;
    } else if (!wmsItem) {
      status = 'MISSING_IN_WMS';
      missingItemGroups += 1;
      discrepancyGroups += 1;
    } else if (Math.abs(varianceQty) <= 0.01) {
      status = 'MATCHED';
      matchedGroups += 1;
    } else {
      status = 'QTY_VARIANCE';
      discrepancyGroups += 1;
    }

    materialRows.push({
      key,
      material: b.material,
      materialDescription: b.materialDescription,
      plant: b.plant,
      sapSloc: b.sapSloc,
      mappedSloc,
      baseUom: b.baseUom,
      inQty: Number(b.inQty.toFixed(4)),
      outQty: Number(b.outQty.toFixed(4)),
      netMb51Qty,
      docCount: b.docs.size,
      sampleDocs: Array.from(b.docs).slice(0, 5),
      sampleOrders: Array.from(b.orders).slice(0, 3),
      sampleBatches: Array.from(b.batches).slice(0, 3),
      movementTexts: Array.from(b.mvtTexts).slice(0, 3),
      itemExistsInWms: Boolean(wmsItem),
      currentWmsSlocQty,
      currentWmsTotalQty,
      varianceQty,
      status,
    });
  }

  materialRows.sort((a, b) => {
    const order = { MISSING_IN_WMS: 0, QTY_VARIANCE: 1, NEGATIVE_MB51: 2, MATCHED: 3, IGNORED: 4 };
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    return a.material.localeCompare(b.material);
  });

  const docRows: Mb51DocCheckRow[] = [];
  let matchedDocCount = 0;
  let unmatchedDocCount = 0;

  for (const d of docAgg.values()) {
    const upperDoc = d.materialDocument.trim().toUpperCase();
    const matchedTxCount =
      txDocIndex.get(upperDoc) ?? txDocIndex.get(`MB51-${upperDoc}`) ?? 0;
    const foundInWms = matchedTxCount > 0;
    if (foundInWms) matchedDocCount += 1;
    else unmatchedDocCount += 1;
    docRows.push({
      materialDocument: d.materialDocument,
      postingDate: d.postingDate,
      movementTypeText: d.mvtText,
      lineCount: d.lineCount,
      netQty: Number(d.netQty.toFixed(4)),
      sapSlocs: Array.from(d.slocs),
      foundInWms,
      matchedTxCount,
    });
  }

  docRows.sort((a, b) => a.materialDocument.localeCompare(b.materialDocument));

  return {
    totalRows: rows.length,
    validRows,
    uniqueMaterials: uniqueMaterialsSet.size,
    uniqueDocuments: docRows.length,
    totalInQty: Number(totalInQty.toFixed(4)),
    totalOutQty: Number(totalOutQty.toFixed(4)),
    netQty: Number((totalInQty - totalOutQty).toFixed(4)),
    matchedGroups,
    discrepancyGroups,
    missingItemGroups,
    negativeNetGroups,
    matchedDocCount,
    unmatchedDocCount,
    distinctSapSlocs: Array.from(sapSlocSet).sort(),
    materialRows,
    docRows,
  };
}

export const SAMPLE_MB51_ROWS: Mb51HistoryRow[] = [
  {
    rowIndex: 2,
    material: '1000044214',
    materialDescription: 'IN.LINER;PAPER;ESSE ITS;PRINTED;COATED;',
    plant: '1ID4',
    storageLocation: '6000',
    movementType: '311',
    movementTypeText: 'TF trfr within plant',
    batch: 'BATCH-LNR-01',
    quantity: -39.25,
    order: '',
    baseUom: 'RL',
    amountLocal: 0,
    postingDate: '2026-07-06',
    purchaseOrder: '',
    materialDocument: '4948697324',
    entryDate: '2026-07-06',
    timeOfEntry: '12:37:54 PM',
    userName: 'ZSEAI001',
    direction: 'OUT',
    valid: true,
  },
  {
    rowIndex: 3,
    material: '1000044214',
    materialDescription: 'IN.LINER;PAPER;ESSE ITS;PRINTED;COATED;',
    plant: '1ID4',
    storageLocation: '7000',
    movementType: '311',
    movementTypeText: 'TF trfr within plant',
    batch: 'BATCH-LNR-01',
    quantity: 39.25,
    order: '',
    baseUom: 'RL',
    amountLocal: 0,
    postingDate: '2026-07-06',
    purchaseOrder: '',
    materialDocument: '4948697324',
    entryDate: '2026-07-06',
    timeOfEntry: '12:37:54 PM',
    userName: 'ZSEAI001',
    direction: 'IN',
    valid: true,
  },
  {
    rowIndex: 4,
    material: '1000047483',
    materialDescription: 'IN. FRAME;100SS_RECT;ESSE ITS BP(INA_LO',
    plant: '1ID4',
    storageLocation: '7000',
    movementType: '311',
    movementTypeText: 'TF trfr within plant',
    batch: 'BATCH-FRM-01',
    quantity: 39.65,
    order: '',
    baseUom: 'RL',
    amountLocal: 0,
    postingDate: '2026-07-06',
    purchaseOrder: '',
    materialDocument: '4948697324',
    entryDate: '2026-07-06',
    timeOfEntry: '12:37:54 PM',
    userName: 'ZSEAI001',
    direction: 'IN',
    valid: true,
  },
  {
    rowIndex: 5,
    material: '1000047627',
    materialDescription: 'TIP PAPER;70;S80;Z;0;TF_BMJ;ESSE ITS DE',
    plant: '1ID4',
    storageLocation: '7000',
    movementType: '311',
    movementTypeText: 'TF trfr within plant',
    batch: 'BATCH-TIP-01',
    quantity: 42.3,
    order: '',
    baseUom: 'RL',
    amountLocal: 0,
    postingDate: '2026-07-06',
    purchaseOrder: '',
    materialDocument: '4948697324',
    entryDate: '2026-07-06',
    timeOfEntry: '12:37:54 PM',
    userName: 'ZSEAI001',
    direction: 'IN',
    valid: true,
  },
  {
    rowIndex: 6,
    material: '1000053809',
    materialDescription: 'FILTER;FLAVORED WITH CAPSULE;ACETATE TJN',
    plant: '1ID4',
    storageLocation: '7000',
    movementType: '311',
    movementTypeText: 'TF trfr within plant',
    batch: 'FLT-2607-01',
    quantity: 1024.87,
    order: '',
    baseUom: 'KST',
    amountLocal: 0,
    postingDate: '2026-07-06',
    purchaseOrder: '',
    materialDocument: '4948697518',
    entryDate: '2026-07-06',
    timeOfEntry: '1:08:51 PM',
    userName: 'ZSEAI001',
    direction: 'IN',
    valid: true,
  },
  {
    rowIndex: 7,
    material: '1000044039',
    materialDescription: 'HARD CARTON;100 SS(RECT.);ESSE CH STRAV',
    plant: '1ID4',
    storageLocation: '6000',
    movementType: '101',
    movementTypeText: 'GR goods receipt',
    batch: 'CRT-2607-01',
    quantity: 120.0,
    order: '',
    baseUom: 'KSH',
    amountLocal: 0,
    postingDate: '2026-07-06',
    purchaseOrder: '4500115376',
    materialDocument: '4948697951',
    entryDate: '2026-07-06',
    timeOfEntry: '1:15:54 PM',
    userName: 'ZSEAI001',
    direction: 'IN',
    valid: true,
  },
  {
    rowIndex: 8,
    material: '1000044039',
    materialDescription: 'HARD CARTON;100 SS(RECT.);ESSE CH STRAV',
    plant: '1ID4',
    storageLocation: '6000',
    movementType: '311',
    movementTypeText: 'TF trfr within plant',
    batch: 'CRT-2607-01',
    quantity: -14.0,
    order: '',
    baseUom: 'KSH',
    amountLocal: 0,
    postingDate: '2026-07-06',
    purchaseOrder: '',
    materialDocument: '4948697951',
    entryDate: '2026-07-06',
    timeOfEntry: '1:15:54 PM',
    userName: 'ZSEAI001',
    direction: 'OUT',
    valid: true,
  },
  {
    rowIndex: 9,
    material: '1000044039',
    materialDescription: 'HARD CARTON;100 SS(RECT.);ESSE CH STRAV',
    plant: '1ID4',
    storageLocation: '7000',
    movementType: '311',
    movementTypeText: 'TF trfr within plant',
    batch: 'CRT-2607-01',
    quantity: 14.0,
    order: '',
    baseUom: 'KSH',
    amountLocal: 0,
    postingDate: '2026-07-06',
    purchaseOrder: '',
    materialDocument: '4948697951',
    entryDate: '2026-07-06',
    timeOfEntry: '1:15:54 PM',
    userName: 'ZSEAI001',
    direction: 'IN',
    valid: true,
  },
  {
    rowIndex: 10,
    material: '9000119550',
    materialDescription: 'CLAMP PIPE;COMAS;CLAMP1',
    plant: '1ID4',
    storageLocation: '9020',
    movementType: '511',
    movementTypeText: 'Delivery w/o charge',
    batch: '',
    quantity: 44,
    order: '',
    baseUom: 'EA',
    amountLocal: 0,
    postingDate: '2026-07-01',
    purchaseOrder: '',
    materialDocument: '4948508407',
    entryDate: '2026-07-01',
    timeOfEntry: '10:23:53 AM',
    userName: 'TSM20231301',
    direction: 'IN',
    valid: true,
  },
  {
    rowIndex: 11,
    material: '9000119550',
    materialDescription: 'CLAMP PIPE;COMAS;CLAMP1',
    plant: '1ID4',
    storageLocation: '9020',
    movementType: '512',
    movementTypeText: 'RE deliv. w/o charge',
    batch: '',
    quantity: -44,
    order: '',
    baseUom: 'EA',
    amountLocal: 0,
    postingDate: '2026-07-01',
    purchaseOrder: '',
    materialDocument: '4948514067',
    entryDate: '2026-07-01',
    timeOfEntry: '12:59:34 PM',
    userName: 'TSM20231301',
    direction: 'OUT',
    valid: true,
  },
];

export function downloadMb51Template(): void {
  const wb = XLSX.utils.book_new();
  const aoa: (string | number)[][] = [
    [...MB51_HISTORY_HEADERS],
    ...SAMPLE_MB51_ROWS.map((r) => [
      r.material,
      r.materialDescription,
      r.plant,
      r.storageLocation,
      r.movementType,
      r.movementTypeText,
      r.batch,
      r.quantity,
      r.order,
      r.baseUom,
      r.amountLocal,
      r.postingDate,
      r.purchaseOrder,
      r.materialDocument,
      r.entryDate,
      r.timeOfEntry,
      r.userName,
    ]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = MB51_HISTORY_HEADERS.map((h) => ({
    wch: Math.max(13, h.length + 4),
  }));
  XLSX.utils.book_append_sheet(wb, ws, 'MB51_History');
  XLSX.writeFile(wb, 'template_sap_mb51_history_beginning_balance.xlsx');
}
