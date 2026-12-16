import * as XLSX from 'xlsx';
import { SecondaryBomEntry, SecondaryProductionRecord } from '../types/wms';
import { SAP_SECONDARY_CUTRAG_BOMS } from '../data/secondarySapBoms';
import {
  downloadUnifiedItInventoryBzWorkbook,
  ItInventoryBzExportInput,
  parseItInventoryBzWorkbook,
} from './itInventoryBz';

function normKey(key: string): string {
  return String(key || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getField(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const found = entries.find(([k]) => normKey(k) === cand);
    if (
      found &&
      found[1] !== undefined &&
      found[1] !== null &&
      String(found[1]).trim() !== ''
    ) {
      return String(found[1]).trim();
    }
  }
  return '';
}

function parseFlexNum(raw: string): number {
  if (!raw) return 0;
  let cleaned = raw.replace(/\s*(kg|box|car|pcs|set|sh|%)$/i, '').replace(/\s+/g, '');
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
    cleaned = /^\d{1,3}(,\d{3})+$/.test(cleaned)
      ? cleaned.replace(/,/g, '')
      : cleaned.replace(',', '.');
  }
  const n = Number(cleaned);
  return Number.isNaN(n) ? 0 : n;
}

function formatDateValue(val: unknown): string {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const str = String(val).trim();
  const mdy = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const [, p1, p2, yyyy] = mdy;
    const n1 = Number(p1);
    const mm = n1 > 12 ? p2 : p1;
    const dd = n1 > 12 ? p1 : p2;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return str;
}

export const INITIAL_SECONDARY_BOMS: SecondaryBomEntry[] = [
  {
    id: 'sec-bom-1',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    cutRagCode: '1000051968',
    cutRagName: 'CUTRAG BLEND PRIMARY (1000051968)',
    cutRagQtyPerUnitKg: 10.0,
    cutRagShareRatio: 1.0,
    wasteCode: '1000053817',
    wasteName: 'MIDSRC(SW)',
    processName: 'Secondary Maker / Cigarette Forming',
    stdWastePct: 0.15,
  },
  {
    id: 'sec-bom-2',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    cutRagCode: '1000051968',
    cutRagName: 'CUTRAG BLEND PRIMARY (1000051968)',
    cutRagQtyPerUnitKg: 10.0,
    cutRagShareRatio: 1.0,
    wasteCode: '1000056426',
    wasteName: 'MIDP2',
    processName: 'Secondary Filter / Winnowing Dust',
    stdWastePct: 0.08,
  },
  ...SAP_SECONDARY_CUTRAG_BOMS,
];

export const INITIAL_SECONDARY_GR_RECORDS: SecondaryProductionRecord[] = [
  {
    id: 'sec-gr-cyc-01',
    prodDate: '2026-12-06',
    prodOrder: '200881201',
    batchNo: 'S261206A',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    fgQty: 1000,
    fgUom: 'BOX',
    cutRagCode: '1000051968',
    cutRagName: 'CUTRAG BLEND PRIMARY (1000051968)',
    cutRagConsumedKg: 10000,
    primaryPpgNo: 'P261201',
    primaryProdOrder: '100532208',
    uploadedAt: '2026-12-06 17:30',
    sourceFile: 'sap_secondary_gr_1cycle_2026_12.xlsx',
  },
];

function normalizeSecondaryShares(entries: SecondaryBomEntry[]): SecondaryBomEntry[] {
  const sumByFgWaste = new Map<string, number>();
  for (const e of entries) {
    const key = `${e.fgCode}::${e.wasteCode}`;
    const weight = e.cutRagShareRatio > 0 ? e.cutRagShareRatio : e.cutRagQtyPerUnitKg;
    sumByFgWaste.set(key, (sumByFgWaste.get(key) ?? 0) + weight);
  }
  return entries.map((e) => {
    const key = `${e.fgCode}::${e.wasteCode}`;
    const total = sumByFgWaste.get(key) ?? 0;
    const raw = e.cutRagShareRatio > 0 ? e.cutRagShareRatio : e.cutRagQtyPerUnitKg;
    return {
      ...e,
      cutRagShareRatio: total > 0 ? Number((raw / total).toFixed(4)) : 1,
    };
  });
}

export function parseSecondaryBomWorkbook(
  rawRows: Record<string, unknown>[]
): SecondaryBomEntry[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];

  const parsed: SecondaryBomEntry[] = [];
  rawRows.forEach((row, idx) => {
    const fgCode = getField(row, [
      'fgcode',
      'finishedgoodcode',
      'finishproductcode',
      'headermaterial',
      'productcode',
      'sku',
    ]);
    const fgName = getField(row, [
      'fgname',
      'finishedgoodname',
      'finishproductname',
      'headerdesc',
      'productname',
    ]);
    const cutRagCode = getField(row, [
      'cutragcode',
      'componentnumber',
      'cutragmaterial',
      'primarymaterialcode',
      'sourceitemcode',
      'material',
    ]);
    const cutRagName = getField(row, [
      'cutragname',
      'objectdescription',
      'cutragdesc',
      'sourceitemname',
      'materialdescription',
    ]);
    const wasteCode = getField(row, [
      'wastecode',
      'dustcode',
      'kodedebu',
      'scrapcode',
      'byproductcode',
    ]);
    const wasteName = getField(row, ['wastename', 'dustname', 'namadebu', 'scrapname']);
    const qtyRaw = getField(row, [
      'cutragqtykg',
      'cutragqtyperunitkg',
      'compqtycun',
      'compqty',
      'qtykg',
      'qty',
    ]);
    const shareRaw = getField(row, ['cutragshareratio', 'shareratio', 'sharepct', 'share']);
    const stdWasteRaw = getField(row, ['stdwastepct', 'wasteratepct', 'dustpct', 'wastepct']);
    const processName =
      getField(row, ['processname', 'process', 'machinegroupname', 'line']) ||
      'Secondary Maker / Packer';

    if (!fgCode || !cutRagCode || !wasteCode) return;

    const cutRagQtyPerUnitKg = parseFlexNum(qtyRaw) || 1;
    const rawShare = parseFlexNum(shareRaw);
    const cutRagShareRatio = rawShare > 1 ? rawShare / 100 : rawShare > 0 ? rawShare : cutRagQtyPerUnitKg;
    const stdWastePct = parseFlexNum(stdWasteRaw) || 1.2;

    parsed.push({
      id: `sec-bom-upl-${idx}-${fgCode}-${cutRagCode}-${wasteCode}`,
      fgCode,
      fgName: fgName || fgCode,
      cutRagCode,
      cutRagName: cutRagName || cutRagCode,
      cutRagQtyPerUnitKg: Number(cutRagQtyPerUnitKg.toFixed(3)),
      cutRagShareRatio,
      wasteCode,
      wasteName: wasteName || wasteCode,
      processName,
      stdWastePct: Number(stdWastePct.toFixed(2)),
    });
  });

  return normalizeSecondaryShares(parsed);
}

export function parseSecondaryGrWorkbook(
  rawRows: Record<string, unknown>[],
  sourceFile = 'secondary_gr.xlsx'
): SecondaryProductionRecord[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];

  const uploadedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const out: SecondaryProductionRecord[] = [];

  rawRows.forEach((row, idx) => {
    const fgCode = getField(row, [
      'fgcode',
      'finishedgoodcode',
      'finishproductcode',
      'material',
      'productcode',
    ]);
    const fgName = getField(row, [
      'fgname',
      'finishedgoodname',
      'finishproductname',
      'materialdesc',
      'materialdescription',
      'productname',
    ]);
    const cutRagCode = getField(row, [
      'cutragcode',
      'primarycutragcode',
      'cutragmaterial',
      'componentcode',
      'tomaterial',
    ]);
    const cutRagName = getField(row, ['cutragname', 'cutragdesc', 'componentdesc', 'itemtext']);
    const prodOrder =
      getField(row, ['prodorder', 'workorder', 'orderno', 'fgorder', 'pmorder', 'pmodr', 'pmoder']) ||
      `SEC-${String(idx + 1).padStart(4, '0')}`;
    const batchNo = getField(row, ['batchno', 'batch', 'lotno', 'tobatch']) || `SB-${idx + 1}`;
    const prodDate =
      formatDateValue(
        getField(row, ['proddate', 'productiondate', 'postingdate', 'documentdate', 'date', 'tanggal'])
      ) || new Date().toISOString().slice(0, 10);
    const fgQty = parseFlexNum(getField(row, ['fgqty', 'grqty', 'outputqty', 'qtyinentry1', 'qtyinentry', 'qty']));
    const fgUom = getField(row, ['fguom', 'unitofentry', 'uom', 'unit']).toUpperCase() || 'BOX';
    const cutRagConsumedKg = parseFlexNum(
      getField(row, ['cutragconsumedkg', 'cutragqtykg', 'consumedkg', 'sendqty', 'tobaccokg', 'qtyinentry'])
    );
    const primaryPpgNo = getField(row, ['primaryppgno', 'ppgno', 'ppg', 'headertext']);
    const primaryProdOrder = getField(row, ['primaryprodorder', 'primaryorder', 'refdoc']);

    if (!fgCode || (!cutRagCode && cutRagConsumedKg <= 0)) return;

    const resolvedCutRag = cutRagCode || '1000051968';
    const resolvedConsumedKg = cutRagConsumedKg > 0 ? cutRagConsumedKg : (fgQty > 0 ? fgQty * 10 : 0);
    if (resolvedConsumedKg <= 0) return;

    out.push({
      id: `sec-gr-upl-${Date.now()}-${idx}`,
      prodDate,
      prodOrder,
      batchNo,
      fgCode,
      fgName: fgName || fgCode,
      fgQty: fgQty > 0 ? fgQty : 1,
      fgUom,
      cutRagCode: resolvedCutRag,
      cutRagName: cutRagName || resolvedCutRag,
      cutRagConsumedKg: Number(resolvedConsumedKg.toFixed(2)),
      primaryPpgNo: primaryPpgNo || undefined,
      primaryProdOrder: primaryProdOrder || undefined,
      uploadedAt,
      sourceFile,
    });
  });

  return out;
}

export function parseSecondaryGrBzBuffer(
  buffer: ArrayBuffer,
  sourceFile = 'secondary_gr.xlsx'
): SecondaryProductionRecord[] {
  const bzParsed = parseItInventoryBzWorkbook(buffer);
  if (bzParsed.isBzFormat && bzParsed.rows.length > 0) {
    const uploadedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const targetRows = bzParsed.rows.filter(
      (r) => r.flowKind === 'GR_PROD' || r.debitCredit === 'S' || r.debitCredit === ''
    );
    return targetRows
      .filter((r) => Boolean(r.material))
      .map((r, idx) => {
        const fgQty = r.effectiveQty > 0 ? r.effectiveQty : 1;
        const cutRagCode = r.toMaterial || '1000051968';
        const consumedKg = r.qtyBase > 0 && r.qtyBase !== fgQty ? r.qtyBase : Number((fgQty * 10).toFixed(2));
        return {
          id: `sec-gr-bz-${Date.now()}-${idx}`,
          prodDate: r.postingDate || r.documentDate || uploadedAt.slice(0, 10),
          prodOrder: r.pmOrder || r.matDocument || `SEC-${idx + 1}`,
          batchNo: r.batchNo || r.toBatch || `SB-${idx + 1}`,
          fgCode: r.material,
          fgName: r.materialDesc || r.material,
          fgQty,
          fgUom: r.effectiveUom || 'BOX',
          cutRagCode,
          cutRagName: cutRagCode,
          cutRagConsumedKg: consumedKg,
          primaryPpgNo: r.headerText || undefined,
          primaryProdOrder: r.refDoc || undefined,
          uploadedAt,
          sourceFile,
        };
      });
  }

  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
    defval: '',
  });
  return parseSecondaryGrWorkbook(rawRows, sourceFile);
}

export function downloadSecondaryBomTemplate(): void {
  const wb = XLSX.utils.book_new();
  const rows = INITIAL_SECONDARY_BOMS.map((b) => ({
    FG_Code: b.fgCode,
    FG_Name: b.fgName,
    CutRag_Code: b.cutRagCode,
    CutRag_Name: b.cutRagName,
    CutRag_Qty_Kg: b.cutRagQtyPerUnitKg,
    CutRag_Share_Pct: Number((b.cutRagShareRatio * 100).toFixed(2)),
    Waste_Code: b.wasteCode,
    Waste_Name: b.wasteName,
    Process_Name: b.processName,
    Std_Waste_Pct: b.stdWastePct,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Secondary_FinishProduct_BOM');
  XLSX.writeFile(wb, 'template_bom_secondary_finish_product.xlsx');
}

export function downloadSecondaryGrTemplate(): void {
  const bzRows: ItInventoryBzExportInput[] = INITIAL_SECONDARY_GR_RECORDS.map((r, idx) => ({
    matDocument: `495600${String(idx + 1).padStart(4, '0')}`,
    docYear: r.prodDate.slice(0, 4) || '2026',
    documentDate: r.prodDate,
    postingDate: r.prodDate,
    entryDate: r.prodDate,
    enteredBy: 'SAP_PP',
    headerText: r.primaryPpgNo ?? '',
    docItem: '1',
    movementType: '101',
    inOutType: 'GR_PROD',
    material: r.fgCode,
    materialDesc: r.fgName,
    valClass: '7920',
    plant: '1ID4',
    location: '8000',
    batchNo: r.batchNo,
    debitCredit: 'S',
    unit: r.fgUom || 'BOX',
    qtyBase: r.cutRagConsumedKg,
    qtyInEntry: r.fgQty,
    unitOfEntry: r.fgUom || 'BOX',
    refDoc: r.primaryProdOrder ?? '',
    pmOrder: r.prodOrder,
    itemText: `${r.cutRagName} (${r.cutRagConsumedKg} KG)`,
    toMaterial: r.cutRagCode,
    toSloc: '8000',
    toBatch: r.batchNo,
  }));
  downloadUnifiedItInventoryBzWorkbook(
    'template_it_inventory_bz_secondary_gr.xlsx',
    'SAP_IT_Inventory_BZ',
    bzRows
  );
}
