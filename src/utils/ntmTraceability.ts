import * as XLSX from 'xlsx';
import {
  CutragBomNode,
  NtmBomRatioRule,
  NtmCategory,
  NtmConversionRule,
  NtmLotMapping,
  NtmSapProdGiRecord,
  NtmSapProdGrRecord,
  NtmWasteRecord,
} from '../types/wms';
import {
  getFgNonPackagingBreakdown,
  getFilterFormingBreakdown,
  resolveInhouseFilterCode,
  SAP_NTM_BOM_RATIOS,
  SAP_NTM_CONVERSION_RULES,
} from '../data/secondarySapBoms';
import {
  downloadUnifiedItInventoryBzWorkbook,
  ItInventoryBzExportInput,
  parseItInventoryBzWorkbook,
} from './itInventoryBz';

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
    .replace(/\s*(kg|box|reel|bobbin|roll|pcs|pack|ctn|m|set|kst|ksh|sh|rl|%)$/i, '')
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
  if (txt.includes('TOBACCO_CUTRAG') || txt.includes('CUTRAG') || txt.includes('CUT-RAG')) {
    return 'TOBACCO_CUTRAG';
  }
  if (txt.includes('FILTER WRAPPING') || txt.includes('PLUG WRAP')) {
    return 'CIGARETTE_PAPER';
  }
  if (txt.includes('TAPE') || txt.includes('TEAR')) return 'TEAR_TAPE';
  if (txt.includes('ADHESIVE') || txt.includes('HOT MELT')) {
    return 'ADHESIVE';
  }
  if (
    txt.includes('FILTER') ||
    txt.includes('TOW') ||
    txt.includes('TRIACETIN') ||
    txt.includes('PLASTICIZER') ||
    txt.includes('CAPSULE') ||
    txt.includes('FLAVOR')
  ) {
    return 'FILTER_ROD';
  }
  if (txt.includes('TIPPING') || txt.includes('TIP PAPER') || txt.includes('CORK')) {
    return 'TIPPING_PAPER';
  }
  if (txt.includes('CIG') || txt.includes('CIGARETTE PAPER') || txt.includes('CGP')) {
    return 'CIGARETTE_PAPER';
  }
  if (txt.includes('FOIL') || txt.includes('LINER') || txt.includes('IN.FRAME') || txt.includes('FRAME')) {
    return 'INNER_LINER_FOIL';
  }
  if (txt.includes('BOPP') || txt.includes('OPP') || txt.includes('FILM')) return 'BOPP_FILM';
  if (txt.includes('BLANK') || txt.includes('HLP') || txt.includes('HARD PACK') || txt.includes('LABEL')) {
    return 'PACK_BLANK';
  }
  return 'CARTON_BOX';
}

export function computeLotMappingStatus(
  originalLot: string,
  ajuNo: string,
  matDoc101?: string
): NtmLotMapping['status'] {
  const cleanOrig = originalLot.trim();
  const cleanAju = ajuNo.trim();
  const cleanDoc = (matDoc101 ?? '').trim();
  if (!cleanAju) return 'MISSING_AJU';
  if ((!cleanOrig || cleanOrig === '-') && (!cleanDoc || cleanDoc === '-')) {
    return 'MISSING_AJU';
  }
  return 'MAPPED';
}

// Stick equivalents per secondary packing unit for BOM ratio multiplier conversion
const CIG_STICK_EQUIV: Record<string, number> = {
  CIG: 1,
  BTG: 1,
  ST: 1,
  PCS: 1,
  PACK: 20,
  PCK: 20,
  BKS: 20,
  CTN: 200,
  CARTON: 200,
  SLOP: 200,
  KST: 1000,
  BOX: 10000,
  MCS: 10000,
  MC: 10000,
  CASE: 10000,
  CS: 10000,
  SH: 10000,
};

function calcBomMultiplier(
  fgQty: number,
  fgUom: string,
  bomBaseQty: number,
  bomBaseUom: string
): number {
  if (fgQty <= 0 || bomBaseQty <= 0) return 0;
  const u1 = fgUom.trim().toUpperCase();
  const u2 = bomBaseUom.trim().toUpperCase();
  if (u1 === u2) {
    return fgQty / bomBaseQty;
  }
  const f1 = CIG_STICK_EQUIV[u1];
  const f2 = CIG_STICK_EQUIV[u2];
  if (f1 && f2) {
    return (fgQty * f1) / (bomBaseQty * f2);
  }
  return fgQty / bomBaseQty;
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
    wasteToSourceFactor: 1.05,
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
  // Secondary 10000214A0 BOM Waste Code Links
  {
    id: 'ntm-conv-214-cgp',
    wasteCode: '1000056458',
    wasteName: 'WASTE_CIG. PAPER_MAKER',
    wasteUom: 'KG',
    ntmCode: '1000048030',
    ntmName: 'CIG. PAPER;WOOD;WOOD VERGE;35;19;6000',
    ntmCategory: 'CIGARETTE_PAPER',
    sourceUom: 'RL',
    kgPerSourceUnit: 3.5,
    wasteToSourceFactor: 1.0,
    processName: 'Maker Garniture (10000214A0)',
  },
  {
    id: 'ntm-conv-214-tip',
    wasteCode: '1000056449',
    wasteName: 'WASTE_TIP. PAPER_MAKER',
    wasteUom: 'KG',
    ntmCode: '1000046422',
    ntmName: 'TIP PAPER;70;N;Z;0;TF_BMJ;ESSE LIGHT',
    ntmCategory: 'TIPPING_PAPER',
    sourceUom: 'RL',
    kgPerSourceUnit: 8.0,
    wasteToSourceFactor: 1.05,
    processName: 'Maker Tipping (10000214A0)',
  },
  {
    id: 'ntm-conv-214-flt',
    wasteCode: '1000056584',
    wasteName: 'WASTE_FILTER ROD_MAKER',
    wasteUom: 'KG',
    ntmCode: '1000052060',
    ntmName: 'FILTER;NON FLAVORED;MONO(NORMAL);EU(TF)',
    ntmCategory: 'FILTER_ROD',
    sourceUom: 'KST',
    kgPerSourceUnit: 1.0,
    wasteToSourceFactor: 1.0,
    processName: 'Maker Filter Shooting (10000214A0)',
  },
  ...SAP_NTM_CONVERSION_RULES,
];

// 1-Cycle BOM Ratio Master for Secondary FG NTM Materials (Base 100 BOX = 5,000 CTN = 50,000 PACK)
export const INITIAL_NTM_BOM_RATIOS: NtmBomRatioRule[] = [
  {
    id: 'ntm-bom-2000081001-flt',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    bomBaseQty: 100,
    bomBaseUom: 'BOX',
    ntmCode: '3000011001',
    ntmName: 'ACETATE FILTER ROD 120MM (CAPSULE)',
    bomQtyPerBase: 8.0,
    bomUom: 'BOX',
    kgPerUnit: 14.0,
    wasteCode: 'WST-NTM-FLT',
  },
  {
    id: 'ntm-bom-2000081001-cgp',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    bomBaseQty: 100,
    bomBaseUom: 'BOX',
    ntmCode: '3000012001',
    ntmName: 'CIGARETTE PAPER 28GSM 27MM BOBBIN',
    bomQtyPerBase: 16.0,
    bomUom: 'BOBBIN',
    kgPerUnit: 3.2,
    wasteCode: 'WST-NTM-CGP',
  },
  {
    id: 'ntm-bom-2000081001-tip',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    bomBaseQty: 100,
    bomBaseUom: 'BOX',
    ntmCode: '3000013001',
    ntmName: 'TIPPING PAPER GOLD LASER 60MM REEL',
    bomQtyPerBase: 6.0,
    bomUom: 'REEL',
    kgPerUnit: 8.5,
    wasteCode: 'WST-NTM-TIP',
  },
  {
    id: 'ntm-bom-2000081001-foil',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    bomBaseQty: 100,
    bomBaseUom: 'BOX',
    ntmCode: '3000014001',
    ntmName: 'INNER LINER ALU FOIL 68MM REEL',
    bomQtyPerBase: 5.0,
    bomUom: 'REEL',
    kgPerUnit: 9.0,
    wasteCode: 'WST-NTM-FOIL',
  },
  {
    id: 'ntm-bom-2000081001-blk',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    bomBaseQty: 100,
    bomBaseUom: 'BOX',
    ntmCode: '3000015001',
    ntmName: 'HLP PRINTED BLANK ESSE CHANGE 20S',
    bomQtyPerBase: 4.0,
    bomUom: 'BOX',
    kgPerUnit: 22.0,
    wasteCode: 'WST-NTM-BLK',
  },
  ...SAP_NTM_BOM_RATIOS,
];

// 1-Cycle Purchase GR Lots in IT Inventory Send Format (Chronological FIFO Pool)
export const INITIAL_NTM_LOT_MAPPINGS: NtmLotMapping[] = [
  {
    id: 'ntm-lot-01a',
    originalLot: 'ORIG-FLT-2609A1',
    ajuNo: '040200-008911',
    customsDocType: 'BC 2.3',
    regNo: '008911',
    regDate: '2026-12-01',
    currency: 'USD',
    customsValue: 1820,
    poNo: '4600039101',
    blNo: 'BL2610NTM01',
    matDoc101: 'LPB-IT-261201',
    ntmCode: '3000011001',
    ntmName: 'ACETATE FILTER ROD 120MM (CAPSULE)',
    ntmCategory: 'FILTER_ROD',
    receivedDate: '2026-12-01',
    receivedQty: 6,
    receivedUom: 'BOX',
    kgPerUnit: 14.0,
    receivedKg: 84.0,
    supplierName: 'Korea Acetate Corp',
    originCountry: 'Korea',
    status: 'MAPPED',
    uploadedAt: '2026-12-01 09:00',
    sourceFile: 'it_inventory_send_gr_ntm_1cycle.xlsx',
  },
  {
    id: 'ntm-lot-01b',
    originalLot: 'ORIG-FLT-2610A2',
    ajuNo: '040200-008945',
    customsDocType: 'BC 2.3',
    regNo: '008945',
    regDate: '2026-12-03',
    currency: 'USD',
    customsValue: 4250,
    poNo: '4600039145',
    blNo: 'BL2611NTM06',
    matDoc101: 'LPB-IT-261206',
    ntmCode: '3000011001',
    ntmName: 'ACETATE FILTER ROD 120MM (CAPSULE)',
    ntmCategory: 'FILTER_ROD',
    receivedDate: '2026-12-03',
    receivedQty: 14,
    receivedUom: 'BOX',
    kgPerUnit: 14.0,
    receivedKg: 196.0,
    supplierName: 'Korea Acetate Corp',
    originCountry: 'Korea',
    status: 'MAPPED',
    uploadedAt: '2026-12-03 14:20',
    sourceFile: 'it_inventory_send_gr_ntm_1cycle.xlsx',
  },
  {
    id: 'ntm-lot-02',
    originalLot: 'ORIG-CGP-2610B4',
    ajuNo: '040200-008912',
    customsDocType: 'BC 2.3',
    regNo: '008912',
    regDate: '2026-12-01',
    currency: 'USD',
    customsValue: 2640,
    poNo: '4600039102',
    blNo: 'BL2610NTM02',
    matDoc101: 'LPB-IT-261202',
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
    sourceFile: 'it_inventory_send_gr_ntm_1cycle.xlsx',
  },
  {
    id: 'ntm-lot-03',
    originalLot: 'ORIG-TIP-2610C7',
    ajuNo: '040200-008913',
    customsDocType: 'BC 2.3',
    regNo: '008913',
    regDate: '2026-12-02',
    currency: 'USD',
    customsValue: 3150,
    poNo: '4600039103',
    blNo: 'BL2610NTM03',
    matDoc101: 'LPB-IT-261203',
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
    sourceFile: 'it_inventory_send_gr_ntm_1cycle.xlsx',
  },
  {
    id: 'ntm-lot-04',
    originalLot: 'ORIG-FOIL-2611D2',
    ajuNo: '040200-008914',
    customsDocType: 'BC 2.3',
    regNo: '008914',
    regDate: '2026-12-02',
    currency: 'USD',
    customsValue: 2180,
    poNo: '4600039104',
    blNo: 'BL2611NTM04',
    matDoc101: 'LPB-IT-261204',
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
    sourceFile: 'it_inventory_send_gr_ntm_1cycle.xlsx',
  },
  {
    id: 'ntm-lot-05',
    originalLot: 'ORIG-BLK-2611E9',
    ajuNo: '040200-008915',
    customsDocType: 'BC 4.0',
    regNo: '008915',
    regDate: '2026-12-03',
    currency: 'IDR',
    customsValue: 48500000,
    poNo: '4600039105',
    blNo: 'SJ2611NTM05',
    matDoc101: 'LPB-IT-261205',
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
    sourceFile: 'it_inventory_send_gr_ntm_1cycle.xlsx',
  },
];

// 1-Cycle SAP Production GR (Finish Good Output)
export const INITIAL_NTM_PROD_GR_RECORDS: NtmSapProdGrRecord[] = [
  {
    id: 'ntm-pgr-01',
    prodDate: '2026-12-06',
    sapGrDoc: '5009120101',
    prodOrder: '200881201',
    batchNo: 'FG261206A',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    fgQty: 100,
    fgUom: 'BOX',
    plant: 'ID01',
    sloc: '8000',
    uploadedAt: '2026-12-06 16:30',
    sourceFile: 'sap_secondary_gr_gi_1cycle.xlsx',
  },
];

// 1-Cycle SAP Production GI (Actual Material Usage issued to Production Order)
export const INITIAL_NTM_PROD_GI_RECORDS: NtmSapProdGiRecord[] = [
  {
    id: 'ntm-pgi-01',
    giDate: '2026-12-06',
    sapGiDoc: '4908812011',
    prodOrder: '200881201',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    ntmCode: '3000011001',
    ntmName: 'ACETATE FILTER ROD 120MM (CAPSULE)',
    giQty: 8.5,
    giUom: 'BOX',
    kgPerUnit: 14.0,
    giKg: 119.0,
    sloc: '7100',
    uploadedAt: '2026-12-06 16:40',
    sourceFile: 'sap_secondary_gr_gi_1cycle.xlsx',
  },
  {
    id: 'ntm-pgi-02',
    giDate: '2026-12-06',
    sapGiDoc: '4908812012',
    prodOrder: '200881201',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    ntmCode: '3000012001',
    ntmName: 'CIGARETTE PAPER 28GSM 27MM BOBBIN',
    giQty: 18.0,
    giUom: 'BOBBIN',
    kgPerUnit: 3.2,
    giKg: 57.6,
    sloc: '7100',
    uploadedAt: '2026-12-06 16:40',
    sourceFile: 'sap_secondary_gr_gi_1cycle.xlsx',
  },
  {
    id: 'ntm-pgi-03',
    giDate: '2026-12-06',
    sapGiDoc: '4908812013',
    prodOrder: '200881201',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    ntmCode: '3000013001',
    ntmName: 'TIPPING PAPER GOLD LASER 60MM REEL',
    giQty: 7.0,
    giUom: 'REEL',
    kgPerUnit: 8.5,
    giKg: 59.5,
    sloc: '7100',
    uploadedAt: '2026-12-06 16:40',
    sourceFile: 'sap_secondary_gr_gi_1cycle.xlsx',
  },
  {
    id: 'ntm-pgi-04',
    giDate: '2026-12-06',
    sapGiDoc: '4908812014',
    prodOrder: '200881201',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    ntmCode: '3000014001',
    ntmName: 'INNER LINER ALU FOIL 68MM REEL',
    giQty: 5.0,
    giUom: 'REEL',
    kgPerUnit: 9.0,
    giKg: 45.0,
    sloc: '7100',
    uploadedAt: '2026-12-06 16:40',
    sourceFile: 'sap_secondary_gr_gi_1cycle.xlsx',
  },
  {
    id: 'ntm-pgi-05',
    giDate: '2026-12-06',
    sapGiDoc: '4908812015',
    prodOrder: '200881201',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    ntmCode: '3000015001',
    ntmName: 'HLP PRINTED BLANK ESSE CHANGE 20S',
    giQty: 4.5,
    giUom: 'BOX',
    kgPerUnit: 22.0,
    giKg: 99.0,
    sloc: '7100',
    uploadedAt: '2026-12-06 16:40',
    sourceFile: 'sap_secondary_gr_gi_1cycle.xlsx',
  },
];

// 1-Cycle Secondary NTM Waste Records matched to ESSE CHANGE DOUBLE 20S (2000081001)
export const INITIAL_NTM_WASTE_RECORDS: NtmWasteRecord[] = [
  {
    id: 'ntm-wst-01',
    wasteDate: '2026-12-06',
    matDoc531: 'WST-49081201',
    matDoc261: '4908812011',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    prodOrder: '200881201',
    wasteCode: 'WST-NTM-FLT',
    wasteName: 'REJECT FILTER ROD (KG)',
    ntmCode: '3000011001',
    ntmName: 'ACETATE FILTER ROD 120MM (CAPSULE)',
    wasteKg: 7.0,
    lineOrMachine: 'Maker Line 01 (Protos M5)',
    uploadedAt: '2026-12-06 17:45',
    sourceFile: 'ntm_secondary_waste_1cycle.xlsx',
  },
  {
    id: 'ntm-wst-02',
    wasteDate: '2026-12-06',
    matDoc531: 'WST-49081202',
    matDoc261: '4908812012',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    prodOrder: '200881201',
    wasteCode: 'WST-NTM-CGP',
    wasteName: 'REJECT CIGARETTE PAPER (KG)',
    ntmCode: '3000012001',
    ntmName: 'CIGARETTE PAPER 28GSM 27MM BOBBIN',
    wasteKg: 6.4,
    lineOrMachine: 'Maker Line 01 (Splicer Reject)',
    uploadedAt: '2026-12-06 17:45',
    sourceFile: 'ntm_secondary_waste_1cycle.xlsx',
  },
  {
    id: 'ntm-wst-03',
    wasteDate: '2026-12-06',
    matDoc531: 'WST-49081203',
    matDoc261: '4908812013',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    prodOrder: '200881201',
    wasteCode: 'WST-NTM-TIP',
    wasteName: 'REJECT TIPPING PAPER (KG)',
    ntmCode: '3000013001',
    ntmName: 'TIPPING PAPER GOLD LASER 60MM REEL',
    wasteKg: 8.1,
    lineOrMachine: 'Maker Line 01 (Tipping Splice)',
    uploadedAt: '2026-12-06 17:45',
    sourceFile: 'ntm_secondary_waste_1cycle.xlsx',
  },
  {
    id: 'ntm-wst-04',
    wasteDate: '2026-12-06',
    matDoc531: 'WST-49081204',
    matDoc261: '4908812015',
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    prodOrder: '200881201',
    wasteCode: 'WST-NTM-BLK',
    wasteName: 'REJECT HLP PACK BLANK & BOPP (KG)',
    ntmCode: '3000015001',
    ntmName: 'HLP PRINTED BLANK ESSE CHANGE 20S',
    wasteKg: 11.0,
    lineOrMachine: 'Packer HLP-01 (Jam / Folding Reject)',
    uploadedAt: '2026-12-06 17:45',
    sourceFile: 'ntm_secondary_waste_1cycle.xlsx',
  },
];

export interface NtmAjuLookupRow {
  originalLot: string;
  matDoc101?: string;
  ajuNo: string;
  customsDocType?: string;
  regNo?: string;
  regDate?: string;
  poNo?: string;
  blNo?: string;
  ntmCode?: string;
  ntmName?: string;
  supplierName?: string;
  originCountry?: string;
  receivedDate?: string;
}

export interface ParsedNtmBzBundle {
  isBzFormat: boolean;
  lots: NtmLotMapping[];
  prodGr: NtmSapProdGrRecord[];
  prodGi: NtmSapProdGiRecord[];
  waste: NtmWasteRecord[];
}

/**
 * Parses an ArrayBuffer formatted in the unified 43-column SAP IT Inventory BZ schema
 * and routes rows by `flowKind` into Secondary NTM Purchase GR lots, Production GR,
 * Production GI, and Waste records.
 */
export function parseNtmItInventoryBzBuffer(
  buffer: ArrayBuffer,
  sourceFile = 'it_inventory_bz_secondary.xlsx',
  existingLots: NtmLotMapping[] = [],
  conversionRules: NtmConversionRule[] = []
): ParsedNtmBzBundle {
  const bz = parseItInventoryBzWorkbook(buffer);
  if (!bz.isBzFormat) {
    return { isBzFormat: false, lots: [], prodGr: [], prodGi: [], waste: [] };
  }

  const uploadedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const kgPerUnitLookup = new Map<string, number>();
  for (const r of conversionRules) {
    if (r.kgPerSourceUnit > 0) {
      kgPerUnitLookup.set(r.ntmCode.trim().toUpperCase(), r.kgPerSourceUnit);
    }
  }
  for (const l of existingLots) {
    if (l.kgPerUnit > 0 && !kgPerUnitLookup.has(l.ntmCode.trim().toUpperCase())) {
      kgPerUnitLookup.set(l.ntmCode.trim().toUpperCase(), l.kgPerUnit);
    }
  }

  const lots: NtmLotMapping[] = [];
  const prodGr: NtmSapProdGrRecord[] = [];
  const prodGi: NtmSapProdGiRecord[] = [];
  const waste: NtmWasteRecord[] = [];

  bz.rows.forEach((row, idx) => {
    const refDate =
      row.postingDate || row.documentDate || row.ifDate || uploadedAt.slice(0, 10);
    const qty = row.effectiveQty;
    const uom = row.effectiveUom || 'KG';
    if (!row.material || qty <= 0) return;

    const matUpper = row.material.trim().toUpperCase();
    const mappedKgPerUnit = kgPerUnitLookup.get(matUpper) ?? 1;

    // Determine effective flow with fallback on PM Order / Purchase Order / D-C
    let flow = row.flowKind;
    if (flow === 'OTHER') {
      if (row.pmOrder && row.debitCredit === 'S') flow = 'GR_PROD';
      else if (row.pmOrder && row.debitCredit === 'H') flow = 'GI_PROD';
      else if (row.debitCredit === 'S') flow = 'GR_PUR';
      else if (row.debitCredit === 'H') flow = 'GI_PROD';
    }

    if (flow === 'GR_PUR') {
      const originalLot =
        row.batchNo ||
        row.toBatch ||
        (row.matDocument ? `${row.matDocument}-${idx + 1}` : '-');
      const ajuNo = row.regNumber || '';
      const kgPerUnit = uom === 'KG' ? 1 : mappedKgPerUnit;
      const receivedKg = uom === 'KG' ? qty : Number((qty * kgPerUnit).toFixed(2));
      lots.push({
        id: `ntm-lot-bz-${Date.now()}-${idx}`,
        originalLot,
        ajuNo,
        customsDocType: row.customsType || 'BC 2.3',
        regNo: row.regNumber || undefined,
        regDate: row.regDate || undefined,
        currency: row.currency || undefined,
        customsValue: row.amount > 0 ? Number(row.amount.toFixed(2)) : undefined,
        poNo: row.purchaseOrder || undefined,
        blNo: row.blNo || undefined,
        matDoc101: row.matDocument || undefined,
        ntmCode: row.material,
        ntmName: row.materialDesc || row.material,
        ntmCategory: inferNtmCategory(row.valClass, row.materialDesc),
        receivedDate: refDate,
        receivedQty: Number(qty.toFixed(3)),
        receivedUom: uom,
        kgPerUnit: Number(kgPerUnit.toFixed(3)),
        receivedKg: Number(receivedKg.toFixed(2)),
        supplierName: row.vendorName || row.vendor || undefined,
        status: computeLotMappingStatus(originalLot, ajuNo, row.matDocument),
        uploadedAt,
        sourceFile,
      });
    } else if (flow === 'GR_PROD') {
      prodGr.push({
        id: `ntm-pgr-bz-${Date.now()}-${idx}`,
        prodDate: refDate,
        sapGrDoc: row.matDocument || undefined,
        prodOrder: row.pmOrder || row.headerText || `WO-${refDate}`,
        batchNo: row.batchNo || undefined,
        fgCode: row.material,
        fgName: row.materialDesc || row.material,
        fgQty: Number(qty.toFixed(3)),
        fgUom: uom,
        plant: row.plant || undefined,
        sloc: row.location || '8000',
        uploadedAt,
        sourceFile,
      });
    } else if (flow === 'GI_PROD') {
      const kgPerUnit = uom === 'KG' ? 1 : mappedKgPerUnit;
      const giKg = uom === 'KG' ? qty : Number((qty * kgPerUnit).toFixed(2));
      prodGi.push({
        id: `ntm-pgi-bz-${Date.now()}-${idx}`,
        giDate: refDate,
        sapGiDoc: row.matDocument || undefined,
        prodOrder: row.pmOrder || row.headerText || `WO-${refDate}`,
        fgCode: row.toMaterial || undefined,
        ntmCode: row.material,
        ntmName: row.materialDesc || row.material,
        giQty: Number(qty.toFixed(3)),
        giUom: uom,
        kgPerUnit: Number(kgPerUnit.toFixed(3)),
        giKg: Number(giKg.toFixed(2)),
        originalLotRef: row.batchNo || row.toBatch || undefined,
        sloc: row.location || '7100',
        uploadedAt,
        sourceFile,
      });
    } else if (flow === 'WASTE_PROD') {
      waste.push({
        id: `ntm-wst-bz-${Date.now()}-${idx}`,
        wasteDate: refDate,
        matDoc531: row.matDocument || undefined,
        matDoc261: row.refDoc || undefined,
        fgCode: row.toMaterial || '2000081001',
        fgName: row.toMaterial || 'Secondary Finish Product',
        prodOrder: row.pmOrder || undefined,
        wasteCode: row.material,
        wasteName: row.materialDesc || row.material,
        wasteKg: Number(qty.toFixed(2)),
        originalLotRef: row.batchNo || row.toBatch || undefined,
        ajuRef: row.regNumber || undefined,
        lineOrMachine:
          row.headerText || row.itemText || (row.location ? `SLOC ${row.location}` : 'Secondary Line'),
        uploadedAt,
        sourceFile,
      });
    }
  });

  return { isBzFormat: true, lots, prodGr, prodGi, waste };
}

/**
 * Supports IT Inventory Send Pemasukan Pembelian Excel columns for chronological FIFO lots.
 */
export function parseNtmLotMappingWorkbook(
  rawRows: Record<string, unknown>[],
  sourceFile = 'it_inventory_gr_ntm.xlsx'
): NtmLotMapping[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];
  const uploadedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const out: NtmLotMapping[] = [];

  rawRows.forEach((row, idx) => {
    const originalLot = getField(row, [
      'originallot',
      'origlot',
      'vendorlot',
      'supplierlot',
      'batchsupplier',
      'batchvendor',
      'originallotno',
      'vendorbatch',
      'nobatch',
      'batch',
      'lotasal',
    ]);
    const customsDocType = getField(row, [
      'jenisdokumen',
      'jenisdok',
      'dokumenpabean',
      'dokpabean',
      'customsdoctype',
      'doctype',
    ]);
    const ajuNo = getField(row, [
      'nomoraju',
      'noaju',
      'ajuno',
      'aju',
      'pib',
      'regnumber',
    ]);
    const regNo = getField(row, [
      'nomorpendaftaran',
      'nopendaftaran',
      'nodaftar',
      'regnumber',
      'regno',
      'nopen',
    ]);
    const regDate = formatDateValue(
      getField(row, [
        'tanggalpendaftaran',
        'tanggaldaftar',
        'tgldaftar',
        'tglpendaftaran',
        'regdate',
      ])
    );
    const poNo = getField(row, ['pono', 'nopo', 'purchaseorder', 'po', 'pmorder', 'pmodr']);
    const blNo = getField(row, ['blno', 'nobl', 'billlading', 'bl', 'sjno', 'nosj']);
    const matDoc101 = getField(row, [
      'nobuktipenerimaan',
      'nomorbuktipenerimaan',
      'buktipenerimaan',
      'nodokumenpenerimaan',
      'nolpb',
      'grdocno',
      'grdoc',
      'matdocument',
      'purchasereceipt',
      'itinvreceipt',
    ]);
    const ntmCode =
      getField(row, [
        'kodebarang',
        'ntmcode',
        'materialcode',
        'itemcode',
        'material',
        'sku',
      ]) || '';
    const ntmName =
      getField(row, [
        'namabarang',
        'uraianbarang',
        'ntmname',
        'materialname',
        'materialdesc',
        'itemname',
        'desc',
      ]) || ntmCode;
    const rawCat = getField(row, ['ntmcategory', 'category', 'kategori', 'jenisbarang']);
    const receivedDate =
      formatDateValue(
        getField(row, [
          'tanggalbuktipenerimaan',
          'tanggalpenerimaan',
          'tglpenerimaan',
          'tglterima',
          'receiveddate',
          'postingdate',
          'date',
          'tanggal',
        ])
      ) ||
      regDate ||
      uploadedAt.slice(0, 10);
    const receivedUom =
      getField(row, [
        'satuanbarang',
        'satuan',
        'receiveduom',
        'sourceuom',
        'uom',
        'unit',
      ]).toUpperCase() || 'BOX';
    const kgPerUnitRaw = parseFlexNum(
      getField(row, ['kgperunit', 'kgperuom', 'unitweightkg', 'konversikg'])
    );
    const receivedQtyRaw = parseFlexNum(
      getField(row, ['jumlahsatuan', 'jumlah', 'receivedqty', 'qty', 'unitqty'])
    );
    const receivedKgRaw = parseFlexNum(
      getField(row, [
        'nettokg',
        'netweightkg',
        'beratbersihkg',
        'beratbersih',
        'netto',
        'receivedkg',
        'totalweightkg',
        'weightkg',
        'beratkg',
      ])
    );

    const kgPerUnit =
      kgPerUnitRaw > 0
        ? kgPerUnitRaw
        : receivedKgRaw > 0 && receivedQtyRaw > 0
        ? Number((receivedKgRaw / receivedQtyRaw).toFixed(4))
        : 1;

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

    const currency = getField(row, ['matauang', 'currency', 'kurs']) || undefined;
    const customsValueRaw = parseFlexNum(
      getField(row, ['nilaipabean', 'nilaibarang', 'customsvalue', 'cif', 'nilai'])
    );

    // Accept valid Purchase GR / IT Inventory rows for chronological FIFO pool
    if (!ntmCode || (!originalLot && !matDoc101 && !ajuNo)) return;

    const safeAju = ajuNo || regNo || '';
    const safeOrig = originalLot || (matDoc101 ? `${matDoc101}-${idx + 1}` : '-');

    out.push({
      id: `ntm-lot-upl-${Date.now()}-${idx}`,
      originalLot: safeOrig,
      ajuNo: safeAju,
      customsDocType: customsDocType || undefined,
      regNo: regNo || undefined,
      regDate: regDate || undefined,
      currency,
      customsValue: customsValueRaw > 0 ? Number(customsValueRaw.toFixed(2)) : undefined,
      poNo: poNo || undefined,
      blNo: blNo || undefined,
      matDoc101: matDoc101 || undefined,
      ntmCode,
      ntmName: ntmName || ntmCode,
      ntmCategory: inferNtmCategory(rawCat, ntmName),
      receivedDate,
      receivedQty,
      receivedUom,
      kgPerUnit: Number(kgPerUnit.toFixed(3)),
      receivedKg: Number(receivedKg.toFixed(2)),
      supplierName:
        getField(row, ['pengirim', 'pemasok', 'suppliername', 'supplier', 'vendor']) ||
        undefined,
      originCountry:
        getField(row, ['negaraasal', 'origincountry', 'origin', 'asal']) || undefined,
      status: computeLotMappingStatus(safeOrig, safeAju, matDoc101),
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
      'lotasal',
      'nobatch',
      'batch',
    ]);
    const matDoc101 = getField(row, [
      'nobuktipenerimaan',
      'nomorbuktipenerimaan',
      'buktipenerimaan',
      'nolpb',
      'grdocno',
      'grdoc',
      'matdocument',
    ]);
    const ajuNo = getField(row, [
      'nomoraju',
      'noaju',
      'ajuno',
      'aju',
      'pib',
    ]);
    const regNo = getField(row, ['nomorpendaftaran', 'nopendaftaran', 'nodaftar', 'regnumber', 'regno']);
    const effectiveAju = ajuNo || regNo;
    if (!effectiveAju || (!originalLot && !matDoc101)) return;

    out.push({
      originalLot,
      matDoc101: matDoc101 || undefined,
      ajuNo: effectiveAju,
      customsDocType: getField(row, ['jenisdokumen', 'dokpabean', 'doctype']) || undefined,
      regNo: regNo || undefined,
      regDate:
        formatDateValue(getField(row, ['tanggalpendaftaran', 'tgldaftar', 'regdate'])) ||
        undefined,
      poNo: getField(row, ['pono', 'nopo', 'purchaseorder', 'po']) || undefined,
      blNo: getField(row, ['blno', 'nobl', 'billlading', 'bl']) || undefined,
      ntmCode: getField(row, ['kodebarang', 'ntmcode', 'materialcode', 'itemcode', 'material']) || undefined,
      ntmName: getField(row, ['namabarang', 'ntmname', 'materialname', 'itemname']) || undefined,
      supplierName: getField(row, ['pemasok', 'suppliername', 'supplier', 'vendor']) || undefined,
      originCountry: getField(row, ['negaraasal', 'origincountry', 'origin', 'asal']) || undefined,
      receivedDate:
        formatDateValue(getField(row, ['tanggalpenerimaan', 'receiveddate', 'date', 'tanggal'])) ||
        undefined,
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
  const byDoc = new Map<string, NtmAjuLookupRow>();
  for (const l of lookups) {
    if (l.originalLot) byOrig.set(l.originalLot.trim().toUpperCase(), l);
    if (l.matDoc101) byDoc.set(l.matDoc101.trim().toUpperCase(), l);
  }

  let matchedCount = 0;
  const matchedLookupKeys = new Set<NtmAjuLookupRow>();

  const updated = existing.map((lot) => {
    const match =
      byOrig.get(lot.originalLot.trim().toUpperCase()) ||
      (lot.matDoc101 ? byDoc.get(lot.matDoc101.trim().toUpperCase()) : undefined);
    if (!match) return lot;
    matchedCount += 1;
    matchedLookupKeys.add(match);
    const nextAju = match.ajuNo || lot.ajuNo;
    return {
      ...lot,
      ajuNo: nextAju,
      customsDocType: match.customsDocType || lot.customsDocType,
      regNo: match.regNo || lot.regNo,
      regDate: match.regDate || lot.regDate,
      poNo: match.poNo || lot.poNo,
      blNo: match.blNo || lot.blNo,
      supplierName: match.supplierName || lot.supplierName,
      originCountry: match.originCountry || lot.originCountry,
      status: computeLotMappingStatus(lot.originalLot, nextAju, lot.matDoc101),
    };
  });

  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  let insertedCount = 0;
  lookups.forEach((lk, idx) => {
    if (matchedLookupKeys.has(lk)) return;
    insertedCount += 1;
    const origLot = lk.originalLot || (lk.matDoc101 ? `${lk.matDoc101}-${idx + 1}` : '-');
    updated.push({
      id: `ntm-lot-aju-${Date.now()}-${idx}`,
      originalLot: origLot,
      ajuNo: lk.ajuNo,
      customsDocType: lk.customsDocType,
      regNo: lk.regNo,
      regDate: lk.regDate,
      poNo: lk.poNo,
      blNo: lk.blNo,
      matDoc101: lk.matDoc101,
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
      status: computeLotMappingStatus(origLot, lk.ajuNo, lk.matDoc101),
      uploadedAt: now,
      sourceFile,
    });
  });

  return { merged: updated, matchedCount, insertedCount };
}

export function parseNtmBomRatioWorkbook(
  rawRows: Record<string, unknown>[]
): NtmBomRatioRule[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];
  const out: NtmBomRatioRule[] = [];

  rawRows.forEach((row, idx) => {
    const fgCode = getField(row, ['fgcode', 'finishproductcode', 'finishedgoodcode', 'headermaterial']);
    const fgName = getField(row, ['fgname', 'finishproductname', 'finishedgoodname']) || fgCode;
    const ntmCode = getField(row, ['ntmcode', 'componentcode', 'componentnumber', 'materialcode']);
    const ntmName =
      getField(row, ['ntmname', 'componentname', 'objectdescription', 'materialname']) ||
      ntmCode;
    const bomBaseQty = parseFlexNum(getField(row, ['bombaseqty', 'baseqty', 'fgbaseqty'])) || 100;
    const bomBaseUom =
      getField(row, ['bombaseuom', 'baseuom', 'fguom']).toUpperCase() || 'BOX';
    const bomQtyPerBase = parseFlexNum(
      getField(row, ['bomqtyperbase', 'compqty', 'ratioqty', 'bomqty', 'qtyperbase'])
    );
    const bomUom =
      getField(row, ['bomuom', 'componentuom', 'sourceuom', 'uom']).toUpperCase() || 'BOX';
    const kgPerUnit =
      parseFlexNum(getField(row, ['kgperunit', 'kgpersourceunit', 'unitweightkg'])) || 1;
    const wasteCode = getField(row, ['wastecode', 'scrapcode']) || undefined;

    if (!fgCode || !ntmCode || bomQtyPerBase <= 0) return;

    out.push({
      id: `ntm-bom-upl-${Date.now()}-${idx}`,
      fgCode,
      fgName,
      bomBaseQty,
      bomBaseUom,
      ntmCode,
      ntmName,
      bomQtyPerBase: Number(bomQtyPerBase.toFixed(4)),
      bomUom,
      kgPerUnit: Number(kgPerUnit.toFixed(3)),
      wasteCode,
    });
  });

  return out;
}

export function parseSapSecondaryProdGrWorkbook(
  rawRows: Record<string, unknown>[],
  sourceFile = 'sap_secondary_prod_gr.xlsx'
): NtmSapProdGrRecord[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];
  const uploadedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const out: NtmSapProdGrRecord[] = [];

  rawRows.forEach((row, idx) => {
    const prodDate =
      formatDateValue(
        getField(row, ['proddate', 'grdate', 'postingdate', 'budat', 'tanggalproduksi', 'date'])
      ) || uploadedAt.slice(0, 10);
    const sapGrDoc = getField(row, [
      'sapgrdoc',
      'grdocno',
      'grdoc',
      'matdoc',
      'mblnr',
      'dokumengr',
    ]);
    const prodOrder = getField(row, [
      'prodorder',
      'workorder',
      'aufnr',
      'orderno',
      'noorder',
    ]);
    const fgCode = getField(row, [
      'fgcode',
      'finishproductcode',
      'finishedgoodcode',
      'materialcode',
      'matnr',
      'material',
    ]);
    const fgName =
      getField(row, ['fgname', 'finishproductname', 'finishedgoodname', 'materialdesc', 'maktx']) ||
      fgCode;
    const fgQty = parseFlexNum(
      getField(row, ['fgqty', 'grqty', 'outputqty', 'menge', 'qty', 'jumlah'])
    );
    const fgUom =
      getField(row, ['fguom', 'uom', 'meins', 'satuan']).toUpperCase() || 'BOX';
    const bomBaseOverride = parseFlexNum(
      getField(row, ['bombaseqty', 'baseqtyoverride', 'bombase'])
    );
    const batchNo = getField(row, ['batchno', 'charg', 'batch', 'fgbatch']);
    const plant = getField(row, ['plant', 'werks']) || undefined;
    const sloc = getField(row, ['sloc', 'lgort', 'storagelocation']) || undefined;

    if (!fgCode || !prodOrder || fgQty <= 0) return;

    out.push({
      id: `ntm-pgr-upl-${Date.now()}-${idx}`,
      prodDate,
      sapGrDoc: sapGrDoc || undefined,
      prodOrder,
      batchNo: batchNo || undefined,
      fgCode,
      fgName,
      fgQty: Number(fgQty.toFixed(3)),
      fgUom,
      bomBaseQtyOverride: bomBaseOverride > 0 ? bomBaseOverride : undefined,
      plant,
      sloc,
      uploadedAt,
      sourceFile,
    });
  });

  return out;
}

export function parseSapSecondaryProdGiWorkbook(
  rawRows: Record<string, unknown>[],
  sourceFile = 'sap_secondary_prod_gi.xlsx',
  lotMappings: NtmLotMapping[] = [],
  conversionRules: NtmConversionRule[] = []
): NtmSapProdGiRecord[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];
  const uploadedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const out: NtmSapProdGiRecord[] = [];

  const kgPerUnitLookup = new Map<string, number>();
  for (const r of conversionRules) {
    if (r.kgPerSourceUnit > 0) {
      kgPerUnitLookup.set(r.ntmCode.trim().toUpperCase(), r.kgPerSourceUnit);
    }
  }
  for (const l of lotMappings) {
    if (l.kgPerUnit > 0 && !kgPerUnitLookup.has(l.ntmCode.trim().toUpperCase())) {
      kgPerUnitLookup.set(l.ntmCode.trim().toUpperCase(), l.kgPerUnit);
    }
  }

  rawRows.forEach((row, idx) => {
    const giDate =
      formatDateValue(
        getField(row, ['gidate', 'postingdate', 'budat', 'tanggalpemakaian', 'date'])
      ) || uploadedAt.slice(0, 10);
    const sapGiDoc = getField(row, [
      'sapgidoc',
      'gidocno',
      'gidoc',
      'workorderissuedoc',
      'issuedoc',
      'matdoc',
      'mblnr',
    ]);
    const prodOrder = getField(row, ['prodorder', 'workorder', 'aufnr', 'orderno']);
    const fgCode = getField(row, ['fgcode', 'finishproductcode', 'finishedgoodcode']) || undefined;
    const fgName = getField(row, ['fgname', 'finishproductname', 'finishedgoodname']) || undefined;
    const ntmCode = getField(row, [
      'ntmcode',
      'componentcode',
      'materialcode',
      'matnr',
      'material',
      'kodebarang',
    ]);
    const ntmName =
      getField(row, [
        'ntmname',
        'componentname',
        'materialdesc',
        'maktx',
        'namabarang',
      ]) || ntmCode;
    const giQtyRaw = parseFlexNum(
      getField(row, ['giqty', 'qtyissued', 'pemakaianqty', 'menge', 'qty', 'jumlah'])
    );
    const giUom =
      getField(row, ['giuom', 'uom', 'meins', 'satuan']).toUpperCase() || 'KG';
    const kgPerUnitInput = parseFlexNum(
      getField(row, ['kgperunit', 'kgperuom', 'unitweightkg'])
    );
    const giKgRaw = parseFlexNum(
      getField(row, ['gikg', 'totalkg', 'weightkg', 'beratkg', 'pemakaiankg'])
    );

    if (!ntmCode || (giQtyRaw <= 0 && giKgRaw <= 0)) return;

    const fallbackKgPerUnit =
      kgPerUnitLookup.get(ntmCode.trim().toUpperCase()) ??
      (giUom === 'KG' ? 1 : 1);
    const kgPerUnit =
      kgPerUnitInput > 0
        ? kgPerUnitInput
        : giKgRaw > 0 && giQtyRaw > 0
        ? Number((giKgRaw / giQtyRaw).toFixed(4))
        : fallbackKgPerUnit;

    const giKg =
      giKgRaw > 0
        ? giKgRaw
        : giUom === 'KG'
        ? giQtyRaw
        : Number((giQtyRaw * kgPerUnit).toFixed(3));
    const giQty =
      giQtyRaw > 0
        ? giQtyRaw
        : kgPerUnit > 0
        ? Number((giKg / kgPerUnit).toFixed(3))
        : giKg;

    out.push({
      id: `ntm-pgi-upl-${Date.now()}-${idx}`,
      giDate,
      sapGiDoc: sapGiDoc || undefined,
      prodOrder: prodOrder || `WO-${giDate}`,
      fgCode,
      fgName,
      ntmCode,
      ntmName,
      giQty: Number(giQty.toFixed(3)),
      giUom,
      kgPerUnit: Number(kgPerUnit.toFixed(3)),
      giKg: Number(giKg.toFixed(2)),
      originalLotRef:
        getField(row, ['originallotref', 'originallot', 'origlot', 'batch', 'charg']) ||
        undefined,
      sloc: getField(row, ['sloc', 'lgort']) || undefined,
      uploadedAt,
      sourceFile,
    });
  });

  return out;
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
      'matdoc',
    ]);
    const matDoc261 = getField(row, [
      'workorderissuedoc',
      'issuedoc',
      'sapgidoc',
      'gidoc',
      'matdoc261',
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
    const originalLotRef = getField(row, ['originallotref', 'originallot', 'origlot', 'vendorlot', 'batch']);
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
  originalLot: string;
  ajuNo: string;
  customsDocType?: string;
  regNo?: string;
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

export interface NtmProductionUsageTraceRow {
  rowKey: string;
  prodOrder: string;
  postingDate: string;
  fgCode: string;
  fgName: string;
  fgQty: number;
  fgUom: string;
  sapGrDoc?: string;
  sapGiDoc?: string;
  ntmCode: string;
  ntmName: string;
  sourceType: 'SAP_GI' | 'BOM_RATIO_CALC';
  bomBaseQty: number;
  bomBaseUom: string;
  bomQtyPerBase: number;
  bomStdQty: number;
  bomStdKg: number;
  actualGiQty: number;
  actualGiKg: number;
  effectiveConsumedKg: number;
  effectiveUom: string;
  varianceKg: number;
  variancePct: number;
  tracedKg: number;
  unallocatedKg: number;
  allocations: NtmAllocatedLotDetail[];
  status: 'TRACED' | 'MISSING_AJU' | 'PARTIAL' | 'UNTRACED';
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
  bomSharePct: number;
  traceChannel: 'PROD_GI_FIFO' | 'DIRECT_LOT_REF' | 'PURCHASE_FIFO';
  linkedProdOrder?: string;
  linkedSapGiDoc?: string;
  convertedSourceKg: number;
  convertedSourceUnits: number;
  tracedSourceKg: number;
  unallocatedSourceKg: number;
  allocations: NtmAllocatedLotDetail[];
  status: 'TRACED' | 'MISSING_AJU' | 'PARTIAL' | 'UNTRACED';
  cutRagTobaccoShareInfo?: {
    cutRagCode: string;
    cutRagName: string;
    sharePct: number;
    kg: number;
  };
}

export interface NtmLotLedgerRow {
  lot: NtmLotMapping;
  giConsumedKg: number;
  wasteAttributedKg: number;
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
  totalProdOutputQty: number;
  totalBomStdKg: number;
  totalGiConsumedKg: number;
  totalGiTracedToAjuKg: number;
  totalGiUntracedKg: number;
  totalPurchaseReceivedKg: number;
  totalRemainingPurchaseKg: number;
  totalMappedLots: number;
  missingAjuCount: number;
  giTraceRows: NtmProductionUsageTraceRow[];
  traceRows: NtmWasteTraceRow[];
  lotLedger: NtmLotLedgerRow[];
}

interface EffectiveBomRatio {
  fgCode: string;
  fgName: string;
  bomBaseQty: number;
  bomBaseUom: string;
  ntmCode: string;
  ntmName: string;
  bomQtyPerBase: number;
  bomUom: string;
  kgPerUnit: number;
}

export function computeNtmTraceability(
  lotMappings: NtmLotMapping[],
  conversionRules: NtmConversionRule[],
  wasteRecords: NtmWasteRecord[],
  prodGrRecords: NtmSapProdGrRecord[] = [],
  prodGiRecords: NtmSapProdGiRecord[] = [],
  bomRatioRules: NtmBomRatioRule[] = [],
  bomHierarchy: CutragBomNode[] = []
): NtmTraceabilitySummary {
  // 1. Index conversion rules (Support 1-to-many Waste -> NTM Material)
  const rulesByWasteCode = new Map<string, NtmConversionRule[]>();
  const ruleByNtmCode = new Map<string, NtmConversionRule>();
  for (const r of conversionRules) {
    const wc = r.wasteCode.trim().toUpperCase();
    const list = rulesByWasteCode.get(wc) ?? [];
    list.push(r);
    rulesByWasteCode.set(wc, list);
    ruleByNtmCode.set(r.ntmCode.trim().toUpperCase(), r);
  }

  // Unit KG fallback lookup from Conversion Rules & Purchase Lots
  const kgPerUnitByNtm = new Map<string, number>();
  const uomByNtm = new Map<string, string>();
  for (const r of conversionRules) {
    const code = r.ntmCode.trim().toUpperCase();
    if (r.kgPerSourceUnit > 0) kgPerUnitByNtm.set(code, r.kgPerSourceUnit);
    if (r.sourceUom) uomByNtm.set(code, r.sourceUom);
  }
  for (const l of lotMappings) {
    const code = l.ntmCode.trim().toUpperCase();
    if (l.kgPerUnit > 0 && !kgPerUnitByNtm.has(code)) kgPerUnitByNtm.set(code, l.kgPerUnit);
    if (l.receivedUom && !uomByNtm.has(code)) uomByNtm.set(code, l.receivedUom);
  }

  // 2. Build BOM Ratios per FG Code (Explicit NtmBomRatioRule + bomHierarchy Level-1 NTM nodes)
  const bomByFgMap = new Map<string, Map<string, EffectiveBomRatio>>();
  const ensureFgBom = (fgCode: string) => {
    const k = fgCode.trim().toUpperCase();
    let m = bomByFgMap.get(k);
    if (!m) {
      m = new Map<string, EffectiveBomRatio>();
      bomByFgMap.set(k, m);
    }
    return m;
  };

  for (const r of bomRatioRules) {
    const fgMap = ensureFgBom(r.fgCode);
    const ntmKey = r.ntmCode.trim().toUpperCase();
    fgMap.set(ntmKey, {
      fgCode: r.fgCode,
      fgName: r.fgName,
      bomBaseQty: r.bomBaseQty > 0 ? r.bomBaseQty : 100,
      bomBaseUom: r.bomBaseUom || 'BOX',
      ntmCode: r.ntmCode,
      ntmName: r.ntmName,
      bomQtyPerBase: r.bomQtyPerBase,
      bomUom: r.bomUom,
      kgPerUnit:
        r.kgPerUnit > 0
          ? r.kgPerUnit
          : kgPerUnitByNtm.get(ntmKey) ?? (r.bomUom.toUpperCase() === 'KG' ? 1 : 1),
    });
  }

  // Merge non-tobacco, non-waste Level-1 nodes from Master BOM Hierarchy (e.g., 10000214A0)
  for (const node of bomHierarchy) {
    if (node.level !== 1 || node.isWaste || node.compQtyPer100Kg <= 0) continue;
    if (node.nodeType === 'HEADER' || node.nodeType === 'RAW_MATERIAL') continue;
    const upperDesc = node.description.toUpperCase();
    if (upperDesc.includes('CUT-RAG') || upperDesc.includes('CUTRAG')) continue;
    const fgMap = ensureFgBom(node.fgCode);
    const ntmKey = node.componentCode.trim().toUpperCase();
    if (!fgMap.has(ntmKey)) {
      const unitUom = node.uom?.toUpperCase() || 'UNIT';
      fgMap.set(ntmKey, {
        fgCode: node.fgCode,
        fgName: node.fgName,
        bomBaseQty: 100,
        bomBaseUom: 'BOX',
        ntmCode: node.componentCode,
        ntmName: node.description,
        bomQtyPerBase: node.compQtyPer100Kg,
        bomUom: unitUom,
        kgPerUnit:
          kgPerUnitByNtm.get(ntmKey) ??
          (unitUom === 'KG' ? 1 : unitUom === 'RL' ? 5.0 : unitUom === 'KST' ? 1.0 : 10.0),
      });
    }
  }

  // 3. Prepare chronological FIFO Purchase GR Pool (IT Inventory Send)
  const sortedLots = lotMappings
    .slice()
    .sort((a, b) => a.receivedDate.localeCompare(b.receivedDate) || a.id.localeCompare(b.id))
    .map((lot) => ({
      lot,
      remainingKg: Math.max(0, lot.receivedKg),
      giConsumedKg: 0,
      directWasteConsumedKg: 0,
      wasteAttributedKg: 0,
    }));

  // Track FIFO GI Lot Allocations so Waste can trace back through actual Production GI FIFO lots
  const giAllocationLedger: Array<{
    prodOrder: string;
    fgCode: string;
    sapGiDoc?: string;
    giDate: string;
    ntmCode: string;
    lotEntry: (typeof sortedLots)[number];
    allocatedKg: number;
    unattributedForWasteKg: number;
  }> = [];

  // 4. Phase A: Process SAP Production GR & GI with BOM Ratio + FIFO
  const giByOrderOnly = new Map<string, NtmSapProdGiRecord[]>();
  for (const gi of prodGiRecords) {
    const ordKey = gi.prodOrder.trim().toUpperCase();
    const ordList = giByOrderOnly.get(ordKey) ?? [];
    ordList.push(gi);
    giByOrderOnly.set(ordKey, ordList);
  }

  const sortedGr = prodGrRecords
    .slice()
    .sort((a, b) => a.prodDate.localeCompare(b.prodDate) || a.prodOrder.localeCompare(b.prodOrder));

  const handledGiIds = new Set<string>();
  const giTraceRows: NtmProductionUsageTraceRow[] = [];

  interface PlannedConsumptionTask {
    rowKey: string;
    prodOrder: string;
    postingDate: string;
    fgCode: string;
    fgName: string;
    fgQty: number;
    fgUom: string;
    sapGrDoc?: string;
    sapGiDoc?: string;
    ntmCode: string;
    ntmName: string;
    sourceType: 'SAP_GI' | 'BOM_RATIO_CALC';
    bomBaseQty: number;
    bomBaseUom: string;
    bomQtyPerBase: number;
    bomStdQty: number;
    bomStdKg: number;
    actualGiQty: number;
    actualGiKg: number;
    effectiveConsumedKg: number;
    effectiveUom: string;
    unitKg: number;
    originalLotRef?: string;
  }

  const consumptionTasks: PlannedConsumptionTask[] = [];

  for (const gr of sortedGr) {
    const ordKey = gr.prodOrder.trim().toUpperCase();
    const fgKey = gr.fgCode.trim().toUpperCase();
    const fgBomMap = bomByFgMap.get(fgKey) ?? new Map<string, EffectiveBomRatio>();
    const orderGis = giByOrderOnly.get(ordKey) ?? [];

    const materialKeys = new Set<string>();
    fgBomMap.forEach((_v, k) => materialKeys.add(k));
    orderGis.forEach((g) => {
      const resolved = resolveInhouseFilterCode(g.ntmCode);
      const rawKey = g.ntmCode.trim().toUpperCase();
      materialKeys.add(resolved && fgBomMap.has(resolved) ? resolved : rawKey);
    });

    materialKeys.forEach((ntmKey) => {
      const bomRatio = fgBomMap.get(ntmKey);
      const matchingGis = orderGis.filter((g) => {
        const gRaw = g.ntmCode.trim().toUpperCase();
        const gRes = resolveInhouseFilterCode(g.ntmCode);
        return gRaw === ntmKey || (gRes && gRes === ntmKey);
      });
      matchingGis.forEach((g) => handledGiIds.add(g.id));

      const baseQty = gr.bomBaseQtyOverride || bomRatio?.bomBaseQty || 100;
      const baseUom = bomRatio?.bomBaseUom || gr.fgUom || 'BOX';
      const multiplier = calcBomMultiplier(gr.fgQty, gr.fgUom, baseQty, baseUom);
      const bomQtyPerBase = bomRatio?.bomQtyPerBase ?? 0;
      const bomStdQty = Number((bomQtyPerBase * multiplier).toFixed(3));

      const unitKg =
        matchingGis[0]?.kgPerUnit ||
        bomRatio?.kgPerUnit ||
        kgPerUnitByNtm.get(ntmKey) ||
        1;
      const bomStdKg = Number((bomStdQty * unitKg).toFixed(3));

      const hasSapGi = matchingGis.length > 0;
      const actualGiQty = hasSapGi
        ? Number(matchingGis.reduce((s, g) => s + g.giQty, 0).toFixed(3))
        : 0;
      const actualGiKg = hasSapGi
        ? Number(
            matchingGis
              .reduce((s, g) => s + (g.giKg > 0 ? g.giKg : g.giQty * unitKg), 0)
              .toFixed(3)
          )
        : 0;

      const effectiveConsumedKg = hasSapGi ? actualGiKg : bomStdKg;
      if (effectiveConsumedKg <= 0 && bomStdKg <= 0) return;

      const postingDate = matchingGis[0]?.giDate || gr.prodDate;
      const sapGiDoc =
        Array.from(new Set(matchingGis.map((g) => g.sapGiDoc).filter(Boolean))).join(', ') ||
        undefined;

      consumptionTasks.push({
        rowKey: `gi-gr-${gr.id}-${ntmKey}`,
        prodOrder: gr.prodOrder,
        postingDate,
        fgCode: gr.fgCode,
        fgName: gr.fgName,
        fgQty: gr.fgQty,
        fgUom: gr.fgUom,
        sapGrDoc: gr.sapGrDoc,
        sapGiDoc,
        ntmCode: matchingGis[0]?.ntmCode || bomRatio?.ntmCode || ntmKey,
        ntmName: matchingGis[0]?.ntmName || bomRatio?.ntmName || ntmKey,
        sourceType: hasSapGi ? 'SAP_GI' : 'BOM_RATIO_CALC',
        bomBaseQty: baseQty,
        bomBaseUom: baseUom,
        bomQtyPerBase,
        bomStdQty,
        bomStdKg,
        actualGiQty,
        actualGiKg,
        effectiveConsumedKg,
        effectiveUom:
          matchingGis[0]?.giUom ||
          bomRatio?.bomUom ||
          uomByNtm.get(ntmKey) ||
          'KG',
        unitKg,
        originalLotRef: matchingGis.find((g) => g.originalLotRef)?.originalLotRef,
      });
    });
  }

  // Standalone SAP GI rows without a matching SAP GR record
  const standaloneGis = prodGiRecords
    .filter((g) => !handledGiIds.has(g.id))
    .slice()
    .sort((a, b) => a.giDate.localeCompare(b.giDate) || a.id.localeCompare(b.id));

  for (const g of standaloneGis) {
    const ntmKey = g.ntmCode.trim().toUpperCase();
    const fgKey = (g.fgCode || '').trim().toUpperCase();
    const bomRatio = fgKey ? bomByFgMap.get(fgKey)?.get(ntmKey) : undefined;
    const unitKg = g.kgPerUnit > 0 ? g.kgPerUnit : bomRatio?.kgPerUnit || kgPerUnitByNtm.get(ntmKey) || 1;
    const actualGiKg = g.giKg > 0 ? g.giKg : Number((g.giQty * unitKg).toFixed(3));

    consumptionTasks.push({
      rowKey: `gi-only-${g.id}`,
      prodOrder: g.prodOrder,
      postingDate: g.giDate,
      fgCode: g.fgCode || '-',
      fgName: g.fgName || g.fgCode || 'Secondary FG',
      fgQty: 0,
      fgUom: '-',
      sapGiDoc: g.sapGiDoc,
      ntmCode: g.ntmCode,
      ntmName: g.ntmName,
      sourceType: 'SAP_GI',
      bomBaseQty: bomRatio?.bomBaseQty || 100,
      bomBaseUom: bomRatio?.bomBaseUom || 'BOX',
      bomQtyPerBase: bomRatio?.bomQtyPerBase || 0,
      bomStdQty: 0,
      bomStdKg: 0,
      actualGiQty: g.giQty,
      actualGiKg,
      effectiveConsumedKg: actualGiKg,
      effectiveUom: g.giUom || uomByNtm.get(ntmKey) || 'KG',
      unitKg,
      originalLotRef: g.originalLotRef,
    });
  }

  // Sort all production usage tasks chronologically and allocate FIFO from Purchase GR Pool
  consumptionTasks.sort(
    (a, b) => a.postingDate.localeCompare(b.postingDate) || a.prodOrder.localeCompare(b.prodOrder)
  );

  let totalBomStdKg = 0;
  let totalGiConsumedKg = 0;
  let totalGiTracedToAjuKg = 0;
  let totalGiUntracedKg = 0;

  for (const task of consumptionTasks) {
    totalBomStdKg = Number((totalBomStdKg + task.bomStdKg).toFixed(2));
    totalGiConsumedKg = Number((totalGiConsumedKg + task.effectiveConsumedKg).toFixed(2));

    let remainingNeedKg = task.effectiveConsumedKg;
    const allocations: NtmAllocatedLotDetail[] = [];

    const takeFromLotForGi = (entry: (typeof sortedLots)[number]) => {
      if (remainingNeedKg <= 0.001 || entry.remainingKg <= 0.001) return;
      const takeKg = Number(Math.min(remainingNeedKg, entry.remainingKg).toFixed(3));
      if (takeKg <= 0) return;

      entry.remainingKg = Number((entry.remainingKg - takeKg).toFixed(3));
      entry.giConsumedKg = Number((entry.giConsumedKg + takeKg).toFixed(3));
      remainingNeedKg = Number((remainingNeedKg - takeKg).toFixed(3));

      const effUnitKg = entry.lot.kgPerUnit > 0 ? entry.lot.kgPerUnit : task.unitKg;
      const units = Number((takeKg / effUnitKg).toFixed(3));

      allocations.push({
        lotId: entry.lot.id,
        originalLot: entry.lot.originalLot,
        ajuNo: entry.lot.ajuNo || '',
        customsDocType: entry.lot.customsDocType,
        regNo: entry.lot.regNo,
        poNo: entry.lot.poNo,
        blNo: entry.lot.blNo,
        matDoc101: entry.lot.matDoc101,
        ntmCode: entry.lot.ntmCode,
        ntmName: entry.lot.ntmName,
        allocatedSourceKg: takeKg,
        allocatedSourceUnits: units,
        sourceUom: entry.lot.receivedUom || task.effectiveUom,
        supplierName: entry.lot.supplierName,
        originCountry: entry.lot.originCountry,
      });

      giAllocationLedger.push({
        prodOrder: task.prodOrder,
        fgCode: task.fgCode,
        sapGiDoc: task.sapGiDoc,
        giDate: task.postingDate,
        ntmCode: task.ntmCode,
        lotEntry: entry,
        allocatedKg: takeKg,
        unattributedForWasteKg: takeKg,
      });
    };

    // Pass 1: Explicit Original/Batch Lot reference on GI if provided
    if (task.originalLotRef) {
      for (const entry of sortedLots) {
        if (remainingNeedKg <= 0.001) break;
        if (entry.lot.ntmCode.trim().toUpperCase() !== task.ntmCode.trim().toUpperCase()) continue;
        const origMatch =
          entry.lot.originalLot.trim().toUpperCase() === task.originalLotRef.trim().toUpperCase();
        if (origMatch) takeFromLotForGi(entry);
      }
    }

    // Pass 2: Chronological FIFO on IT Inventory Purchase GR Lots
    if (remainingNeedKg > 0.001) {
      for (const entry of sortedLots) {
        if (remainingNeedKg <= 0.001) break;
        if (
          entry.lot.ntmCode.trim().toUpperCase() === task.ntmCode.trim().toUpperCase() &&
          entry.lot.receivedDate <= task.postingDate
        ) {
          takeFromLotForGi(entry);
        }
      }
    }

    const tracedKg = Number((task.effectiveConsumedKg - remainingNeedKg).toFixed(3));
    const unallocatedKg = Number(Math.max(0, remainingNeedKg).toFixed(3));
    const hasMissingAju = allocations.some((a) => !a.ajuNo.trim());

    let status: NtmProductionUsageTraceRow['status'] = 'UNTRACED';
    if (allocations.length > 0 && unallocatedKg <= 0.01) {
      status = hasMissingAju ? 'MISSING_AJU' : 'TRACED';
    } else if (tracedKg > 0) {
      status = hasMissingAju ? 'MISSING_AJU' : 'PARTIAL';
    }

    const tracedWithAju = allocations
      .filter((a) => Boolean(a.ajuNo.trim()))
      .reduce((s, a) => s + a.allocatedSourceKg, 0);
    totalGiTracedToAjuKg = Number((totalGiTracedToAjuKg + tracedWithAju).toFixed(2));
    totalGiUntracedKg = Number(
      (totalGiUntracedKg + Math.max(0, task.effectiveConsumedKg - tracedWithAju)).toFixed(2)
    );

    const varianceKg =
      task.sourceType === 'SAP_GI' && task.bomStdKg > 0
        ? Number((task.actualGiKg - task.bomStdKg).toFixed(2))
        : 0;
    const variancePct =
      task.sourceType === 'SAP_GI' && task.bomStdKg > 0
        ? Number(((varianceKg / task.bomStdKg) * 100).toFixed(1))
        : 0;

    giTraceRows.push({
      rowKey: task.rowKey,
      prodOrder: task.prodOrder,
      postingDate: task.postingDate,
      fgCode: task.fgCode,
      fgName: task.fgName,
      fgQty: task.fgQty,
      fgUom: task.fgUom,
      sapGrDoc: task.sapGrDoc,
      sapGiDoc: task.sapGiDoc,
      ntmCode: task.ntmCode,
      ntmName: task.ntmName,
      sourceType: task.sourceType,
      bomBaseQty: task.bomBaseQty,
      bomBaseUom: task.bomBaseUom,
      bomQtyPerBase: task.bomQtyPerBase,
      bomStdQty: task.bomStdQty,
      bomStdKg: task.bomStdKg,
      actualGiQty: task.actualGiQty,
      actualGiKg: task.actualGiKg,
      effectiveConsumedKg: task.effectiveConsumedKg,
      effectiveUom: task.effectiveUom,
      varianceKg,
      variancePct,
      tracedKg,
      unallocatedKg,
      allocations,
      status,
    });
  }

  const totalProdOutputQty = Number(
    sortedGr.reduce((s, r) => s + r.fgQty, 0).toFixed(2)
  );

  // 5. Phase B: Secondary Waste Traceability (BOM Ratio split + GI FIFO -> Purchase GR FIFO)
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

    const wasteCodeUpper = w.wasteCode.trim().toUpperCase();
    const matchedRulesRaw = rulesByWasteCode.get(wasteCodeUpper) ?? [];
    const exactSingleRule = w.ntmCode
      ? matchedRulesRaw.find(
          (r) => r.ntmCode.trim().toUpperCase() === w.ntmCode!.trim().toUpperCase()
        )
      : undefined;

    interface ResolvedSplitPart {
      rule?: NtmConversionRule;
      resolvedNtmCode: string;
      resolvedNtmName: string;
      sourceUom: string;
      kgPerSourceUnit: number;
      conversionFactor: number;
      bomSharePct: number;
      convertedSourceKg: number;
      cutRagTobaccoShareInfo?: NtmWasteTraceRow['cutRagTobaccoShareInfo'];
    }

    const findMatchingRuleForComp = (
      compCode: string,
      compCat: NtmCategory
    ): NtmConversionRule | undefined => {
      const cUpper = compCode.trim().toUpperCase();
      return (
        matchedRulesRaw.find((r) => r.ntmCode.trim().toUpperCase() === cUpper) ??
        matchedRulesRaw.find((r) => r.ntmCategory === compCat)
      );
    };

    let splitParts: ResolvedSplitPart[] = [];

    // Dynamic Non-Packaging BOM split for 1000056454 (WASTE_CIG. AVAL_RECLAIM)
    if (!exactSingleRule && wasteCodeUpper === '1000056454') {
      const fgBreakdown = getFgNonPackagingBreakdown(w.fgCode, w.wasteKg, (compCode) => {
        const cUpper = compCode.trim().toUpperCase();
        const r =
          matchedRulesRaw.find((mr) => mr.ntmCode.trim().toUpperCase() === cUpper) ??
          matchedRulesRaw.find((mr) => mr.ntmCategory !== 'TOBACCO_CUTRAG');
        return r && r.wasteToSourceFactor > 0 ? r.wasteToSourceFactor : 1;
      });
      if (fgBreakdown) {
        const cutRagInfo: NtmWasteTraceRow['cutRagTobaccoShareInfo'] = {
          cutRagCode: fgBreakdown.cutRagCode,
          cutRagName: fgBreakdown.cutRagName,
          sharePct: fgBreakdown.cutRagSharePct,
          kg: fgBreakdown.cutRagKg,
        };
        const ntmItems = fgBreakdown.items.filter((i) => !i.isTobaccoCutRag);
        if (ntmItems.length > 0) {
          splitParts = ntmItems.map((it) => {
            const matchedRule = findMatchingRuleForComp(it.code, it.ntmCategory);
            const kgPerUnit =
              matchedRule?.kgPerSourceUnit && matchedRule.kgPerSourceUnit > 0 && matchedRule.ntmCode.trim().toUpperCase() === it.code.trim().toUpperCase()
                ? matchedRule.kgPerSourceUnit
                : it.kgPerUnit;
            const factor =
              matchedRule?.wasteToSourceFactor && matchedRule.wasteToSourceFactor > 0
                ? matchedRule.wasteToSourceFactor
                : 1;
            return {
              rule: matchedRule,
              resolvedNtmCode: it.code,
              resolvedNtmName: it.name,
              sourceUom: matchedRule?.ntmCode.trim().toUpperCase() === it.code.trim().toUpperCase() ? matchedRule.sourceUom : it.uom,
              kgPerSourceUnit: kgPerUnit,
              conversionFactor: factor,
              bomSharePct: it.sharePct,
              convertedSourceKg: it.allocatedKg,
              cutRagTobaccoShareInfo: cutRagInfo,
            };
          });
        }
      }
    }

    // Dynamic Filter-Forming BOM split for 1000056583 (WASTE_ROD FILTER PROD;-;0)
    if (splitParts.length === 0 && !exactSingleRule && wasteCodeUpper === '1000056583') {
      const fltTarget = w.fgCode || w.ntmCode;
      const fltBreakdown = getFilterFormingBreakdown(fltTarget, w.wasteKg, (compCode) => {
        const cUpper = compCode.trim().toUpperCase();
        const r = matchedRulesRaw.find((mr) => mr.ntmCode.trim().toUpperCase() === cUpper);
        return r && r.wasteToSourceFactor > 0 ? r.wasteToSourceFactor : 1;
      });
      if (fltBreakdown && fltBreakdown.items.length > 0) {
        splitParts = fltBreakdown.items.map((it) => {
          const matchedRule = findMatchingRuleForComp(it.code, it.ntmCategory);
          const exactMatch =
            matchedRule && matchedRule.ntmCode.trim().toUpperCase() === it.code.trim().toUpperCase();
          const kgPerUnit =
            exactMatch && matchedRule.kgPerSourceUnit > 0
              ? matchedRule.kgPerSourceUnit
              : it.kgPerUnit;
          const factor =
            matchedRule?.wasteToSourceFactor && matchedRule.wasteToSourceFactor > 0
              ? matchedRule.wasteToSourceFactor
              : 1;
          return {
            rule: matchedRule,
            resolvedNtmCode: it.code,
            resolvedNtmName: it.name,
            sourceUom: exactMatch ? matchedRule.sourceUom : it.uom,
            kgPerSourceUnit: kgPerUnit,
            conversionFactor: factor,
            bomSharePct: it.sharePct,
            convertedSourceKg: it.allocatedKg,
          };
        });
      }
    }

    // Default rule resolution & proportional BOM ratio split
    if (splitParts.length === 0) {
      const rawEffectiveRules: (NtmConversionRule | undefined)[] = exactSingleRule
        ? [exactSingleRule]
        : matchedRulesRaw.length > 0
        ? matchedRulesRaw
        : [w.ntmCode ? ruleByNtmCode.get(w.ntmCode.trim().toUpperCase()) : undefined];

      const tobaccoRule = rawEffectiveRules.find((r) => r?.ntmCategory === 'TOBACCO_CUTRAG');
      const effectiveRules =
        rawEffectiveRules.length > 1 && tobaccoRule
          ? rawEffectiveRules.filter((r) => r?.ntmCategory !== 'TOBACCO_CUTRAG')
          : rawEffectiveRules;

      const fgBomMap = bomByFgMap.get(w.fgCode.trim().toUpperCase());
      const filterBomInfo = resolveInhouseFilterCode(w.fgCode)
        ? bomByFgMap.get(resolveInhouseFilterCode(w.fgCode)!)
        : undefined;
      const activeBomMap = fgBomMap ?? filterBomInfo;

      const weightsForAll = rawEffectiveRules.map((r) => {
        const code = (r?.ntmCode || w.ntmCode || '').trim().toUpperCase();
        const bomEntry = activeBomMap?.get(code);
        if (bomEntry && bomEntry.bomQtyPerBase > 0) {
          return bomEntry.bomQtyPerBase * (bomEntry.kgPerUnit || 1);
        }
        return r?.ntmCategory === 'TOBACCO_CUTRAG' ? 70 : 0;
      });
      const totalAllW = weightsForAll.reduce((a, b) => a + b, 0);

      const cutRagShareInfo: NtmWasteTraceRow['cutRagTobaccoShareInfo'] = tobaccoRule
        ? (() => {
            const crIdx = rawEffectiveRules.indexOf(tobaccoRule);
            const sharePct =
              totalAllW > 0
                ? Number(((weightsForAll[crIdx] / totalAllW) * 100).toFixed(2))
                : 70.33;
            return {
              cutRagCode: tobaccoRule.ntmCode,
              cutRagName: tobaccoRule.ntmName,
              sharePct,
              kg: Number((w.wasteKg * (sharePct / 100)).toFixed(3)),
            };
          })()
        : undefined;

      const bomShares: number[] = (() => {
        if (effectiveRules.length <= 1 && !cutRagShareInfo) return [100];
        const weights = effectiveRules.map((r) => {
          const code = (r?.ntmCode || w.ntmCode || '').trim().toUpperCase();
          const bomEntry = activeBomMap?.get(code);
          if (bomEntry && bomEntry.bomQtyPerBase > 0) {
            return bomEntry.bomQtyPerBase * (bomEntry.kgPerUnit || 1);
          }
          return 0;
        });
        const totalW = weights.reduce((a, b) => a + b, 0);
        const remainingPct = cutRagShareInfo ? Math.max(0, 100 - cutRagShareInfo.sharePct) : 100;
        if (totalW > 0) {
          return weights.map((wt) => Number(((wt / totalW) * remainingPct).toFixed(2)));
        }
        const equalPct = Number((remainingPct / Math.max(1, effectiveRules.length)).toFixed(2));
        return effectiveRules.map(() => equalPct);
      })();

      splitParts = effectiveRules.map((rule, ruleIdx) => {
        const conversionFactor =
          rule?.wasteToSourceFactor && rule.wasteToSourceFactor > 0 ? rule.wasteToSourceFactor : 1;
        const bomSharePct = bomShares[ruleIdx] ?? 100;
        return {
          rule,
          resolvedNtmCode: rule?.ntmCode || w.ntmCode || w.wasteCode,
          resolvedNtmName: rule?.ntmName || w.ntmName || w.wasteName,
          sourceUom: rule?.sourceUom || 'KG',
          kgPerSourceUnit:
            rule?.kgPerSourceUnit && rule.kgPerSourceUnit > 0 ? rule.kgPerSourceUnit : 1,
          conversionFactor,
          bomSharePct,
          convertedSourceKg: Number(
            (w.wasteKg * (bomSharePct / 100) * conversionFactor).toFixed(3)
          ),
          cutRagTobaccoShareInfo: cutRagShareInfo,
        };
      });
    }

    const totalSplitCount = splitParts.length;

    splitParts.forEach((part, ruleIdx) => {
      const {
        rule,
        resolvedNtmCode,
        resolvedNtmName,
        sourceUom,
        kgPerSourceUnit,
        conversionFactor,
        bomSharePct,
        convertedSourceKg,
        cutRagTobaccoShareInfo,
      } = part;
      const convertedSourceUnits = Number((convertedSourceKg / kgPerSourceUnit).toFixed(3));

      totalConvertedSourceKg = Number((totalConvertedSourceKg + convertedSourceKg).toFixed(2));

      let remainingNeedKg = convertedSourceKg;
      const allocations: NtmAllocatedLotDetail[] = [];
      let traceChannel: NtmWasteTraceRow['traceChannel'] = 'PURCHASE_FIFO';
      let linkedProdOrder: string | undefined;
      let linkedSapGiDoc: string | undefined;

      const pushAllocation = (
        entry: (typeof sortedLots)[number],
        takeKg: number
      ) => {
        const effectiveUnitKg =
          entry.lot.kgPerUnit > 0 ? entry.lot.kgPerUnit : kgPerSourceUnit;
        const units = Number((takeKg / effectiveUnitKg).toFixed(3));
        const existingAlloc = allocations.find((a) => a.lotId === entry.lot.id);
        if (existingAlloc) {
          existingAlloc.allocatedSourceKg = Number(
            (existingAlloc.allocatedSourceKg + takeKg).toFixed(3)
          );
          existingAlloc.allocatedSourceUnits = Number(
            (existingAlloc.allocatedSourceKg / effectiveUnitKg).toFixed(3)
          );
          return;
        }
        allocations.push({
          lotId: entry.lot.id,
          originalLot: entry.lot.originalLot,
          ajuNo: entry.lot.ajuNo || w.ajuRef || '',
          customsDocType: entry.lot.customsDocType,
          regNo: entry.lot.regNo,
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

      // Pass 1: Trace via Production GI FIFO allocations (matching Prod Order / GI Doc / FG + Date <= Waste Date)
      for (const giAlloc of giAllocationLedger) {
        if (remainingNeedKg <= 0.001) break;
        if (giAlloc.unattributedForWasteKg <= 0.001) continue;
        if (
          giAlloc.ntmCode.trim().toUpperCase() !== resolvedNtmCode.trim().toUpperCase()
        ) {
          continue;
        }
        const orderMatches =
          w.prodOrder &&
          giAlloc.prodOrder.trim().toUpperCase() === w.prodOrder.trim().toUpperCase();
        const giDocMatches =
          w.matDoc261 &&
          giAlloc.sapGiDoc &&
          giAlloc.sapGiDoc.toUpperCase().includes(w.matDoc261.trim().toUpperCase());
        const fgDateMatches =
          !w.prodOrder &&
          giAlloc.fgCode.trim().toUpperCase() === w.fgCode.trim().toUpperCase() &&
          giAlloc.giDate <= w.wasteDate;

        if (!orderMatches && !giDocMatches && !fgDateMatches) continue;

        const takeKg = Number(
          Math.min(remainingNeedKg, giAlloc.unattributedForWasteKg).toFixed(3)
        );
        if (takeKg <= 0) continue;

        giAlloc.unattributedForWasteKg = Number(
          (giAlloc.unattributedForWasteKg - takeKg).toFixed(3)
        );
        giAlloc.lotEntry.wasteAttributedKg = Number(
          (giAlloc.lotEntry.wasteAttributedKg + takeKg).toFixed(3)
        );
        remainingNeedKg = Number((remainingNeedKg - takeKg).toFixed(3));
        traceChannel = 'PROD_GI_FIFO';
        linkedProdOrder = linkedProdOrder || giAlloc.prodOrder;
        linkedSapGiDoc = linkedSapGiDoc || giAlloc.sapGiDoc;

        // Do NOT subtract giAlloc.lotEntry.remainingKg again (already consumed by Production GI)
        pushAllocation(giAlloc.lotEntry, takeKg);
      }

      const takeDirectlyFromPurchaseLot = (
        entry: (typeof sortedLots)[number],
        channel: NtmWasteTraceRow['traceChannel']
      ) => {
        if (remainingNeedKg <= 0.001 || entry.remainingKg <= 0.001) return;
        const takeKg = Number(Math.min(remainingNeedKg, entry.remainingKg).toFixed(3));
        if (takeKg <= 0) return;

        entry.remainingKg = Number((entry.remainingKg - takeKg).toFixed(3));
        entry.directWasteConsumedKg = Number((entry.directWasteConsumedKg + takeKg).toFixed(3));
        entry.wasteAttributedKg = Number((entry.wasteAttributedKg + takeKg).toFixed(3));
        remainingNeedKg = Number((remainingNeedKg - takeKg).toFixed(3));
        if (allocations.length === 0) traceChannel = channel;
        pushAllocation(entry, takeKg);
      };

      // Pass 2: Explicit Original/Batch Lot match on remaining Purchase GR Pool (if provided)
      if (remainingNeedKg > 0.001 && w.originalLotRef) {
        for (const entry of sortedLots) {
          if (remainingNeedKg <= 0.001) break;
          if (
            entry.lot.ntmCode.trim().toUpperCase() !== resolvedNtmCode.trim().toUpperCase() &&
            totalSplitCount > 1
          ) {
            continue;
          }
          const origMatch =
            entry.lot.originalLot.trim().toUpperCase() === w.originalLotRef.trim().toUpperCase();
          if (origMatch) {
            takeDirectlyFromPurchaseLot(entry, 'DIRECT_LOT_REF');
          }
        }
      }

      // Pass 3: Fallback chronological Purchase GR FIFO when GI was not recorded/sufficient
      if (remainingNeedKg > 0.001) {
        for (const entry of sortedLots) {
          if (remainingNeedKg <= 0.001) break;
          if (
            entry.lot.ntmCode.trim().toUpperCase() === resolvedNtmCode.trim().toUpperCase() &&
            entry.lot.receivedDate <= w.wasteDate
          ) {
            takeDirectlyFromPurchaseLot(entry, 'PURCHASE_FIFO');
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
        bomSharePct,
        traceChannel,
        linkedProdOrder,
        linkedSapGiDoc,
        convertedSourceKg,
        convertedSourceUnits,
        tracedSourceKg,
        unallocatedSourceKg,
        allocations,
        status,
        cutRagTobaccoShareInfo,
      });
    });
  });

  const lotLedger: NtmLotLedgerRow[] = sortedLots.map((entry) => {
    const unitKg = entry.lot.kgPerUnit > 0 ? entry.lot.kgPerUnit : 1;
    const totalDeductedKg = Number(
      (entry.giConsumedKg + entry.directWasteConsumedKg).toFixed(2)
    );
    return {
      lot: entry.lot,
      giConsumedKg: Number(entry.giConsumedKg.toFixed(2)),
      wasteAttributedKg: Number(entry.wasteAttributedKg.toFixed(2)),
      consumedKg: totalDeductedKg,
      consumedUnits: Number((totalDeductedKg / unitKg).toFixed(3)),
      remainingKg: Number(entry.remainingKg.toFixed(2)),
      remainingUnits: Number((entry.remainingKg / unitKg).toFixed(3)),
    };
  });

  const totalPurchaseReceivedKg = Number(
    lotMappings.reduce((s, l) => s + Math.max(0, l.receivedKg), 0).toFixed(2)
  );
  const totalRemainingPurchaseKg = Number(
    lotLedger.reduce((s, r) => s + r.remainingKg, 0).toFixed(2)
  );

  return {
    totalWasteKg,
    totalConvertedSourceKg,
    totalTracedToAjuKg,
    totalUntracedKg,
    totalProdOutputQty,
    totalBomStdKg,
    totalGiConsumedKg,
    totalGiTracedToAjuKg,
    totalGiUntracedKg,
    totalPurchaseReceivedKg,
    totalRemainingPurchaseKg,
    totalMappedLots: lotMappings.filter((l) => l.status === 'MAPPED').length,
    missingAjuCount: lotMappings.filter((l) => l.status === 'MISSING_AJU').length,
    giTraceRows,
    traceRows,
    lotLedger,
  };
}

/**
 * Template GR Pembelian Material NTM sesuai format standar SAP IT Inventory BZ (43 kolom)
 */
export function downloadNtmItInventoryGrTemplate(): void {
  const rows: ItInventoryBzExportInput[] = INITIAL_NTM_LOT_MAPPINGS.map((m, idx) => ({
    ifDate: m.receivedDate,
    ifTime: '08:15:00',
    matDocument: m.matDoc101 ?? `500350${idx + 1}`,
    docYear: m.receivedDate.slice(0, 4) || '2026',
    documentDate: m.receivedDate,
    postingDate: m.receivedDate,
    entryDate: m.receivedDate,
    entryTime: '08:15:00',
    enteredBy: 'SAP_MM_GR',
    headerText: m.matDoc101 ?? 'GR_PUR',
    blNo: m.blNo ?? '',
    docItem: '1',
    customsType: m.customsDocType ?? 'BC 2.3',
    regNumber: m.ajuNo || m.regNo || '',
    regDate: m.regDate ?? m.receivedDate,
    movementType: '101',
    inOutType: 'GR_PUR',
    material: m.ntmCode,
    materialDesc: m.ntmName,
    plant: '1ID4',
    location: '8000',
    batchNo: m.originalLot !== '-' ? m.originalLot : '',
    vendorName: m.supplierName ?? '',
    debitCredit: 'S',
    currency: m.currency ?? 'USD',
    amount: m.customsValue ?? 0,
    unit: 'KG',
    qtyBase: m.receivedKg,
    qtyInEntry: m.receivedQty,
    unitOfEntry: m.receivedUom,
    purchaseOrder: m.poNo ?? '',
    poItem: '10',
    toBatch: '',
  }));
  downloadUnifiedItInventoryBzWorkbook(
    'template_it_inventory_bz_secondary_purchase_gr.xlsx',
    'SAP_IT_Inventory_BZ',
    rows
  );
}

export function downloadSapSecondaryGrGiTemplate(): void {
  const grRows: ItInventoryBzExportInput[] = INITIAL_NTM_PROD_GR_RECORDS.map((r) => ({
    ifDate: r.prodDate,
    ifTime: '14:00:00',
    matDocument: r.sapGrDoc ?? '',
    docYear: r.prodDate.slice(0, 4) || '2026',
    documentDate: r.prodDate,
    postingDate: r.prodDate,
    entryDate: r.prodDate,
    entryTime: '14:00:00',
    enteredBy: 'SAP_PP_GR',
    headerText: r.prodOrder,
    docItem: '1',
    movementType: '101',
    inOutType: 'GR_PROD',
    material: r.fgCode,
    materialDesc: r.fgName,
    plant: r.plant ?? '1ID4',
    location: r.sloc ?? '8000',
    batchNo: r.batchNo ?? '',
    debitCredit: 'S',
    unit: r.fgUom,
    qtyBase: r.fgQty,
    qtyInEntry: r.fgQty,
    unitOfEntry: r.fgUom,
    pmOrder: r.prodOrder,
    itemText: 'Secondary Finish Product Output (GR)',
  }));

  const giRows: ItInventoryBzExportInput[] = INITIAL_NTM_PROD_GI_RECORDS.map((g, idx) => ({
    ifDate: g.giDate,
    ifTime: '14:30:00',
    matDocument: g.sapGiDoc ?? '',
    docYear: g.giDate.slice(0, 4) || '2026',
    documentDate: g.giDate,
    postingDate: g.giDate,
    entryDate: g.giDate,
    entryTime: '14:30:00',
    enteredBy: 'SAP_PP_GI',
    headerText: g.prodOrder,
    docItem: String(idx + 1),
    movementType: '261',
    inOutType: 'GI_PROD',
    material: g.ntmCode,
    materialDesc: g.ntmName,
    plant: '1ID4',
    location: g.sloc ?? '7100',
    batchNo: g.originalLotRef ?? '',
    debitCredit: 'H',
    unit: 'KG',
    qtyBase: g.giKg,
    qtyInEntry: g.giQty,
    unitOfEntry: g.giUom,
    pmOrder: g.prodOrder,
    itemText: g.fgName ?? 'Secondary NTM Consumption (GI)',
    toMaterial: g.fgCode ?? '',
    toBatch: '',
  }));

  const bomRows = INITIAL_NTM_BOM_RATIOS.map((b) => ({
    FG_Code: b.fgCode,
    FG_Name: b.fgName,
    BOM_Base_Qty: b.bomBaseQty,
    BOM_Base_UoM: b.bomBaseUom,
    NTM_Code: b.ntmCode,
    NTM_Name: b.ntmName,
    BOM_Qty_Per_Base: b.bomQtyPerBase,
    BOM_UoM: b.bomUom,
    Kg_Per_Unit: b.kgPerUnit,
    Waste_Code: b.wasteCode ?? '',
  }));

  downloadUnifiedItInventoryBzWorkbook(
    'template_it_inventory_bz_secondary_gr_gi.xlsx',
    'SAP_IT_Inventory_BZ',
    [...grRows, ...giRows],
    [{ name: 'BOM_Ratio_NTM', rows: bomRows }]
  );
}

export function downloadNtmAjuLookupTemplate(): void {
  const wb = XLSX.utils.book_new();
  const rows = INITIAL_NTM_LOT_MAPPINGS.map((m) => ({
    No_Bukti_Penerimaan: m.matDoc101 ?? '',
    Original_Lot: m.originalLot,
    Jenis_Dokumen: m.customsDocType ?? 'BC 2.3',
    Nomor_AJU: m.ajuNo,
    Nomor_Pendaftaran: m.regNo ?? '',
    Tanggal_Pendaftaran: m.regDate ?? m.receivedDate,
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
  const wasteBzRows: ItInventoryBzExportInput[] = INITIAL_NTM_WASTE_RECORDS.map((w, idx) => ({
    ifDate: w.wasteDate,
    ifTime: '17:00:00',
    matDocument: w.matDoc531 ?? `5300010${idx + 1}`,
    docYear: w.wasteDate.slice(0, 4) || '2026',
    documentDate: w.wasteDate,
    postingDate: w.wasteDate,
    entryDate: w.wasteDate,
    entryTime: '17:00:00',
    enteredBy: 'SAP_PP_WASTE',
    headerText: w.lineOrMachine,
    docItem: '1',
    regNumber: w.ajuRef ?? '',
    movementType: '531',
    inOutType: 'WASTE_PROD',
    material: w.wasteCode,
    materialDesc: w.wasteName,
    plant: '1ID4',
    location: '8100',
    batchNo: w.originalLotRef ?? '',
    debitCredit: 'S',
    unit: 'KG',
    qtyBase: w.wasteKg,
    qtyInEntry: w.wasteKg,
    unitOfEntry: 'KG',
    refDoc: w.matDoc261 ?? '',
    pmOrder: w.prodOrder ?? '',
    itemText: w.ntmCode ? `${w.ntmCode} · ${w.fgName}` : w.fgName,
    toMaterial: w.fgCode,
    toBatch: '',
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
  downloadUnifiedItInventoryBzWorkbook(
    'template_it_inventory_bz_secondary_waste.xlsx',
    'SAP_IT_Inventory_BZ',
    wasteBzRows,
    [{ name: 'NTM_Group_Mapping_Conv', rows: convRows }]
  );
}

export function calcNtmDaysAge(dateStr: string, refDateStr?: string): number {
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

export function getNtmReferenceDate(summary: NtmTraceabilitySummary): string {
  let maxDate = '';
  for (const r of summary.lotLedger) {
    const d = r.lot.receivedDate.slice(0, 10);
    if (d > maxDate) maxDate = d;
  }
  for (const g of summary.giTraceRows) {
    const d = g.postingDate.slice(0, 10);
    if (d > maxDate) maxDate = d;
  }
  for (const t of summary.traceRows) {
    const d = t.waste.wasteDate.slice(0, 10);
    if (d > maxDate) maxDate = d;
  }
  return maxDate || '2026-04-15';
}

export interface NtmAuditChain {
  query: string;
  lots: NtmLotLedgerRow[];
  giUsages: NtmProductionUsageTraceRow[];
  wastes: NtmWasteTraceRow[];
}

export function lookupNtmChain(
  summary: NtmTraceabilitySummary,
  query: string
): NtmAuditChain {
  const q = query.trim().toLowerCase();
  if (!q) return { query: '', lots: [], giUsages: [], wastes: [] };

  const hasMatch = (...vals: (string | undefined | null)[]) =>
    vals.some((v) => v && v.toLowerCase().includes(q));

  const lots = summary.lotLedger.filter((r) =>
    hasMatch(
      r.lot.originalLot,
      r.lot.ajuNo,
      r.lot.regNo,
      r.lot.poNo,
      r.lot.matDoc101,
      r.lot.ntmCode,
      r.lot.ntmName
    )
  );

  const giUsages = summary.giTraceRows.filter(
    (g) =>
      hasMatch(g.prodOrder, g.sapGiDoc, g.sapGrDoc, g.fgCode, g.ntmCode, g.ntmName) ||
      g.allocations.some((a) =>
        hasMatch(a.originalLot, a.ajuNo, a.poNo, a.matDoc101)
      )
  );

  const wastes = summary.traceRows.filter(
    (w) =>
      hasMatch(
        w.waste.matDoc531,
        w.waste.matDoc261,
        w.waste.prodOrder,
        w.linkedProdOrder,
        w.linkedSapGiDoc,
        w.waste.wasteCode,
        w.resolvedNtmCode
      ) ||
      w.allocations.some((a) =>
        hasMatch(a.originalLot, a.ajuNo, a.poNo, a.matDoc101)
      )
  );

  // Also include lots linked by matching GI / Waste if query was an order/waste doc
  const linkedLotIds = new Set<string>(lots.map((l) => l.lot.id));
  giUsages.forEach((g) => g.allocations.forEach((a) => linkedLotIds.add(a.lotId)));
  wastes.forEach((w) => w.allocations.forEach((a) => linkedLotIds.add(a.lotId)));

  const expandedLots = summary.lotLedger.filter((l) => linkedLotIds.has(l.lot.id));

  return {
    query: query.trim(),
    lots: expandedLots.slice(0, 12),
    giUsages: giUsages.slice(0, 12),
    wastes: wastes.slice(0, 12),
  };
}

export function buildNtmAuditSummarySheet(summary: NtmTraceabilitySummary) {
  const totalDirectWasteKg = Number(
    summary.lotLedger
      .reduce((s, r) => s + Math.max(0, r.consumedKg - r.giConsumedKg), 0)
      .toFixed(2)
  );
  const bomVarianceKg = Number(
    (summary.totalGiConsumedKg - summary.totalBomStdKg).toFixed(2)
  );
  const bomVariancePct =
    summary.totalBomStdKg > 0
      ? Number(((bomVarianceKg / summary.totalBomStdKg) * 100).toFixed(2))
      : 0;
  const tracedWastePct =
    summary.totalConvertedSourceKg > 0
      ? Number(((summary.totalTracedToAjuKg / summary.totalConvertedSourceKg) * 100).toFixed(1))
      : 100;
  const giTracedPct =
    summary.totalGiConsumedKg > 0
      ? Number(((summary.totalGiTracedToAjuKg / summary.totalGiConsumedKg) * 100).toFixed(1))
      : 100;

  return [
    {
      Metric: 'Purchase GR Received (IT Inventory Send)',
      Value_Kg: summary.totalPurchaseReceivedKg,
      Unit: 'KG',
      Notes: `${summary.lotLedger.length} lot(s) · ${summary.totalMappedLots} mapped to AJU`,
    },
    {
      Metric: 'Production GI Consumed (FIFO)',
      Value_Kg: summary.totalGiConsumedKg,
      Unit: 'KG',
      Notes: `${giTracedPct}% verified to No. AJU`,
    },
    {
      Metric: 'Direct Waste Consumed (Non-GI FIFO)',
      Value_Kg: totalDirectWasteKg,
      Unit: 'KG',
      Notes: 'Waste linked via explicit lot ref or purchase pool without prior GI',
    },
    {
      Metric: 'Remaining FIFO Warehouse Stock',
      Value_Kg: summary.totalRemainingPurchaseKg,
      Unit: 'KG',
      Notes: 'Balance check = Purchase GR - GI Consumed - Direct Waste',
    },
    {
      Metric: 'BOM Standard Usage (Ratio x Output)',
      Value_Kg: summary.totalBomStdKg,
      Unit: 'KG',
      Notes: `Total FG Output: ${summary.totalProdOutputQty}`,
    },
    {
      Metric: 'BOM Variance (Actual GI - BOM Std)',
      Value_Kg: bomVarianceKg,
      Unit: 'KG',
      Notes: `${bomVariancePct >= 0 ? '+' : ''}${bomVariancePct}% variance`,
    },
    {
      Metric: 'Total Secondary NTM Waste (KG)',
      Value_Kg: summary.totalWasteKg,
      Unit: 'KG',
      Notes: `Converted Underlying Material: ${summary.totalConvertedSourceKg} KG`,
    },
    {
      Metric: 'Underlying Waste Traced to No. AJU',
      Value_Kg: summary.totalTracedToAjuKg,
      Unit: 'KG',
      Notes: `${tracedWastePct}% traced · Untraced/Missing AJU: ${summary.totalUntracedKg} KG`,
    },
    {
      Metric: 'Missing No. AJU Lots',
      Value_Kg: summary.missingAjuCount,
      Unit: 'Lots',
      Notes: 'Chronological FIFO · Purchase GR → Prod GI → Waste',
    },
  ];
}

