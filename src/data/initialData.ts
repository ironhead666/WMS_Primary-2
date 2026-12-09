import {
  AlertSettings,
  AuditLogEntry,
  CutragBomNode,
  MasterGrade,
  ReferenceMaps,
  RevisionRequest,
  RoleViewPermissions,
  StockItem,
  StockTransaction,
  User,
  WasteBomEntry,
  WasteRecord,
} from '../types/wms';
import {
  CUTRAG_HIERARCHICAL_BOM,
  CUTRAG_SAP_BOM_ROWS,
  parseBomWorkbook,
} from '../utils/bomParser';

export const INITIAL_USERS: User[] = [
  { username: 'admin', password: 'admin123', role: 'ADMIN' },
  { username: 'operator1', password: 'op123', role: 'OPERATOR' },
  { username: 'manager1', password: 'mgr123', role: 'MANAGER' },
  { username: 'viewer1', password: 'view123', role: 'VIEWER' },
];

export const INITIAL_ROLE_PERMISSIONS: RoleViewPermissions = {
  ADMIN: {
    dashboard: true,
    transaksi: true,
    'tambah-stok': true,
    saldo: true,
    laporan: true,
    pembatalan: true,
    traceability: true,
    manual: true,
    setting: true,
  },
  OPERATOR: {
    dashboard: true,
    transaksi: true,
    'tambah-stok': true,
    saldo: true,
    laporan: true,
    pembatalan: true,
    traceability: true,
    manual: true,
    setting: false,
  },
  MANAGER: {
    dashboard: true,
    transaksi: false,
    'tambah-stok': false,
    saldo: true,
    laporan: true,
    pembatalan: true,
    traceability: true,
    manual: true,
    setting: false,
  },
  VIEWER: {
    dashboard: false,
    transaksi: false,
    'tambah-stok': false,
    saldo: false,
    laporan: true,
    pembatalan: false,
    traceability: false,
    manual: false,
    setting: false,
  },
};

export const INITIAL_REFERENCES: ReferenceMaps = {
  origin: {
    '01': 'Korea',
    '02': 'USA',
    '03': 'CHINA',
    '04': 'BRAZIL',
    '05': 'INDIA',
    '22': 'INDONESIA',
  },
  supplier: {
    '02': 'H&C',
    '04': 'U.T.C',
    '05': 'Universal',
    '28': 'Alliance one',
    '41': 'Bommidala',
    '66': 'SADHANA',
  },
  type: {
    '01': 'FCV',
    '02': 'BURLEY',
    '1': 'FCV',
    '3': 'RECON',
    '57': 'CLOVE',
  },
  crop_year: {
    '24': '2024',
    '25': '2025',
    '26': '2026',
  },
};

interface BomRawMaterialSpec {
  code: string;
  name: string;
  category: string;
  grade: string;
  qtyPer100Kg: number;
  originCode: string;
  supplierCode: string;
  typeCode: string;
  extraOctMove?: number;
  extraNovMove?: number;
  extraDecMove?: number;
}

// All 39 Raw Materials from SAP BOM Cutrag 1000051968 (excluding semi-products, flavors/casings, CO2, packaging)
const BOM_RAW_MATERIAL_SPECS: BomRawMaterialSpec[] = [
  // Level 1 Expanded Stem (16-digit barcode, 200 kg/carton)
  { code: '1000026270', name: 'Expanded Stem;A', category: 'Expanded Stem', grade: 'S24', qtyPer100Kg: 4.0, originCode: '01', supplierCode: '41', typeCode: '01' },

  // Level 2 Lamina & Paper under Header 1000053846 (59.800 kg / 100 kg)
  { code: '1000048889', name: 'FBRBAR', category: 'FCV', grade: 'FBR', qtyPer100Kg: 10.0, originCode: '04', supplierCode: '05', typeCode: '01', extraOctMove: 200 },
  { code: '1000001245', name: 'FBRBRAO', category: 'FCV', grade: 'FBB', qtyPer100Kg: 4.0, originCode: '04', supplierCode: '05', typeCode: '01' },
  { code: '1000001247', name: 'FBRCRAO', category: 'FCV', grade: 'FBC', qtyPer100Kg: 6.0, originCode: '04', supplierCode: '28', typeCode: '01' },
  { code: '1000001198', name: 'FINCRO', category: 'FCV', grade: 'FNC', qtyPer100Kg: 4.0, originCode: '05', supplierCode: '41', typeCode: '01' },
  { code: '1000001200', name: 'FITCAO', category: 'FCV', grade: 'FTC', qtyPer100Kg: 4.0, originCode: '22', supplierCode: '66', typeCode: '01' },
  { code: '1000001208', name: 'FTZBDR', category: 'FCV', grade: 'FTB', qtyPer100Kg: 4.0, originCode: '03', supplierCode: '04', typeCode: '01' },
  { code: '1000001158', name: 'OTRIZC', category: 'ORIENTAL', grade: 'OTZ', qtyPer100Kg: 4.2, originCode: '05', supplierCode: '02', typeCode: '01', extraDecMove: 100 },
  { code: '1000001148', name: 'OTRSMA', category: 'ORIENTAL', grade: 'OTS', qtyPer100Kg: 2.8, originCode: '05', supplierCode: '02', typeCode: '01' },
  { code: '1000001154', name: 'OBGKRC', category: 'ORIENTAL', grade: 'OBG', qtyPer100Kg: 2.8, originCode: '22', supplierCode: '66', typeCode: '01' },
  { code: '1000013792', name: 'PAPER TYPE;KT&G;PV4 (139)', category: 'PAPER', grade: 'PV4', qtyPer100Kg: 18.0, originCode: '01', supplierCode: '02', typeCode: '01', extraOctMove: 250 },

  // Level 4 DIET Leaf Mix under Header 1000053984 (16.200 kg / 100 kg)
  { code: '1000001183', name: 'FPTBAO', category: 'FCV', grade: 'FPT', qtyPer100Kg: 0.81, originCode: '04', supplierCode: '05', typeCode: '01', extraNovMove: 120 },
  { code: '1000001186', name: 'FPHADR', category: 'FCV', grade: 'FPH', qtyPer100Kg: 0.81, originCode: '04', supplierCode: '04', typeCode: '01' },
  { code: '1000001191', name: 'FIMCRO', category: 'FCV', grade: 'FMC', qtyPer100Kg: 0.81, originCode: '05', supplierCode: '41', typeCode: '01' },
  { code: '1000001192', name: 'FIMDVR', category: 'FCV', grade: 'FMD', qtyPer100Kg: 0.81, originCode: '05', supplierCode: '41', typeCode: '01' },
  { code: '1000001195', name: 'FINBAH', category: 'FCV', grade: 'FNB', qtyPer100Kg: 0.81, originCode: '05', supplierCode: '28', typeCode: '01' },
  { code: '1000001196', name: 'FIMBAR', category: 'FCV', grade: 'FMB', qtyPer100Kg: 0.81, originCode: '05', supplierCode: '28', typeCode: '01' },
  { code: '1000001197', name: 'FINMDR', category: 'FCV', grade: 'FNM', qtyPer100Kg: 0.81, originCode: '05', supplierCode: '41', typeCode: '01' },
  { code: '1000001209', name: 'FTZBER', category: 'FCV', grade: 'FTE', qtyPer100Kg: 0.81, originCode: '03', supplierCode: '04', typeCode: '01' },
  { code: '1000001215', name: 'FZWADR', category: 'FCV', grade: 'FZA', qtyPer100Kg: 0.81, originCode: '01', supplierCode: '04', typeCode: '01' },
  { code: '1000001249', name: 'FBRAER', category: 'FCV', grade: 'FBA', qtyPer100Kg: 0.81, originCode: '04', supplierCode: '05', typeCode: '01' },
  { code: '1000001250', name: 'FBRAVR', category: 'FCV', grade: 'FBV', qtyPer100Kg: 1.62, originCode: '04', supplierCode: '05', typeCode: '01' },
  { code: '1000021700', name: 'FZWBRO', category: 'FCV', grade: 'FZB', qtyPer100Kg: 0.81, originCode: '01', supplierCode: '04', typeCode: '01' },
  { code: '1000021704', name: 'FZMDDO', category: 'FCV', grade: 'FZD', qtyPer100Kg: 0.81, originCode: '01', supplierCode: '04', typeCode: '01' },
  { code: '1000021707', name: 'FITDVR', category: 'FCV', grade: 'FTD', qtyPer100Kg: 1.62, originCode: '22', supplierCode: '66', typeCode: '01' },
  { code: '1000043361', name: 'FBDMRO', category: 'FCV', grade: 'FDM', qtyPer100Kg: 1.62, originCode: '04', supplierCode: '28', typeCode: '01' },
  { code: '1000043362', name: 'FBDBAO', category: 'FCV', grade: 'FDB', qtyPer100Kg: 1.62, originCode: '04', supplierCode: '28', typeCode: '01' },

  // Level 4 Toast Leaf Mix under Header 1000052069 (20.000 kg / 100 kg)
  { code: '1000001221', name: 'BMWBRT', category: 'BURLEY', grade: 'BMW', qtyPer100Kg: 2.8, originCode: '02', supplierCode: '04', typeCode: '02', extraNovMove: 160 },
  { code: '1000001222', name: 'BMWCGW', category: 'BURLEY', grade: 'BMC', qtyPer100Kg: 0.8, originCode: '02', supplierCode: '04', typeCode: '02' },
  { code: '1000001224', name: 'BMWDAW', category: 'BURLEY', grade: 'BMD', qtyPer100Kg: 2.0, originCode: '02', supplierCode: '05', typeCode: '02' },
  { code: '1000001227', name: 'BIHBAT', category: 'BURLEY', grade: 'BHB', qtyPer100Kg: 2.8, originCode: '05', supplierCode: '28', typeCode: '02' },
  { code: '1000001228', name: 'BIHCAW', category: 'BURLEY', grade: 'BHC', qtyPer100Kg: 2.8, originCode: '05', supplierCode: '28', typeCode: '02' },
  { code: '1000001236', name: 'BIVBGT', category: 'BURLEY', grade: 'BVG', qtyPer100Kg: 0.8, originCode: '05', supplierCode: '41', typeCode: '02' },
  { code: '1000001237', name: 'BIVBRT', category: 'BURLEY', grade: 'BVB', qtyPer100Kg: 1.2, originCode: '05', supplierCode: '41', typeCode: '02' },
  { code: '1000001238', name: 'BIVCRW', category: 'BURLEY', grade: 'BVC', qtyPer100Kg: 2.0, originCode: '05', supplierCode: '41', typeCode: '02' },
  { code: '1000001239', name: 'BIVCDW', category: 'BURLEY', grade: 'BVD', qtyPer100Kg: 1.2, originCode: '05', supplierCode: '41', typeCode: '02' },
  { code: '1000013154', name: 'BMWDDW', category: 'BURLEY', grade: 'BWD', qtyPer100Kg: 0.8, originCode: '02', supplierCode: '05', typeCode: '02' },
  { code: '1000021907', name: 'BUGBRT', category: 'BURLEY', grade: 'BUG', qtyPer100Kg: 2.0, originCode: '22', supplierCode: '66', typeCode: '02' },
  { code: '1000044607', name: 'BMZBRT', category: 'BURLEY', grade: 'BMZ', qtyPer100Kg: 0.8, originCode: '04', supplierCode: '28', typeCode: '02' },
];

// Auxiliary non-BOM items (preserving legacy barcode scanner samples & low-stock alerts)
const AUXILIARY_ITEMS: {
  code: string;
  name: string;
  category: string;
  grade: string;
  openingStock: number;
  minThreshold: number;
  qtyRule: string;
}[] = [
  { code: '1000026302', name: 'RIFPTBCT', category: 'RAJANGAN', grade: 'J01', openingStock: 2130, minThreshold: 800, qtyRule: 'Ikut Weight Barcode (21 Digit)' },
  { code: '1000026320', name: 'SLURRY TYPE;A', category: 'Slurry', grade: 'N81', openingStock: 1200, minThreshold: 900, qtyRule: 'Ikut Weight Barcode (18 Digit)' },
  { code: '1000026266', name: 'CIDMD', category: 'CLOVE', grade: 'V01', openingStock: 770, minThreshold: 400, qtyRule: 'Ikut Weight Barcode (21 Digit)' },
  { code: '1000026271', name: 'RIFSTB', category: 'STEM', grade: 'T52', openingStock: 370, minThreshold: 500, qtyRule: 'Ikut Weight Barcode (21 Digit)' },
  { code: '1000026316', name: 'FIDBAO', category: 'THRESHED', grade: '368', openingStock: 1120, minThreshold: 500, qtyRule: 'Ikut Weight Barcode (21 Digit)' },
  { code: '1000026277', name: 'RIFSCL', category: 'SCRAP', grade: 'C62', openingStock: 740, minThreshold: 300, qtyRule: 'Ikut Weight Barcode (21 Digit)' },
  { code: '1000041671', name: 'FMWBAR', category: 'FCV', grade: '412', openingStock: 520, minThreshold: 300, qtyRule: 'Ikut Weight Barcode (21 Digit)' },
  { code: '1000001157', name: 'OGRKAV', category: 'ORIENTAL', grade: 'OGR', openingStock: 2200, minThreshold: 750, qtyRule: 'Ikut Weight Barcode (21 Digit)' },
  { code: '1000001274', name: 'DPHMRR', category: 'BURLEY', grade: 'DPH', openingStock: 1850, minThreshold: 600, qtyRule: 'Ikut Weight Barcode (21 Digit)' },
  { code: '1000001276', name: 'DBRMRR', category: 'BURLEY', grade: 'DBR', openingStock: 1400, minThreshold: 600, qtyRule: 'Ikut Weight Barcode (21 Digit)' },
  { code: '1000021701', name: 'FZWCRO', category: 'STEM', grade: 'FZW', openingStock: 2100, minThreshold: 800, qtyRule: 'Ikut Weight Barcode (21 Digit)' },
];

const RECLAIM_SEED_SPECS: {
  code: string;
  name: string;
  grade: string;
  fgCode: string;
  fgName: string;
  cutRagCode: string;
  cutRagName: string;
  cutWidth: string;
  packingDate: string;
  bestBeforeDate: string;
  expiredDate: string;
  createDate: string;
  boxesIn8000: string[];
  boxesMoved7100: string[];
}[] = [
  {
    code: '1000055936',
    name: 'RECLAIMED TOBACCO;1000051974;1;-;Y;COMMO',
    grade: 'RCM',
    fgCode: '10008813A1',
    fgName: 'ESSE LIGHT[INA];GLOBAL;ASIA PACIFIC;100;',
    cutRagCode: '1000051974',
    cutRagName: 'CUTRAG;X;12.7;3A(INA);61(INA);GENERAL;AN',
    cutWidth: '0.75',
    packingDate: '2026-12-06',
    bestBeforeDate: '2027-06-06',
    expiredDate: '06-June-2027',
    createDate: '07-December-2026',
    boxesIn8000: ['A004', 'A005', 'A003'],
    boxesMoved7100: ['A001', 'A002'],
  },
  {
    code: '1000055132',
    name: 'Reclaim Tobbaco; CARNIVAL R ;10000411A4;',
    grade: 'RCC',
    fgCode: '10000411A4',
    fgName: 'CARNIVAL R[INA];GLOBAL;ASIA PACIFIC;83;K',
    cutRagCode: '100052969',
    cutRagName: 'CUT-RAG;13;58(INA);69(INA);GENERAL;AN',
    cutWidth: '0.9',
    packingDate: '2026-12-06',
    bestBeforeDate: '2027-06-06',
    expiredDate: '06-June-2027',
    createDate: '07-December-2026',
    boxesIn8000: ['A006', 'A005'],
    boxesMoved7100: ['A001'],
  },
  {
    code: '1000047591',
    name: 'RECLAIMED TOBACCO;1000043829;1;-;Y;COMMO',
    grade: 'RCB',
    fgCode: '10008940A0',
    fgName: "ESSE IT'S BURBLE PURPLE[INA];GLOBAL;ASIA",
    cutRagCode: '1000043829',
    cutRagName: "CUT-RAG;ESSE IT'S BUBBLE PURPLE;13;75A;1",
    cutWidth: '0.75',
    packingDate: '2026-12-03',
    bestBeforeDate: '2027-06-03',
    expiredDate: '03-June-2027',
    createDate: '04-December-2026',
    boxesIn8000: ['A006', 'A005'],
    boxesMoved7100: [],
  },
];

function make21DigitBarcode(
  spec: BomRawMaterialSpec,
  cy2: string,
  carton6: string,
  qtyKg: number
): string {
  const w4 = String(Math.min(9999, Math.max(1, Math.round(qtyKg)))).padStart(4, '0');
  return `${spec.originCode}${spec.supplierCode}${spec.typeCode}${spec.grade}${cy2}${carton6}${w4}`;
}

function buildSeedDataset(): {
  items: StockItem[];
  grades: MasterGrade[];
  transactions: StockTransaction[];
} {
  const CHAMBERS = [
    'CHAMBER_1',
    'CHAMBER_2',
    'CHAMBER_3',
    'CHAMBER_4',
    'CHAMBER_5',
    'CHAMBER_6',
  ] as const;

  const rawEvents: Omit<StockTransaction, 'id' | 'beforeStock' | 'afterStock'>[] = [
    // Auxiliary historical events (Oct - Dec 2026) so low-stock & scanner examples remain intact
    {
      time: '2026-10-05 09:00',
      type: 'STOCK_IN',
      itemCode: '1000026302',
      itemName: 'RIFPTBCT',
      qtyDelta: 1200,
      toLocation: 'CHAMBER_1',
      barcode: '-',
      gradeCode: 'J01',
      cropYear: '2025',
      poNo: 'PO-2026-1120',
      ajuNo: 'AJU-040200-261120-001',
      operator: 'admin',
      note: 'PO-2026-1120 · Chamber 1',
    },
    {
      time: '2026-10-08 11:00',
      type: 'TRANSFER_WAREHOUSE',
      itemCode: '1000026302',
      itemName: 'RIFPTBCT',
      qtyDelta: 0,
      transferQty: 900,
      fromLocation: 'CHAMBER_1',
      toLocation: '8000',
      barcode: '-',
      gradeCode: 'J01',
      cropYear: '2025',
      poNo: 'PO-2026-1120',
      ajuNo: 'AJU-040200-261120-001',
      operator: 'admin',
      note: 'Transfer Chamber 1 → Gudang Besar (8000)',
    },
    {
      time: '2026-10-12 09:20',
      type: 'MOVE_TO_PRODUCTION',
      itemCode: '1000026302',
      itemName: 'RIFPTBCT',
      qtyDelta: -900,
      fromLocation: '8000',
      toLocation: '7100',
      barcode: '040501J01240003990900',
      batchNo: '2024',
      lotId: 'LOT-000399',
      cartonNo: '000399',
      gradeCode: 'J01',
      cropYear: '2024',
      poNo: '4600035463',
      ajuNo: '005835',
      operator: 'operator1',
      note: 'Line Rajangan 1 · Shop Floor (7100)',
    },
    {
      time: '2026-11-29 09:30',
      type: 'ADJUST_ADD',
      itemCode: '1000026271',
      itemName: 'RIFSTB',
      qtyDelta: 40,
      toLocation: '8000',
      barcode: '-',
      batchNo: '2024',
      gradeCode: 'T52',
      cropYear: '2024',
      operator: 'admin',
      note: 'Hasil stock opname Gudang Besar (8000)',
    },
    {
      time: '2026-11-30 14:20',
      type: 'STOCK_OUT',
      itemCode: '1000026266',
      itemName: 'CIDMD',
      qtyDelta: -150,
      fromLocation: '8000',
      barcode: '-',
      batchNo: '2025',
      lotId: 'LOT-QC-1130',
      gradeCode: 'V01',
      cropYear: '2025',
      operator: 'admin',
      note: 'Sample QC Lab dari Gudang Besar (8000)',
    },
    {
      time: '2026-12-01 10:05',
      type: 'STOCK_IN',
      itemCode: '1000026302',
      itemName: 'RIFPTBCT',
      qtyDelta: 1200,
      toLocation: 'CHAMBER_2',
      barcode: '-',
      gradeCode: 'J01',
      cropYear: '2025',
      poNo: 'PO-2026-1189',
      ajuNo: 'AJU-040200-261189-001',
      operator: 'admin',
      note: 'PO-2026-1189 · Chamber 2',
    },
    {
      time: '2026-12-02 10:30',
      type: 'TRANSFER_WAREHOUSE',
      itemCode: '1000026302',
      itemName: 'RIFPTBCT',
      qtyDelta: 0,
      transferQty: 800,
      fromLocation: 'CHAMBER_2',
      toLocation: '8000',
      barcode: '-',
      gradeCode: 'J01',
      cropYear: '2025',
      poNo: 'PO-2026-1189',
      ajuNo: 'AJU-040200-261189-001',
      operator: 'admin',
      note: 'Transfer Chamber 2 → Gudang Besar (8000)',
    },
    {
      time: '2026-12-02 19:12',
      type: 'MOVE_TO_PRODUCTION',
      itemCode: '1000026320',
      itemName: 'SLURRY TYPE;A',
      qtyDelta: -250,
      fromLocation: '8000',
      toLocation: '7100',
      barcode: '3N8125081501420250',
      batchNo: 'B-250815',
      lotId: 'LOT-0142',
      cartonNo: '0142',
      gradeCode: 'N81',
      operator: 'operator1',
      note: 'Mixing Tank B · Shop Floor (7100)',
    },
    {
      time: '2026-12-03 08:42',
      type: 'MOVE_TO_PRODUCTION',
      itemCode: '1000026302',
      itemName: 'RIFPTBCT',
      qtyDelta: -180,
      fromLocation: '8000',
      toLocation: '7100',
      barcode: '040501J01250004120180',
      batchNo: '2025',
      lotId: 'LOT-000412',
      cartonNo: '000412',
      gradeCode: 'J01',
      cropYear: '2025',
      poNo: 'PO-2026-1189',
      ajuNo: 'AJU-040200-261189-001',
      operator: 'operator1',
      note: 'Line Primary 2 · Shop Floor (7100)',
    },
  ];

  // Generate complete Oct -> Dec 2026 Flow:
  // STOCK_IN (Chamber 1-6, PO & AJU wajib, tanpa Batch/Lot ID)
  // -> TRANSFER_WAREHOUSE (Chamber -> Gudang Besar 8000)
  // -> MOVE_TO_PRODUCTION (Gudang Besar 8000 -> Shop Floor 7100)
  BOM_RAW_MATERIAL_SPECS.forEach((spec, idx) => {
    const seq = idx + 1;
    const isStem = spec.code === '1000026270';

    const chamberOct = CHAMBERS[idx % 6];
    const chamberNov = CHAMBERS[(idx + 1) % 6];
    const chamberDec = CHAMBERS[(idx + 2) % 6];
    const chamberLabel = (c: string) => `Chamber ${c.replace('CHAMBER_', '')}`;

    const octMove = Math.ceil(spec.qtyPer100Kg * 200) + (spec.extraOctMove ?? 0);
    const novMove = Math.ceil(spec.qtyPer100Kg * 200) + (spec.extraNovMove ?? 0);
    const decMove = Math.ceil(spec.qtyPer100Kg * 150) + (spec.extraDecMove ?? 0);

    const octIn = isStem ? 2400 : Math.ceil((octMove * 2.2) / 50) * 50;
    const novIn = isStem ? 2000 : Math.ceil((novMove * 2.0) / 50) * 50;
    const decIn = isStem ? 1200 : Math.ceil((decMove * 1.6) / 50) * 50;

    // Transfer ~70-80% from Chamber -> Gudang Besar (8000), always >= month production move
    const octMoveTotal = isStem ? 800 : octMove;
    const novMoveTotal = isStem ? 800 : novMove;
    const decMoveTotal = isStem ? 600 : decMove;

    const octTransfer = Math.min(
      octIn,
      Math.max(octMoveTotal, Math.round((octIn * 0.75) / 10) * 10)
    );
    const novTransfer = Math.min(
      novIn,
      Math.max(novMoveTotal, Math.round((novIn * 0.75) / 10) * 10)
    );
    const decTransfer = Math.min(
      decIn,
      Math.max(decMoveTotal, Math.round((decIn * 0.7) / 10) * 10)
    );

    const poOct = `4600037${String(100 + seq).padStart(3, '0')}`;
    const ajuOct = `007${String(100 + seq).padStart(3, '0')}`;
    const poNov = `4600038${String(200 + seq).padStart(3, '0')}`;
    const ajuNov = `008${String(200 + seq).padStart(3, '0')}`;
    const poDec = `4600039${String(300 + seq).padStart(3, '0')}`;
    const ajuDec = `009${String(300 + seq).padStart(3, '0')}`;

    const padTime = (d: string, baseHour: number, offset: number) => {
      const totalMin = baseHour * 60 + offset * 7;
      const h = String(Math.floor(totalMin / 60) % 24).padStart(2, '0');
      const m = String(totalMin % 60).padStart(2, '0');
      return `${d} ${h}:${m}`;
    };

    // 1. Oktober 2026: STOCK_IN (Chamber) -> TRANSFER (8000) -> MOVE_TO_PRODUCTION (7100)
    rawEvents.push({
      time: padTime(seq <= 20 ? '2026-10-02' : '2026-10-03', 8, seq % 20),
      type: 'STOCK_IN',
      itemCode: spec.code,
      itemName: spec.name,
      qtyDelta: octIn,
      toLocation: chamberOct,
      barcode: '-',
      gradeCode: spec.grade,
      cropYear: isStem ? undefined : '2024',
      poNo: poOct,
      ajuNo: ajuOct,
      operator: 'admin',
      note: `GR_PUR Cutrag 1000051968 · ${chamberLabel(chamberOct)} (${poOct})`,
    });

    rawEvents.push({
      time: padTime(seq <= 20 ? '2026-10-05' : '2026-10-06', 9, seq % 20),
      type: 'TRANSFER_WAREHOUSE',
      itemCode: spec.code,
      itemName: spec.name,
      qtyDelta: 0,
      transferQty: octTransfer,
      fromLocation: chamberOct,
      toLocation: '8000',
      barcode: '-',
      gradeCode: spec.grade,
      cropYear: isStem ? undefined : '2024',
      poNo: poOct,
      ajuNo: ajuOct,
      operator: 'admin',
      note: `Transfer ${chamberLabel(chamberOct)} → Gudang Besar (8000)`,
    });

    if (isStem) {
      for (let c = 1; c <= 4; c++) {
        const carton4 = String(1000 + c).slice(-4);
        rawEvents.push({
          time: padTime('2026-10-10', 8, c),
          type: 'MOVE_TO_PRODUCTION',
          itemCode: spec.code,
          itemName: spec.name,
          qtyDelta: -200,
          fromLocation: '8000',
          toLocation: '7100',
          barcode: `141261010S24${carton4}`,
          batchNo: 'B-261010',
          lotId: `LOT-ST2610-0${c}`,
          cartonNo: carton4,
          gradeCode: 'S24',
          poNo: poOct,
          ajuNo: ajuOct,
          operator: 'operator1',
          note: 'Cutrag 1000051968 · Shop Floor (7100)',
        });
      }
    } else {
      const cartonOct = String(100000 + seq);
      rawEvents.push({
        time: padTime(seq <= 20 ? '2026-10-10' : '2026-10-12', 9, seq % 20),
        type: 'MOVE_TO_PRODUCTION',
        itemCode: spec.code,
        itemName: spec.name,
        qtyDelta: -octMove,
        fromLocation: '8000',
        toLocation: '7100',
        barcode: make21DigitBarcode(spec, '24', cartonOct, octMove),
        batchNo: '2024',
        lotId: `LOT-CT10-${String(seq).padStart(3, '0')}`,
        cartonNo: cartonOct,
        gradeCode: spec.grade,
        cropYear: '2024',
        poNo: poOct,
        ajuNo: ajuOct,
        operator: 'operator1',
        note: 'Cutrag 1000051968 · Shop Floor (7100)',
      });
    }

    // 2. November 2026: STOCK_IN (Chamber) -> TRANSFER (8000) -> MOVE_TO_PRODUCTION (7100)
    rawEvents.push({
      time: padTime(seq <= 20 ? '2026-11-02' : '2026-11-03', 8, seq % 20),
      type: 'STOCK_IN',
      itemCode: spec.code,
      itemName: spec.name,
      qtyDelta: novIn,
      toLocation: chamberNov,
      barcode: '-',
      gradeCode: spec.grade,
      cropYear: isStem ? undefined : '2025',
      poNo: poNov,
      ajuNo: ajuNov,
      operator: 'admin',
      note: `GR_PUR Cutrag 1000051968 · ${chamberLabel(chamberNov)} (${poNov})`,
    });

    rawEvents.push({
      time: padTime(seq <= 20 ? '2026-11-05' : '2026-11-06', 9, seq % 20),
      type: 'TRANSFER_WAREHOUSE',
      itemCode: spec.code,
      itemName: spec.name,
      qtyDelta: 0,
      transferQty: novTransfer,
      fromLocation: chamberNov,
      toLocation: '8000',
      barcode: '-',
      gradeCode: spec.grade,
      cropYear: isStem ? undefined : '2025',
      poNo: poNov,
      ajuNo: ajuNov,
      operator: 'admin',
      note: `Transfer ${chamberLabel(chamberNov)} → Gudang Besar (8000)`,
    });

    if (isStem) {
      for (let c = 1; c <= 4; c++) {
        const carton4 = String(2000 + c).slice(-4);
        rawEvents.push({
          time: padTime('2026-11-10', 8, c),
          type: 'MOVE_TO_PRODUCTION',
          itemCode: spec.code,
          itemName: spec.name,
          qtyDelta: -200,
          fromLocation: '8000',
          toLocation: '7100',
          barcode: `141261110S24${carton4}`,
          batchNo: 'B-261110',
          lotId: `LOT-ST2611-0${c}`,
          cartonNo: carton4,
          gradeCode: 'S24',
          poNo: poNov,
          ajuNo: ajuNov,
          operator: 'operator1',
          note: 'Cutrag 1000051968 · Shop Floor (7100)',
        });
      }
    } else {
      const cartonNov = String(200000 + seq);
      rawEvents.push({
        time: padTime(seq <= 20 ? '2026-11-10' : '2026-11-12', 9, seq % 20),
        type: 'MOVE_TO_PRODUCTION',
        itemCode: spec.code,
        itemName: spec.name,
        qtyDelta: -novMove,
        fromLocation: '8000',
        toLocation: '7100',
        barcode: make21DigitBarcode(spec, '25', cartonNov, novMove),
        batchNo: '2025',
        lotId: `LOT-CT11-${String(seq).padStart(3, '0')}`,
        cartonNo: cartonNov,
        gradeCode: spec.grade,
        cropYear: '2025',
        poNo: poNov,
        ajuNo: ajuNov,
        operator: 'operator1',
        note: 'Cutrag 1000051968 · Shop Floor (7100)',
      });
    }

    // 3. Desember 2026 (s/d 2026-12-07): STOCK_IN (Chamber) -> TRANSFER (8000) -> MOVE_TO_PRODUCTION (7100)
    rawEvents.push({
      time: padTime('2026-12-01', 8, seq % 20),
      type: 'STOCK_IN',
      itemCode: spec.code,
      itemName: spec.name,
      qtyDelta: decIn,
      toLocation: chamberDec,
      barcode: '-',
      gradeCode: spec.grade,
      cropYear: isStem ? undefined : '2025',
      poNo: poDec,
      ajuNo: ajuDec,
      operator: 'admin',
      note: `GR_PUR Cutrag 1000051968 · ${chamberLabel(chamberDec)} (${poDec})`,
    });

    rawEvents.push({
      time: padTime('2026-12-02', 9, seq % 20),
      type: 'TRANSFER_WAREHOUSE',
      itemCode: spec.code,
      itemName: spec.name,
      qtyDelta: 0,
      transferQty: decTransfer,
      fromLocation: chamberDec,
      toLocation: '8000',
      barcode: '-',
      gradeCode: spec.grade,
      cropYear: isStem ? undefined : '2025',
      poNo: poDec,
      ajuNo: ajuDec,
      operator: 'admin',
      note: `Transfer ${chamberLabel(chamberDec)} → Gudang Besar (8000)`,
    });

    if (isStem) {
      for (let c = 1; c <= 3; c++) {
        const carton4 = String(3000 + c).slice(-4);
        rawEvents.push({
          time: padTime(c === 1 ? '2026-12-03' : '2026-12-04', 7, c),
          type: 'MOVE_TO_PRODUCTION',
          itemCode: spec.code,
          itemName: spec.name,
          qtyDelta: -200,
          fromLocation: '8000',
          toLocation: '7100',
          barcode: `141261203S24${carton4}`,
          batchNo: 'B-261203',
          lotId: `LOT-ST2612-0${c}`,
          cartonNo: carton4,
          gradeCode: 'S24',
          poNo: poDec,
          ajuNo: ajuDec,
          operator: 'operator1',
          note: 'Cutrag 1000051968 · Shop Floor (7100)',
        });
      }
    } else {
      const cartonDec = String(300000 + seq);
      rawEvents.push({
        time: padTime(seq <= 20 ? '2026-12-03' : '2026-12-04', 9, seq % 20),
        type: 'MOVE_TO_PRODUCTION',
        itemCode: spec.code,
        itemName: spec.name,
        qtyDelta: -decMove,
        fromLocation: '8000',
        toLocation: '7100',
        barcode: make21DigitBarcode(spec, '25', cartonDec, decMove),
        batchNo: '2025',
        lotId: `LOT-CT12-${String(seq).padStart(3, '0')}`,
        cartonNo: cartonDec,
        gradeCode: spec.grade,
        cropYear: '2025',
        poNo: poDec,
        ajuNo: ajuDec,
        operator: 'operator1',
        note: 'Cutrag 1000051968 · Shop Floor (7100)',
      });
    }
  });

  // Sort ascending chronologically to compute exact running stock balances
  rawEvents.sort((a, b) => a.time.localeCompare(b.time));

  const runningStock = new Map<string, number>();
  for (const aux of AUXILIARY_ITEMS) {
    const auxDelta = rawEvents
      .filter((e) => e.itemCode === aux.code)
      .reduce((s, e) => s + e.qtyDelta, 0);
    runningStock.set(aux.code, Math.max(0, aux.openingStock - auxDelta));
  }
  for (const spec of BOM_RAW_MATERIAL_SPECS) {
    runningStock.set(spec.code, 0);
  }

  const chronologicalTxs: StockTransaction[] = rawEvents.map((ev, idx) => {
    const before = Number((runningStock.get(ev.itemCode) ?? 0).toFixed(2));
    const after = Number((before + ev.qtyDelta).toFixed(2));
    runningStock.set(ev.itemCode, after);
    return {
      ...ev,
      id: 100 + idx + 1,
      beforeStock: before,
      afterStock: after,
    };
  });

  // Display newest first
  const transactions = chronologicalTxs.slice().reverse();

  const bomItems: StockItem[] = BOM_RAW_MATERIAL_SPECS.map((spec) => ({
    code: spec.code,
    name: spec.name,
    category: spec.category,
    grade: spec.grade,
    stock: runningStock.get(spec.code) ?? 0,
    minThreshold:
      spec.qtyPer100Kg >= 10
        ? 1200
        : spec.qtyPer100Kg >= 4
        ? 600
        : 250,
    qtyRule:
      spec.code === '1000026270'
        ? 'Default 200 kg (16 Digit)'
        : 'Ikut Weight Barcode (21 Digit)',
  }));

  const auxStockItems: StockItem[] = AUXILIARY_ITEMS.map((aux) => ({
    code: aux.code,
    name: aux.name,
    category: aux.category,
    grade: aux.grade,
    stock: runningStock.get(aux.code) ?? aux.openingStock,
    minThreshold: aux.minThreshold,
    qtyRule: aux.qtyRule,
  }));

  const bomGrades: MasterGrade[] = BOM_RAW_MATERIAL_SPECS.map((spec) => ({
    code: spec.grade,
    defaultQty: spec.code === '1000026270' ? 200 : 0,
    targetItemCode: spec.code,
    gradeType: spec.category,
  }));

  const auxGrades: MasterGrade[] = AUXILIARY_ITEMS.map((aux) => ({
    code: aux.grade,
    defaultQty: 0,
    targetItemCode: aux.code,
    gradeType: aux.category,
  }));

  const reclaimTransactions: StockTransaction[] = [];
  const reclaimItems: StockItem[] = [];
  const reclaimGrades: MasterGrade[] = [];
  let reclaimTxId = 501;

  for (const spec of RECLAIM_SEED_SPECS) {
    const yy = spec.packingDate.slice(2, 4);
    const mm = spec.packingDate.slice(5, 7);
    const dd = spec.packingDate.slice(8, 10);
    const yymmdd = `${yy}${mm}${dd}`;
    const allBoxes = [...spec.boxesMoved7100, ...spec.boxesIn8000];
    let running = 0;

    const meta = {
      finishedGoodsCode: spec.fgCode,
      finishedGoodsName: spec.fgName,
      cutRagCode: spec.cutRagCode,
      cutRagName: spec.cutRagName,
      packingDate: spec.packingDate,
      bestBeforeDate: spec.bestBeforeDate,
      cutWidth: spec.cutWidth,
      specialLeaf: 'N',
      wipType: '1',
      expiredDate: spec.expiredDate,
      createDate: spec.createDate,
      masterData: `Cut-Width(${spec.cutWidth}), TJNS( ), Special Leaf(N)`,
    };

    allBoxes.forEach((boxSeq, bIdx) => {
      const barcodeId = `1ID4${yymmdd}00${spec.code}100${boxSeq}`;
      const lotId = `RCM-${yymmdd}-${boxSeq}`;
      const before = running;
      const after = before + 100;
      running = after;
      reclaimTransactions.push({
        id: reclaimTxId++,
        time: `${spec.packingDate} 08:${String(10 + bIdx * 5).padStart(2, '0')}`,
        type: 'STOCK_IN',
        itemCode: spec.code,
        itemName: spec.name,
        qtyDelta: 100,
        beforeStock: before,
        afterStock: after,
        toLocation: '8000',
        barcode: barcodeId,
        batchNo: spec.packingDate,
        lotId,
        cartonNo: boxSeq,
        gradeCode: spec.grade,
        operator: 'admin',
        note: `Reclaim In (8000) · FG ${spec.fgCode} · CutRag ${spec.cutRagCode}`,
        reclaimMeta: meta,
      });
    });

    spec.boxesMoved7100.forEach((boxSeq, mIdx) => {
      const barcodeId = `1ID4${yymmdd}00${spec.code}100${boxSeq}`;
      const lotId = `RCM-${yymmdd}-${boxSeq}`;
      const before = running;
      const after = before - 100;
      running = after;
      reclaimTransactions.push({
        id: reclaimTxId++,
        time: `2026-12-07 10:${String(15 + mIdx * 10).padStart(2, '0')}`,
        type: 'MOVE_TO_PRODUCTION',
        itemCode: spec.code,
        itemName: spec.name,
        qtyDelta: -100,
        beforeStock: before,
        afterStock: after,
        fromLocation: '8000',
        toLocation: '7100',
        barcode: barcodeId,
        batchNo: spec.packingDate,
        lotId,
        cartonNo: boxSeq,
        gradeCode: spec.grade,
        operator: 'operator1',
        note: `Reclaim 8000 → Shop Floor (7100) · Blending ${spec.cutRagCode}`,
        reclaimMeta: meta,
      });
    });

    reclaimItems.push({
      code: spec.code,
      name: spec.name,
      category: 'RECLAIM',
      grade: spec.grade,
      stock: running,
      minThreshold: 200,
      qtyRule: 'Barcode Reclaim 29-Digit (8000 → 7100)',
    });

    reclaimGrades.push({
      code: spec.grade,
      defaultQty: 100,
      targetItemCode: spec.code,
      gradeType: 'RECLAIM',
    });
  }

  const dustSeedSpecs: {
    code: string;
    name: string;
    grade: string;
    packingDate: string;
    bestBeforeDate: string;
    boxesIn8000: string[];
    boxesDisposed: { boxSeq: string; packingDate: string; bestBeforeDate: string; docRef: string; time: string }[];
  }[] = [
    {
      code: '1000053817',
      name: 'MIDSRC(SW)',
      grade: 'DST',
      packingDate: '2026-03-02',
      bestBeforeDate: '2026-09-02',
      boxesIn8000: ['A002', 'A003', 'A004', 'A005', 'A001'],
      boxesDisposed: [
        {
          boxSeq: 'A001',
          packingDate: '2026-03-01',
          bestBeforeDate: '2026-09-01',
          docRef: 'BA-DSP-2603-01',
          time: '2026-03-04 14:30',
        },
      ],
    },
    {
      code: '1000058337',
      name: 'MIDSCE',
      grade: 'DSC',
      packingDate: '2026-03-05',
      bestBeforeDate: '2026-09-05',
      boxesIn8000: ['A001', 'A002', 'A003'],
      boxesDisposed: [],
    },
    {
      code: '1000056426',
      name: 'MIDP2',
      grade: 'DSP',
      packingDate: '2026-03-06',
      bestBeforeDate: '2026-09-06',
      boxesIn8000: ['A001', 'A002', 'A003'],
      boxesDisposed: [],
    },
  ];

  const dustTransactions: StockTransaction[] = [];
  const dustItems: StockItem[] = [];
  const dustGrades: MasterGrade[] = [];
  let dustTxId = 560;

  for (const spec of dustSeedSpecs) {
    let running = 0;
    const allInBoxes = [
      ...spec.boxesDisposed.map((d) => ({
        boxSeq: d.boxSeq,
        packingDate: d.packingDate,
        bestBeforeDate: d.bestBeforeDate,
      })),
      ...spec.boxesIn8000.map((boxSeq) => ({
        boxSeq,
        packingDate: spec.packingDate,
        bestBeforeDate: spec.bestBeforeDate,
      })),
    ];

    allInBoxes.forEach((b, bIdx) => {
      const yy = b.packingDate.slice(2, 4);
      const mm = b.packingDate.slice(5, 7);
      const dd = b.packingDate.slice(8, 10);
      const yymmdd = `${yy}${mm}${dd}`;
      const barcodeId = `1ID4${yymmdd}45${spec.code}200${b.boxSeq}`;
      const lotId = `DST-${yymmdd}-${b.boxSeq}`;
      const before = running;
      const after = before + 200;
      running = after;

      dustTransactions.push({
        id: dustTxId++,
        time: `${b.packingDate} 08:${String(10 + bIdx * 5).padStart(2, '0')}`,
        type: 'STOCK_IN',
        itemCode: spec.code,
        itemName: spec.name,
        qtyDelta: 200,
        beforeStock: before,
        afterStock: after,
        toLocation: '8000',
        barcode: barcodeId,
        batchNo: b.packingDate,
        lotId,
        cartonNo: b.boxSeq,
        gradeCode: spec.grade,
        operator: 'admin',
        note: `Dust Label Print In (8000) · SCRAP ${spec.code}`,
        dustMeta: {
          unit: 'kg',
          materialType: 'SCRAP',
          packingDate: b.packingDate,
          bestBeforeDate: b.bestBeforeDate,
        },
      });
    });

    spec.boxesDisposed.forEach((d) => {
      const yy = d.packingDate.slice(2, 4);
      const mm = d.packingDate.slice(5, 7);
      const dd = d.packingDate.slice(8, 10);
      const yymmdd = `${yy}${mm}${dd}`;
      const barcodeId = `1ID4${yymmdd}45${spec.code}200${d.boxSeq}`;
      const lotId = `DST-${yymmdd}-${d.boxSeq}`;
      const before = running;
      const after = before - 200;
      running = after;

      dustTransactions.push({
        id: dustTxId++,
        time: d.time,
        type: 'STOCK_OUT',
        itemCode: spec.code,
        itemName: spec.name,
        qtyDelta: -200,
        beforeStock: before,
        afterStock: after,
        fromLocation: '8000',
        barcode: barcodeId,
        batchNo: d.packingDate,
        lotId,
        cartonNo: d.boxSeq,
        gradeCode: spec.grade,
        operator: 'admin',
        outflowPurpose: 'DISPOSE',
        docRef: d.docRef,
        note: `Dispose Dust (${d.docRef}) · ${spec.name}`,
        dustMeta: {
          unit: 'kg',
          materialType: 'SCRAP',
          packingDate: d.packingDate,
          bestBeforeDate: d.bestBeforeDate,
        },
      });
    });

    dustItems.push({
      code: spec.code,
      name: spec.name,
      category: 'DUST',
      grade: spec.grade,
      stock: running,
      minThreshold: 200,
      qtyRule: 'Barcode Dust 29-Digit (SCRAP 200 kg)',
    });

    dustGrades.push({
      code: spec.grade,
      defaultQty: 200,
      targetItemCode: spec.code,
      gradeType: 'DUST',
    });
  }

  const semiSalesSpecs: {
    code: string;
    name: string;
    category: string;
    grade: string;
    inQty: number;
    outQty: number;
    outPurpose: 'SALES' | 'DISPOSE';
    outDocRef: string;
    inTime: string;
    outTime: string;
    lotIdIn: string;
  }[] = [
    {
      code: '1000051968',
      name: 'CUTRAG BLEND PRIMARY A',
      category: 'CUTRAG PRODUKSI',
      grade: 'CTR',
      inQty: 2000,
      outQty: 400,
      outPurpose: 'SALES',
      outDocRef: 'SO-CT-2612-01',
      inTime: '2026-12-05 09:00',
      outTime: '2026-12-07 11:20',
      lotIdIn: 'LOT-CT2612-001',
    },
    {
      code: '1000052067',
      name: 'DIET EXPANDED TOBACCO',
      category: 'DIET',
      grade: 'DIET',
      inQty: 1000,
      outQty: 200,
      outPurpose: 'SALES',
      outDocRef: 'SO-DT-2612-01',
      inTime: '2026-12-05 10:15',
      outTime: '2026-12-07 13:10',
      lotIdIn: 'LOT-DT2612-001',
    },
    {
      code: '1000052180',
      name: 'TOAST BURLEY BLEND',
      category: 'TOAST',
      grade: 'TOAST',
      inQty: 800,
      outQty: 200,
      outPurpose: 'DISPOSE',
      outDocRef: 'BA-TS-2612-01',
      inTime: '2026-12-05 11:30',
      outTime: '2026-12-07 15:05',
      lotIdIn: 'LOT-TS2612-001',
    },
  ];

  const semiSalesTransactions: StockTransaction[] = [];
  const semiSalesItems: StockItem[] = [];
  const semiSalesGrades: MasterGrade[] = [];
  let semiTxId = 580;

  for (const spec of semiSalesSpecs) {
    semiSalesTransactions.push({
      id: semiTxId++,
      time: spec.inTime,
      type: 'STOCK_IN',
      itemCode: spec.code,
      itemName: spec.name,
      qtyDelta: spec.inQty,
      beforeStock: 0,
      afterStock: spec.inQty,
      toLocation: '8000',
      barcode: spec.lotIdIn,
      batchNo: 'B-261205',
      lotId: spec.lotIdIn,
      cartonNo: spec.lotIdIn,
      gradeCode: spec.grade,
      operator: 'admin',
      note: `MES Semi-Product Output (${spec.category}) → Gudang Besar (8000)`,
    });

    const finalBal = Number((spec.inQty - spec.outQty).toFixed(2));
    semiSalesTransactions.push({
      id: semiTxId++,
      time: spec.outTime,
      type: 'STOCK_OUT',
      itemCode: spec.code,
      itemName: spec.name,
      qtyDelta: -spec.outQty,
      beforeStock: spec.inQty,
      afterStock: finalBal,
      fromLocation: '8000',
      barcode: '-',
      batchNo: 'B-261205',
      lotId: spec.lotIdIn,
      gradeCode: spec.grade,
      operator: 'admin',
      outflowPurpose: spec.outPurpose,
      docRef: spec.outDocRef,
      note: `${spec.outPurpose === 'SALES' ? 'Sales Dispatch' : 'Dispose Outflow'} (${spec.outDocRef}) · ${spec.name}`,
    });

    semiSalesItems.push({
      code: spec.code,
      name: spec.name,
      category: spec.category,
      grade: spec.grade,
      stock: finalBal,
      minThreshold: 300,
      qtyRule: 'MES Semi Packing Lot / Sales & Dispose',
    });

    semiSalesGrades.push({
      code: spec.grade,
      defaultQty: 0,
      targetItemCode: spec.code,
      gradeType: spec.category,
    });
  }

  const allTransactions = [
    ...semiSalesTransactions.reverse(),
    ...dustTransactions.reverse(),
    ...reclaimTransactions.reverse(),
    ...transactions,
  ].sort((a, b) => {
    const cmp = b.time.localeCompare(a.time);
    return cmp !== 0 ? cmp : b.id - a.id;
  });

  return {
    items: [...bomItems, ...auxStockItems, ...reclaimItems, ...dustItems, ...semiSalesItems],
    grades: [...bomGrades, ...auxGrades, ...reclaimGrades, ...dustGrades, ...semiSalesGrades],
    transactions: allTransactions,
  };
}

const SEED = buildSeedDataset();

export const INITIAL_ITEMS: StockItem[] = SEED.items;
export const INITIAL_GRADES: MasterGrade[] = SEED.grades;
export const INITIAL_TRANSACTIONS: StockTransaction[] = SEED.transactions;

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 103,
    time: '2026-12-04 11:30',
    user: 'operator1',
    action: 'CREATE_TXN',
    target: 'stock_transactions (Cutrag Des W1)',
    detail: 'MOVE_TO_PRODUCTION | 39 Raw Materials BOM 1000051968 (15.000 kg batch)',
  },
  {
    id: 102,
    time: '2026-12-01 09:45',
    user: 'admin',
    action: 'CREATE_TXN',
    target: 'stock_transactions (GR_PUR Des)',
    detail: 'STOCK_IN | Replenishment 39 Raw Materials Cutrag 1000051968',
  },
  {
    id: 101,
    time: '2026-11-30 17:15',
    user: 'admin',
    action: 'UPLOAD_WASTE_EXCEL',
    target: 'waste_traceability (sap_bom_waste_oct_dec_2026.xlsx)',
    detail: 'Closing Waste & FIFO Traceability Okt–Des 2026',
  },
];

export const INITIAL_ALERT_SETTINGS: AlertSettings = {
  bannerOnTransaction: true,
  warnDuplicateCarton: true,
  blockCriticalStockOut: false,
};

export const INITIAL_BOM_HIERARCHY: CutragBomNode[] = CUTRAG_HIERARCHICAL_BOM;

export const INITIAL_WASTE_BOM: WasteBomEntry[] = parseBomWorkbook(
  CUTRAG_SAP_BOM_ROWS as unknown as Record<string, unknown>[]
);

export const INITIAL_WASTE_RECORDS: WasteRecord[] = [
  // Oktober 2026 (100% Traced against Oct MOVE_TO_PRODUCTION lots)
  {
    id: 'waste-oct-fbrbar',
    wasteDate: '2026-10-18',
    itemCode: '1000048889',
    itemName: 'FBRBAR',
    wasteQty: 180,
    lineOrReason: 'Primary Lamina Prep · Trim & Feeder Reject CY 2024',
    batchRef: '2024',
    lotIdRef: 'WST-261018-FBR',
    cropYearRef: '2024',
    poRef: '4600037102',
    ajuRef: '007102',
    uploadedAt: '2026-10-31 17:00',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
  {
    id: 'waste-oct-paper',
    wasteDate: '2026-10-22',
    itemCode: '1000013792',
    itemName: 'PAPER TYPE;KT&G;PV4 (139)',
    wasteQty: 220,
    lineOrReason: 'Lamina Reconstituted Sheet · Reel End Trim CY 2024',
    batchRef: '2024',
    lotIdRef: 'WST-261022-PV4',
    cropYearRef: '2024',
    poRef: '4600037111',
    ajuRef: '007111',
    uploadedAt: '2026-10-31 17:00',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
  {
    id: 'waste-oct-midsrc',
    wasteDate: '2026-10-29',
    itemCode: '1000053817',
    itemName: 'MIDSRC(SW)',
    wasteQty: 20,
    lineOrReason: 'Closing Bulanan 2026-10 · Cutrag Final Mixing (1000051968)',
    batchRef: 'B-CT261029',
    lotIdRef: 'WST-2610-53817',
    uploadedAt: '2026-10-31 17:00',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
  {
    id: 'waste-oct-midsce',
    wasteDate: '2026-10-30',
    itemCode: '1000058337',
    itemName: 'MIDSCE',
    wasteQty: 10.4,
    lineOrReason: 'Closing Bulanan 2026-10 · DIET Expanded Tobacco (1000052067)',
    batchRef: 'B-DT261030',
    lotIdRef: 'WST-2610-58337',
    uploadedAt: '2026-10-31 17:00',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
  {
    id: 'waste-oct-midp2',
    wasteDate: '2026-10-31',
    itemCode: '1000056426',
    itemName: 'MIDP2',
    wasteQty: 104.2,
    lineOrReason: 'Closing Bulanan 2026-10 · Primary Prep (Lamina/DIET/Toast)',
    batchRef: 'B-PR261031',
    lotIdRef: 'WST-2610-56426',
    uploadedAt: '2026-10-31 17:00',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },

  // November 2026 (100% Traced against Nov MOVE_TO_PRODUCTION lots)
  {
    id: 'waste-nov-bmwbrt',
    wasteDate: '2026-11-16',
    itemCode: '1000001221',
    itemName: 'BMWBRT',
    wasteQty: 140,
    lineOrReason: 'Toast Line 1000052069 · Conditioning Reject CY 2025',
    batchRef: '2025',
    lotIdRef: 'WST-261116-BMW',
    cropYearRef: '2025',
    poRef: '4600038228',
    ajuRef: '008228',
    uploadedAt: '2026-11-30 17:00',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
  {
    id: 'waste-nov-fptbao',
    wasteDate: '2026-11-21',
    itemCode: '1000001183',
    itemName: 'FPTBAO',
    wasteQty: 95,
    lineOrReason: 'DIET Feeder Line 1 · Reclaim CY 2025',
    batchRef: '2025',
    lotIdRef: 'WST-261121-FPT',
    cropYearRef: '2025',
    poRef: '4600038212',
    ajuRef: '008212',
    uploadedAt: '2026-11-30 17:00',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
  {
    id: 'waste-nov-midsrc',
    wasteDate: '2026-11-28',
    itemCode: '1000053817',
    itemName: 'MIDSRC(SW)',
    wasteQty: 22,
    lineOrReason: 'Closing Bulanan 2026-11 · Cutrag Final Mixing (1000051968)',
    batchRef: 'B-CT261128',
    lotIdRef: 'WST-2611-53817',
    uploadedAt: '2026-11-30 17:00',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
  {
    id: 'waste-nov-midsce',
    wasteDate: '2026-11-29',
    itemCode: '1000058337',
    itemName: 'MIDSCE',
    wasteQty: 11.5,
    lineOrReason: 'Closing Bulanan 2026-11 · DIET Expanded Tobacco (1000052067)',
    batchRef: 'B-DT261129',
    lotIdRef: 'WST-2611-58337',
    uploadedAt: '2026-11-30 17:00',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
  {
    id: 'waste-nov-midp2',
    wasteDate: '2026-11-30',
    itemCode: '1000056426',
    itemName: 'MIDP2',
    wasteQty: 110,
    lineOrReason: 'Closing Bulanan 2026-11 · Primary Prep (Lamina/DIET/Toast)',
    batchRef: 'B-PR261130',
    lotIdRef: 'WST-2611-56426',
    uploadedAt: '2026-11-30 17:00',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },

  // Desember 2026 s/d 2026-12-07 (100% Traced against Dec MOVE_TO_PRODUCTION lots)
  {
    id: 'waste-dec-otrizc',
    wasteDate: '2026-12-05',
    itemCode: '1000001158',
    itemName: 'OTRIZC',
    wasteQty: 85,
    lineOrReason: 'Oriental Blend Line 1 · Dust & Separator Reject CY 2025',
    batchRef: '2025',
    lotIdRef: 'WST-261205-OTZ',
    cropYearRef: '2025',
    poRef: '4600039308',
    ajuRef: '009308',
    uploadedAt: '2026-12-07 06:30',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
  {
    id: 'waste-dec-midsrc',
    wasteDate: '2026-12-06',
    itemCode: '1000053817',
    itemName: 'MIDSRC(SW)',
    wasteQty: 15,
    lineOrReason: 'Batch Des W1 2026-12 · Cutrag Final Mixing (1000051968)',
    batchRef: 'B-CT261206',
    lotIdRef: 'WST-2612-53817',
    uploadedAt: '2026-12-07 06:30',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
  {
    id: 'waste-dec-midsce',
    wasteDate: '2026-12-07',
    itemCode: '1000058337',
    itemName: 'MIDSCE',
    wasteQty: 7.8,
    lineOrReason: 'Batch Des W1 2026-12 · DIET Expanded Tobacco (1000052067)',
    batchRef: 'B-DT261207',
    lotIdRef: 'WST-2612-58337',
    uploadedAt: '2026-12-07 06:30',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
  {
    id: 'waste-dec-midp2',
    wasteDate: '2026-12-07',
    itemCode: '1000056426',
    itemName: 'MIDP2',
    wasteQty: 78.15,
    lineOrReason: 'Batch Des W1 2026-12 · Primary Prep (Lamina/DIET/Toast)',
    batchRef: 'B-PR261207',
    lotIdRef: 'WST-2612-56426',
    uploadedAt: '2026-12-07 06:30',
    sourceFile: 'sap_bom_waste_oct_dec_2026.xlsx',
  },
];

export const INITIAL_REVISION_REQUESTS: RevisionRequest[] = [
  {
    id: 1,
    code: 'REV-001',
    txId: 581,
    kind: 'QTY_REVISION',
    status: 'PENDING_MANAGER',
    requestedBy: 'operator1',
    requestedAt: '2026-12-08 09:15',
    reason: 'Timbang ulang dispatch Cut Rag Sales SO-CT-2612-01 ternyata 380 kg (selisih 20 kg)',
    originalQty: 400,
    originalQtyDelta: -400,
    originalBatchNo: 'B-261205',
    originalLotId: 'LOT-CT2612-001',
    originalDocRef: 'SO-CT-2612-01',
    originalNote: 'Sales Dispatch (SO-CT-2612-01) · CUTRAG BLEND PRIMARY A',
    proposedQty: 380,
    proposedBatchNo: 'B-261205',
    proposedLotId: 'LOT-CT2612-001',
    proposedDocRef: 'SO-CT-2612-01',
    proposedNote: 'Koreksi timbangan aktual Cut Rag Sales SO-CT-2612-01 menjadi 380 kg',
  },
  {
    id: 2,
    code: 'REV-002',
    txId: 585,
    kind: 'VOID_REVERSAL',
    status: 'APPROVED_FOR_ADMIN',
    requestedBy: 'operator1',
    requestedAt: '2026-12-08 08:30',
    reason: 'Salah input nomor BA Dispose TOAST BURLEY BLEND, perlu dibatalkan untuk input ulang',
    originalQty: 200,
    originalQtyDelta: -200,
    originalBatchNo: 'B-261205',
    originalLotId: 'LOT-TS2612-001',
    originalDocRef: 'BA-TS-2612-01',
    originalNote: 'Dispose Outflow (BA-TS-2612-01) · TOAST BURLEY BLEND',
    checkedByManager: 'manager1',
    checkedAt: '2026-12-08 09:05',
    managerNote: 'Sudah dicek Berita Acara fisik gudang & timbangan, disetujui untuk dieksekusi ADMIN.',
  },
];
