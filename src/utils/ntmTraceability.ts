import * as XLSX from 'xlsx';
import {
  NtmCategory,
  NtmConversionRule,
  NtmLotMapping,
  NtmWasteRecord,
} from '../types/wms';

function normKey(key: string): string {
  return String(key || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]/g, '');
}

function getField(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const exact = entries.find(([k]) => normKey(k) === cand);
    if (
      exact &&
      exact[1] !== undefined &&
      exact[1] !== null &&
      String(exact[1]).trim() !== ''
    ) {
      return String(exact[1]).trim();
    }
  }
  for (const cand of candidates) {
    const partial = entries.find(([k]) => normKey(k).includes(cand));
    if (
      partial &&
      partial[1] !== undefined &&
      partial[1] !== null &&
      String(partial[1]).trim() !== ''
    ) {
      return String(partial[1]).trim();
    }
  }
  return '';
}

function parseFlexNum(raw: string): number {
  if (!raw) return 0;
  let cleaned = raw
    .replace(/\s*(kg|box|reel|bobbin|roll|pcs|pack|ctn|m|set|%)$/i, '')
    .replace(/\s+/g, '');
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
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(
        parsed.d
      ).padStart(2, '0')}`;
    }
  }
  const str = String(val).trim();
  const ymdSlashOrDash = str.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})(?:[ T].*)?$/);
  if (ymdSlashOrDash) {
    const [, yyyy, mm, dd] = ymdSlashOrDash;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  const dmyDash = str.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (dmyDash) {
    const [, dd, mm, yyyy] = dmyDash;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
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

export function inferNtmCategory(rawCat: string, nameHint = ''): NtmCategory {
  const txt = `${rawCat} ${nameHint}`.toUpperCase();
  if (txt.includes('FILTER')) return 'FILTER_ROD';
  if (txt.includes('TIPPING') || txt.includes('CORK')) return 'TIPPING_PAPER';
  if (txt.includes('CIG') || txt.includes('CIGARETTE PAPER') || txt.includes('CGP')) {
    return 'CIGARETTE_PAPER';
  }
  if (txt.includes('FOIL') || txt.includes('LINER')) return 'INNER_LINER_FOIL';
  if (txt.includes('BOPP') || txt.includes('FILM')) return 'BOPP_FILM';
  if (txt.includes('TAPE') || txt.includes('TEAR')) return 'TEAR_TAPE';
  if (txt.includes('BLANK') || txt.includes('HLP') || txt.includes('LABEL')) {
    return 'PACK_BLANK';
  }
  return 'CARTON_BOX';
}

export function computeLotMappingStatus(
  wmsLot: string,
  originalLot: string,
  ajuNo: string
): NtmLotMapping['status'] {
  if (!wmsLot.trim()) return 'MISSING_WMS_LOT';
  if (!ajuNo.trim()) return 'MISSING_AJU';
  if (!originalLot.trim()) return 'MISSING_AJU';
  return 'MAPPED';
}

// 1-Cycle Secondary NTM Conversion Rules (Waste KG <-> Material Asal)
export const INITIAL_NTM_CONVERSION_RULES: NtmConversionRule[] = [
  {
    id: 'ntm-conv-flt',
    wasteCode: 'WST-NTM-FLT',
    wasteName: 'REJECT FILTER ROD (KG)',
    wasteUom: 'KG',
    ntmCode: '3000011001',
    ntmName: 'ACETATE FILTER ROD 120MM (CAPSULE)',
    ntmCategory: 'FILTER_ROD',
    sourceUom: 'BOX',
    kgPerSourceUnit: 14.0,
    wasteToSourceFactor: 1.0,
    processName: 'Maker Filter Hopper & Shooting Unit',
  },
  {
    id: 'ntm-conv-cgp',
    wasteCode: 'WST-NTM-CGP',
    wasteName: 'REJECT CIGARETTE PAPER (KG)',
    wasteUom: 'KG',
    ntmCode: '3000012001',
    ntmName: 'CIGARETTE PAPER 28GSM 27MM BOBBIN',
    ntmCategory: 'CIGARETTE_PAPER',
    sourceUom: 'BOBBIN',
    kgPerSourceUnit: 3.2,
    wasteToSourceFactor: 1.0,
    processName: 'Maker Garniture / Automatic Splicer',
  },
  {
    id: 'ntm-conv-tip',
    wasteCode: 'WST-NTM-TIP',
    wasteName: 'REJECT TIPPING PAPER (KG)',
    wasteUom: 'KG',
    ntmCode: '3000013001',
    ntmName: 'TIPPING PAPER GOLD LASER 60MM REEL',
    ntmCategory: 'TIPPING_PAPER',
    sourceUom: 'REEL',
    kgPerSourceUnit: 8.5,
    wasteToSourceFactor: 1.05, // 5% glue/core allowance back to virgin tipping reel
    processName: 'Maker Max Tipping & Laser Perforation',
  },
  {
    id: 'ntm-conv-foil',
    wasteCode: 'WST-NTM-FOIL',
    wasteName: 'REJECT INNER LINER FOIL (KG)',
    wasteUom: 'KG',
    ntmCode: '3000014001',
    ntmName: 'INNER LINER ALU FOIL 68MM REEL',
    ntmCategory: 'INNER_LINER_FOIL',
    sourceUom: 'REEL',
    kgPerSourceUnit: 9.0,
    wasteToSourceFactor: 1.02,
    processName: 'Packer Inner Liner Wrapping',
  },
  {
    id: 'ntm-conv-blk',
    wasteCode: 'WST-NTM-BLK',
    wasteName: 'REJECT HLP PACK BLANK & BOPP (KG)',
    wasteUom: 'KG',
    ntmCode: '3000015001',
    ntmName: 'HLP PRINTED BLANK ESSE CHANGE 20S',
    ntmCategory: 'PACK_BLANK',
    sourceUom: 'BOX',
    kgPerSourceUnit: 22.0,
    wasteToSourceFactor: 1.0,
    processName: 'Packer HLP Folding & Overwrapper',
  },
];

// 1-Cycle NTM WMS Lot <-> Original Lot <-> No. AJU Mappings
export const INITIAL_NTM_LOT_MAPPINGS: NtmLotMapping[] = [
  {
    id: 'ntm-lot-01',
    wmsLot: 'WMS-NTM-261201',
    originalLot: 'ORIG-FLT-2609A1',
    ajuNo: '040200-008911',
    poNo: '4600039101',
    blNo: 'BL2610NTM01',
    matDoc101: '5003610101',
    ntmCode: '3000011001',
    ntmName: 'ACETATE FILTER ROD 120MM (CAPSULE)',
    ntmCategory: 'FILTER_ROD',
    receivedDate: '2026-12-01',
    receivedQty: 20,
    receivedUom: 'BOX',
    kgPerUnit: 14.0,
    receivedKg: 280.0,
    supplierName: 'Korea Acetate Corp',
    originCountry: 'Korea',
    status: 'MAPPED',
    uploadedAt: '2026-12-01 09:00',
    sourceFile: 'ntm_1cycle_wms_original_aju.xlsx',
  },
  {
    id: 'ntm-lot-02',
    wmsLot: 'WMS-NTM-261202',
    originalLot: 'ORIG-CGP-2610B4',
    ajuNo: '040200-008912',
    poNo: '4600039102',
    blNo: 'BL2610NTM02',
    matDoc101: '5003610102',
    ntmCode: '3000012001',
    ntmName: 'CIGARETTE PAPER 28GSM 27MM BOBBIN',
    ntmCategory: 'CIGARETTE_PAPER',
    receivedDate: '2026-12-01',
    receivedQty: 40,
    receivedUom: 'BOBBIN',
    kgPerUnit: 3.2,
    receivedKg: 128.0,
    supplierName: 'SWM Fine Paper',
    originCountry: 'France',
    status: 'MAPPED',
    uploadedAt: '2026-12-01 09:00',
    sourceFile: 'ntm_1cycle_wms_original_aju.xlsx',
  },
  {
    id: 'ntm-lot-03',
    wmsLot: 'WMS-NTM-261203',
    originalLot: 'ORIG-TIP-2610C7',
    ajuNo: '040200-008913',
    poNo: '4600039103',
    blNo: 'BL2610NTM03',
    matDoc101: '5003610103',
    ntmCode: '3000013001',
    ntmName: 'TIPPING PAPER GOLD LASER 60MM REEL',
    ntmCategory: 'TIPPING_PAPER',
    receivedDate: '2026-12-02',
    receivedQty: 15,
    receivedUom: 'REEL',
    kgPerUnit: 8.5,
    receivedKg: 127.5,
    supplierName: 'Tann Paper',
    originCountry: 'Austria',
    status: 'MAPPED',
    uploadedAt: '2026-12-02 10:15',
    sourceFile: 'ntm_1cycle_wms_original_aju.xlsx',
  },
  {
    id: 'ntm-lot-04',
    wmsLot: 'WMS-NTM-261204',
    originalLot: 'ORIG-FOIL-2611D2',
    ajuNo: '040200-008914',
    poNo: '4600039104',
    blNo: 'BL2611NTM04',
    matDoc101: '5003610104',
    ntmCode: '3000014001',
    ntmName: 'INNER LINER ALU FOIL 68MM REEL',
    ntmCategory: 'INNER_LINER_FOIL',
    receivedDate: '2026-12-02',
    receivedQty: 12,
    receivedUom: 'REEL',
    kgPerUnit: 9.0,
    receivedKg: 108.0,
    supplierName: 'AluPack Asia',
    originCountry: 'Korea',
    status: 'MAPPED',
    uploadedAt: '2026-12-02 10:15',
    sourceFile: 'ntm_1cycle_wms_original_aju.xlsx',
  },
  {
    id: 'ntm-lot-05',
    wmsLot: 'WMS-NTM-261205',
    originalLot: 'ORIG-BLK-2611E9',
    ajuNo: '040200-008915',
    poNo: '4600039105',
    blNo: 'BL2611NTM05',
    matDoc101: '5003610105',
    ntmCode: '3000015001',
    ntmName: 'HLP PRINTED BLANK ESSE CHANGE 20S',
    ntmCategory: 'PACK_BLANK',
    receivedDate: '2026-12-03',
    receivedQty: 10,
    receivedUom: 'BOX',
    kgPerUnit: 22.0,
    receivedKg: 220.0,
    supplierName: 'Amcor Tobacco Pkg',
    originCountry: 'Malaysia',
    status: 'MAPPED',
    uploadedAt: '2026-12-03 11:00',
    sourceFile: 'ntm_1cycle_wms_original_aju.xlsx',
  },
];

// 1-Cycle Secondary NTM Waste Records matched to ESSE CHANGE DOUBLE 20S (2000081001)
export const INITIAL_NTM_WASTE_RECORDS: NtmWasteRecord[] = [
  {
    id: 'ntm-wst-01',
    wasteDate: '2026-12-06',
    matDoc531: '4900531201',
    matDoc261: '4900261101',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    prodOrder: '200881201',
    wasteCode: 'WST-NTM-FLT',
    wasteName: 'REJECT FILTER ROD (KG)',
    ntmCode: '3000011001',
    ntmName: 'ACETATE FILTER ROD 120MM (CAPSULE)',
    wasteKg: 7.0,
    wmsLotRef: 'WMS-NTM-261201',
    originalLotRef: 'ORIG-FLT-2609A1',
    lineOrMachine: 'Maker Line 01 (Protos M5)',
    uploadedAt: '2026-12-06 17:45',
    sourceFile: 'ntm_secondary_waste_1cycle.xlsx',
  },
  {
    id: 'ntm-wst-02',
    wasteDate: '2026-12-06',
    matDoc531: '4900531202',
    matDoc261: '4900261102',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    prodOrder: '200881201',
    wasteCode: 'WST-NTM-CGP',
    wasteName: 'REJECT CIGARETTE PAPER (KG)',
    ntmCode: '3000012001',
    ntmName: 'CIGARETTE PAPER 28GSM 27MM BOBBIN',
    wasteKg: 6.4,
    wmsLotRef: 'WMS-NTM-261202',
    originalLotRef: 'ORIG-CGP-2610B4',
    lineOrMachine: 'Maker Line 01 (Splicer Reject)',
    uploadedAt: '2026-12-06 17:45',
    sourceFile: 'ntm_secondary_waste_1cycle.xlsx',
  },
  {
    id: 'ntm-wst-03',
    wasteDate: '2026-12-06',
    matDoc531: '4900531203',
    matDoc261: '4900261103',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    prodOrder: '200881201',
    wasteCode: 'WST-NTM-TIP',
    wasteName: 'REJECT TIPPING PAPER (KG)',
    ntmCode: '3000013001',
    ntmName: 'TIPPING PAPER GOLD LASER 60MM REEL',
    wasteKg: 8.1,
    wmsLotRef: 'WMS-NTM-261203',
    originalLotRef: 'ORIG-TIP-2610C7',
    lineOrMachine: 'Maker Line 01 (Tipping Splice)',
    uploadedAt: '2026-12-06 17:45',
    sourceFile: 'ntm_secondary_waste_1cycle.xlsx',
  },
  {
    id: 'ntm-wst-04',
    wasteDate: '2026-12-06',
    matDoc531: '4900531204',
    matDoc261: '4900261104',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    prodOrder: '200881201',
    wasteCode: 'WST-NTM-BLK',
    wasteName: 'REJECT HLP PACK BLANK & BOPP (KG)',
    ntmCode: '3000015001',
    ntmName: 'HLP PRINTED BLANK ESSE CHANGE 20S',
    wasteKg: 11.0,
    wmsLotRef: 'WMS-NTM-261205',
    originalLotRef: 'ORIG-BLK-2611E9',
    lineOrMachine: 'Packer HLP-01 (Jam / Folding Reject)',
    uploadedAt: '2026-12-06 17:45',
    sourceFile: 'ntm_secondary_waste_1cycle.xlsx',
  },
];

export interface NtmAjuLookupRow {
  originalLot: string;
  wmsLot?: string;
  ajuNo: string;
  poNo?: string;
  blNo?: string;
  ntmCode?: string;
  ntmName?: string;
  supplierName?: string;
  originCountry?: string;
  receivedDate?: string;
}

export function parseNtmLotMappingWorkbook(
  rawRows: Record<string, unknown>[],
  sourceFile = 'ntm_wms_original_lot.xlsx'
): NtmLotMapping[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];
  const uploadedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const out: NtmLotMapping[] = [];

  rawRows.forEach((row, idx) => {
    const wmsLot = getField(row, [
      'wmslot',
      'lotwms',
      'wmsbatch',
      'internallot',
      'lotid',
      'wms',
    ]);
    const originalLot = getField(row, [
      'originallot',
      'origlot',
      'vendorlot',
      'supplierlot',
      'batchsupplier',
      'originallotno',
      'vendorbatch',
    ]);
    const ajuNo = getField(row, [
      'ajuno',
      'noaju',
      'nomoraju',
      'aju',
      'regnumber',
      'regno',
      'pib',
    ]);
    const poNo = getField(row, ['pono', 'nopo', 'purchaseorder', 'po']);
    const blNo = getField(row, ['blno', 'nobl', 'billlading', 'bl']);
    const matDoc101 = getField(row, [
      'grdocno',
      'grdoc',
      'matdoc101',
      'gr101',
      'matdocument',
      'purchasereceipt',
      'mvt101',
    ]);
    const ntmCode =
      getField(row, ['ntmcode', 'materialcode', 'itemcode', 'material', 'sku']) ||
      `NTM-${idx + 1}`;
    const ntmName =
      getField(row, ['ntmname', 'materialname', 'materialdesc', 'itemname', 'desc']) ||
      ntmCode;
    const rawCat = getField(row, ['ntmcategory', 'category', 'kategori']);
    const receivedDate =
      formatDateValue(
        getField(row, ['receiveddate', 'date', 'tanggal', 'postingdate'])
      ) || uploadedAt.slice(0, 10);
    const receivedUom =
      getField(row, ['receiveduom', 'sourceuom', 'uom', 'unit']).toUpperCase() || 'BOX';
    const kgPerUnit =
      parseFlexNum(getField(row, ['kgperunit', 'kgperuom', 'unitweightkg', 'konversikg'])) ||
      1;
    const receivedQtyRaw = parseFlexNum(
      getField(row, ['receivedqty', 'qty', 'unitqty', 'jumlah'])
    );
    const receivedKgRaw = parseFlexNum(
      getField(row, ['receivedkg', 'totalweightkg', 'weightkg', 'beratkg'])
    );

    const receivedKg =
      receivedKgRaw > 0
        ? receivedKgRaw
        : receivedQtyRaw > 0
        ? Number((receivedQtyRaw * kgPerUnit).toFixed(2))
        : 0;
    const receivedQty =
      receivedQtyRaw > 0
        ? receivedQtyRaw
        : receivedKg > 0 && kgPerUnit > 0
        ? Number((receivedKg / kgPerUnit).toFixed(3))
        : 0;

    if (!wmsLot && !originalLot) return;

    out.push({
      id: `ntm-lot-upl-${Date.now()}-${idx}`,
      wmsLot: wmsLot || '-',
      originalLot: originalLot || '-',
      ajuNo: ajuNo || '',
      poNo: poNo || undefined,
      blNo: blNo || undefined,
      matDoc101: matDoc101 || undefined,
      ntmCode,
      ntmName,
      ntmCategory: inferNtmCategory(rawCat, ntmName),
      receivedDate,
      receivedQty,
      receivedUom,
      kgPerUnit: Number(kgPerUnit.toFixed(3)),
      receivedKg: Number(receivedKg.toFixed(2)),
      supplierName: getField(row, ['suppliername', 'supplier', 'vendor']) || undefined,
      originCountry: getField(row, ['origincountry', 'origin', 'asal']) || undefined,
      status: computeLotMappingStatus(wmsLot, originalLot, ajuNo),
      uploadedAt,
      sourceFile,
    });
  });

  return out;
}

export function parseNtmAjuLookupWorkbook(
  rawRows: Record<string, unknown>[]
): NtmAjuLookupRow[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];
  const out: NtmAjuLookupRow[] = [];

  rawRows.forEach((row) => {
    const originalLot = getField(row, [
      'originallot',
      'origlot',
      'vendorlot',
      'supplierlot',
      'batchsupplier',
    ]);
    const wmsLot = getField(row, ['wmslot', 'lotwms', 'wmsbatch', 'internallot']);
    const ajuNo = getField(row, [
      'ajuno',
      'noaju',
      'nomoraju',
      'aju',
      'regnumber',
      'regno',
      'pib',
    ]);
    if (!ajuNo || (!originalLot && !wmsLot)) return;

    out.push({
      originalLot,
      wmsLot: wmsLot || undefined,
      ajuNo,
      poNo: getField(row, ['pono', 'nopo', 'purchaseorder', 'po']) || undefined,
      blNo: getField(row, ['blno', 'nobl', 'billlading', 'bl']) || undefined,
      ntmCode: getField(row, ['ntmcode', 'materialcode', 'itemcode', 'material']) || undefined,
      ntmName: getField(row, ['ntmname', 'materialname', 'itemname']) || undefined,
      supplierName: getField(row, ['suppliername', 'supplier', 'vendor']) || undefined,
      originCountry: getField(row, ['origincountry', 'origin', 'asal']) || undefined,
      receivedDate:
        formatDateValue(getField(row, ['receiveddate', 'date', 'tanggal'])) || undefined,
    });
  });

  return out;
}

export function mergeNtmLotWithAju(
  existing: NtmLotMapping[],
  lookups: NtmAjuLookupRow[],
  sourceFile = 'ntm_aju_mapping.xlsx'
): { merged: NtmLotMapping[]; matchedCount: number; insertedCount: number } {
  const byOrig = new Map<string, NtmAjuLookupRow>();
  const byWms = new Map<string, NtmAjuLookupRow>();
  for (const l of lookups) {
    if (l.originalLot) byOrig.set(l.originalLot.trim().toUpperCase(), l);
    if (l.wmsLot) byWms.set(l.wmsLot.trim().toUpperCase(), l);
  }

  let matchedCount = 0;
  const matchedLookupKeys = new Set<NtmAjuLookupRow>();

  const updated = existing.map((lot) => {
    const match =
      byOrig.get(lot.originalLot.trim().toUpperCase()) ||
      byWms.get(lot.wmsLot.trim().toUpperCase());
    if (!match) return lot;
    matchedCount += 1;
    matchedLookupKeys.add(match);
    const nextAju = match.ajuNo || lot.ajuNo;
    return {
      ...lot,
      ajuNo: nextAju,
      poNo: match.poNo || lot.poNo,
      blNo: match.blNo || lot.blNo,
      supplierName: match.supplierName || lot.supplierName,
      originCountry: match.originCountry || lot.originCountry,
      status: computeLotMappingStatus(lot.wmsLot, lot.originalLot, nextAju),
    };
  });

  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  let insertedCount = 0;
  lookups.forEach((lk, idx) => {
    if (matchedLookupKeys.has(lk)) return;
    insertedCount += 1;
    const wmsLot = lk.wmsLot || '';
    updated.push({
      id: `ntm-lot-aju-${Date.now()}-${idx}`,
      wmsLot: wmsLot || '-',
      originalLot: lk.originalLot || '-',
      ajuNo: lk.ajuNo,
      poNo: lk.poNo,
      blNo: lk.blNo,
      ntmCode: lk.ntmCode || 'NTM-UNASSIGNED',
      ntmName: lk.ntmName || lk.originalLot || 'Unmatched AJU NTM Lot',
      ntmCategory: inferNtmCategory('', lk.ntmName || ''),
      receivedDate: lk.receivedDate || now.slice(0, 10),
      receivedQty: 0,
      receivedUom: 'KG',
      kgPerUnit: 1,
      receivedKg: 0,
      supplierName: lk.supplierName,
      originCountry: lk.originCountry,
      status: computeLotMappingStatus(wmsLot, lk.originalLot, lk.ajuNo),
      uploadedAt: now,
      sourceFile,
    });
  });

  return { merged: updated, matchedCount, insertedCount };
}

export function parseNtmConversionWorkbook(
  rawRows: Record<string, unknown>[]
): NtmConversionRule[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];
  const out: NtmConversionRule[] = [];

  rawRows.forEach((row, idx) => {
    const wasteCode = getField(row, ['wastecode', 'kodedebu', 'waste', 'scrapcode', 'wastematerial']);
    const wasteName = getField(row, ['wastename', 'namawaste', 'scrapname']);
    const wasteUom =
      getField(row, ['wasteuom', 'wom', 'satuanwaste']).toUpperCase() || 'KG';
    const ntmCode = getField(row, [
      'ntmcode',
      'underlyingmaterial',
      'materialasalcode',
      'sourcecode',
      'materialcode',
      'itemcode',
    ]);
    const ntmName = getField(row, [
      'ntmname',
      'underlyingmaterialname',
      'materialasalname',
      'sourcename',
      'materialname',
    ]);
    const sourceUom =
      getField(row, ['materialuom', 'targetuom', 'sourceuom', 'uom', 'satuanasal', 'unit']).toUpperCase() || 'BOX';
    const kgPerSourceUnit =
      parseFlexNum(
        getField(row, ['kgpersourceunit', 'kgperunit', 'kgperuom', 'beratperunit'])
      ) || 1;
    const wasteToSourceFactor =
      parseFlexNum(
        getField(row, ['wastetosourcefactor', 'conversionfactor', 'faktor', 'factor'])
      ) || 1;
    const processName =
      getField(row, ['processname', 'process', 'proses', 'line']) || 'Secondary Maker / Packer';
    const rawCat = getField(row, ['ntmcategory', 'category', 'kategori']);

    if (!wasteCode || !ntmCode) return;

    out.push({
      id: `ntm-conv-upl-${Date.now()}-${idx}`,
      wasteCode,
      wasteName: wasteName || wasteCode,
      wasteUom,
      ntmCode,
      ntmName: ntmName || ntmCode,
      ntmCategory: inferNtmCategory(rawCat, ntmName || wasteName),
      sourceUom,
      kgPerSourceUnit: Number(kgPerSourceUnit.toFixed(3)),
      wasteToSourceFactor: Number(wasteToSourceFactor.toFixed(4)),
      processName,
    });
  });

  return out;
}

export function parseNtmWasteWorkbook(
  rawRows: Record<string, unknown>[],
  sourceFile = 'ntm_waste_secondary.xlsx'
): NtmWasteRecord[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];
  const uploadedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const out: NtmWasteRecord[] = [];

  rawRows.forEach((row, idx) => {
    const wasteDate =
      formatDateValue(getField(row, ['wastedate', 'date', 'tanggal', 'proddate'])) ||
      uploadedAt.slice(0, 10);
    const matDoc531 = getField(row, [
      'wastedocno',
      'wastedoc',
      'matdoc531',
      'wastedoc531',
      'mvt531',
      'doc531',
      'matdoc',
    ]);
    const matDoc261 = getField(row, [
      'workorderissuedoc',
      'issuedoc',
      'matdoc261',
      'gi261',
      'mvt261',
      'doc261',
      'gidoc',
    ]);
    const fgCode = getField(row, ['fgcode', 'finishproductcode', 'finishedgoodcode']) || '2000081001';
    const fgName =
      getField(row, ['fgname', 'finishproductname', 'finishedgoodname']) || fgCode;
    const prodOrder = getField(row, ['prodorder', 'workorder', 'orderno']);
    const wasteCode = getField(row, ['wastecode', 'itemcode', 'scrapcode', 'kodedebu']);
    const wasteName = getField(row, ['wastename', 'itemname', 'scrapname']) || wasteCode;
    const ntmCode = getField(row, ['ntmcode', 'materialasalcode', 'sourcecode']);
    const ntmName = getField(row, ['ntmname', 'materialasalname', 'sourcename']);
    const wasteKg = parseFlexNum(
      getField(row, ['wastekg', 'wasteqtykg', 'qtykg', 'weightkg', 'qty', 'berat'])
    );
    const wmsLotRef = getField(row, ['wmslotref', 'wmslot', 'lotwms']);
    const originalLotRef = getField(row, ['originallotref', 'originallot', 'origlot', 'vendorlot']);
    const ajuRef = getField(row, ['ajuref', 'ajuno', 'noaju', 'aju']);
    const lineOrMachine =
      getField(row, ['lineormachine', 'line', 'machine', 'reason', 'proses']) ||
      'Secondary Line';

    if ((!wasteCode && !ntmCode) || wasteKg <= 0) return;

    out.push({
      id: `ntm-wst-upl-${Date.now()}-${idx}`,
      wasteDate,
      matDoc531: matDoc531 || undefined,
      matDoc261: matDoc261 || undefined,
      fgCode,
      fgName,
      prodOrder: prodOrder || undefined,
      wasteCode: wasteCode || ntmCode,
      wasteName: wasteName || ntmName || wasteCode,
      ntmCode: ntmCode || undefined,
      ntmName: ntmName || undefined,
      wasteKg: Number(wasteKg.toFixed(2)),
      wmsLotRef: wmsLotRef || undefined,
      originalLotRef: originalLotRef || undefined,
      ajuRef: ajuRef || undefined,
      lineOrMachine,
      uploadedAt,
      sourceFile,
    });
  });

  return out;
}

export interface NtmAllocatedLotDetail {
  lotId: string;
  wmsLot: string;
  originalLot: string;
  ajuNo: string;
  poNo?: string;
  blNo?: string;
  matDoc101?: string;
  ntmCode: string;
  ntmName: string;
  allocatedSourceKg: number;
  allocatedSourceUnits: number;
  sourceUom: string;
  supplierName?: string;
  originCountry?: string;
}

export interface NtmWasteTraceRow {
  rowKey: string;
  waste: NtmWasteRecord;
  ruleUsed?: NtmConversionRule;
  resolvedNtmCode: string;
  resolvedNtmName: string;
  sourceUom: string;
  kgPerSourceUnit: number;
  conversionFactor: number;
  convertedSourceKg: number;
  convertedSourceUnits: number;
  tracedSourceKg: number;
  unallocatedSourceKg: number;
  allocations: NtmAllocatedLotDetail[];
  status: 'TRACED' | 'MISSING_AJU' | 'PARTIAL' | 'UNTRACED';
}

export interface NtmLotLedgerRow {
  lot: NtmLotMapping;
  consumedKg: number;
  consumedUnits: number;
  remainingKg: number;
  remainingUnits: number;
}

export interface NtmTraceabilitySummary {
  totalWasteKg: number;
  totalConvertedSourceKg: number;
  totalTracedToAjuKg: number;
  totalUntracedKg: number;
  totalMappedLots: number;
  missingAjuCount: number;
  missingWmsLotCount: number;
  traceRows: NtmWasteTraceRow[];
  lotLedger: NtmLotLedgerRow[];
}

export function computeNtmTraceability(
  lotMappings: NtmLotMapping[],
  conversionRules: NtmConversionRule[],
  wasteRecords: NtmWasteRecord[]
): NtmTraceabilitySummary {
  // Support 1-to-many Bonded Zone Waste Group Mapping (1 Waste Code -> 1..N Underlying Materials)
  const rulesByWasteCode = new Map<string, NtmConversionRule[]>();
  const ruleByNtmCode = new Map<string, NtmConversionRule>();
  for (const r of conversionRules) {
    const wc = r.wasteCode.trim().toUpperCase();
    const list = rulesByWasteCode.get(wc) ?? [];
    list.push(r);
    rulesByWasteCode.set(wc, list);
    ruleByNtmCode.set(r.ntmCode.trim().toUpperCase(), r);
  }

  // Prepare mutable FIFO lot pools sorted chronologically (Purchase Receipt Pool)
  const sortedLots = lotMappings
    .slice()
    .sort((a, b) => a.receivedDate.localeCompare(b.receivedDate) || a.id.localeCompare(b.id))
    .map((lot) => ({
      lot,
      remainingKg: Math.max(0, lot.receivedKg),
      consumedKg: 0,
    }));

  const sortedWastes = wasteRecords
    .slice()
    .sort((a, b) => a.wasteDate.localeCompare(b.wasteDate) || a.id.localeCompare(b.id));

  let totalWasteKg = 0;
  let totalConvertedSourceKg = 0;
  let totalTracedToAjuKg = 0;
  let totalUntracedKg = 0;

  const traceRows: NtmWasteTraceRow[] = [];

  sortedWastes.forEach((w) => {
    totalWasteKg = Number((totalWasteKg + w.wasteKg).toFixed(2));

    const matchedRulesRaw = rulesByWasteCode.get(w.wasteCode.trim().toUpperCase()) ?? [];
    // If waste record specifies a single ntmCode and matches one of the rules, honor exact match; otherwise fan out all mapped underlying materials
    const exactSingleRule = w.ntmCode
      ? matchedRulesRaw.find(
          (r) => r.ntmCode.trim().toUpperCase() === w.ntmCode!.trim().toUpperCase()
        )
      : undefined;
    const effectiveRules: (NtmConversionRule | undefined)[] = exactSingleRule
      ? [exactSingleRule]
      : matchedRulesRaw.length > 0
      ? matchedRulesRaw
      : [w.ntmCode ? ruleByNtmCode.get(w.ntmCode.trim().toUpperCase()) : undefined];

    effectiveRules.forEach((rule, ruleIdx) => {
      const resolvedNtmCode = rule?.ntmCode || w.ntmCode || w.wasteCode;
      const resolvedNtmName = rule?.ntmName || w.ntmName || w.wasteName;
      const sourceUom = rule?.sourceUom || 'KG';
      const kgPerSourceUnit =
        rule?.kgPerSourceUnit && rule.kgPerSourceUnit > 0 ? rule.kgPerSourceUnit : 1;
      const conversionFactor =
        rule?.wasteToSourceFactor && rule.wasteToSourceFactor > 0 ? rule.wasteToSourceFactor : 1;

      // Bonded Zone Rule: Trace Quantity = Waste Quantity × Conversion Factor
      const convertedSourceKg = Number((w.wasteKg * conversionFactor).toFixed(3));
      const convertedSourceUnits = Number((convertedSourceKg / kgPerSourceUnit).toFixed(3));

      totalConvertedSourceKg = Number((totalConvertedSourceKg + convertedSourceKg).toFixed(2));

      let remainingNeedKg = convertedSourceKg;
      const allocations: NtmAllocatedLotDetail[] = [];

      const takeFromLot = (entry: (typeof sortedLots)[number]) => {
        if (remainingNeedKg <= 0.001 || entry.remainingKg <= 0.001) return;
        const takeKg = Number(Math.min(remainingNeedKg, entry.remainingKg).toFixed(3));
        if (takeKg <= 0) return;
        entry.remainingKg = Number((entry.remainingKg - takeKg).toFixed(3));
        entry.consumedKg = Number((entry.consumedKg + takeKg).toFixed(3));
        remainingNeedKg = Number((remainingNeedKg - takeKg).toFixed(3));

        const effectiveUnitKg =
          entry.lot.kgPerUnit > 0 ? entry.lot.kgPerUnit : kgPerSourceUnit;
        const units = Number((takeKg / effectiveUnitKg).toFixed(3));

        allocations.push({
          lotId: entry.lot.id,
          wmsLot: entry.lot.wmsLot,
          originalLot: entry.lot.originalLot,
          ajuNo: entry.lot.ajuNo || w.ajuRef || '',
          poNo: entry.lot.poNo,
          blNo: entry.lot.blNo,
          matDoc101: entry.lot.matDoc101,
          ntmCode: entry.lot.ntmCode,
          ntmName: entry.lot.ntmName,
          allocatedSourceKg: takeKg,
          allocatedSourceUnits: units,
          sourceUom: entry.lot.receivedUom || sourceUom,
          supplierName: entry.lot.supplierName,
          originCountry: entry.lot.originCountry,
        });
      };

      // Pass 1: Explicit WMS Lot or Original Lot match (matching underlying material code if fanned out)
      if (w.wmsLotRef || w.originalLotRef) {
        for (const entry of sortedLots) {
          if (remainingNeedKg <= 0.001) break;
          if (
            entry.lot.ntmCode.trim().toUpperCase() !== resolvedNtmCode.trim().toUpperCase() &&
            effectiveRules.length > 1
          ) {
            continue;
          }
          const wmsMatch =
            w.wmsLotRef &&
            entry.lot.wmsLot.trim().toUpperCase() === w.wmsLotRef.trim().toUpperCase();
          const origMatch =
            w.originalLotRef &&
            entry.lot.originalLot.trim().toUpperCase() ===
              w.originalLotRef.trim().toUpperCase();
          if (wmsMatch || origMatch) {
            takeFromLot(entry);
          }
        }
      }

      // Pass 2: Material-level FIFO on Underlying Material Purchase Receipts
      if (remainingNeedKg > 0.001) {
        for (const entry of sortedLots) {
          if (remainingNeedKg <= 0.001) break;
          if (
            entry.lot.ntmCode.trim().toUpperCase() === resolvedNtmCode.trim().toUpperCase() &&
            entry.lot.receivedDate <= w.wasteDate
          ) {
            takeFromLot(entry);
          }
        }
      }

      const tracedSourceKg = Number((convertedSourceKg - remainingNeedKg).toFixed(3));
      const unallocatedSourceKg = Number(Math.max(0, remainingNeedKg).toFixed(3));
      const hasMissingAju = allocations.some((a) => !a.ajuNo.trim());

      let status: NtmWasteTraceRow['status'] = 'UNTRACED';
      if (allocations.length > 0 && unallocatedSourceKg <= 0.01) {
        status = hasMissingAju ? 'MISSING_AJU' : 'TRACED';
      } else if (tracedSourceKg > 0) {
        status = hasMissingAju ? 'MISSING_AJU' : 'PARTIAL';
      }

      const tracedWithAjuKg = allocations
        .filter((a) => Boolean(a.ajuNo.trim()))
        .reduce((acc, a) => acc + a.allocatedSourceKg, 0);
      totalTracedToAjuKg = Number((totalTracedToAjuKg + tracedWithAjuKg).toFixed(2));
      totalUntracedKg = Number(
        (totalUntracedKg + Math.max(0, convertedSourceKg - tracedWithAjuKg)).toFixed(2)
      );

      traceRows.push({
        rowKey: `${w.id}-${resolvedNtmCode}-${ruleIdx}`,
        waste: w,
        ruleUsed: rule,
        resolvedNtmCode,
        resolvedNtmName,
        sourceUom,
        kgPerSourceUnit,
        conversionFactor,
        convertedSourceKg,
        convertedSourceUnits,
        tracedSourceKg,
        unallocatedSourceKg,
        allocations,
        status,
      });
    });
  });

  const lotLedger: NtmLotLedgerRow[] = sortedLots.map((entry) => {
    const unitKg = entry.lot.kgPerUnit > 0 ? entry.lot.kgPerUnit : 1;
    return {
      lot: entry.lot,
      consumedKg: Number(entry.consumedKg.toFixed(2)),
      consumedUnits: Number((entry.consumedKg / unitKg).toFixed(3)),
      remainingKg: Number(entry.remainingKg.toFixed(2)),
      remainingUnits: Number((entry.remainingKg / unitKg).toFixed(3)),
    };
  });

  return {
    totalWasteKg,
    totalConvertedSourceKg,
    totalTracedToAjuKg,
    totalUntracedKg,
    totalMappedLots: lotMappings.filter((l) => l.status === 'MAPPED').length,
    missingAjuCount: lotMappings.filter((l) => l.status === 'MISSING_AJU').length,
    missingWmsLotCount: lotMappings.filter((l) => l.status === 'MISSING_WMS_LOT').length,
    traceRows,
    lotLedger,
  };
}

export function downloadNtmWmsOriginalTemplate(): void {
  const wb = XLSX.utils.book_new();
  const rows = INITIAL_NTM_LOT_MAPPINGS.map((m) => ({
    WMS_Lot: m.wmsLot,
    Original_Lot: m.originalLot,
    No_AJU: m.ajuNo,
    PO_No: m.poNo ?? '',
    BL_No: m.blNo ?? '',
    GR_Doc_No: m.matDoc101 ?? '',
    NTM_Code: m.ntmCode,
    NTM_Name: m.ntmName,
    NTM_Category: m.ntmCategory,
    Received_Date: m.receivedDate,
    Received_Qty: m.receivedQty,
    Received_UoM: m.receivedUom,
    Kg_Per_Unit: m.kgPerUnit,
    Received_Kg: m.receivedKg,
    Supplier: m.supplierName ?? '',
    Origin: m.originCountry ?? '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'NTM_WMS_Original_Lot');
  XLSX.writeFile(wb, 'template_ntm_wms_original_lot.xlsx');
}

export function downloadNtmAjuLookupTemplate(): void {
  const wb = XLSX.utils.book_new();
  const rows = INITIAL_NTM_LOT_MAPPINGS.map((m) => ({
    Original_Lot: m.originalLot,
    WMS_Lot: m.wmsLot,
    No_AJU: m.ajuNo,
    PO_No: m.poNo ?? '',
    BL_No: m.blNo ?? '',
    Supplier: m.supplierName ?? '',
    Origin: m.originCountry ?? '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'NTM_Mapping_AJU');
  XLSX.writeFile(wb, 'template_ntm_mapping_no_aju.xlsx');
}

export function downloadNtmWasteConversionTemplate(): void {
  const wb = XLSX.utils.book_new();
  const wasteRows = INITIAL_NTM_WASTE_RECORDS.map((w) => ({
    Waste_Date: w.wasteDate,
    Waste_Doc_No: w.matDoc531 ?? '',
    Work_Order_Issue_Doc: w.matDoc261 ?? '',
    FG_Code: w.fgCode,
    FG_Name: w.fgName,
    Prod_Order: w.prodOrder ?? '',
    Waste_Code: w.wasteCode,
    Waste_Name: w.wasteName,
    NTM_Code: w.ntmCode ?? '',
    Waste_Kg: w.wasteKg,
    WMS_Lot_Ref: w.wmsLotRef ?? '',
    Original_Lot_Ref: w.originalLotRef ?? '',
    Line_Machine: w.lineOrMachine,
  }));
  const convRows = INITIAL_NTM_CONVERSION_RULES.map((c) => ({
    Waste_Code: c.wasteCode,
    Waste_Name: c.wasteName,
    Waste_UoM: c.wasteUom ?? 'KG',
    NTM_Code: c.ntmCode,
    NTM_Name: c.ntmName,
    NTM_Category: c.ntmCategory,
    Material_UoM: c.sourceUom,
    Kg_Per_Source_Unit: c.kgPerSourceUnit,
    Conversion_Factor: c.wasteToSourceFactor,
    Process_Name: c.processName,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(wasteRows),
    'NTM_Waste_KG'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(convRows),
    'NTM_Group_Mapping_Conv'
  );
  XLSX.writeFile(wb, 'template_ntm_waste_and_conversion.xlsx');
}
