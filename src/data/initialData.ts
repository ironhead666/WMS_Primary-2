import {
  AlertSettings,
  AuditLogEntry,
  BomUploadMeta,
  CutragBomNode,
  FinishProductBomTarget,
  MasterGrade,
  ProcessStage,
  ReferenceMaps,
  RevisionRequest,
  RoleViewPermissions,
  StockItem,
  StockTransaction,
  SystemInterfaceSettings,
  User,
  UserWorkspaceScope,
  WasteBomEntry,
  WasteRecord,
} from '../types/wms';
import {
  CUTRAG_HIERARCHICAL_BOM,
  CUTRAG_SAP_BOM_ROWS,
  parseBomWorkbook,
} from '../utils/bomParser';
import {
  SAP_BOM_UPLOAD_META,
  SAP_FINISH_GOOD_CATALOG_TARGETS,
} from './secondarySapBoms';
export {
  INITIAL_SECONDARY_BOMS,
  INITIAL_SECONDARY_GR_RECORDS,
} from '../utils/secondaryBomParser';

export const LEGACY_DEMO_USERNAMES = new Set([
  'admin',
  'pri_admin',
  'manager1',
  'operator1',
  'viewer1',
  'sec_admin',
  'sec_manager',
  'sec_operator',
  'sec_viewer',
  'andhikam',
]);

// Precomputed SHA-256 hex digest for the initial standard password so no plaintext password is stored in source or localStorage.
export const INITIAL_USER_CREDENTIAL_DIGEST =
  'cfa1887580695842e338a03ed5541912101efd37bda6c61e0c3c104c0e0f0f54';

export function resolveUserWorkspaceScope(
  user?: Pick<User, 'username' | 'role' | 'workspaceScope'> | null
): UserWorkspaceScope {
  if (!user) return 'PRIMARY';
  if (
    user.workspaceScope === 'PRIMARY' ||
    user.workspaceScope === 'SECONDARY' ||
    user.workspaceScope === 'ALL'
  ) {
    return user.workspaceScope;
  }
  const lower = user.username.toLowerCase();
  if (lower === 'dwi' || lower === 'admin' || lower === 'teguh' || lower === 'susanto') {
    return 'ALL';
  }
  if (
    lower === 'arni' ||
    lower === 'yudhis' ||
    lower.startsWith('sec_') ||
    lower.startsWith('secondary')
  ) {
    return 'SECONDARY';
  }
  return 'PRIMARY';
}

export function canUserAccessWorkspace(
  user: Pick<User, 'username' | 'role' | 'workspaceScope'> | null | undefined,
  workspace: ProcessStage
): boolean {
  if (!user) return false;
  const scope = resolveUserWorkspaceScope(user);
  return scope === 'ALL' || scope === workspace;
}

/**
 * Only Global Admin (ADMIN with ALL workspace scope, e.g. dwi) can access Master Setting,
 * Alert Settings, User Management, and MB51 Beginning Balance.
 * Scoped Officer Admins (PRIMARY / SECONDARY) keep operational access without Master Setting.
 */
export function canAccessMasterSetting(
  user?: Pick<User, 'username' | 'role' | 'workspaceScope'> | null
): boolean {
  if (!user || user.role !== 'ADMIN') return false;
  return resolveUserWorkspaceScope(user) === 'ALL';
}

/**
 * BOM ratios, hierarchies, and Master BOM explorers are visible to ADMIN (Global & Officer Admin)
 * and MANAGER roles only. Hidden from OPERATOR and VIEWER views.
 */
export function canViewBom(
  user?: Pick<User, 'username' | 'role' | 'workspaceScope'> | null
): boolean {
  if (!user) return false;
  return user.role === 'ADMIN' || user.role === 'MANAGER';
}

export const INITIAL_USERS: User[] = [
  // Global Admin (All Functions incl. Master Setting, Primary & Secondary)
  {
    username: 'dwi',
    password: '',
    credentialDigest: INITIAL_USER_CREDENTIAL_DIGEST,
    role: 'ADMIN',
    workspaceScope: 'ALL',
  },
  // Secondary Officer Admins (Admin access in Secondary without Master Setting)
  {
    username: 'arni',
    password: '',
    credentialDigest: INITIAL_USER_CREDENTIAL_DIGEST,
    role: 'ADMIN',
    workspaceScope: 'SECONDARY',
  },
  {
    username: 'yudhis',
    password: '',
    credentialDigest: INITIAL_USER_CREDENTIAL_DIGEST,
    role: 'ADMIN',
    workspaceScope: 'SECONDARY',
  },
  // Primary Officer Admins (Operational access in Primary without Master Setting)
  {
    username: 'firdaus',
    password: '',
    credentialDigest: INITIAL_USER_CREDENTIAL_DIGEST,
    role: 'OPERATOR',
    workspaceScope: 'PRIMARY',
  },
  {
    username: 'ilham',
    password: '',
    credentialDigest: INITIAL_USER_CREDENTIAL_DIGEST,
    role: 'OPERATOR',
    workspaceScope: 'PRIMARY',
  },
  {
    username: 'eka',
    password: '',
    credentialDigest: INITIAL_USER_CREDENTIAL_DIGEST,
    role: 'OPERATOR',
    workspaceScope: 'PRIMARY',
  },
  {
    username: 'andhika',
    password: '',
    credentialDigest: INITIAL_USER_CREDENTIAL_DIGEST,
    role: 'OPERATOR',
    workspaceScope: 'PRIMARY',
  },
  {
    username: 'alif',
    password: '',
    credentialDigest: INITIAL_USER_CREDENTIAL_DIGEST,
    role: 'OPERATOR',
    workspaceScope: 'PRIMARY',
  },
  {
    username: 'dimas',
    password: '',
    credentialDigest: INITIAL_USER_CREDENTIAL_DIGEST,
    role: 'OPERATOR',
    workspaceScope: 'PRIMARY',
  },
  // Managers (Primary & Secondary Approval & Monitoring)
  {
    username: 'teguh',
    password: '',
    credentialDigest: INITIAL_USER_CREDENTIAL_DIGEST,
    role: 'MANAGER',
    workspaceScope: 'ALL',
  },
  {
    username: 'susanto',
    password: '',
    credentialDigest: INITIAL_USER_CREDENTIAL_DIGEST,
    role: 'MANAGER',
    workspaceScope: 'ALL',
  },
];

export const INITIAL_FINISH_PRODUCT_CATALOG: FinishProductBomTarget[] = [
  {
    fgCode: '1000051968',
    fgName: 'CUTRAG BLEND; ESSE; B; 13 (PRIMARY CUT RAG)',
    stage: 'PRIMARY',
    uom: 'KG',
    notes: 'SAP CS12 Level 1–4 Baseline Primary Cutrag',
  },
  {
    fgCode: '2000081001',
    fgName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    stage: 'SECONDARY',
    cutRagCode: '1000051968',
    uom: 'BOX',
    notes: '1-Cycle Baseline Finish Product',
  },
  {
    fgCode: '1000051974',
    fgName: 'CUTRAG;X;12.7;3A(INA);61(INA);GENERAL;AN',
    stage: 'PRIMARY',
    uom: 'KG',
    notes: 'Cutrag komponen 10000214A0/A1/A5 (menunggu upload BOM CS12 Primary)',
  },
  {
    fgCode: '2000081002',
    fgName: 'ESSE POP 20S (EXPORT)',
    stage: 'SECONDARY',
    cutRagCode: '1000051968',
    uom: 'BOX',
    notes: 'Menunggu upload BOM Finish Product dari Admin',
  },
  ...SAP_FINISH_GOOD_CATALOG_TARGETS,
];

export const INITIAL_BOM_UPLOAD_META: Record<string, BomUploadMeta> = {
  ...SAP_BOM_UPLOAD_META,
  '1000051968': {
    fgCode: '1000051968',
    sourceFile: 'sap_cutrag_1000051968_bom.xlsx',
    uploadedAt: '2026-12-01 08:00',
    uploadedBy: 'admin',
  },
  '2000081001': {
    fgCode: '2000081001',
    sourceFile: 'secondary_finish_product_bom.xlsx',
    uploadedAt: '2026-12-01 08:05',
    uploadedBy: 'admin',
  },
};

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
}

// 39 Raw Materials from SAP BOM Cutrag 1000051968 (100 kg basis = 4.000 + 59.800 + 16.200 + 20.000 = 100.000 kg)
const BOM_RAW_MATERIAL_SPECS: BomRawMaterialSpec[] = [
  // Level 1 Expanded Stem (16-digit barcode, 200 kg/carton) -> 4.000 kg / 100 kg
  { code: '1000026270', name: 'Expanded Stem;A', category: 'Expanded Stem', grade: 'S24', qtyPer100Kg: 4.0, originCode: '01', supplierCode: '41', typeCode: '01' },

  // Level 2 Lamina & Paper under Header 1000053846 -> 59.800 kg / 100 kg
  { code: '1000048889', name: 'FBRBAR', category: 'FCV', grade: 'FBR', qtyPer100Kg: 10.0, originCode: '04', supplierCode: '05', typeCode: '01' },
  { code: '1000001245', name: 'FBRBRAO', category: 'FCV', grade: 'FBB', qtyPer100Kg: 4.0, originCode: '04', supplierCode: '05', typeCode: '01' },
  { code: '1000001247', name: 'FBRCRAO', category: 'FCV', grade: 'FBC', qtyPer100Kg: 6.0, originCode: '04', supplierCode: '28', typeCode: '01' },
  { code: '1000001198', name: 'FINCRO', category: 'FCV', grade: 'FNC', qtyPer100Kg: 4.0, originCode: '05', supplierCode: '41', typeCode: '01' },
  { code: '1000001200', name: 'FITCAO', category: 'FCV', grade: 'FTC', qtyPer100Kg: 4.0, originCode: '22', supplierCode: '66', typeCode: '01' },
  { code: '1000001208', name: 'FTZBDR', category: 'FCV', grade: 'FTB', qtyPer100Kg: 4.0, originCode: '03', supplierCode: '04', typeCode: '01' },
  { code: '1000001158', name: 'OTRIZC', category: 'ORIENTAL', grade: 'OTZ', qtyPer100Kg: 4.2, originCode: '05', supplierCode: '02', typeCode: '01' },
  { code: '1000001148', name: 'OTRSMA', category: 'ORIENTAL', grade: 'OTS', qtyPer100Kg: 2.8, originCode: '05', supplierCode: '02', typeCode: '01' },
  { code: '1000001154', name: 'OBGKRC', category: 'ORIENTAL', grade: 'OBG', qtyPer100Kg: 2.8, originCode: '22', supplierCode: '66', typeCode: '01' },
  { code: '1000013792', name: 'PAPER TYPE;KT&G;PV4 (139)', category: 'PAPER', grade: 'PV4', qtyPer100Kg: 18.0, originCode: '01', supplierCode: '02', typeCode: '01' },

  // Level 4 DIET Leaf Mix under Header 1000053984 -> 16.200 kg / 100 kg
  { code: '1000001183', name: 'FPTBAO', category: 'FCV', grade: 'FPT', qtyPer100Kg: 0.81, originCode: '04', supplierCode: '05', typeCode: '01' },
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

  // Level 4 Toast Leaf Mix under Header 1000052069 -> 20.000 kg / 100 kg
  { code: '1000001221', name: 'BMWBRT', category: 'BURLEY', grade: 'BMW', qtyPer100Kg: 2.8, originCode: '02', supplierCode: '04', typeCode: '02' },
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

// Single production cycle multiplier: 100 x 100 kg BOM basis = 10,000 kg Cutrag 1000051968
const CYCLE_BATCH_MULTIPLIER = 100;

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

  const rawEvents: Omit<StockTransaction, 'id' | 'beforeStock' | 'afterStock'>[] = [];

  const padTime = (d: string, baseHour: number, offset: number) => {
    const totalMin = baseHour * 60 + offset * 4;
    const h = String(Math.floor(totalMin / 60) % 24).padStart(2, '0');
    const m = String(totalMin % 60).padStart(2, '0');
    return `${d} ${h}:${m}`;
  };

  // 1-Cycle End-to-End Flow (Desember 2026 · 10,000 kg Cutrag 1000051968):
  // 1) 2026-12-01: STOCK_IN (Chamber 1-6, PO & AJU wajib) -> ~150% kebutuhan 1 cycle (buffer Chamber)
  // 2) 2026-12-02: TRANSFER_WAREHOUSE (Chamber -> 8000) -> 100% kebutuhan 1 cycle (10,000 kg)
  // 3) 2026-12-03: MOVE_TO_PRODUCTION (8000 -> 7100) -> 100% kebutuhan 1 cycle (10,000 kg) membentuk Kuota FIFO
  // 4) 2026-12-04: GOODS_ISSUE_MES (7100) -> Pemakaian GI MES Order 100532208 (10,000 kg)
  BOM_RAW_MATERIAL_SPECS.forEach((spec, idx) => {
    const seq = idx + 1;
    const isStem = spec.code === '1000026270';
    const chamber = CHAMBERS[idx % 6];
    const chamberLabel = `Chamber ${chamber.replace('CHAMBER_', '')}`;

    const cycleMove = Number((spec.qtyPer100Kg * CYCLE_BATCH_MULTIPLIER).toFixed(2));
    const chamberInQty = isStem
      ? 600
      : Math.ceil((cycleMove * 1.5) / 50) * 50;

    const poNo = `4600039${String(seq).padStart(3, '0')}`;
    const ajuNo = `009${String(seq).padStart(3, '0')}`;

    // Step 1: Inbound PO + AJU into Chamber 1-6
    rawEvents.push({
      time: padTime('2026-12-01', 8, seq),
      type: 'STOCK_IN',
      itemCode: spec.code,
      itemName: spec.name,
      qtyDelta: chamberInQty,
      toLocation: chamber,
      barcode: '-',
      gradeCode: spec.grade,
      cropYear: isStem ? undefined : '2025',
      poNo,
      ajuNo,
      chamberStartDate: '2026-12-01',
      chamberEndDate: '2026-12-31',
      operator: 'admin',
      note: `Cycle 1 Inbound BOM 1000051968 · ${chamberLabel} (${poNo})`,
    });

    // Step 2: Transfer Chamber -> Gudang Besar 8000 (exact 1-cycle BOM qty)
    rawEvents.push({
      time: padTime('2026-12-02', 9, seq),
      type: 'TRANSFER_WAREHOUSE',
      itemCode: spec.code,
      itemName: spec.name,
      qtyDelta: 0,
      transferQty: cycleMove,
      fromLocation: chamber,
      toLocation: '8000',
      barcode: '-',
      gradeCode: spec.grade,
      cropYear: isStem ? undefined : '2025',
      poNo,
      ajuNo,
      operator: 'admin',
      note: `Transfer ${chamberLabel} → Gudang Besar (8000) · Cycle 1`,
    });

    // Step 3: Move 8000 -> Shop Floor 7100 (exact 1-cycle BOM qty, FIFO quota)
    if (isStem) {
      for (let c = 1; c <= 2; c++) {
        const carton4 = String(c).padStart(4, '0');
        rawEvents.push({
          time: padTime('2026-12-03', 8, c),
          type: 'MOVE_TO_PRODUCTION',
          itemCode: spec.code,
          itemName: spec.name,
          qtyDelta: -200,
          fromLocation: '8000',
          toLocation: '7100',
          barcode: `141261203S24${carton4}`,
          batchNo: 'B-261203',
          lotId: `LOT-ST-CYC-0${c}`,
          cartonNo: carton4,
          gradeCode: 'S24',
          poNo,
          ajuNo,
          operator: 'operator1',
          note: 'Cycle 1 BOM 1000051968 · Shop Floor (7100)',
        });
      }
    } else {
      const carton6 = String(100000 + seq);
      rawEvents.push({
        time: padTime('2026-12-03', 9, seq),
        type: 'MOVE_TO_PRODUCTION',
        itemCode: spec.code,
        itemName: spec.name,
        qtyDelta: -cycleMove,
        fromLocation: '8000',
        toLocation: '7100',
        barcode: make21DigitBarcode(spec, '25', carton6, cycleMove),
        batchNo: '2025',
        lotId: `LOT-CYC-${String(seq).padStart(2, '0')}`,
        cartonNo: carton6,
        gradeCode: spec.grade,
        cropYear: '2025',
        poNo,
        ajuNo,
        operator: 'operator1',
        note: 'Cycle 1 BOM 1000051968 · Shop Floor (7100)',
      });
    }

    // Step 4: GI Produksi MES consumes raw material in 7100 for Primary Order 100532208
    rawEvents.push({
      time: padTime('2026-12-04', 10, seq),
      type: 'GOODS_ISSUE_MES',
      itemCode: spec.code,
      itemName: spec.name,
      qtyDelta: 0,
      transferQty: cycleMove,
      fromLocation: '7100',
      barcode: 'MES-100532208',
      batchNo: isStem ? 'B-261203' : '2025',
      lotId: isStem ? 'LOT-ST-CYC-01' : `LOT-CYC-${String(seq).padStart(2, '0')}`,
      gradeCode: spec.grade,
      cropYear: isStem ? undefined : '2025',
      poNo,
      ajuNo,
      operator: 'operator1',
      note: `GI Produksi MES (Order 100532208) · Cutrag 1000051968`,
    });
  });

  // Sort ascending chronologically to compute exact running stock balances
  rawEvents.sort((a, b) => a.time.localeCompare(b.time));

  const runningStock = new Map<string, number>();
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

  const bomItems: StockItem[] = BOM_RAW_MATERIAL_SPECS.map((spec) => ({
    code: spec.code,
    name: spec.name,
    category: spec.category,
    grade: spec.grade,
    stock: runningStock.get(spec.code) ?? 0,
    minThreshold:
      spec.qtyPer100Kg >= 10
        ? 400
        : spec.qtyPer100Kg >= 4
        ? 150
        : 30,
    qtyRule:
      spec.code === '1000026270'
        ? 'Default 200 kg (16 Digit)'
        : 'Ikut Weight Barcode (21 Digit)',
  }));

  const bomGrades: MasterGrade[] = BOM_RAW_MATERIAL_SPECS.map((spec) => ({
    code: spec.grade,
    defaultQty: spec.code === '1000026270' ? 200 : 0,
    targetItemCode: spec.code,
    gradeType: spec.category,
  }));

  // 5) Primary SAP GR Output (10,000 kg Cutrag 1000051968 -> Shop Floor 7100, PPG P261201, Order 100532208)
  const primaryGrItems: StockItem[] = [
    {
      code: '1000051968',
      name: 'CUTRAG BLEND PRIMARY (1000051968)',
      category: 'CUTRAG PRODUKSI',
      grade: 'CTR',
      stock: 10000,
      minThreshold: 1000,
      qtyRule: 'SAP Primary GR Produksi (PPG P261201 → Secondary)',
    },
  ];
  const primaryGrGrades: MasterGrade[] = [
    {
      code: 'CTR',
      defaultQty: 0,
      targetItemCode: '1000051968',
      gradeType: 'CUTRAG PRODUKSI',
    },
  ];
  const primaryGrTransactions: StockTransaction[] = [
    {
      id: 501,
      time: '2026-12-05 08:30',
      type: 'STOCK_IN',
      itemCode: '1000051968',
      itemName: 'CUTRAG BLEND PRIMARY (1000051968)',
      qtyDelta: 10000,
      beforeStock: 0,
      afterStock: 10000,
      toLocation: '7100',
      barcode: 'P261201-100532208',
      batchNo: '1000 (P261201)',
      lotId: 'P261201-100532208',
      cartonNo: 'P261201-100532208',
      gradeCode: 'CTR',
      poNo: '100532208',
      ppgNo: 'P261201',
      sapProcess: 'P · LAMINA',
      machineGroup: 'P02 · Lamina Cutting and Drying',
      matGroupDesc: 'CUT RAG',
      processStage: 'PRIMARY',
      operator: 'SAP_PP',
      note: '[SAP] Cycle 1 · PPG P261201 · Order 100532208 · 10.000 kg → SLOC 7100',
    },
  ];

  // 6) Exact BOM Dust By-Products in Gudang Dust/Scrap (8100) for 10,000 kg Cycle:
  //    - 1000053817 MIDSRC(SW): 10.00 kg (Primary 0.100%) + 15.00 kg (Secondary FG 2000081001) = 25.00 kg
  //    - 1000058337 MIDSCE: 5.20 kg (Primary DIET 0.052%)
  //    - 1000056426 MIDP2: 52.10 kg (Primary Prep 0.521%)
  const dustSpecs = [
    {
      id: 511,
      time: '2026-12-06 16:00',
      code: '1000053817',
      name: 'MIDSRC(SW)',
      grade: 'DST',
      qty: 25.0,
      note: 'Dust Aktual Cycle 1 (Primary 10,00 kg + Secondary 15,00 kg = 25,00 kg) → Gudang 8100',
    },
    {
      id: 512,
      time: '2026-12-06 16:05',
      code: '1000058337',
      name: 'MIDSCE',
      grade: 'DSC',
      qty: 5.2,
      note: 'Dust Aktual Cycle 1 (Primary DIET 0,052% = 5,20 kg) → Gudang 8100',
    },
    {
      id: 513,
      time: '2026-12-06 16:10',
      code: '1000056426',
      name: 'MIDP2',
      grade: 'DSP',
      qty: 52.1,
      note: 'Dust Aktual Cycle 1 (Primary Prep 0,521% = 52,10 kg) → Gudang 8100',
    },
  ];

  const dustTransactions: StockTransaction[] = dustSpecs.map((d) => ({
    id: d.id,
    time: d.time,
    type: 'STOCK_IN',
    itemCode: d.code,
    itemName: d.name,
    qtyDelta: d.qty,
    beforeStock: 0,
    afterStock: d.qty,
    toLocation: '8100',
    barcode: `ACTUAL-${d.code}-261201-261206`,
    batchNo: '2026-12-01..2026-12-06',
    lotId: `DST-CYC-${d.code.slice(-5)}`,
    cartonNo: 'CYC01',
    gradeCode: d.grade,
    actualPeriodStart: '2026-12-01',
    actualPeriodEnd: '2026-12-06',
    operator: 'admin',
    note: d.note,
    dustMeta: {
      unit: 'kg',
      materialType: 'SCRAP',
      packingDate: '2026-12-06',
      bestBeforeDate: '2027-06-06',
      startDate: '2026-12-01',
      endDate: '2026-12-06',
      isActualPeriod: true,
    },
  }));

  const dustItems: StockItem[] = dustSpecs.map((d) => ({
    code: d.code,
    name: d.name,
    category: 'DUST',
    grade: d.grade,
    stock: d.qty,
    minThreshold: 5,
    qtyRule: 'Gudang Dust/Scrap 8100 (Aktual / 29-Digit)',
  }));

  const dustGrades: MasterGrade[] = dustSpecs.map((d) => ({
    code: d.grade,
    defaultQty: 200,
    targetItemCode: d.code,
    gradeType: 'DUST',
  }));

  const allTransactions = [
    ...dustTransactions.reverse(),
    ...primaryGrTransactions,
    ...chronologicalTxs.reverse(),
  ].sort((a, b) => {
    const cmp = b.time.localeCompare(a.time);
    return cmp !== 0 ? cmp : b.id - a.id;
  });

  return {
    items: [...bomItems, ...primaryGrItems, ...dustItems],
    grades: [...bomGrades, ...primaryGrGrades, ...dustGrades],
    transactions: allTransactions,
  };
}

const SEED = buildSeedDataset();

export const INITIAL_ITEMS: StockItem[] = SEED.items;
export const INITIAL_GRADES: MasterGrade[] = SEED.grades;
export const INITIAL_TRANSACTIONS: StockTransaction[] = SEED.transactions;

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 102,
    time: '2026-12-06 16:10',
    user: 'admin',
    action: 'UPLOAD_WASTE_EXCEL',
    target: 'waste_traceability (1_cycle_bom_1000051968.xlsx)',
    detail: '1 Cycle Waste BOM 1000051968 (Primary 67,30 kg + Secondary 15,00 kg = 82,30 kg)',
  },
  {
    id: 101,
    time: '2026-12-05 08:30',
    user: 'admin',
    action: 'CREATE_TXN',
    target: 'stock_transactions (Cycle 1 BOM 1000051968)',
    detail: '1 Cycle Lengkap: Inbound Chamber → 8000 → 7100 → GI MES → SAP GR PPG P261201 (10.000 kg)',
  },
];

export const INITIAL_ALERT_SETTINGS: AlertSettings = {
  bannerOnTransaction: true,
  warnDuplicateCarton: true,
  blockCriticalStockOut: false,
};

export const INITIAL_INTERFACE_SETTINGS: SystemInterfaceSettings = {
  sap: {
    enabled: true,
    plantCode: 'TSPM',
    defaultAutoSloc: true,
    skipDuplicateLotOnImport: true,
    allowBomCs12Import: true,
    endpointUrl: '',
  },
  mes: {
    enabled: true,
    defaultGiSloc: '7100',
    autoTagWoBarcode: true,
    allowGiBatchUpload: true,
    endpointUrl: '',
  },
  wms: {
    autoSyncDustTo8100: true,
    autoBridgeReclaimTo8000: true,
    enforceChamberC48Limit: true,
    defaultWarehouseSloc: '8000',
    defaultDustSloc: '8100',
  },
};

export const INITIAL_BOM_HIERARCHY: CutragBomNode[] = CUTRAG_HIERARCHICAL_BOM;

export const INITIAL_WASTE_BOM: WasteBomEntry[] = parseBomWorkbook(
  CUTRAG_SAP_BOM_ROWS as unknown as Record<string, unknown>[]
);

export const INITIAL_WASTE_RECORDS: WasteRecord[] = [
  {
    id: 'waste-cyc-pri-midsrc',
    wasteDate: '2026-12-06',
    itemCode: '1000053817',
    itemName: 'MIDSRC(SW)',
    wasteQty: 10.0,
    lineOrReason: 'Primary Cycle 1 · Cutrag Final Mixing (1000051968 · 0,100%)',
    batchRef: '1000 (P261201)',
    lotIdRef: 'WST-CYC-53817-P',
    processStage: 'PRIMARY',
    cutRagCodeRef: '1000051968',
    ppgNoRef: 'P261201',
    uploadedAt: '2026-12-06 16:30',
    sourceFile: '1_cycle_bom_1000051968.xlsx',
  },
  {
    id: 'waste-cyc-pri-midsce',
    wasteDate: '2026-12-06',
    itemCode: '1000058337',
    itemName: 'MIDSCE',
    wasteQty: 5.2,
    lineOrReason: 'Primary Cycle 1 · DIET Expanded Tobacco (1000052067 · 0,052%)',
    batchRef: '1000 (P261201)',
    lotIdRef: 'WST-CYC-58337-P',
    processStage: 'PRIMARY',
    cutRagCodeRef: '1000051968',
    ppgNoRef: 'P261201',
    uploadedAt: '2026-12-06 16:30',
    sourceFile: '1_cycle_bom_1000051968.xlsx',
  },
  {
    id: 'waste-cyc-pri-midp2',
    wasteDate: '2026-12-06',
    itemCode: '1000056426',
    itemName: 'MIDP2',
    wasteQty: 52.1,
    lineOrReason: 'Primary Cycle 1 · Primary Prep Lamina/DIET/Toast (0,521%)',
    batchRef: '1000 (P261201)',
    lotIdRef: 'WST-CYC-56426-P',
    processStage: 'PRIMARY',
    cutRagCodeRef: '1000051968',
    ppgNoRef: 'P261201',
    uploadedAt: '2026-12-06 16:30',
    sourceFile: '1_cycle_bom_1000051968.xlsx',
  },
  {
    id: 'waste-cyc-sec-midsrc',
    wasteDate: '2026-12-06',
    itemCode: '1000053817',
    itemName: 'MIDSRC(SW)',
    wasteQty: 15.0,
    lineOrReason: 'Secondary Cycle 1 · ESSE CHANGE DOUBLE 20S (2000081001 · Shared Dust)',
    batchRef: 'S261206A',
    lotIdRef: 'WST-CYC-53817-S',
    processStage: 'SECONDARY',
    finishedGoodCode: '2000081001',
    finishedGoodName: 'ESSE CHANGE DOUBLE 20S (EXPORT)',
    cutRagCodeRef: '1000051968',
    ppgNoRef: 'P261201',
    uploadedAt: '2026-12-06 17:30',
    sourceFile: '1_cycle_bom_1000051968.xlsx',
  },
];

export const INITIAL_REVISION_REQUESTS: RevisionRequest[] = [];
