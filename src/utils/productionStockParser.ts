import * as XLSX from 'xlsx';
import { ProcessStage, SemiProductCategory } from '../types/wms';

export type CategoryOverrideOption = 'AUTO' | SemiProductCategory;

export interface ParsedProductionUploadRow {
  rowNumber: number;
  sapCode: string;
  itemName: string;
  batchNo: string;
  lotId: string;
  qty: number;
  orderQty?: number;
  totalGrQty?: number;
  category: SemiProductCategory;
  sourceSystem: 'MES' | 'SAP';
  processStage: ProcessStage;
  plant?: string;
  prodProcess?: string;
  prodProcessDesc?: string;
  machineGroup?: string;
  machineGroupName?: string;
  materialGroup?: string;
  matGroupDesc?: string;
  trialProduct?: string;
  prodVersion?: string;
  ppgNo?: string;
  bondedZoneId?: string;
  sapStorageLocation?: string;
  sapStorageLocationName?: string;
  giConfirmed?: string;
  confirmFlag?: string;
  sapStatus?: string;
  orderEndDate?: string;
  errorMsg?: string;
  postingDate?: string;
  workOrder: string;
  workDate: string;
  worker: string;
  operationId: string;
  valid: boolean;
  usedFallbackQty: boolean;
  errorReason?: string;
}

export interface ParsedMesGiRow {
  rowNumber: number;
  workOrder: string;
  sapCode: string;
  itemName: string;
  qty: number;
  giDate: string;
  lotId: string;
  batchNo: string;
  note: string;
  valid: boolean;
  errorReason?: string;
}

export function detectSemiProductCategory(
  itemName: string,
  override: CategoryOverrideOption = 'AUTO'
): SemiProductCategory {
  if (override !== 'AUTO') return override;
  const upper = itemName.toUpperCase();
  if (upper.includes('FLAVOR') || upper.includes('CASING')) {
    return 'CASING FLAVOR';
  }
  if (upper.includes('MIXTOB') || upper.includes('MIX TOB')) {
    return 'MIX TOB';
  }
  if (upper.includes('DIET') || upper.includes('EXPAND') || upper.includes('MIDSCE')) {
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

function pickRaw(row: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const found = entries.find(([k]) => normalizeCol(k) === cand);
    if (found && found[1] !== undefined && found[1] !== null && String(found[1]).trim() !== '') {
      return found[1];
    }
  }
  return '';
}

function pickCell(row: Record<string, unknown>, candidates: string[]): string {
  const val = pickRaw(row, candidates);
  return val === undefined || val === null ? '' : String(val).trim();
}

function formatDateValue(val: unknown): string {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const mm = String(parsed.m).padStart(2, '0');
      const dd = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${mm}-${dd}`;
    }
  }
  const str = String(val).trim();
  // Normalize M/D/YYYY (SAP US export: 11/2/2026) -> YYYY-MM-DD
  const mdyMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdyMatch) {
    const [, p1, p2, yyyy] = mdyMatch;
    const n1 = Number(p1);
    const n2 = Number(p2);
    // SAP exports in M/D/YYYY; if n1 > 12, treat as D/M/YYYY
    const mm = n1 > 12 ? p2 : p1;
    const dd = n1 > 12 ? p1 : p2;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  // Normalize DD.MM.YYYY (SAP EU export) -> YYYY-MM-DD
  const dmyDotMatch = str.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (dmyDotMatch) {
    const [, dd, mm, yyyy] = dmyDotMatch;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return str;
}

function parseNum(raw: string): number {
  if (!raw) return NaN;
  const trimmed = raw.replace(/\s*(kg|g|pcs|box|set|sh)$/i, '').trim();
  if (!trimmed) return NaN;
  const hasComma = trimmed.includes(',');
  const hasDot = trimmed.includes('.');
  let normalized = trimmed;
  if (hasComma && hasDot) {
    if (trimmed.lastIndexOf('.') > trimmed.lastIndexOf(',')) {
      normalized = trimmed.replace(/,/g, '');
    } else {
      normalized = trimmed.replace(/\./g, '').replace(/,/g, '.');
    }
  } else if (hasComma) {
    normalized = /^\d{1,3}(,\d{3})+$/.test(trimmed)
      ? trimmed.replace(/,/g, '')
      : trimmed.replace(/,/g, '.');
  }
  return Number(normalized);
}

export function detectSemiProductCategoryFromSap(
  itemName: string,
  matGrpDesc: string,
  procDesc: string,
  override: CategoryOverrideOption = 'AUTO'
): SemiProductCategory {
  if (override !== 'AUTO') return override;
  const grpUpper = matGrpDesc.toUpperCase();
  const procUpper = procDesc.toUpperCase();
  const descUpper = itemName.toUpperCase();

  if (grpUpper.includes('CASING') || grpUpper.includes('FLAVOR') || procUpper.includes('FLAVOR')) {
    return 'CASING FLAVOR';
  }
  if (grpUpper.includes('CUT RAG') || grpUpper.includes('CUTRAG') || descUpper.includes('CUTRAG') || descUpper.includes('CUT RAG')) {
    if (grpUpper.includes('EXPAND') || descUpper.includes('EXPANDED CUTRAG') || procUpper.includes('DIET')) {
      return 'DIET';
    }
    return 'CUTRAG PRODUKSI';
  }
  if (grpUpper.includes('MIX TOB') || grpUpper.includes('MIXTOB')) {
    return 'MIX TOB';
  }
  if (grpUpper.includes('EXPAND') || procUpper.includes('DIET') || descUpper.includes('DIET') || descUpper.includes('EXPAND')) {
    return 'DIET';
  }
  if (grpUpper.includes('TOAST') || procUpper.includes('TOAST') || descUpper.includes('TOAST') || descUpper.includes('BURLEY')) {
    return 'TOAST';
  }
  return 'CUTRAG PRODUKSI';
}

export function parseProductionStockWorkbook(
  buffer: ArrayBuffer,
  options?: {
    defaultQty?: number;
    categoryOverride?: CategoryOverrideOption;
    sourceSystem?: 'MES' | 'SAP';
  }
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
  const defaultSource = options?.sourceSystem ?? 'MES';

  let lastProdDate = '';
  let lastPlant = '';

  return jsonRows
    .map((row, idx) => {
      const plant = pickCell(row, ['plant', 'werks']) || lastPlant;
      if (plant) lastPlant = plant;

      const sapCode = pickCell(row, [
        'sapcode',
        'material',
        'materialnumber',
        'matnr',
        'itemcode',
        'kodeitem',
        'code',
      ]);
      const itemName = pickCell(row, [
        'itemname',
        'materialdesc',
        'materialdescription',
        'maktx',
        'namaitem',
        'description',
        'name',
      ]);
      const rawBatch = pickCell(row, [
        'batchno',
        'batch',
        'charg',
        'sapbatch',
        'nomorbatch',
        'nobatch',
      ]);
      const prodVersion = pickCell(row, ['prodversion', 'productionversion', 'verid']);
      const ppgNo = pickCell(row, ['ppgno', 'ppg']);
      const bondedZoneId = pickCell(row, ['bondedzoneid', 'bondedzone']);
      const prodOrder = pickCell(row, [
        'prodorder',
        'workorder',
        'wo',
        'po',
        'orderno',
        'order',
        'processorder',
        'productionorder',
        'aufnr',
      ]);
      const explicitLot = pickCell(row, [
        'lotid',
        'lotno',
        'lot',
        'idlot',
        'packlot',
        'cartonno',
        'serialno',
        'confirmation',
        'confno',
      ]);
      const rawGrQty = pickCell(row, [
        'grqty',
        'totalgrqty',
        'qty',
        'qtykg',
        'weight',
        'berat',
        'netweight',
        'quantity',
        'qtyinunofentry',
        'entryqty',
        'yield',
        'menge',
        'orderqty',
      ]);
      const rawOrderQty = pickCell(row, ['orderqty']);
      const rawTotalGrQty = pickCell(row, ['totalgrqty']);

      const prodProcess = pickCell(row, ['prodprocess']);
      const prodProcessDesc = pickCell(row, ['prodprocessdesc', 'processdesc']);
      const machineGroup = pickCell(row, ['machinegroup']);
      const machineGroupName = pickCell(row, ['machinegroupname', 'operationid', 'opid', 'line', 'workcenter', 'arbpl']);
      const materialGroup = pickCell(row, ['materialgroup', 'matkl']);
      const matGroupDesc = pickCell(row, ['matgrpdesc', 'materialgroupdesc', 'category', 'kategori', 'type']);
      const trialProduct = pickCell(row, ['trialproduct', 'trial']);

      const sapStorageLocation = pickCell(row, ['stloc', 'storagelocation', 'sloc', 'lgort', 'location']);
      const sapStorageLocationName = pickCell(row, ['stlocname', 'storagelocationname']);
      const giConfirmed = pickCell(row, ['gi']);
      const confirmFlag = pickCell(row, ['confirm', 'cnf']);
      const sapStatus = pickCell(row, ['prdordersts', 'orderstatus', 'status']);
      const errorMsg = pickCell(row, ['errormsg', 'error', 'msg']);

      const rawProdDate = formatDateValue(
        pickRaw(row, ['productiondate', 'workdate', 'date', 'tanggal', 'timestamp', 'entrydate'])
      );
      const postingDate = formatDateValue(pickRaw(row, ['postingdate', 'budat']));
      const orderEndDate = formatDateValue(pickRaw(row, ['orderenddate']));

      if (rawProdDate) lastProdDate = rawProdDate;
      const workDate = rawProdDate || postingDate || orderEndDate || lastProdDate;

      const workOrder = prodOrder || ppgNo;
      const worker = pickCell(row, ['worker', 'operator', 'pic', 'username', 'enteredby']) || 'SAP_PP';
      const operationId = [machineGroup, machineGroupName].filter(Boolean).join(' · ') || prodProcessDesc;

      const detectedSap =
        defaultSource === 'SAP' ||
        Boolean(
          plant ||
            sapStorageLocation ||
            prodOrder ||
            ppgNo ||
            matGroupDesc ||
            prodProcessDesc ||
            sapStatus ||
            postingDate
        );
      const sourceSystem: 'MES' | 'SAP' = detectedSap ? 'SAP' : 'MES';

      const lotId =
        explicitLot ||
        (sourceSystem === 'SAP' && (prodOrder || ppgNo || rawBatch)
          ? `${ppgNo ? `${ppgNo}-` : 'SAP-'}${prodOrder || rawBatch || idx + 1}`
          : '');

      const parsedQty = parseNum(rawGrQty);
      const parsedOrderQty = parseNum(rawOrderQty);
      const parsedTotalGrQty = parseNum(rawTotalGrQty);
      const usedFallbackQty = Number.isNaN(parsedQty) || parsedQty <= 0;
      const finalQty = usedFallbackQty ? fallbackQty : parsedQty;

      const category = detectSemiProductCategoryFromSap(
        itemName,
        matGroupDesc,
        prodProcessDesc,
        override
      );

      let valid = true;
      let errorReason: string | undefined;
      if (!sapCode && !itemName && !prodOrder) {
        return null;
      }
      if (!sapCode) {
        valid = false;
        errorReason = 'Material / SAP Code missing';
      } else if (!itemName) {
        valid = false;
        errorReason = 'Material Description missing';
      } else if (!lotId) {
        valid = false;
        errorReason = 'PPG No / Prod.Order / Lot ID missing';
      }

      return {
        rowNumber: idx + 1,
        sapCode,
        itemName,
        batchNo: ppgNo ? `${rawBatch || '1000'} (${ppgNo})` : rawBatch || '1000',
        lotId,
        qty: finalQty,
        orderQty: Number.isNaN(parsedOrderQty) ? undefined : parsedOrderQty,
        totalGrQty: Number.isNaN(parsedTotalGrQty) ? undefined : parsedTotalGrQty,
        category,
        sourceSystem,
        processStage: 'PRIMARY',
        plant: plant || '1ID4',
        prodProcess: prodProcess || undefined,
        prodProcessDesc: prodProcessDesc || undefined,
        machineGroup: machineGroup || undefined,
        machineGroupName: machineGroupName || undefined,
        materialGroup: materialGroup || undefined,
        matGroupDesc: matGroupDesc || undefined,
        trialProduct: trialProduct || undefined,
        prodVersion: prodVersion || undefined,
        ppgNo: ppgNo || undefined,
        bondedZoneId: bondedZoneId || undefined,
        sapStorageLocation: sapStorageLocation || undefined,
        sapStorageLocationName: sapStorageLocationName || undefined,
        giConfirmed: giConfirmed || undefined,
        confirmFlag: confirmFlag || undefined,
        sapStatus: sapStatus || undefined,
        orderEndDate: orderEndDate || undefined,
        errorMsg: errorMsg || undefined,
        postingDate: postingDate || undefined,
        workOrder,
        workDate,
        worker,
        operationId,
        valid,
        usedFallbackQty,
        errorReason,
      } as ParsedProductionUploadRow;
    })
    .filter((r): r is ParsedProductionUploadRow => r !== null);
}

export function parseMesGiWorkbook(buffer: ArrayBuffer): ParsedMesGiRow[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) return [];

  const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
    defval: '',
  });

  return jsonRows.map((row, idx) => {
    const workOrder =
      pickCell(row, ['poid', 'prodorder', 'workorder', 'wo', 'orderno', 'mesorder', 'order']) ||
      `MES-GI-${idx + 1}`;
    const sapCode = pickCell(row, [
      'rawmaterialid',
      'rawmaterial',
      'sapcode',
      'materialid',
      'material',
      'itemcode',
      'kodeitem',
      'code',
    ]);
    const itemName = pickCell(row, [
      'rawmaterialname',
      'itemname',
      'materialdesc',
      'materialdescription',
      'materialname',
      'description',
      'name',
    ]);
    const rawQty = pickCell(row, [
      'sendqty',
      'scadaqty',
      'qty',
      'giqty',
      'usedqty',
      'consumedqty',
      'qtykg',
      'weight',
      'quantity',
    ]);
    const giDate =
      formatDateValue(
        pickRaw(row, ['workdate', 'gidate', 'postingdate', 'productiondate', 'date', 'tanggal'])
      ) || new Date().toISOString().slice(0, 10);
    const matDocNo = pickCell(row, ['materialdocumentnumber', 'matdocno', 'documentno']);
    const lotId =
      pickCell(row, ['lotid', 'lotno', 'lot']) ||
      (matDocNo ? `MATDOC-${matDocNo}` : '');
    const batchNo = pickCell(row, ['batchno', 'batch']);
    const saveLocation = pickCell(row, ['savelocation', 'stloc', 'sloc', 'location']);
    const unit = pickCell(row, ['unit', 'uom']).toUpperCase();
    const opName = pickCell(row, ['operationname', 'equipmentgroupname', 'operationid']);
    const explicitNote = pickCell(row, ['note', 'remarks', 'keterangan', 'line']);
    const note = [explicitNote, opName, matDocNo ? `Doc:${matDocNo}` : '']
      .filter(Boolean)
      .join(' · ');

    const qty = parseNum(rawQty);
    let valid = true;
    let errorReason: string | undefined;
    if (!sapCode) {
      valid = false;
      errorReason = 'Raw Material Id / SAP Code missing';
    } else if (saveLocation && saveLocation !== '7100') {
      valid = false;
      errorReason = `Save Location ${saveLocation} ≠ 7100`;
    } else if (unit && unit !== 'KG') {
      valid = false;
      errorReason = `Unit ${unit} ≠ KG`;
    } else if (Number.isNaN(qty) || qty <= 0) {
      valid = false;
      errorReason = 'Send Qty (kg) = 0';
    }

    return {
      rowNumber: idx + 1,
      workOrder,
      sapCode,
      itemName,
      qty: Number.isNaN(qty) ? 0 : qty,
      giDate,
      lotId,
      batchNo,
      note,
      valid,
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
    sourceSystem: 'MES',
    processStage: 'PRIMARY',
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
    sourceSystem: 'MES',
    processStage: 'PRIMARY',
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
    sourceSystem: 'MES',
    processStage: 'PRIMARY',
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
    sourceSystem: 'MES',
    processStage: 'PRIMARY',
    workOrder: 'WO-2026-9912',
    workDate: '2026-12-04 09:40',
    worker: 'admin',
    operationId: 'OP-TST-01',
    valid: true,
    usedFallbackQty: false,
  },
];

export const SAMPLE_PRODUCTION_SAP_ROWS: ParsedProductionUploadRow[] = [
  {
    rowNumber: 1,
    sapCode: '1000051974',
    itemName: 'CUTRAG;X;12.7;3A(INA);61(INA);GENERAL;AN',
    batchNo: '1000 (P261102)',
    lotId: 'P261102-100530258',
    qty: 10835,
    orderQty: 10835,
    totalGrQty: 10835,
    category: 'CUTRAG PRODUKSI',
    sourceSystem: 'SAP',
    processStage: 'PRIMARY',
    plant: '1ID4',
    prodProcess: 'P',
    prodProcessDesc: 'LAMINA',
    machineGroup: 'P02',
    machineGroupName: 'Lamina Cutting and Drying',
    materialGroup: '1031010',
    matGroupDesc: 'CUT RAG',
    ppgNo: 'P261102',
    sapStorageLocation: '7100',
    sapStorageLocationName: 'Shop Floor-P',
    giConfirmed: 'X',
    confirmFlag: 'X',
    sapStatus: 'DLV/CNF',
    orderEndDate: '2026-11-03',
    postingDate: '2026-11-03',
    workOrder: '100530258',
    workDate: '2026-11-03',
    worker: 'SAP_PP',
    operationId: 'P02 · Lamina Cutting and Drying',
    valid: true,
    usedFallbackQty: false,
  },
  {
    rowNumber: 2,
    sapCode: '1000052977',
    itemName: 'Cut rag;12.7;19(INA);63(INA);GENERAL;AN',
    batchNo: '1000 (P261102)',
    lotId: 'P261102-100530373',
    qty: 10914,
    orderQty: 10914,
    totalGrQty: 10914,
    category: 'CUTRAG PRODUKSI',
    sourceSystem: 'SAP',
    processStage: 'PRIMARY',
    plant: '1ID4',
    prodProcess: 'P',
    prodProcessDesc: 'LAMINA',
    machineGroup: 'P02',
    machineGroupName: 'Lamina Cutting and Drying',
    materialGroup: '1031010',
    matGroupDesc: 'CUT RAG',
    ppgNo: 'P261102',
    sapStorageLocation: '7100',
    sapStorageLocationName: 'Shop Floor-P',
    giConfirmed: 'X',
    confirmFlag: 'X',
    sapStatus: 'DLV/CNF',
    orderEndDate: '2026-11-04',
    postingDate: '2026-11-04',
    workOrder: '100530373',
    workDate: '2026-11-04',
    worker: 'SAP_PP',
    operationId: 'P02 · Lamina Cutting and Drying',
    valid: true,
    usedFallbackQty: false,
  },
  {
    rowNumber: 3,
    sapCode: '1000051968',
    itemName: 'CUTRAG BLEND PRIMARY;50(INA);GENERAL',
    batchNo: '1000 (P261104)',
    lotId: 'P261104-100530815',
    qty: 9850,
    orderQty: 9850,
    totalGrQty: 9850,
    category: 'CUTRAG PRODUKSI',
    sourceSystem: 'SAP',
    processStage: 'PRIMARY',
    plant: '1ID4',
    prodProcess: 'P',
    prodProcessDesc: 'LAMINA',
    machineGroup: 'P02',
    machineGroupName: 'Lamina Cutting and Drying',
    materialGroup: '1031010',
    matGroupDesc: 'CUT RAG',
    ppgNo: 'P261104',
    sapStorageLocation: '7100',
    sapStorageLocationName: 'Shop Floor-P',
    giConfirmed: 'X',
    confirmFlag: 'X',
    sapStatus: 'DLV/CNF',
    orderEndDate: '2026-11-05',
    postingDate: '2026-11-05',
    workOrder: '100530815',
    workDate: '2026-11-05',
    worker: 'SAP_PP',
    operationId: 'P02 · Lamina Cutting and Drying',
    valid: true,
    usedFallbackQty: false,
  },
  {
    rowNumber: 4,
    sapCode: '1000052067',
    itemName: 'EXPANDED CUTRAG;20;31;PROCESSED;DIET',
    batchNo: '1000 (D261108)',
    lotId: 'D261108-100530257',
    qty: 3931,
    orderQty: 3931,
    totalGrQty: 3931,
    category: 'DIET',
    sourceSystem: 'SAP',
    processStage: 'PRIMARY',
    plant: '1ID4',
    prodProcess: 'D',
    prodProcessDesc: 'DIET',
    machineGroup: 'D03',
    machineGroupName: 'Diet Processing',
    materialGroup: '1031012',
    matGroupDesc: 'EXPAND TOB.',
    ppgNo: 'D261108',
    sapStorageLocation: '7100',
    sapStorageLocationName: 'Shop Floor-P',
    giConfirmed: 'X',
    confirmFlag: 'X',
    sapStatus: 'DLV/CNF',
    orderEndDate: '2026-11-04',
    postingDate: '2026-11-04',
    workOrder: '100530257',
    workDate: '2026-11-04',
    worker: 'SAP_PP',
    operationId: 'D03 · Diet Processing',
    valid: true,
    usedFallbackQty: false,
  },
  {
    rowNumber: 5,
    sapCode: '1000056884',
    itemName: 'TOAST;NOT PROCESSED;E;N/G;FOR MANUFAC',
    batchNo: '1000 (T261102)',
    lotId: 'T261102-100530230',
    qty: 2060,
    orderQty: 2060,
    totalGrQty: 2060,
    category: 'TOAST',
    sourceSystem: 'SAP',
    processStage: 'PRIMARY',
    plant: '1ID4',
    prodProcess: 'T',
    prodProcessDesc: 'TOAST',
    machineGroup: 'T01',
    machineGroupName: 'Toast Infeed',
    materialGroup: '1031015',
    matGroupDesc: 'TOAST',
    ppgNo: 'T261102',
    sapStorageLocation: '7100',
    sapStorageLocationName: 'Shop Floor-P',
    giConfirmed: 'X',
    confirmFlag: 'X',
    sapStatus: 'DLV/CNF',
    orderEndDate: '2026-11-02',
    postingDate: '2026-11-02',
    workOrder: '100530230',
    workDate: '2026-11-02',
    worker: 'SAP_PP',
    operationId: 'T01 · Toast Infeed',
    valid: true,
    usedFallbackQty: false,
  },
  {
    rowNumber: 6,
    sapCode: '1000056964',
    itemName: 'MIXTOB.;DIET IV;25;31;FOR EXPANDED;FOR',
    batchNo: '1000 (D261108)',
    lotId: 'D261108-100530214',
    qty: 4000,
    orderQty: 4000,
    totalGrQty: 4000,
    category: 'MIX TOB',
    sourceSystem: 'SAP',
    processStage: 'PRIMARY',
    plant: '1ID4',
    prodProcess: 'D',
    prodProcessDesc: 'DIET',
    machineGroup: 'D01',
    machineGroupName: 'Diet Infeed',
    materialGroup: '1031011',
    matGroupDesc: 'MIX TOB.',
    ppgNo: 'D261108',
    sapStorageLocation: '7100',
    sapStorageLocationName: 'Shop Floor-P',
    giConfirmed: 'X',
    confirmFlag: 'X',
    sapStatus: 'DLV/CNF',
    orderEndDate: '2026-11-02',
    postingDate: '2026-11-02',
    workOrder: '100530214',
    workDate: '2026-11-02',
    worker: 'SAP_PP',
    operationId: 'D01 · Diet Infeed',
    valid: true,
    usedFallbackQty: false,
  },
  {
    rowNumber: 7,
    sapCode: '1000053804',
    itemName: 'MIXED CASING FLAVOR;X;FLAVORING;61',
    batchNo: '1000 (F261124)',
    lotId: 'F261124-100530174',
    qty: 100,
    orderQty: 100,
    totalGrQty: 100,
    category: 'CASING FLAVOR',
    sourceSystem: 'SAP',
    processStage: 'PRIMARY',
    plant: '1ID4',
    prodProcess: 'F',
    prodProcessDesc: 'KITCHEN',
    machineGroup: 'F01',
    machineGroupName: 'Mixed Casing&Flavor',
    materialGroup: '1031021',
    matGroupDesc: 'MIXED CASING FLAVOR',
    ppgNo: 'F261124',
    sapStorageLocation: '7100',
    sapStorageLocationName: 'Shop Floor-P',
    giConfirmed: 'X',
    confirmFlag: 'X',
    sapStatus: 'DLV/CNF',
    orderEndDate: '2026-11-02',
    postingDate: '2026-11-02',
    workOrder: '100530174',
    workDate: '2026-11-02',
    worker: 'SAP_PP',
    operationId: 'F01 · Mixed Casing&Flavor',
    valid: true,
    usedFallbackQty: false,
  },
];

export const SAMPLE_MES_GI_ROWS: ParsedMesGiRow[] = [
  {
    rowNumber: 1,
    workOrder: 'M1ID4261209TM4020C001',
    sapCode: '1000001183',
    itemName: 'FPTBAO',
    qty: 200,
    giDate: '2026-12-09',
    lotId: 'MATDOC-4954611807',
    batchNo: 'E260142',
    note: 'Diet Infeed · Doc:4954611807',
    valid: true,
  },
  {
    rowNumber: 2,
    workOrder: 'M1ID4261209TM1070E001',
    sapCode: '1000026270',
    itemName: 'EXPANDED STEM;A;NONE;NONE',
    qty: 480,
    giDate: '2026-12-09',
    lotId: 'MATDOC-4954616739',
    batchNo: 'P260343',
    note: 'Lamina Cutting and Drying · Doc:4954616739',
    valid: true,
  },
];

export function downloadProductionStockTemplate(source: 'MES' | 'SAP' = 'MES'): void {
  const wb = XLSX.utils.book_new();
  if (source === 'SAP') {
    const aoa: (string | number)[][] = [
      [
        'Plant',
        'Production Date',
        'Prod.Process',
        'Prod.Process Desc.',
        'Machine Group',
        'Machine Group Name',
        'Material Group',
        'Mat.Grp.Desc.',
        'Trial Product',
        'Material',
        'Material Description',
        'Batch',
        'Prod.Version',
        'PPG No',
        'Bonded Zone ID',
        'Prod.Order',
        'Order Qty',
        'Total GR Qty',
        'Unit',
        'ST.Loc',
        'ST.Loc Name',
        'GR Qty',
        'Unit',
        'GI',
        'Confirm',
        'Prd.Order_STS',
        'Order End Date',
        'Error Msg',
        'Posting Date',
      ],
      ...SAMPLE_PRODUCTION_SAP_ROWS.map((r) => [
        r.plant ?? '1ID4',
        r.workDate,
        r.prodProcess ?? 'P',
        r.prodProcessDesc ?? 'LAMINA',
        r.machineGroup ?? 'P02',
        r.machineGroupName ?? 'Lamina Cutting and Drying',
        r.materialGroup ?? '1031010',
        r.matGroupDesc ?? 'CUT RAG',
        r.trialProduct ?? '',
        r.sapCode,
        r.itemName,
        '1000',
        r.prodVersion ?? '',
        r.ppgNo ?? '',
        r.bondedZoneId ?? '',
        r.workOrder,
        `${(r.orderQty ?? r.qty).toLocaleString('en-US', { minimumFractionDigits: 3 })} KG`,
        `${(r.totalGrQty ?? r.qty).toLocaleString('en-US', { minimumFractionDigits: 3 })} KG`,
        'KG',
        r.sapStorageLocation ?? '7100',
        r.sapStorageLocationName ?? 'Shop Floor-P',
        `${r.qty.toLocaleString('en-US', { minimumFractionDigits: 3 })} KG`,
        'KG',
        r.giConfirmed ?? 'X',
        r.confirmFlag ?? 'X',
        r.sapStatus ?? 'DLV/CNF',
        r.orderEndDate ?? r.workDate,
        r.errorMsg ?? '',
        r.postingDate ?? r.workDate,
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, 'SAP_GR_Produksi_Primary');
    XLSX.writeFile(wb, 'template_gr_produksi_sap_primary.xlsx');
    return;
  }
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
  XLSX.utils.book_append_sheet(wb, ws, 'MES_Semi_Packing');
  XLSX.writeFile(wb, 'template_stok_masuk_produksi_mes.xlsx');
}

export function downloadMesGiTemplate(): void {
  const wb = XLSX.utils.book_new();
  const rows = SAMPLE_MES_GI_ROWS.map((r, idx) => ({
    'Work Date': r.giDate,
    'Equipment Group Name': idx === 0 ? 'Diet Infeed' : 'Lamina Cutting and Drying',
    'PO ID': r.workOrder,
    'Batch No': r.batchNo,
    'Operation Name': idx === 0 ? 'DIET' : 'CUTTING & DRYING',
    'Raw Material Id': r.sapCode,
    'Raw Material Name': r.itemName,
    'Leaf Year': '2025',
    'Save Location': '7100',
    'Send Qty': r.qty,
    Unit: 'KG',
    'Material Document Number': r.lotId.replace('MATDOC-', ''),
    'Result Send Message': 'SUCCESS',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'MES_GI_7100');
  XLSX.writeFile(wb, 'template_gi_produksi_mes_7100.xlsx');
}
