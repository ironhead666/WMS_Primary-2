import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  canAccessMasterSetting,
  canUserAccessWorkspace,
  INITIAL_ALERT_SETTINGS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BOM_HIERARCHY,
  INITIAL_BOM_UPLOAD_META,
  INITIAL_FINISH_PRODUCT_CATALOG,
  INITIAL_GRADES,
  INITIAL_INTERFACE_SETTINGS,
  INITIAL_ITEMS,
  INITIAL_REFERENCES,
  INITIAL_REVISION_REQUESTS,
  INITIAL_ROLE_PERMISSIONS,
  INITIAL_SECONDARY_BOMS,
  INITIAL_SECONDARY_GR_RECORDS,
  INITIAL_TRANSACTIONS,
  INITIAL_USERS,
  INITIAL_WASTE_BOM,
  INITIAL_WASTE_RECORDS,
  LEGACY_DEMO_USERNAMES,
  resolveUserWorkspaceScope,
} from '../data/initialData';
import { isSafeAvatarDataUrl, sha256HexSync } from '../utils/crypto';
import { Language, TRANSLATIONS, Translations } from '../i18n/translations';
import {
  AiSupportReport,
  AiSupportReportReason,
  AlertSettings,
  AppMode,
  AuditLogEntry,
  BomUploadMeta,
  BulkDustStockInRow,
  BulkMesGiRow,
  BulkProductionStockInRow,
  BulkReclaimStockInRow,
  CutragBomNode,
  DustMetadata,
  DustStockOutCarton,
  FinishProductBomTarget,
  GuiTheme,
  MasterGrade,
  Mb51SyncSnapshot,
  NtmBomRatioRule,
  NtmConversionRule,
  NtmLotMapping,
  NtmSapProdGiRecord,
  NtmSapProdGrRecord,
  NtmWasteRecord,
  PageId,
  ProcessStage,
  ReclaimDispatchCarton,
  ReclaimMetadata,
  ReferenceMaps,
  ReferenceType,
  RevisionKind,
  RevisionRequest,
  RoleViewPermissions,
  SecondaryBomEntry,
  SecondaryProductionRecord,
  StockItem,
  StockOutPurpose,
  StockTransaction,
  StorageLocationCode,
  SystemInterfaceSettings,
  TransactionType,
  User,
  UserRole,
  UserWorkspaceScope,
  ViewPermissionKey,
  WasteBomEntry,
  WasteRecord,
} from '../types/wms';
import { deriveSecondaryBomFromHierarchy } from '../utils/bomParser';
import { extractCartonFromReclaimBarcode } from '../utils/reclaimParser';
import { addMonthsIso, extractBoxSeqFromDustBarcode } from '../utils/dustParser';
import {
  getSlocQtyFromSummary,
  Mb51BeginningBalanceApplyOptions,
  Mb51BeginningBalanceEntry,
  Mb51ValidationReport,
} from '../utils/mb51History';
import {
  computeLotMappingStatus,
  INITIAL_NTM_BOM_RATIOS,
  INITIAL_NTM_CONVERSION_RULES,
  INITIAL_NTM_LOT_MAPPINGS,
  INITIAL_NTM_PROD_GI_RECORDS,
  INITIAL_NTM_PROD_GR_RECORDS,
  INITIAL_NTM_WASTE_RECORDS,
  mergeNtmLotWithAju,
  NtmAjuLookupRow,
} from '../utils/ntmTraceability';
import {
  CHAMBER_CAPACITIES,
  computeAllChamberOccupancy,
  computeCropYearBalances,
  computeSlocBalances,
  computeStockStatus,
  formatNowTimestamp,
  formatSlocLabel,
  isChamberCode,
  isDustCategoryItem,
  isRawMaterial21DigitItem,
  normalizeAnySloc,
  normalizeChamberCode,
} from '../utils/barcode';

interface WmsState {
  currentUser: User | null;
  activeWorkspace: ProcessStage;
  users: User[];
  items: StockItem[];
  grades: MasterGrade[];
  references: ReferenceMaps;
  transactions: StockTransaction[];
  auditLogs: AuditLogEntry[];
  alertSettings: AlertSettings;
  interfaceSettings: SystemInterfaceSettings;
  rolePermissions: RoleViewPermissions;
  wasteRecords: WasteRecord[];
  wasteBoms: WasteBomEntry[];
  bomHierarchy: CutragBomNode[];
  secondaryBoms: SecondaryBomEntry[];
  secondaryGrRecords: SecondaryProductionRecord[];
  finishProductCatalog: FinishProductBomTarget[];
  bomUploadMeta: Record<string, BomUploadMeta>;
  ntmLotMappings: NtmLotMapping[];
  ntmConversionRules: NtmConversionRule[];
  ntmWasteRecords: NtmWasteRecord[];
  ntmBomRatios: NtmBomRatioRule[];
  ntmProdGrRecords: NtmSapProdGrRecord[];
  ntmProdGiRecords: NtmSapProdGiRecord[];
  revisionRequests: RevisionRequest[];
  mb51SyncHistory: Mb51SyncSnapshot[];
  mb51AppliedSignatures: string[];
  aiSupportReports: AiSupportReport[];
}

interface SubmitRevisionInput {
  txId: number;
  kind: RevisionKind;
  reason: string;
  proposedQty?: number;
  proposedBatchNo?: string;
  proposedLotId?: string;
  proposedDocRef?: string;
  proposedNote?: string;
}

interface ActionResult {
  ok: boolean;
  message: string;
}

interface RecordTransactionInput {
  type: TransactionType;
  itemCode: string;
  qty: number;
  fromLocation?: string;
  toLocation?: string;
  barcode?: string;
  batchNo?: string;
  lotId?: string;
  cartonNo?: string;
  gradeCode?: string;
  cropYear?: string;
  poNo?: string;
  blNo?: string;
  ajuNo?: string;
  chamberStartDate?: string;
  chamberEndDate?: string;
  fumigationStartDate?: string;
  fumigationEndDate?: string;
  stuffingDate?: string;
  actualPeriodStart?: string;
  actualPeriodEnd?: string;
  isBlockStock?: boolean;
  requireTmDocs?: boolean;
  tmDocNo?: string;
  note?: string;
  allowDuplicateCarton?: boolean;
  outflowPurpose?: StockOutPurpose;
  docRef?: string;
  reclaimMeta?: ReclaimMetadata;
  dustMeta?: DustMetadata;
}

interface RecordStockInInput {
  itemCode: string;
  qty: number;
  supplierCode: string;
  cropYear?: string;
  docNo: string;
  blNo?: string;
  ajuNo: string;
  location: string;
  chamberStartDate?: string;
  chamberEndDate?: string;
  isBlockStock?: boolean;
  note: string;
}

interface BulkItemRow {
  code: string;
  name: string;
  category: string;
  grade?: string;
  minThreshold?: number;
  qtyRule?: string;
}

interface BulkGradeRow {
  code: string;
  defaultQty: number;
  targetItemCode: string;
  gradeType: string;
}

interface BulkReferenceRow {
  refType: ReferenceType;
  code: string;
  label: string;
}

export function getBlockedKgAtLocation(
  transactions: StockTransaction[],
  itemCode: string,
  loc: string
): number {
  let blocked = 0;
  for (const tx of transactions) {
    if (tx.reversed || tx.itemCode !== itemCode || !tx.isBlockStock || tx.blockStatus === 'RELEASED') {
      continue;
    }
    const targetLoc =
      tx.type === 'TRANSFER_WAREHOUSE' || tx.type === 'STOCK_IN' ? tx.toLocation : tx.fromLocation;
    if (targetLoc === loc) {
      blocked += Math.abs(tx.transferQty ?? tx.qtyDelta);
    }
  }
  return Number(blocked.toFixed(2));
}

interface WmsContextValue extends WmsState {
  appMode: AppMode;
  setAppMode: (mode: AppMode) => void;
  resetDemoData: () => ActionResult;
  language: Language;
  setLanguage: (lang: Language) => void;
  theme: GuiTheme;
  setTheme: (theme: GuiTheme) => void;
  t: Translations;
  login: (
    username: string,
    password: string,
    workspace?: ProcessStage,
    mode?: AppMode
  ) => ActionResult;
  setWorkspace: (workspace: ProcessStage) => void;
  logout: () => void;
  recordTransaction: (input: RecordTransactionInput) => ActionResult;
  recordStockIn: (input: RecordStockInInput) => ActionResult;
  bulkRecordProductionStockIn: (
    rows: BulkProductionStockInRow[],
    sourceFile: string,
    skipDuplicates?: boolean,
    destLocationOverride?: StorageLocationCode | 'AUTO_SAP_SLOC',
    chamberStartDate?: string,
    chamberEndDate?: string
  ) => ActionResult;
  bulkRecordMesGiFrom7100: (
    rows: BulkMesGiRow[],
    sourceFile: string
  ) => ActionResult;
  bulkRecordReclaimStockIn: (
    rows: BulkReclaimStockInRow[],
    sourceFile: string,
    toLocation?: StorageLocationCode,
    skipDuplicates?: boolean
  ) => ActionResult;
  bulkDispatchReclaimTo7100: (
    cartons: ReclaimDispatchCarton[],
    lineNote: string
  ) => ActionResult;
  bulkRecordDustStockIn: (
    rows: BulkDustStockInRow[],
    sourceFile: string,
    toLocation?: StorageLocationCode,
    skipDuplicates?: boolean
  ) => ActionResult;
  bulkStockOutDustCartons: (
    cartons: DustStockOutCarton[],
    purpose: StockOutPurpose,
    docRef: string,
    note: string
  ) => ActionResult;
  toggleBlockStockStatus: (
    txId: number,
    action: 'BLOCK' | 'RELEASE',
    poOrBl?: string,
    ajuNo?: string
  ) => ActionResult;
  reverseTransaction: (txId: number, reason: string) => ActionResult;
  submitRevisionRequest: (input: SubmitRevisionInput) => ActionResult;
  reviewRevisionRequest: (
    revId: number,
    approve: boolean,
    managerNote: string
  ) => ActionResult;
  executeRevisionRequest: (
    revId: number,
    approve: boolean,
    adminNote: string
  ) => ActionResult;
  upsertItem: (code: string, name: string, category: string) => ActionResult;
  bulkUpsertItems: (rows: BulkItemRow[]) => ActionResult;
  upsertGrade: (
    code: string,
    defaultQty: number,
    targetItemCode: string,
    gradeType: string
  ) => ActionResult;
  bulkUpsertGrades: (rows: BulkGradeRow[]) => ActionResult;
  upsertReference: (refType: ReferenceType, code: string, label: string) => ActionResult;
  bulkUpsertReferences: (rows: BulkReferenceRow[]) => ActionResult;
  upsertUser: (
    username: string,
    password: string,
    role: UserRole,
    workspaceScope?: UserWorkspaceScope
  ) => ActionResult;
  saveAlertSettings: (
    rules: AlertSettings,
    thresholds: Record<string, number>
  ) => ActionResult;
  saveInterfaceSettings: (next: SystemInterfaceSettings) => ActionResult;
  resetInterfaceSettings: () => ActionResult;
  exportWorkspaceBackup: () => string;
  importWorkspaceBackup: (jsonText: string) => ActionResult;
  canViewPage: (page: PageId, role?: UserRole) => boolean;
  saveRolePermissions: (permissions: RoleViewPermissions) => ActionResult;
  isDuplicateCarton: (barcode: string, cartonNo?: string, lotId?: string) => boolean;
  uploadWasteRecords: (records: WasteRecord[], sourceFile: string) => void;
  clearWasteRecords: () => void;
  connectSecondaryDustRecords: (
    dustRows: BulkDustStockInRow[],
    wasteRows: WasteRecord[],
    sourceFile: string
  ) => ActionResult;
  uploadWasteBoms: (
    boms: WasteBomEntry[],
    sourceFile: string,
    hierarchy?: CutragBomNode[],
    mode?: 'merge' | 'replace'
  ) => void;
  resetDefaultWasteBoms: () => void;
  clearWasteBoms: () => void;
  uploadSecondaryBoms: (
    boms: SecondaryBomEntry[],
    sourceFile: string,
    mode?: 'merge' | 'replace'
  ) => void;
  resetDefaultSecondaryBoms: () => void;
  clearSecondaryBoms: () => void;
  registerFinishProductTarget: (target: FinishProductBomTarget) => ActionResult;
  removeFinishProductTarget: (fgCode: string) => ActionResult;
  deleteBomForFg: (fgCode: string) => ActionResult;
  uploadSecondaryGrRecords: (records: SecondaryProductionRecord[], sourceFile: string) => void;
  clearSecondaryGrRecords: () => void;
  uploadNtmLotMappings: (records: NtmLotMapping[], sourceFile: string) => void;
  applyNtmAjuMappings: (
    lookups: NtmAjuLookupRow[],
    sourceFile: string
  ) => { matchedCount: number; insertedCount: number };
  assignNtmLotAju: (lotId: string, ajuNo: string, poNo?: string) => ActionResult;
  resetDefaultNtmLots: () => void;
  clearNtmLots: () => void;
  uploadNtmConversionRules: (rules: NtmConversionRule[], sourceFile: string) => void;
  upsertNtmConversionRule: (
    rule: Omit<NtmConversionRule, 'id'> & { id?: string }
  ) => ActionResult;
  resetDefaultNtmConversionRules: () => void;
  uploadNtmWasteRecords: (records: NtmWasteRecord[], sourceFile: string) => void;
  loadDefaultNtmWasteRecords: () => void;
  clearNtmWasteRecords: () => void;
  uploadNtmBomRatios: (rules: NtmBomRatioRule[], sourceFile: string) => void;
  uploadNtmProdGrRecords: (records: NtmSapProdGrRecord[], sourceFile: string) => ActionResult;
  uploadNtmProdGiRecords: (records: NtmSapProdGiRecord[], sourceFile: string) => ActionResult;
  resetDefaultNtmProdGrGi: () => void;
  clearNtmProdGrGi: () => void;
  syncSapSecondaryBoms: () => ActionResult;
  mb51SyncHistory: Mb51SyncSnapshot[];
  mb51AppliedSignatures: string[];
  recordMb51ValidationCheck: (
    fileName: string,
    signature: string,
    report: Mb51ValidationReport,
    slocMappingSummary: string
  ) => ActionResult;
  applyMb51BeginningBalance: (
    entries: Mb51BeginningBalanceEntry[],
    options: Mb51BeginningBalanceApplyOptions
  ) => ActionResult;
  aiSupportReports: AiSupportReport[];
  submitAiSupportReport: (payload: {
    question: string;
    aiAnswer?: string;
    reason: AiSupportReportReason;
    userNote?: string;
    activePage: PageId;
  }) => ActionResult & { reportCode?: string };
  resolveAiSupportReport: (reportId: number, adminReply: string) => ActionResult;
  reopenAiSupportReport: (reportId: number) => ActionResult;
  changeOwnPassword: (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ) => ActionResult;
  updateOwnAvatar: (avatarDataUrl: string | null) => ActionResult;
}

function normalizeRolePermissions(
  raw?: Partial<RoleViewPermissions>
): RoleViewPermissions {
  return {
    ADMIN: {
      ...INITIAL_ROLE_PERMISSIONS.ADMIN,
      ...(raw?.ADMIN ?? {}),
      manual: raw?.ADMIN?.manual ?? true,
      setting: true,
    },
    OPERATOR: {
      ...INITIAL_ROLE_PERMISSIONS.OPERATOR,
      ...(raw?.OPERATOR ?? {}),
      manual: raw?.OPERATOR?.manual ?? true,
      setting: false,
    },
    MANAGER: {
      ...INITIAL_ROLE_PERMISSIONS.MANAGER,
      ...(raw?.MANAGER ?? {}),
      manual: raw?.MANAGER?.manual ?? true,
      setting: false,
    },
    VIEWER: {
      ...INITIAL_ROLE_PERMISSIONS.VIEWER,
      ...(raw?.VIEWER ?? {}),
      setting: false,
    },
  };
}

function mergeSeedUsers(stored?: User[]): User[] {
  if (!Array.isArray(stored) || stored.length === 0) return INITIAL_USERS;
  const seedByName = new Map(INITIAL_USERS.map((u) => [u.username.toLowerCase(), u]));
  const normalizedStored = stored
    .filter((u) => !LEGACY_DEMO_USERNAMES.has(u.username.toLowerCase()))
    .map((u) => {
      const seed = seedByName.get(u.username.toLowerCase());
      const digest =
        u.credentialDigest && u.credentialDigest.length > 0
          ? u.credentialDigest
          : u.password && u.password.length > 0
          ? sha256HexSync(u.password)
          : seed?.credentialDigest;
      const safeAvatar = isSafeAvatarDataUrl(u.avatarDataUrl) ? u.avatarDataUrl : undefined;
      const merged: User = {
        ...u,
        password: '',
        credentialDigest: digest,
        workspaceScope: resolveUserWorkspaceScope(u),
      };
      if (safeAvatar) {
        merged.avatarDataUrl = safeAvatar;
      } else {
        delete merged.avatarDataUrl;
      }
      return merged;
    });
  const existingNames = new Set(normalizedStored.map((u) => u.username.toLowerCase()));
  const missing = INITIAL_USERS.filter((u) => !existingNames.has(u.username.toLowerCase()));
  return [...normalizedStored, ...missing];
}

function mergeFinishProductCatalog(
  stored?: FinishProductBomTarget[]
): FinishProductBomTarget[] {
  if (!Array.isArray(stored) || stored.length === 0) {
    return INITIAL_FINISH_PRODUCT_CATALOG;
  }
  const existingCodes = new Set(stored.map((c) => c.fgCode.trim().toUpperCase()));
  const missing = INITIAL_FINISH_PRODUCT_CATALOG.filter(
    (c) => !existingCodes.has(c.fgCode.trim().toUpperCase())
  );
  return [...stored, ...missing];
}

function mergeSecondaryBoms(stored?: SecondaryBomEntry[]): SecondaryBomEntry[] {
  if (!Array.isArray(stored) || stored.length === 0) return INITIAL_SECONDARY_BOMS;
  const seedById = new Map(INITIAL_SECONDARY_BOMS.map((s) => [s.id, s]));
  const migratedStored = stored.map((s) => {
    if (s.id.startsWith('sec-sap-') && s.id.endsWith('-rcl')) {
      const seed = seedById.get(s.id);
      if (seed) {
        return {
          ...s,
          cutRagShareRatio: seed.cutRagShareRatio,
          processName: seed.processName,
        };
      }
    }
    return s;
  });
  const existingKeys = new Set(
    migratedStored.map(
      (s) =>
        `${s.fgCode.trim().toUpperCase()}::${s.cutRagCode.trim().toUpperCase()}::${s.wasteCode
          .trim()
          .toUpperCase()}`
    )
  );
  const missing = INITIAL_SECONDARY_BOMS.filter(
    (s) =>
      !existingKeys.has(
        `${s.fgCode.trim().toUpperCase()}::${s.cutRagCode.trim().toUpperCase()}::${s.wasteCode
          .trim()
          .toUpperCase()}`
      )
  );
  return [...migratedStored, ...missing];
}

function mergeNtmBomRatios(stored?: NtmBomRatioRule[]): NtmBomRatioRule[] {
  if (!Array.isArray(stored) || stored.length === 0) return INITIAL_NTM_BOM_RATIOS;
  const seedById = new Map(INITIAL_NTM_BOM_RATIOS.map((r) => [r.id, r]));
  const migratedStored = stored.map((r) => {
    if (r.id.startsWith('ntm-bom-flt-')) {
      const seed = seedById.get(r.id);
      if (seed) {
        return {
          ...r,
          kgPerUnit: seed.kgPerUnit,
          wasteCode: seed.wasteCode,
        };
      }
    }
    return r;
  });
  const existingKeys = new Set(
    migratedStored.map(
      (r) => `${r.fgCode.trim().toUpperCase()}::${r.ntmCode.trim().toUpperCase()}`
    )
  );
  const missing = INITIAL_NTM_BOM_RATIOS.filter(
    (r) =>
      !existingKeys.has(
        `${r.fgCode.trim().toUpperCase()}::${r.ntmCode.trim().toUpperCase()}`
      )
  );
  return [...migratedStored, ...missing];
}

function mergeNtmConversionRules(stored?: NtmConversionRule[]): NtmConversionRule[] {
  if (!Array.isArray(stored) || stored.length === 0) {
    return INITIAL_NTM_CONVERSION_RULES;
  }
  // Remove deprecated 1-to-1 filter rod rule so 1000056583 maps across all filter-forming materials
  const cleanedStored = stored.filter((r) => r.id !== 'sap-conv-flt-rod');
  const existingKeys = new Set(
    cleanedStored.map(
      (r) => `${r.wasteCode.trim().toUpperCase()}::${r.ntmCode.trim().toUpperCase()}`
    )
  );
  const missing = INITIAL_NTM_CONVERSION_RULES.filter(
    (r) =>
      !existingKeys.has(
        `${r.wasteCode.trim().toUpperCase()}::${r.ntmCode.trim().toUpperCase()}`
      )
  );
  return [...cleanedStored, ...missing];
}

function mapPageToPermissionKey(page: PageId): ViewPermissionKey {
  if (page === 'detail') return 'saldo';
  if (page === 'peringatan') return 'setting';
  return page;
}

const DEMO_STORAGE_KEY = 'wms_primary_state_v2';
const LIVE_STORAGE_KEY = 'wms_primary_state_live_v1';
const APP_MODE_STORAGE_KEY = 'wms_primary_app_mode_v1';
const LEGACY_STORAGE_KEY = 'wms_primary_state_v1';
const LANG_STORAGE_KEY = 'wms_primary_lang_v1';
const THEME_STORAGE_KEY = 'wms_primary_theme_v1';

function getStorageKeyForMode(mode: AppMode): string {
  return mode === 'LIVE' ? LIVE_STORAGE_KEY : DEMO_STORAGE_KEY;
}

function loadInitialAppMode(): AppMode {
  try {
    const saved = localStorage.getItem(APP_MODE_STORAGE_KEY);
    if (saved === 'LIVE' || saved === 'DEMO') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'DEMO';
}

function loadInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'id' || saved === 'en' || saved === 'ko') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'id';
}

function loadInitialTheme(): GuiTheme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (
      saved === 'horizon-light' ||
      saved === 'horizon-dark' ||
      saved === 'quartz-light' ||
      saved === 'quartz-dark'
    ) {
      return saved;
    }
    if (saved === 'dark') return 'horizon-dark';
    if (saved === 'industrial') return 'quartz-light';
    if (saved === 'light') return 'horizon-light';
  } catch {
    // Ignore storage errors
  }
  return 'horizon-light';
}

function mergeInitialDocMetadata(txs: StockTransaction[]): StockTransaction[] {
  const initialById = new Map(INITIAL_TRANSACTIONS.map((t) => [t.id, t]));
  return txs.map((tx) => {
    const seed = initialById.get(tx.id);
    const derivedCropYear =
      tx.cropYear ||
      (tx.barcode && tx.barcode.length === 21
        ? INITIAL_REFERENCES.crop_year[tx.barcode.slice(9, 11)] ||
          `20${tx.barcode.slice(9, 11)}`
        : undefined) ||
      seed?.cropYear;

    if (!seed) {
      return derivedCropYear ? { ...tx, cropYear: derivedCropYear } : tx;
    }
    return {
      ...tx,
      batchNo: tx.type === 'STOCK_IN' && !tx.lotId ? tx.batchNo : tx.batchNo ?? seed.batchNo,
      lotId: tx.type === 'STOCK_IN' && !tx.lotId ? tx.lotId : tx.lotId ?? seed.lotId,
      fromLocation: tx.fromLocation ?? seed.fromLocation,
      toLocation: tx.toLocation ?? seed.toLocation,
      transferQty: tx.transferQty ?? seed.transferQty,
      poNo: tx.poNo ?? seed.poNo,
      ajuNo: tx.ajuNo ?? seed.ajuNo,
      outflowPurpose: tx.outflowPurpose ?? seed.outflowPurpose,
      docRef: tx.docRef ?? seed.docRef,
      reclaimMeta: tx.reclaimMeta ?? seed.reclaimMeta,
      dustMeta: tx.dustMeta ?? seed.dustMeta,
      cropYear: derivedCropYear,
    };
  });
}

function mergeInitialReferences(stored?: Partial<ReferenceMaps>): ReferenceMaps {
  return {
    origin: { ...INITIAL_REFERENCES.origin, ...(stored?.origin ?? {}) },
    supplier: { ...INITIAL_REFERENCES.supplier, ...(stored?.supplier ?? {}) },
    type: { ...INITIAL_REFERENCES.type, ...(stored?.type ?? {}) },
    crop_year: { ...INITIAL_REFERENCES.crop_year, ...(stored?.crop_year ?? {}) },
  };
}

function mergeSeedItems(stored: StockItem[], mode: AppMode = 'DEMO'): StockItem[] {
  const existingCodes = new Set(stored.map((i) => i.code));
  const missing = INITIAL_ITEMS.filter((i) => !existingCodes.has(i.code)).map((i) =>
    mode === 'LIVE' ? { ...i, stock: 0 } : i
  );
  return [...stored, ...missing];
}

function mergeSeedGrades(stored: MasterGrade[]): MasterGrade[] {
  const existingCodes = new Set(stored.map((g) => g.code.toUpperCase()));
  const missing = INITIAL_GRADES.filter(
    (g) => !existingCodes.has(g.code.toUpperCase())
  );
  return [...stored, ...missing];
}

function nextUniqueId(rows: Array<{ id: number }>, floor = 100): number {
  let maxId = floor;
  for (const r of rows) {
    if (typeof r.id === 'number' && Number.isFinite(r.id) && r.id > maxId) {
      maxId = r.id;
    }
  }
  return maxId + 1;
}

function dedupeNumericIdList<T extends { id: number }>(rows: T[], floor = 100): T[] {
  const seen = new Set<number>();
  let maxId = floor;
  for (const r of rows) {
    if (typeof r.id === 'number' && Number.isFinite(r.id) && r.id > maxId) {
      maxId = r.id;
    }
  }
  return rows.map((r) => {
    if (typeof r.id === 'number' && Number.isFinite(r.id) && !seen.has(r.id)) {
      seen.add(r.id);
      return r;
    }
    maxId += 1;
    seen.add(maxId);
    return { ...r, id: maxId };
  });
}

function buildFreshDemoState(): WmsState {
  return {
    currentUser: null,
    activeWorkspace: 'PRIMARY',
    users: INITIAL_USERS,
    items: INITIAL_ITEMS,
    grades: INITIAL_GRADES,
    references: INITIAL_REFERENCES,
    transactions: INITIAL_TRANSACTIONS,
    auditLogs: INITIAL_AUDIT_LOGS,
    alertSettings: INITIAL_ALERT_SETTINGS,
    interfaceSettings: INITIAL_INTERFACE_SETTINGS,
    rolePermissions: normalizeRolePermissions(),
    wasteRecords: INITIAL_WASTE_RECORDS,
    wasteBoms: INITIAL_WASTE_BOM,
    bomHierarchy: INITIAL_BOM_HIERARCHY,
    secondaryBoms: INITIAL_SECONDARY_BOMS,
    secondaryGrRecords: INITIAL_SECONDARY_GR_RECORDS,
    finishProductCatalog: INITIAL_FINISH_PRODUCT_CATALOG,
    bomUploadMeta: INITIAL_BOM_UPLOAD_META,
    ntmLotMappings: INITIAL_NTM_LOT_MAPPINGS,
    ntmConversionRules: INITIAL_NTM_CONVERSION_RULES,
    ntmWasteRecords: INITIAL_NTM_WASTE_RECORDS,
    ntmBomRatios: INITIAL_NTM_BOM_RATIOS,
    ntmProdGrRecords: INITIAL_NTM_PROD_GR_RECORDS,
    ntmProdGiRecords: INITIAL_NTM_PROD_GI_RECORDS,
    revisionRequests: INITIAL_REVISION_REQUESTS,
    mb51SyncHistory: [],
    mb51AppliedSignatures: [],
    aiSupportReports: [],
  };
}

function buildCleanLiveState(): WmsState {
  return {
    currentUser: null,
    activeWorkspace: 'PRIMARY',
    users: INITIAL_USERS,
    items: INITIAL_ITEMS.map((i) => ({ ...i, stock: 0 })),
    grades: INITIAL_GRADES,
    references: INITIAL_REFERENCES,
    transactions: [],
    auditLogs: [],
    alertSettings: INITIAL_ALERT_SETTINGS,
    interfaceSettings: INITIAL_INTERFACE_SETTINGS,
    rolePermissions: normalizeRolePermissions(),
    wasteRecords: [],
    wasteBoms: INITIAL_WASTE_BOM,
    bomHierarchy: INITIAL_BOM_HIERARCHY,
    secondaryBoms: INITIAL_SECONDARY_BOMS,
    secondaryGrRecords: [],
    finishProductCatalog: INITIAL_FINISH_PRODUCT_CATALOG,
    bomUploadMeta: INITIAL_BOM_UPLOAD_META,
    ntmLotMappings: [],
    ntmConversionRules: INITIAL_NTM_CONVERSION_RULES,
    ntmWasteRecords: [],
    ntmBomRatios: INITIAL_NTM_BOM_RATIOS,
    ntmProdGrRecords: [],
    ntmProdGiRecords: [],
    revisionRequests: [],
    mb51SyncHistory: [],
    mb51AppliedSignatures: [],
    aiSupportReports: [],
  };
}

function loadInitialState(mode: AppMode): WmsState {
  const isLive = mode === 'LIVE';
  try {
    if (!isLive) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    const raw = localStorage.getItem(getStorageKeyForMode(mode));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WmsState>;
      if (parsed && Array.isArray(parsed.items) && Array.isArray(parsed.transactions)) {
        const resolvedWasteBoms = Array.isArray(parsed.wasteBoms)
          ? parsed.wasteBoms
          : INITIAL_WASTE_BOM;
        const resolvedHierarchy = Array.isArray(parsed.bomHierarchy)
          ? parsed.bomHierarchy
          : INITIAL_BOM_HIERARCHY;
        const resolvedSecondaryBoms = mergeSecondaryBoms(parsed.secondaryBoms);
        const resolvedSecondaryGr = Array.isArray(parsed.secondaryGrRecords)
          ? parsed.secondaryGrRecords
          : isLive
          ? []
          : INITIAL_SECONDARY_GR_RECORDS;
        const resolvedNtmLots = Array.isArray(parsed.ntmLotMappings)
          ? parsed.ntmLotMappings
          : isLive
          ? []
          : INITIAL_NTM_LOT_MAPPINGS;
        const resolvedNtmRules = mergeNtmConversionRules(parsed.ntmConversionRules);
        const resolvedNtmWaste = Array.isArray(parsed.ntmWasteRecords)
          ? parsed.ntmWasteRecords
          : isLive
          ? []
          : INITIAL_NTM_WASTE_RECORDS;
        const resolvedNtmBomRatios = mergeNtmBomRatios(parsed.ntmBomRatios);
        const resolvedNtmProdGr = Array.isArray(parsed.ntmProdGrRecords)
          ? parsed.ntmProdGrRecords
          : isLive
          ? []
          : INITIAL_NTM_PROD_GR_RECORDS;
        const resolvedNtmProdGi = Array.isArray(parsed.ntmProdGiRecords)
          ? parsed.ntmProdGiRecords
          : isLive
          ? []
          : INITIAL_NTM_PROD_GI_RECORDS;

        const rawCurrentUser =
          parsed.currentUser && parsed.currentUser.username.toLowerCase() === 'andhikam'
            ? { ...parsed.currentUser, username: 'andhika' }
            : parsed.currentUser;
        const normalizedCurrentUser =
          rawCurrentUser &&
          !LEGACY_DEMO_USERNAMES.has(rawCurrentUser.username.toLowerCase())
            ? {
                ...rawCurrentUser,
                password: '',
                workspaceScope: resolveUserWorkspaceScope(rawCurrentUser),
              }
            : null;
        const requestedWorkspace: ProcessStage =
          parsed.activeWorkspace === 'SECONDARY' ? 'SECONDARY' : 'PRIMARY';
        const safeWorkspace: ProcessStage =
          normalizedCurrentUser && !canUserAccessWorkspace(normalizedCurrentUser, requestedWorkspace)
            ? resolveUserWorkspaceScope(normalizedCurrentUser) === 'SECONDARY'
              ? 'SECONDARY'
              : 'PRIMARY'
            : requestedWorkspace;

        return {
          currentUser: normalizedCurrentUser,
          activeWorkspace: safeWorkspace,
          users: mergeSeedUsers(parsed.users),
          items: mergeSeedItems(parsed.items, mode),
          grades: mergeSeedGrades(parsed.grades ?? INITIAL_GRADES),
          references: mergeInitialReferences(parsed.references),
          transactions: dedupeNumericIdList(
            isLive ? parsed.transactions : mergeInitialDocMetadata(parsed.transactions),
            650
          ),
          auditLogs: dedupeNumericIdList(
            Array.isArray(parsed.auditLogs)
              ? parsed.auditLogs
              : isLive
              ? []
              : INITIAL_AUDIT_LOGS,
            100
          ),
          alertSettings: parsed.alertSettings ?? INITIAL_ALERT_SETTINGS,
          interfaceSettings: {
            sap: {
              ...INITIAL_INTERFACE_SETTINGS.sap,
              ...(parsed.interfaceSettings?.sap ?? {}),
            },
            mes: {
              ...INITIAL_INTERFACE_SETTINGS.mes,
              ...(parsed.interfaceSettings?.mes ?? {}),
            },
            wms: {
              ...INITIAL_INTERFACE_SETTINGS.wms,
              ...(parsed.interfaceSettings?.wms ?? {}),
            },
          },
          rolePermissions: normalizeRolePermissions(parsed.rolePermissions),
          wasteRecords: Array.isArray(parsed.wasteRecords)
            ? parsed.wasteRecords
            : isLive
            ? []
            : INITIAL_WASTE_RECORDS,
          wasteBoms: resolvedWasteBoms,
          bomHierarchy: resolvedHierarchy,
          secondaryBoms: resolvedSecondaryBoms,
          secondaryGrRecords: resolvedSecondaryGr,
          finishProductCatalog: mergeFinishProductCatalog(parsed.finishProductCatalog),
          bomUploadMeta:
            parsed.bomUploadMeta && typeof parsed.bomUploadMeta === 'object'
              ? { ...INITIAL_BOM_UPLOAD_META, ...parsed.bomUploadMeta }
              : INITIAL_BOM_UPLOAD_META,
          ntmLotMappings: resolvedNtmLots,
          ntmConversionRules: resolvedNtmRules,
          ntmWasteRecords: resolvedNtmWaste,
          ntmBomRatios: resolvedNtmBomRatios,
          ntmProdGrRecords: resolvedNtmProdGr,
          ntmProdGiRecords: resolvedNtmProdGi,
          revisionRequests: dedupeNumericIdList(
            Array.isArray(parsed.revisionRequests)
              ? parsed.revisionRequests
              : INITIAL_REVISION_REQUESTS,
            0
          ),
          mb51SyncHistory: Array.isArray(parsed.mb51SyncHistory)
            ? parsed.mb51SyncHistory
            : [],
          mb51AppliedSignatures: Array.isArray(parsed.mb51AppliedSignatures)
            ? parsed.mb51AppliedSignatures
            : [],
          aiSupportReports: Array.isArray(parsed.aiSupportReports)
            ? dedupeNumericIdList(parsed.aiSupportReports, 0)
            : [],
        };
      }
    }
  } catch {
    // Fallback to clean mode seed
  }
  return isLive ? buildCleanLiveState() : buildFreshDemoState();
}

const wmsContextHolder = globalThis as typeof globalThis & {
  __wmsContextSingleton?: React.Context<WmsContextValue | null>;
};

const WmsContext =
  wmsContextHolder.__wmsContextSingleton ??
  (wmsContextHolder.__wmsContextSingleton =
    createContext<WmsContextValue | null>(null));

export function WmsProvider({ children }: { children: React.ReactNode }) {
  const [appMode, setAppModeState] = useState<AppMode>(loadInitialAppMode);
  const [state, setState] = useState<WmsState>(() => loadInitialState(loadInitialAppMode()));
  const [language, setLanguage] = useState<Language>(loadInitialLanguage);
  const [theme, setTheme] = useState<GuiTheme>(loadInitialTheme);

  const latestStateRef = useRef<WmsState>(state);
  latestStateRef.current = state;

  const t = TRANSLATIONS[language];

  useEffect(() => {
    try {
      localStorage.setItem(getStorageKeyForMode(appMode), JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state, appMode]);

  useEffect(() => {
    try {
      localStorage.setItem(APP_MODE_STORAGE_KEY, appMode);
    } catch {
      // Ignore storage errors
    }
  }, [appMode]);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, language);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle(
      'dark',
      theme === 'horizon-dark' || theme === 'quartz-dark'
    );
  }, [theme]);

  const setAppMode = (nextMode: AppMode) => {
    if (nextMode === appMode) return;
    try {
      localStorage.setItem(getStorageKeyForMode(appMode), JSON.stringify(latestStateRef.current));
      localStorage.setItem(APP_MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage errors
    }
    setAppModeState(nextMode);
    setState(loadInitialState(nextMode));
  };

  const resetDemoData = (): ActionResult => {
    if (appMode !== 'DEMO') {
      return {
        ok: false,
        message: t.common.resetDemoOnlyError,
      };
    }
    if (!canAccessMasterSetting(latestStateRef.current.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const fresh = buildFreshDemoState();
    const keepUser = latestStateRef.current.currentUser;
    const keepWs = latestStateRef.current.activeWorkspace;
    try {
      localStorage.setItem(
        DEMO_STORAGE_KEY,
        JSON.stringify({ ...fresh, currentUser: keepUser, activeWorkspace: keepWs })
      );
    } catch {
      // Ignore storage errors
    }
    setState({ ...fresh, currentUser: keepUser, activeWorkspace: keepWs });
    return {
      ok: true,
      message: t.common.resetDemoSuccess,
    };
  };

  const login = (
    username: string,
    password: string,
    workspace: ProcessStage = 'PRIMARY',
    mode?: AppMode
  ): ActionResult => {
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      return { ok: false, message: t.login.errRequired };
    }
    const targetMode: AppMode = mode === 'LIVE' || mode === 'DEMO' ? mode : appMode;
    const modeState =
      targetMode === appMode ? latestStateRef.current : loadInitialState(targetMode);
    const inputDigest = sha256HexSync(password);
    const found = modeState.users.find(
      (u) =>
        u.username.toLowerCase() === cleanUser.toLowerCase() &&
        ((u.credentialDigest && u.credentialDigest === inputDigest) ||
          (u.password.length > 0 && u.password === password))
    );
    if (!found) {
      return { ok: false, message: t.login.errInvalid };
    }
    const targetWorkspace: ProcessStage = workspace === 'SECONDARY' ? 'SECONDARY' : 'PRIMARY';
    const userScope = resolveUserWorkspaceScope(found);
    if (!canUserAccessWorkspace(found, targetWorkspace)) {
      return {
        ok: false,
        message: t.login.errWorkspaceDenied(found.username, userScope, targetWorkspace),
      };
    }
    const normalizedFound: User = { ...found, password: '', workspaceScope: userScope };
    const timestamp = formatNowTimestamp();
    if (targetMode !== appMode) {
      try {
        localStorage.setItem(getStorageKeyForMode(appMode), JSON.stringify(latestStateRef.current));
        localStorage.setItem(APP_MODE_STORAGE_KEY, targetMode);
      } catch {
        // Ignore storage errors
      }
      setAppModeState(targetMode);
    }
    setState({
      ...modeState,
      currentUser: normalizedFound,
      activeWorkspace: targetWorkspace,
      auditLogs: [
        {
          id: nextUniqueId(modeState.auditLogs, 100),
          time: timestamp,
          user: found.username,
          action: 'USER_LOGIN',
          target: `users (${found.role} · ${userScope}) → ${targetMode}/${targetWorkspace}`,
          detail: `User ${found.username} (${userScope}) login WMS [${targetMode}] (${targetWorkspace})`,
        },
        ...modeState.auditLogs,
      ],
    });
    return { ok: true, message: t.login.successLogin(found.username) };
  };

  const setWorkspace = (workspace: ProcessStage) => {
    const target: ProcessStage = workspace === 'SECONDARY' ? 'SECONDARY' : 'PRIMARY';
    setState((prev) => {
      if (prev.currentUser && !canUserAccessWorkspace(prev.currentUser, target)) {
        return prev;
      }
      return {
        ...prev,
        activeWorkspace: target,
      };
    });
  };

  const logout = () => {
    setState((prev) => ({
      ...prev,
      currentUser: null,
    }));
  };

  const isDuplicateCarton = (
    barcode: string,
    cartonNo?: string,
    lotId?: string
  ): boolean => {
    const cleanBarcode = barcode.trim();
    const upperBarcode = cleanBarcode.toUpperCase();
    const cleanLot = (lotId ?? '').trim().toUpperCase();
    if (!cleanBarcode && !cartonNo && !cleanLot) return false;
    if (upperBarcode.startsWith('1ID')) {
      return state.transactions.some(
        (tx) =>
          tx.type === 'MOVE_TO_PRODUCTION' &&
          !tx.reversed &&
          tx.barcode.trim().toUpperCase() === upperBarcode
      );
    }
    return state.transactions.some(
      (tx) =>
        tx.type === 'MOVE_TO_PRODUCTION' &&
        !tx.reversed &&
        ((cleanBarcode && tx.barcode === cleanBarcode) ||
          (cartonNo && cartonNo !== '-' && tx.cartonNo === cartonNo) ||
          (cleanLot && cleanLot !== '-' && (tx.lotId ?? '').trim().toUpperCase() === cleanLot))
    );
  };

  const recordTransaction = (input: RecordTransactionInput): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }

    const isAdjust = input.type === 'ADJUST_ADD' || input.type === 'ADJUST_SUB';
    if (isAdjust && user.role !== 'ADMIN') {
      return {
        ok: false,
        message: t.messages.adjustAdminOnly,
      };
    }

    if (isAdjust && !(input.note ?? '').trim()) {
      return {
        ok: false,
        message: t.messages.adjustNoteRequired,
      };
    }

    const item = state.items.find((i) => i.code === input.itemCode);
    if (!item) {
      return { ok: false, message: t.messages.itemNotFound };
    }

    if (!input.qty || Number.isNaN(input.qty) || input.qty <= 0) {
      return { ok: false, message: t.messages.qtyPositiveRequired };
    }

    const cleanPo = input.poNo?.trim() || '';
    const cleanBl = input.blNo?.trim() || '';
    const effectivePoOrBl = cleanPo || cleanBl;
    const cleanAju = input.ajuNo?.trim() || '';

    if (input.type === 'STOCK_IN') {
      if (!effectivePoOrBl) {
        return { ok: false, message: t.messages.poRequired };
      }
      if (!cleanAju) {
        return { ok: false, message: t.messages.ajuRequired };
      }
    }

    if ((input.isBlockStock || input.requireTmDocs) && (!effectivePoOrBl || !cleanAju)) {
      return { ok: false, message: t.messages.tmPoAjuRequired };
    }

    if (
      input.chamberStartDate &&
      input.chamberEndDate &&
      input.chamberEndDate < input.chamberStartDate
    ) {
      return { ok: false, message: t.messages.invalidDateRange };
    }

    if (
      input.fumigationStartDate &&
      input.fumigationEndDate &&
      input.fumigationEndDate < input.fumigationStartDate
    ) {
      return { ok: false, message: t.messages.invalidDateRange };
    }

    const cleanCropYear = input.cropYear?.trim() || undefined;
    if (
      (input.type === 'STOCK_IN' && isRawMaterial21DigitItem(item) && !cleanCropYear) ||
      (input.type === 'MOVE_TO_PRODUCTION' &&
        input.barcode &&
        input.barcode.trim().length === 21 &&
        !cleanCropYear)
    ) {
      return { ok: false, message: t.messages.cropYearRequired(item.name) };
    }

    const defaultWh: '8000' | '8100' = isDustCategoryItem(item) ? '8100' : '8000';
    const slocBalances = computeSlocBalances(state.transactions, item.code, item.stock, defaultWh);

    let resolvedFromLoc: string | undefined = input.fromLocation?.trim() || undefined;
    let resolvedToLoc: string | undefined = input.toLocation?.trim() || undefined;

    if (input.type === 'STOCK_IN') {
      resolvedFromLoc = undefined;
      const targetSloc = normalizeAnySloc(
        input.toLocation,
        defaultWh === '8100' ? '8100' : 'CHAMBER_1'
      );
      if (targetSloc === '7100') {
        return { ok: false, message: t.messages.invalidTransferLocation };
      }
      if (state.interfaceSettings.wms.enforceChamberC48Limit && isChamberCode(targetSloc)) {
        const occupancy = computeAllChamberOccupancy(state.items, state.transactions)[targetSloc];
        const cap = CHAMBER_CAPACITIES[targetSloc];
        if (occupancy && occupancy.usedKg + input.qty > cap.maxKg) {
          return {
            ok: false,
            message: t.messages.chamberCapacityExceeded(
              formatSlocLabel(targetSloc),
              occupancy.usedKg.toLocaleString('id-ID'),
              cap.maxKg.toLocaleString('id-ID'),
              cap.maxBoxes.toLocaleString('id-ID'),
              input.qty.toLocaleString('id-ID')
            ),
          };
        }
      }
      resolvedToLoc = targetSloc;
    } else if (input.type === 'TRANSFER_WAREHOUSE') {
      const fromSloc = normalizeAnySloc(resolvedFromLoc, 'CHAMBER_1');
      const toSloc = normalizeAnySloc(resolvedToLoc, '8000');
      if (fromSloc === '7100' || toSloc === '7100') {
        return { ok: false, message: t.messages.invalidTransferLocation };
      }
      if (!input.isBlockStock && fromSloc === toSloc) {
        return { ok: false, message: t.messages.invalidTransferSameSloc };
      }
      const availFrom = isChamberCode(fromSloc)
        ? slocBalances.chambers[fromSloc] ?? 0
        : fromSloc === '8100'
        ? slocBalances.warehouse8100
        : slocBalances.warehouse8000;
      const blockedFrom = input.isBlockStock
        ? 0
        : getBlockedKgAtLocation(state.transactions, item.code, fromSloc);
      const unblockedFrom = Number(Math.max(0, availFrom - blockedFrom).toFixed(2));
      if (unblockedFrom < input.qty) {
        return {
          ok: false,
          message:
            blockedFrom > 0
              ? t.messages.blockedStockPreventsOp(
                  formatSlocLabel(fromSloc),
                  item.name,
                  unblockedFrom.toLocaleString('id-ID'),
                  blockedFrom.toLocaleString('id-ID')
                )
              : t.messages.insufficientSlocStock(
                  formatSlocLabel(fromSloc),
                  item.name,
                  availFrom.toLocaleString('id-ID'),
                  input.qty.toLocaleString('id-ID')
                ),
        };
      }
      if (
        state.interfaceSettings.wms.enforceChamberC48Limit &&
        isChamberCode(toSloc) &&
        fromSloc !== toSloc
      ) {
        const occupancy = computeAllChamberOccupancy(state.items, state.transactions)[toSloc];
        const cap = CHAMBER_CAPACITIES[toSloc];
        if (occupancy && occupancy.usedKg + input.qty > cap.maxKg) {
          return {
            ok: false,
            message: t.messages.chamberCapacityExceeded(
              formatSlocLabel(toSloc),
              occupancy.usedKg.toLocaleString('id-ID'),
              cap.maxKg.toLocaleString('id-ID'),
              cap.maxBoxes.toLocaleString('id-ID'),
              input.qty.toLocaleString('id-ID')
            ),
          };
        }
      }
      resolvedFromLoc = fromSloc;
      resolvedToLoc = toSloc;
    } else if (input.type === 'MOVE_TO_PRODUCTION') {
      resolvedFromLoc = resolvedFromLoc || '8000';
      resolvedToLoc = '7100';
    } else if (input.type === 'GOODS_ISSUE_MES') {
      if (!state.interfaceSettings.mes.enabled) {
        return { ok: false, message: t.messages.interfaceMesDisabled };
      }
      resolvedFromLoc = state.interfaceSettings.mes.defaultGiSloc || '7100';
      resolvedToLoc = undefined;
      if (slocBalances.shopFloor7100 < input.qty) {
        return {
          ok: false,
          message: t.messages.insufficientSlocStock(
            formatSlocLabel(resolvedFromLoc),
            item.name,
            slocBalances.shopFloor7100.toLocaleString('id-ID'),
            input.qty.toLocaleString('id-ID')
          ),
        };
      }
    } else if (input.type === 'STOCK_OUT' || input.type === 'ADJUST_SUB') {
      resolvedFromLoc = resolvedFromLoc || defaultWh;
      resolvedToLoc = undefined;
    } else if (input.type === 'ADJUST_ADD') {
      resolvedFromLoc = undefined;
      resolvedToLoc = resolvedToLoc || defaultWh;
    }

    const isTransfer = input.type === 'TRANSFER_WAREHOUSE';
    const isGiMes = input.type === 'GOODS_ISSUE_MES';
    const isInbound = input.type === 'STOCK_IN' || input.type === 'ADJUST_ADD';
    const qtyDelta = isTransfer || isGiMes ? 0 : isInbound ? input.qty : -input.qty;
    const beforeStock = isGiMes ? slocBalances.shopFloor7100 : item.stock;
    const afterStock = isGiMes
      ? Number((slocBalances.shopFloor7100 - input.qty).toFixed(2))
      : Number((item.stock + qtyDelta).toFixed(2));

    if (!isInbound && !isTransfer && !isGiMes && afterStock < 0) {
      return {
        ok: false,
        message: t.messages.insufficientStock(
          item.name,
          item.stock.toLocaleString('id-ID'),
          input.qty.toLocaleString('id-ID')
        ),
      };
    }

    if (
      input.type === 'MOVE_TO_PRODUCTION' ||
      input.type === 'STOCK_OUT' ||
      input.type === 'ADJUST_SUB'
    ) {
      const fromKey = resolvedFromLoc || defaultWh;
      const availAtFrom =
        fromKey === '8000'
          ? slocBalances.warehouse8000
          : fromKey === '8100'
          ? slocBalances.warehouse8100
          : isChamberCode(fromKey)
          ? slocBalances.chambers[fromKey] ?? 0
          : item.stock;
      const blockedAtFrom = getBlockedKgAtLocation(state.transactions, item.code, fromKey);
      const unblockedAtFrom = Number(Math.max(0, availAtFrom - blockedAtFrom).toFixed(2));

      if (unblockedAtFrom < input.qty) {
        return {
          ok: false,
          message:
            blockedAtFrom > 0
              ? t.messages.blockedStockPreventsOp(
                  formatSlocLabel(fromKey),
                  item.name,
                  unblockedAtFrom.toLocaleString('id-ID'),
                  blockedAtFrom.toLocaleString('id-ID')
                )
              : t.messages.insufficientSlocStock(
                  formatSlocLabel(fromKey),
                  item.name,
                  availAtFrom.toLocaleString('id-ID'),
                  input.qty.toLocaleString('id-ID')
                ),
        };
      }
    }

    if (!isInbound && !isTransfer && !isGiMes && cleanCropYear) {
      const cyBalances = computeCropYearBalances(
        state.transactions,
        item.code,
        state.references
      );
      if (cyBalances.length > 0) {
        const matchCy = cyBalances.find((b) => b.cropYear === cleanCropYear);
        const cyAvail = matchCy?.stock ?? 0;
        if (cyAvail < input.qty) {
          return {
            ok: false,
            message: t.messages.insufficientCropYearStock(
              item.name,
              cleanCropYear,
              cyAvail.toLocaleString('id-ID'),
              input.qty.toLocaleString('id-ID')
            ),
          };
        }
      }
    }

    if (
      !isInbound &&
      !isTransfer &&
      !isGiMes &&
      state.alertSettings.blockCriticalStockOut &&
      user.role !== 'ADMIN' &&
      computeStockStatus(afterStock, item.minThreshold) === 'Kritis'
    ) {
      return {
        ok: false,
        message: t.messages.blockedCritical(
          afterStock.toLocaleString('id-ID'),
          item.minThreshold.toLocaleString('id-ID')
        ),
      };
    }

    if (
      input.type === 'MOVE_TO_PRODUCTION' &&
      state.alertSettings.warnDuplicateCarton &&
      !input.allowDuplicateCarton &&
      isDuplicateCarton(input.barcode || '', input.cartonNo, input.lotId)
    ) {
      return {
        ok: false,
        message: t.messages.duplicateCarton(
          input.lotId || input.cartonNo || input.barcode || ''
        ),
      };
    }

    const timestamp = formatNowTimestamp();
    const nextTxId = nextUniqueId(state.transactions, 650);
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    const resolvedBatchNo =
      input.type === 'STOCK_IN' || input.type === 'TRANSFER_WAREHOUSE'
        ? input.batchNo?.trim() || undefined
        : input.batchNo?.trim() || cleanCropYear || undefined;
    const resolvedLotId =
      input.type === 'STOCK_IN' || input.type === 'TRANSFER_WAREHOUSE'
        ? input.lotId?.trim() || undefined
        : input.lotId?.trim() ||
          (input.cartonNo && input.cartonNo !== '-' ? `LOT-${input.cartonNo}` : undefined);

    const newTx: StockTransaction = {
      id: nextTxId,
      time: timestamp,
      type: input.type,
      itemCode: item.code,
      itemName: item.name,
      qtyDelta,
      transferQty: isTransfer || isGiMes ? input.qty : undefined,
      beforeStock,
      afterStock,
      fromLocation: resolvedFromLoc,
      toLocation: resolvedToLoc,
      barcode: input.barcode && input.barcode.trim() ? input.barcode.trim() : '-',
      batchNo: resolvedBatchNo,
      lotId: resolvedLotId,
      cartonNo: input.cartonNo,
      gradeCode: input.gradeCode || item.grade,
      cropYear: cleanCropYear,
      poNo: effectivePoOrBl || undefined,
      blNo: cleanBl || undefined,
      ajuNo: cleanAju || undefined,
      chamberStartDate: input.chamberStartDate || undefined,
      chamberEndDate: input.chamberEndDate || undefined,
      fumigationStartDate: input.fumigationStartDate || undefined,
      fumigationEndDate: input.fumigationEndDate || undefined,
      stuffingDate: input.stuffingDate || undefined,
      actualPeriodStart: input.actualPeriodStart || undefined,
      actualPeriodEnd: input.actualPeriodEnd || undefined,
      isBlockStock: Boolean(input.isBlockStock),
      blockStatus: input.isBlockStock ? 'BLOCKED' : undefined,
      tmDocNo: input.tmDocNo?.trim() || undefined,
      operator: user.username,
      note:
        (input.note ?? '').trim() ||
        (isTransfer && resolvedFromLoc && resolvedToLoc
          ? `${input.isBlockStock ? 'Block Stock / TM: ' : ''}${formatSlocLabel(resolvedFromLoc)} → ${formatSlocLabel(resolvedToLoc)}`
          : isGiMes
          ? `GI Produksi MES dari Shop Floor (7100) · -${input.qty} kg`
          : '-'),
      outflowPurpose: input.type === 'STOCK_OUT' ? input.outflowPurpose : undefined,
      docRef: input.docRef?.trim() || undefined,
      reclaimMeta: input.reclaimMeta,
      dustMeta: input.dustMeta,
    };

    const slocDetail =
      resolvedFromLoc && resolvedToLoc
        ? ` | ${formatSlocLabel(resolvedFromLoc)} -> ${formatSlocLabel(resolvedToLoc)}`
        : resolvedToLoc
        ? ` | SLOC: ${formatSlocLabel(resolvedToLoc)}`
        : resolvedFromLoc
        ? ` | SLOC: ${formatSlocLabel(resolvedFromLoc)}`
        : '';

    const purposeDetail =
      input.type === 'STOCK_OUT' && input.outflowPurpose
        ? ` | Purpose: ${input.outflowPurpose}${input.docRef?.trim() ? ` (${input.docRef.trim()})` : ''}`
        : '';

    const newAudit: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: input.isBlockStock ? 'TM_BLOCK_STOCK' : isGiMes ? 'MES_GI_7100' : 'CREATE_TXN',
      target: `stock_transactions (#${nextTxId})`,
      detail: `${input.type}${purposeDetail} | Item: ${item.code}${slocDetail}${cleanCropYear ? ` | CY: ${cleanCropYear}` : ''}${effectivePoOrBl ? ` | PO/BL: ${effectivePoOrBl}` : ''}${cleanAju ? ` | AJU: ${cleanAju}` : ''} | Qty: ${input.qty} | Saldo: ${beforeStock} -> ${afterStock}`,
    };

    setState((prev) => ({
      ...prev,
      items: isGiMes
        ? prev.items
        : prev.items.map((i) =>
            i.code === item.code ? { ...i, stock: afterStock } : i
          ),
      transactions: [newTx, ...prev.transactions],
      auditLogs: [
        { ...newAudit, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.txRecorded(nextTxId, input.type),
    };
  };

  const recordStockIn = (input: RecordStockInInput): ActionResult => {
    const supplierName = state.references.supplier[input.supplierCode] || input.supplierCode;
    const cleanPo = input.docNo.trim();
    const cleanBl = (input.blNo ?? '').trim();
    const cleanAju = (input.ajuNo ?? '').trim();
    const cleanCy = (input.cropYear ?? '').trim();
    const targetItem = state.items.find((i) => i.code === input.itemCode);
    const fallbackLoc: StorageLocationCode = isDustCategoryItem(targetItem) ? '8100' : 'CHAMBER_1';
    const destSloc = normalizeAnySloc(input.location, fallbackLoc);
    const slocLabel = formatSlocLabel(destSloc);
    const dateSpan =
      input.chamberStartDate || input.chamberEndDate
        ? `Periode: ${input.chamberStartDate || '-'} s/d ${input.chamberEndDate || '-'}`
        : '';
    const combinedNote = [
      cleanPo || cleanBl,
      cleanAju ? `AJU: ${cleanAju}` : '',
      cleanCy ? `CY ${cleanCy}` : '',
      supplierName ? `Supplier: ${supplierName}` : '',
      slocLabel,
      dateSpan,
      input.isBlockStock ? '[BLOCK STOCK]' : '',
      input.note.trim(),
    ]
      .filter(Boolean)
      .join(' · ');

    return recordTransaction({
      type: 'STOCK_IN',
      itemCode: input.itemCode,
      qty: input.qty,
      toLocation: destSloc,
      barcode: '-',
      cropYear: cleanCy || undefined,
      poNo: cleanPo || undefined,
      blNo: cleanBl || undefined,
      ajuNo: cleanAju || undefined,
      chamberStartDate: input.chamberStartDate || undefined,
      chamberEndDate: input.chamberEndDate || undefined,
      isBlockStock: Boolean(input.isBlockStock),
      note: combinedNote,
    });
  };

  const bulkRecordProductionStockIn = (
    rows: BulkProductionStockInRow[],
    sourceFile: string,
    skipDuplicates = true,
    destLocationOverride?: StorageLocationCode | 'AUTO_SAP_SLOC',
    chamberStartDate?: string,
    chamberEndDate?: string
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }

    if (chamberStartDate && chamberEndDate && chamberEndDate < chamberStartDate) {
      return { ok: false, message: t.messages.invalidDateRange };
    }

    const hasSapRows = rows.some((r) => r.sourceSystem === 'SAP');
    const hasMesRows = rows.some((r) => (r.sourceSystem ?? 'MES') === 'MES');
    if (hasSapRows && !state.interfaceSettings.sap.enabled) {
      return { ok: false, message: t.messages.interfaceSapDisabled };
    }
    if (hasMesRows && !state.interfaceSettings.mes.enabled) {
      return { ok: false, message: t.messages.interfaceMesDisabled };
    }

    const useSapSloc = destLocationOverride === 'AUTO_SAP_SLOC';
    const defaultDest: StorageLocationCode =
      destLocationOverride && destLocationOverride !== 'AUTO_SAP_SLOC'
        ? destLocationOverride
        : state.interfaceSettings.wms.defaultWarehouseSloc || '8000';

    if (
      state.interfaceSettings.wms.enforceChamberC48Limit &&
      !useSapSloc &&
      isChamberCode(defaultDest)
    ) {
      const incomingTotal = rows.reduce((s, r) => s + (Number(r.qty) > 0 ? Number(r.qty) : 0), 0);
      const occupancy = computeAllChamberOccupancy(state.items, state.transactions)[defaultDest];
      const cap = CHAMBER_CAPACITIES[defaultDest];
      if (occupancy && occupancy.usedKg + incomingTotal > cap.maxKg) {
        return {
          ok: false,
          message: t.messages.chamberCapacityExceeded(
            formatSlocLabel(defaultDest),
            occupancy.usedKg.toLocaleString('id-ID'),
            cap.maxKg.toLocaleString('id-ID'),
            cap.maxBoxes.toLocaleString('id-ID'),
            incomingTotal.toLocaleString('id-ID')
          ),
        };
      }
    }

    const existingLotSet = new Set<string>();
    for (const tx of state.transactions) {
      if (tx.reversed || tx.type !== 'STOCK_IN') continue;
      const lotKey = (tx.lotId || tx.cartonNo || '').trim().toUpperCase();
      if (lotKey && lotKey !== '-') {
        existingLotSet.add(`${tx.itemCode}::${lotKey}`);
      }
    }

    const nextItems = [...state.items];
    const itemMap = new Map<string, StockItem>();
    nextItems.forEach((item) => itemMap.set(item.code, { ...item }));

    let nextTxId = nextUniqueId(state.transactions, 650);
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    const newTxs: StockTransaction[] = [];
    let addedCount = 0;
    let skippedCount = 0;
    let newItemsCount = 0;
    let totalAddedKg = 0;
    const seenLotInUpload = new Set<string>();

    for (const row of rows) {
      const sapCode = row.sapCode.trim();
      const itemName = row.itemName.trim();
      const batchNo = row.batchNo.trim();
      const lotId = row.lotId.trim();
      const qty = Number(row.qty);
      const rowDest: string = useSapSloc
        ? row.sapStorageLocation?.trim() || row.destinationLocation || '7100'
        : row.destinationLocation || defaultDest;
      const srcTag = row.sourceSystem ?? 'MES';

      if (!sapCode || !itemName || !lotId || !qty || Number.isNaN(qty) || qty <= 0) {
        skippedCount += 1;
        continue;
      }

      const dupKey = `${sapCode}::${lotId.toUpperCase()}`;
      if (skipDuplicates && (existingLotSet.has(dupKey) || seenLotInUpload.has(dupKey))) {
        skippedCount += 1;
        continue;
      }
      seenLotInUpload.add(dupKey);

      let item = itemMap.get(sapCode);
      if (!item) {
        newItemsCount += 1;
        const autoGrade =
          row.category === 'DIET'
            ? 'DIET'
            : row.category === 'TOAST'
            ? 'TOAST'
            : row.category === 'MIX TOB'
            ? 'MIX'
            : row.category === 'CASING FLAVOR'
            ? 'FLV'
            : 'CTR';
        item = {
          code: sapCode,
          name: itemName,
          category: row.category,
          grade: autoGrade,
          stock: 0,
          minThreshold: 500,
          qtyRule: `${srcTag} Primary GR Output (${row.matGroupDesc || row.category})`,
        };
        itemMap.set(sapCode, item);
      }

      const beforeStock = item.stock;
      const afterStock = Number((beforeStock + qty).toFixed(2));
      item.stock = afterStock;

      const sapProcStr = [row.prodProcess, row.prodProcessDesc].filter(Boolean).join(' · ');
      const noteParts = [
        `[${srcTag}]`,
        batchNo ? `Batch ${batchNo}` : '',
        row.ppgNo ? `PPG ${row.ppgNo}` : '',
        `Lot ${lotId}`,
        row.workOrder ? `Order ${row.workOrder}` : '',
        row.operationId ? `(${row.operationId})` : '',
        row.sapStatus ? `STS ${row.sapStatus}` : '',
        `SLOC ${formatSlocLabel(rowDest)}`,
      ].filter(Boolean);

      const txTime = row.workDate?.trim() || formatNowTimestamp();

      newTxs.push({
        id: nextTxId,
        time: txTime,
        type: 'STOCK_IN',
        itemCode: sapCode,
        itemName: item.name,
        qtyDelta: Number(qty.toFixed(2)),
        beforeStock,
        afterStock,
        toLocation: rowDest,
        barcode: lotId,
        batchNo: batchNo || undefined,
        lotId,
        cartonNo: lotId,
        gradeCode: item.grade,
        poNo: row.poNo?.trim() || row.workOrder?.trim() || undefined,
        blNo: row.blNo?.trim() || undefined,
        ajuNo: row.ajuNo?.trim() || undefined,
        ppgNo: row.ppgNo?.trim() || undefined,
        sapProcess: sapProcStr || undefined,
        machineGroup: row.operationId || row.machineGroup || undefined,
        matGroupDesc: row.matGroupDesc || undefined,
        processStage: row.processStage ?? 'PRIMARY',
        chamberStartDate: row.chamberStartDate || chamberStartDate || undefined,
        chamberEndDate: row.chamberEndDate || chamberEndDate || undefined,
        operator: user.username,
        note: noteParts.join(' · '),
      });

      nextTxId += 1;
      addedCount += 1;
      totalAddedKg = Number((totalAddedKg + qty).toFixed(2));
    }

    if (addedCount === 0) {
      return {
        ok: false,
        message: t.messages.bulkProdStockSaved(0, skippedCount, '0', 0),
      };
    }

    const updatedItems = Array.from(itemMap.values());
    const timestamp = formatNowTimestamp();

    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: 'BULK_PROD_STOCK_IN',
      target: `stock_transactions (${sourceFile})`,
      detail: `Excel Production Output Stock In (${formatSlocLabel(defaultDest)}): +${addedCount} lots (${totalAddedKg.toLocaleString(
        'id-ID'
      )} kg), ${newItemsCount} new SAP items, ${skippedCount} skipped`,
    };

    const mergedTxs = [...newTxs.reverse(), ...state.transactions].sort((a, b) => {
      const cmp = b.time.localeCompare(a.time);
      return cmp !== 0 ? cmp : b.id - a.id;
    });

    setState((prev) => ({
      ...prev,
      items: updatedItems,
      transactions: mergedTxs,
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.bulkProdStockSaved(
        addedCount,
        skippedCount,
        totalAddedKg.toLocaleString('id-ID'),
        newItemsCount
      ),
    };
  };

  const bulkRecordMesGiFrom7100 = (
    rows: BulkMesGiRow[],
    sourceFile: string
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }
    if (rows.length === 0) {
      return { ok: false, message: t.messages.qtyPositiveRequired };
    }

    if (!state.interfaceSettings.mes.enabled || !state.interfaceSettings.mes.allowGiBatchUpload) {
      return { ok: false, message: t.messages.interfaceMesDisabled };
    }
    const giSloc = state.interfaceSettings.mes.defaultGiSloc || '7100';
    const useWoBarcode = state.interfaceSettings.mes.autoTagWoBarcode;

    const reqByCode = new Map<string, number>();
    for (const r of rows) {
      const code = r.sapCode.trim();
      const q = Number(r.qty);
      if (!code || !q || Number.isNaN(q) || q <= 0) continue;
      reqByCode.set(code, Number(((reqByCode.get(code) ?? 0) + q).toFixed(2)));
    }
    if (reqByCode.size === 0) {
      return { ok: false, message: t.messages.qtyPositiveRequired };
    }

    const itemMap = new Map<string, StockItem>(state.items.map((i) => [i.code, i]));
    const live7100Map = new Map<string, number>();
    for (const [code, reqQty] of reqByCode.entries()) {
      const item = itemMap.get(code);
      if (!item) {
        return { ok: false, message: `${t.messages.itemNotFound} (${code})` };
      }
      const sloc = computeSlocBalances(
        state.transactions,
        code,
        item.stock,
        isDustCategoryItem(item) ? '8100' : '8000'
      );
      if (sloc.shopFloor7100 < reqQty) {
        return {
          ok: false,
          message: t.messages.insufficientSlocStock(
            formatSlocLabel(giSloc),
            item.name,
            sloc.shopFloor7100.toLocaleString('id-ID'),
            reqQty.toLocaleString('id-ID')
          ),
        };
      }
      live7100Map.set(code, sloc.shopFloor7100);
    }

    let nextTxId = nextUniqueId(state.transactions, 650);
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    const newTxs: StockTransaction[] = [];
    let count = 0;
    let totalGiKg = 0;

    for (const r of rows) {
      const code = r.sapCode.trim();
      const q = Number(r.qty);
      if (!code || !q || Number.isNaN(q) || q <= 0) continue;
      const item = itemMap.get(code)!;
      const before7100 = live7100Map.get(code) ?? 0;
      const after7100 = Number((before7100 - q).toFixed(2));
      live7100Map.set(code, after7100);

      const txTime =
        r.giDate && /^\d{4}-\d{2}-\d{2}/.test(r.giDate.trim())
          ? r.giDate.trim().length === 10
            ? `${r.giDate.trim()} 14:00`
            : r.giDate.trim()
          : formatNowTimestamp();

      newTxs.push({
        id: nextTxId++,
        time: txTime,
        type: 'GOODS_ISSUE_MES',
        itemCode: item.code,
        itemName: item.name,
        qtyDelta: 0,
        transferQty: Number(q.toFixed(2)),
        beforeStock: before7100,
        afterStock: after7100,
        fromLocation: giSloc,
        barcode: useWoBarcode && r.workOrder?.trim() ? `MES-${r.workOrder.trim()}` : 'MES-GI',
        batchNo: r.batchNo?.trim() || undefined,
        lotId: r.lotId?.trim() || undefined,
        gradeCode: item.grade,
        poNo: r.workOrder?.trim() || undefined,
        operator: user.username,
        note: `GI Produksi MES (${r.workOrder || 'MES'}) · Terpakai ${q} kg dari ${giSloc}${r.note ? ` · ${r.note}` : ''}`,
      });
      count += 1;
      totalGiKg = Number((totalGiKg + q).toFixed(2));
    }

    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: formatNowTimestamp(),
      user: user.username,
      action: 'BULK_MES_GI_7100',
      target: `stock_transactions (${sourceFile})`,
      detail: `MES Goods Issue (7100): ${count} lines (${totalGiKg.toLocaleString('id-ID')} kg consumed from 7100)`,
    };

    const mergedTxs = [...newTxs.reverse(), ...state.transactions].sort((a, b) => {
      const cmp = b.time.localeCompare(a.time);
      return cmp !== 0 ? cmp : b.id - a.id;
    });

    setState((prev) => ({
      ...prev,
      transactions: mergedTxs,
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.mesGiSaved(count, totalGiKg.toLocaleString('id-ID')),
    };
  };

  const bulkRecordReclaimStockIn = (
    rows: BulkReclaimStockInRow[],
    sourceFile: string,
    toLocation: StorageLocationCode = '8000',
    skipDuplicates = true
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }

    const existingBarcodeSet = new Set<string>();
    for (const tx of state.transactions) {
      if (tx.reversed || tx.type !== 'STOCK_IN') continue;
      const b = tx.barcode.trim().toUpperCase();
      if (b && b !== '-') {
        existingBarcodeSet.add(`${tx.itemCode}::${b}`);
      }
    }

    const nextItems = [...state.items];
    const itemMap = new Map<string, StockItem>();
    nextItems.forEach((item) => itemMap.set(item.code, { ...item }));

    let nextTxId = nextUniqueId(state.transactions, 650);
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    const newTxs: StockTransaction[] = [];
    let addedCount = 0;
    let skippedCount = 0;
    let newItemsCount = 0;
    let totalAddedKg = 0;
    const seenInUpload = new Set<string>();
    const destLoc = toLocation === '7100' ? '8000' : toLocation;

    for (const row of rows) {
      const barcodeId = row.barcodeId.trim().toUpperCase();
      const reclaimCode = row.reclaimCode.trim();
      const reclaimName = row.reclaimName.trim();
      const qty = Number(row.weight);

      if (!barcodeId || !reclaimCode || !reclaimName || !qty || Number.isNaN(qty) || qty <= 0) {
        skippedCount += 1;
        continue;
      }

      const dupKey = `${reclaimCode}::${barcodeId}`;
      if (skipDuplicates && (existingBarcodeSet.has(dupKey) || seenInUpload.has(dupKey))) {
        skippedCount += 1;
        continue;
      }
      seenInUpload.add(dupKey);

      let item = itemMap.get(reclaimCode);
      if (!item) {
        newItemsCount += 1;
        item = {
          code: reclaimCode,
          name: reclaimName,
          category: 'RECLAIM',
          grade: 'RCM',
          stock: 0,
          minThreshold: 200,
          qtyRule: 'Barcode Reclaim 29-Digit (8000 → 7100)',
        };
        itemMap.set(reclaimCode, item);
      }

      const beforeStock = item.stock;
      const afterStock = Number((beforeStock + qty).toFixed(2));
      item.stock = afterStock;

      const cartonSeq = extractCartonFromReclaimBarcode(barcodeId);
      const packCompact = (row.packingDate || '').replace(/-/g, '').slice(2, 8) || '261206';
      const lotId = `RCM-${packCompact}-${cartonSeq}`;
      const txTime =
        row.packingDate && /^\d{4}-\d{2}-\d{2}$/.test(row.packingDate.trim())
          ? `${row.packingDate.trim()} 08:00`
          : formatNowTimestamp();

      newTxs.push({
        id: nextTxId,
        time: txTime,
        type: 'STOCK_IN',
        itemCode: reclaimCode,
        itemName: item.name,
        qtyDelta: Number(qty.toFixed(2)),
        beforeStock,
        afterStock,
        toLocation: destLoc,
        barcode: barcodeId,
        batchNo: row.packingDate || undefined,
        lotId,
        cartonNo: cartonSeq,
        gradeCode: item.grade,
        operator: user.username,
        note: [
          `Reclaim In (${destLoc})`,
          row.finishedGoodsCode ? `FG ${row.finishedGoodsCode}` : '',
          row.cutRagCode ? `CutRag ${row.cutRagCode}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        reclaimMeta: {
          finishedGoodsCode: row.finishedGoodsCode || undefined,
          finishedGoodsName: row.finishedGoodsName || undefined,
          cutRagCode: row.cutRagCode || undefined,
          cutRagName: row.cutRagName || undefined,
          packingDate: row.packingDate || undefined,
          bestBeforeDate: row.bestBeforeDate || undefined,
          cutWidth: row.cutWidth || undefined,
          specialLeaf: row.specialLeaf || undefined,
          wipType: row.wipType || undefined,
          expiredDate: row.expiredDate || undefined,
          createDate: row.createDate || undefined,
          masterData: row.masterData || undefined,
        },
      });

      nextTxId += 1;
      addedCount += 1;
      totalAddedKg = Number((totalAddedKg + qty).toFixed(2));
    }

    if (addedCount === 0) {
      return {
        ok: false,
        message: t.messages.bulkReclaimStockSaved(0, skippedCount, '0', 0),
      };
    }

    const updatedItems = Array.from(itemMap.values());
    const timestamp = formatNowTimestamp();
    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: 'BULK_RECLAIM_STOCK_IN',
      target: `stock_transactions (${sourceFile})`,
      detail: `Excel Reclaim Stock In (${formatSlocLabel(destLoc)}): +${addedCount} box (${totalAddedKg.toLocaleString(
        'id-ID'
      )} kg), ${newItemsCount} new SAP items, ${skippedCount} skipped`,
    };

    const mergedTxs = [...newTxs.reverse(), ...state.transactions].sort((a, b) => {
      const cmp = b.time.localeCompare(a.time);
      return cmp !== 0 ? cmp : b.id - a.id;
    });

    setState((prev) => ({
      ...prev,
      items: updatedItems,
      transactions: mergedTxs,
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.bulkReclaimStockSaved(
        addedCount,
        skippedCount,
        totalAddedKg.toLocaleString('id-ID'),
        newItemsCount
      ),
    };
  };

  const bulkDispatchReclaimTo7100 = (
    cartons: ReclaimDispatchCarton[],
    lineNote: string
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }
    if (cartons.length === 0) {
      return { ok: false, message: t.messages.qtyPositiveRequired };
    }

    const alreadyMoved = new Set<string>();
    for (const tx of state.transactions) {
      if (tx.reversed || tx.type !== 'MOVE_TO_PRODUCTION') continue;
      const b = tx.barcode.trim().toUpperCase();
      if (b && b !== '-') alreadyMoved.add(b);
    }

    const itemMap = new Map<string, StockItem>();
    state.items.forEach((item) => itemMap.set(item.code, { ...item }));

    // Group qty requested per reclaim item to validate 8000 balance
    const requestedByCode = new Map<string, number>();
    for (const c of cartons) {
      const bKey = c.barcodeId.trim().toUpperCase();
      if (alreadyMoved.has(bKey)) {
        return {
          ok: false,
          message: t.messages.reclaimAlreadyMoved(c.barcodeId),
        };
      }
      requestedByCode.set(
        c.reclaimCode,
        Number(((requestedByCode.get(c.reclaimCode) ?? 0) + c.qty).toFixed(2))
      );
    }

    for (const [code, reqQty] of requestedByCode.entries()) {
      const item = itemMap.get(code);
      if (!item) {
        return { ok: false, message: t.messages.itemNotFound };
      }
      const sloc = computeSlocBalances(state.transactions, code, item.stock);
      if (sloc.warehouse8000 < reqQty) {
        return {
          ok: false,
          message: t.messages.insufficientSlocStock(
            formatSlocLabel('8000'),
            item.name,
            sloc.warehouse8000.toLocaleString('id-ID'),
            reqQty.toLocaleString('id-ID')
          ),
        };
      }
      const afterStock = Number((item.stock - reqQty).toFixed(2));
      if (
        state.alertSettings.blockCriticalStockOut &&
        user.role !== 'ADMIN' &&
        computeStockStatus(afterStock, item.minThreshold) === 'Kritis'
      ) {
        return {
          ok: false,
          message: t.messages.blockedCritical(
            afterStock.toLocaleString('id-ID'),
            item.minThreshold.toLocaleString('id-ID')
          ),
        };
      }
    }

    const timestamp = formatNowTimestamp();
    let nextTxId = nextUniqueId(state.transactions, 650);
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    const cleanNote = lineNote.trim() || 'Reclaim 8000 → Shop Floor (7100)';
    const newTxs: StockTransaction[] = [];
    let totalMovedKg = 0;

    for (const c of cartons) {
      const item = itemMap.get(c.reclaimCode)!;
      const beforeStock = item.stock;
      const afterStock = Number((beforeStock - c.qty).toFixed(2));
      item.stock = afterStock;
      totalMovedKg = Number((totalMovedKg + c.qty).toFixed(2));

      newTxs.push({
        id: nextTxId++,
        time: timestamp,
        type: 'MOVE_TO_PRODUCTION',
        itemCode: item.code,
        itemName: item.name,
        qtyDelta: -Number(c.qty.toFixed(2)),
        beforeStock,
        afterStock,
        fromLocation: '8000',
        toLocation: '7100',
        barcode: c.barcodeId.trim().toUpperCase(),
        batchNo: c.batchNo,
        lotId: c.lotId,
        cartonNo: c.cartonNo || extractCartonFromReclaimBarcode(c.barcodeId),
        gradeCode: item.grade,
        operator: user.username,
        note: `${cleanNote}${c.reclaimMeta?.cutRagCode ? ` · CutRag ${c.reclaimMeta.cutRagCode}` : ''}`,
        reclaimMeta: c.reclaimMeta,
      });
    }

    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: 'DISPATCH_RECLAIM_7100',
      target: `stock_transactions (${cartons.length} box)`,
      detail: `Reclaim 8000 -> 7100: ${cartons.length} karton (${totalMovedKg.toLocaleString(
        'id-ID'
      )} kg) | ${cleanNote}`,
    };

    const mergedTxs = [...newTxs.reverse(), ...state.transactions].sort((a, b) => {
      const cmp = b.time.localeCompare(a.time);
      return cmp !== 0 ? cmp : b.id - a.id;
    });

    setState((prev) => ({
      ...prev,
      items: Array.from(itemMap.values()),
      transactions: mergedTxs,
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.reclaimDispatchSaved(
        cartons.length,
        totalMovedKg.toLocaleString('id-ID')
      ),
    };
  };

  const bulkRecordDustStockIn = (
    rows: BulkDustStockInRow[],
    sourceFile: string,
    toLocation?: StorageLocationCode,
    skipDuplicates = true
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }

    const existingBarcodeSet = new Set<string>();
    for (const tx of state.transactions) {
      if (tx.reversed || tx.type !== 'STOCK_IN') continue;
      const b = tx.barcode.trim().toUpperCase();
      if (b && b !== '-') {
        existingBarcodeSet.add(`${tx.itemCode}::${b}`);
      }
    }

    const nextItems = [...state.items];
    const itemMap = new Map<string, StockItem>();
    nextItems.forEach((item) => itemMap.set(item.code, { ...item }));

    let nextTxId = nextUniqueId(state.transactions, 650);
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    const newTxs: StockTransaction[] = [];
    let addedCount = 0;
    let skippedCount = 0;
    let newItemsCount = 0;
    let totalAddedKg = 0;
    const seenInUpload = new Set<string>();
    const fallbackDustLoc = state.interfaceSettings.wms.defaultDustSloc || '8100';
    const destLoc =
      !toLocation || toLocation === '7100' ? fallbackDustLoc : toLocation;

    for (const row of rows) {
      const barcodeId = row.barcodeId.trim().toUpperCase();
      const materialId = row.materialId.trim();
      const materialName = row.materialName.trim();
      const qty = Number(row.weight);

      if (!barcodeId || !materialId || !materialName || !qty || Number.isNaN(qty) || qty <= 0) {
        skippedCount += 1;
        continue;
      }

      const dupKey = `${materialId}::${barcodeId}`;
      if (skipDuplicates && (existingBarcodeSet.has(dupKey) || seenInUpload.has(dupKey))) {
        skippedCount += 1;
        continue;
      }
      seenInUpload.add(dupKey);

      let item = itemMap.get(materialId);
      if (!item) {
        newItemsCount += 1;
        item = {
          code: materialId,
          name: materialName,
          category: 'DUST',
          grade: 'DST',
          stock: 0,
          minThreshold: 200,
          qtyRule: 'Gudang Dust/Scrap 8100 (29-Digit / Aktual Periode)',
        };
        itemMap.set(materialId, item);
      }

      const beforeStock = item.stock;
      const afterStock = Number((beforeStock + qty).toFixed(2));
      item.stock = afterStock;

      const boxSeq = row.isActualPeriod
        ? 'ACT'
        : extractBoxSeqFromDustBarcode(barcodeId);
      const packCompact = (row.packingDate || row.endDate || '').replace(/-/g, '').slice(2, 8) || '261210';
      const lotId = row.isActualPeriod ? `DST-ACT-${packCompact}` : `DST-${packCompact}-${boxSeq}`;
      const refDate = row.endDate || row.packingDate;
      const txTime =
        refDate && /^\d{4}-\d{2}-\d{2}$/.test(refDate.trim())
          ? `${refDate.trim()} 08:00`
          : formatNowTimestamp();
      const periodNote = row.isActualPeriod
        ? `Dust Aktual Periode (${row.startDate || '-'} s/d ${row.endDate || '-'} = ${qty} kg) → ${formatSlocLabel(destLoc)}`
        : `Dust Label Print In (${destLoc}) · ${row.materialType || 'SCRAP'} ${materialId}`;

      newTxs.push({
        id: nextTxId++,
        time: txTime,
        type: 'STOCK_IN',
        itemCode: materialId,
        itemName: item.name,
        qtyDelta: Number(qty.toFixed(2)),
        beforeStock,
        afterStock,
        toLocation: destLoc,
        barcode: barcodeId,
        batchNo: row.isActualPeriod
          ? `${row.startDate || ''}..${row.endDate || ''}`
          : row.packingDate || undefined,
        lotId,
        cartonNo: boxSeq,
        gradeCode: item.grade,
        processStage: 'SECONDARY',
        actualPeriodStart: row.startDate || undefined,
        actualPeriodEnd: row.endDate || undefined,
        operator: user.username,
        note: periodNote,
        dustMeta: {
          unit: row.unit || 'kg',
          materialType: row.materialType || 'SCRAP',
          packingDate: row.packingDate || row.endDate || undefined,
          bestBeforeDate: row.bestBeforeDate || addMonthsIso(row.packingDate || row.endDate || '', 6) || undefined,
          startDate: row.startDate || undefined,
          endDate: row.endDate || undefined,
          isActualPeriod: Boolean(row.isActualPeriod),
        },
      });

      addedCount += 1;
      totalAddedKg = Number((totalAddedKg + qty).toFixed(2));
    }

    if (addedCount === 0) {
      return {
        ok: false,
        message: t.messages.bulkDustStockSaved(0, skippedCount, '0', 0),
      };
    }

    const updatedItems = Array.from(itemMap.values());
    const timestamp = formatNowTimestamp();
    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: 'BULK_DUST_STOCK_IN',
      target: `stock_transactions (${sourceFile})`,
      detail: `Dust Stock In (${formatSlocLabel(destLoc)}): +${addedCount} entries (${totalAddedKg.toLocaleString(
        'id-ID'
      )} kg), ${newItemsCount} new SAP items, ${skippedCount} skipped`,
    };

    const mergedTxs = [...newTxs.reverse(), ...state.transactions].sort((a, b) => {
      const cmp = b.time.localeCompare(a.time);
      return cmp !== 0 ? cmp : b.id - a.id;
    });

    setState((prev) => ({
      ...prev,
      items: updatedItems,
      transactions: mergedTxs,
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.bulkDustStockSaved(
        addedCount,
        skippedCount,
        totalAddedKg.toLocaleString('id-ID'),
        newItemsCount
      ),
    };
  };

  const bulkStockOutDustCartons = (
    cartons: DustStockOutCarton[],
    purpose: StockOutPurpose,
    docRef: string,
    note: string
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }
    if (cartons.length === 0) {
      return { ok: false, message: t.messages.qtyPositiveRequired };
    }

    const alreadyOut = new Set<string>();
    for (const tx of state.transactions) {
      if (tx.reversed) continue;
      if (tx.type === 'STOCK_OUT' || tx.type === 'MOVE_TO_PRODUCTION') {
        const b = tx.barcode.trim().toUpperCase();
        if (b && b !== '-') alreadyOut.add(b);
      }
    }

    const itemMap = new Map<string, StockItem>();
    state.items.forEach((item) => itemMap.set(item.code, { ...item }));

    const requestedByCode = new Map<string, number>();
    for (const c of cartons) {
      const bKey = c.barcodeId.trim().toUpperCase();
      if (alreadyOut.has(bKey)) {
        return {
          ok: false,
          message: t.messages.dustAlreadyOut(c.barcodeId),
        };
      }
      requestedByCode.set(
        c.materialId,
        Number(((requestedByCode.get(c.materialId) ?? 0) + c.qty).toFixed(2))
      );
    }

    for (const [code, reqQty] of requestedByCode.entries()) {
      const item = itemMap.get(code);
      if (!item) {
        return { ok: false, message: t.messages.itemNotFound };
      }
      const sloc = computeSlocBalances(state.transactions, code, item.stock, '8100');
      const blocked8100 = getBlockedKgAtLocation(state.transactions, code, '8100');
      const avail8100 = Number(Math.max(0, sloc.warehouse8100 - blocked8100).toFixed(2));
      if (avail8100 < reqQty) {
        return {
          ok: false,
          message: t.messages.insufficientSlocStock(
            formatSlocLabel('8100'),
            item.name,
            avail8100.toLocaleString('id-ID'),
            reqQty.toLocaleString('id-ID')
          ),
        };
      }
      const afterStock = Number((item.stock - reqQty).toFixed(2));
      if (
        state.alertSettings.blockCriticalStockOut &&
        user.role !== 'ADMIN' &&
        computeStockStatus(afterStock, item.minThreshold) === 'Kritis'
      ) {
        return {
          ok: false,
          message: t.messages.blockedCritical(
            afterStock.toLocaleString('id-ID'),
            item.minThreshold.toLocaleString('id-ID')
          ),
        };
      }
    }

    const timestamp = formatNowTimestamp();
    let nextTxId = nextUniqueId(state.transactions, 650);
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    const cleanDoc = docRef.trim();
    const cleanNote =
      note.trim() ||
      `${purpose === 'SALES' ? 'Sales Dust 8100' : purpose === 'DISPOSE' ? 'Dispose Dust 8100' : 'Outflow Dust 8100'}${
        cleanDoc ? ` (${cleanDoc})` : ''
      }`;
    const newTxs: StockTransaction[] = [];
    let totalOutKg = 0;

    for (const c of cartons) {
      const item = itemMap.get(c.materialId)!;
      const beforeStock = item.stock;
      const afterStock = Number((beforeStock - c.qty).toFixed(2));
      item.stock = afterStock;
      totalOutKg = Number((totalOutKg + c.qty).toFixed(2));

      const bKey = c.barcodeId.trim().toUpperCase();
      const boxSeq = extractBoxSeqFromDustBarcode(bKey);
      const packCompact = (c.packingDate || '').replace(/-/g, '').slice(2, 8) || '260302';

      newTxs.push({
        id: nextTxId++,
        time: timestamp,
        type: 'STOCK_OUT',
        itemCode: item.code,
        itemName: item.name,
        qtyDelta: -Number(c.qty.toFixed(2)),
        beforeStock,
        afterStock,
        fromLocation: '8100',
        barcode: bKey,
        batchNo: c.packingDate || undefined,
        lotId: `DST-${packCompact}-${boxSeq}`,
        cartonNo: boxSeq,
        gradeCode: item.grade,
        operator: user.username,
        outflowPurpose: purpose,
        docRef: cleanDoc || undefined,
        note: cleanNote,
        dustMeta: c.dustMeta,
      });
    }

    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: 'STOCK_OUT_DUST_CARTONS',
      target: `stock_transactions (${cartons.length} box · 8100)`,
      detail: `Dust Stock Out 8100 (${purpose}): ${cartons.length} box (${totalOutKg.toLocaleString(
        'id-ID'
      )} kg)${cleanDoc ? ` | Doc: ${cleanDoc}` : ''} | ${cleanNote}`,
    };

    const mergedTxs = [...newTxs.reverse(), ...state.transactions].sort((a, b) => {
      const cmp = b.time.localeCompare(a.time);
      return cmp !== 0 ? cmp : b.id - a.id;
    });

    setState((prev) => ({
      ...prev,
      items: Array.from(itemMap.values()),
      transactions: mergedTxs,
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.dustOutSaved(
        cartons.length,
        totalOutKg.toLocaleString('id-ID'),
        purpose
      ),
    };
  };

  const toggleBlockStockStatus = (
    txId: number,
    action: 'BLOCK' | 'RELEASE',
    poOrBl?: string,
    ajuNo?: string
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }
    const targetTx = state.transactions.find((tx) => tx.id === txId);
    if (!targetTx || targetTx.reversed) {
      return { ok: false, message: t.messages.voidTxNotFound };
    }
    const effectivePo = (poOrBl ?? targetTx.poNo ?? targetTx.blNo ?? '').trim();
    const effectiveAju = (ajuNo ?? targetTx.ajuNo ?? '').trim();
    if (!effectivePo || !effectiveAju) {
      return { ok: false, message: t.messages.tmPoAjuRequired };
    }

    const nextStatus: 'BLOCKED' | 'RELEASED' = action === 'BLOCK' ? 'BLOCKED' : 'RELEASED';
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    const timestamp = formatNowTimestamp();

    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: action === 'BLOCK' ? 'BLOCK_STOCK_TM' : 'RELEASE_BLOCK_STOCK_TM',
      target: `stock_transactions (#${txId})`,
      detail: `${nextStatus} batch ${targetTx.itemCode} (${targetTx.itemName}) | PO/BL: ${effectivePo} | AJU: ${effectiveAju}`,
    };

    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((tx) =>
        tx.id === txId
          ? {
              ...tx,
              isBlockStock: true,
              blockStatus: nextStatus,
              poNo: effectivePo,
              ajuNo: effectiveAju,
            }
          : tx
      ),
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.blockStatusUpdated(txId, nextStatus),
    };
  };

  const reverseTransaction = (txId: number, reason: string): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role !== 'ADMIN') {
      return {
        ok: false,
        message: t.messages.voidAdminOnly,
      };
    }
    const cleanReason = reason.trim();
    if (!cleanReason) {
      return {
        ok: false,
        message: t.messages.voidReasonRequired,
      };
    }

    const targetTx = state.transactions.find((tx) => tx.id === txId);
    if (!targetTx) {
      return { ok: false, message: t.messages.voidTxNotFound };
    }
    if (targetTx.reversed) {
      return { ok: false, message: t.messages.voidAlreadyReversed(txId) };
    }

    const item = state.items.find((i) => i.code === targetTx.itemCode);
    if (!item) {
      return { ok: false, message: t.messages.itemNotFound };
    }

    const timestamp = formatNowTimestamp();
    const nextTxId = nextUniqueId(state.transactions, 650);
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    if (targetTx.type === 'GOODS_ISSUE_MES') {
      const qtyRestored = Math.abs(targetTx.transferQty ?? targetTx.qtyDelta);
      const sloc = computeSlocBalances(
        state.transactions,
        item.code,
        item.stock,
        isDustCategoryItem(item) ? '8100' : '8000'
      );
      const reversalTx: StockTransaction = {
        id: nextTxId,
        time: timestamp,
        type: 'ADJUST_ADD',
        itemCode: item.code,
        itemName: item.name,
        qtyDelta: 0,
        transferQty: qtyRestored,
        beforeStock: sloc.shopFloor7100,
        afterStock: Number((sloc.shopFloor7100 + qtyRestored).toFixed(2)),
        toLocation: '7100',
        barcode: targetTx.barcode,
        batchNo: targetTx.batchNo,
        lotId: targetTx.lotId,
        gradeCode: targetTx.gradeCode,
        operator: user.username,
        note: `Void GI MES #${targetTx.id} (kembalikan ${qtyRestored} kg ke 7100): ${cleanReason}`,
      };
      const auditEntry: AuditLogEntry = {
        id: nextAuditId,
        time: timestamp,
        user: user.username,
        action: 'VOID_TXN',
        target: `stock_transactions (#${targetTx.id} -> #${nextTxId})`,
        detail: `Reversal GOODS_ISSUE_MES ${qtyRestored} kg returned to Shop Floor (7100) | Reason: ${cleanReason}`,
      };
      setState((prev) => ({
        ...prev,
        transactions: [
          reversalTx,
          ...prev.transactions.map((tx) =>
            tx.id === txId ? { ...tx, reversed: true, reversedById: nextTxId } : tx
          ),
        ],
        auditLogs: [
          { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
          ...prev.auditLogs,
        ],
      }));
      return { ok: true, message: t.messages.voidRecorded(targetTx.id, nextTxId) };
    }

    if (targetTx.type === 'TRANSFER_WAREHOUSE') {
      const qtyMoved = Math.abs(targetTx.transferQty ?? targetTx.qtyDelta);
      const fromSloc = targetTx.toLocation || '8000';
      const toSloc = targetTx.fromLocation || 'CHAMBER_1';
      const sloc = computeSlocBalances(state.transactions, item.code, item.stock, isDustCategoryItem(item) ? '8100' : '8000');
      const availFrom =
        fromSloc === '8000'
          ? sloc.warehouse8000
          : fromSloc === '8100'
          ? sloc.warehouse8100
          : isChamberCode(fromSloc)
          ? sloc.chambers[fromSloc] ?? 0
          : 0;
      if (availFrom < qtyMoved) {
        return {
          ok: false,
          message: t.messages.insufficientSlocStock(
            formatSlocLabel(fromSloc),
            item.name,
            availFrom.toLocaleString('id-ID'),
            qtyMoved.toLocaleString('id-ID')
          ),
        };
      }

      const reversalTx: StockTransaction = {
        id: nextTxId,
        time: timestamp,
        type: 'TRANSFER_WAREHOUSE',
        itemCode: item.code,
        itemName: item.name,
        qtyDelta: 0,
        transferQty: qtyMoved,
        beforeStock: item.stock,
        afterStock: item.stock,
        fromLocation: fromSloc,
        toLocation: toSloc,
        barcode: targetTx.barcode,
        gradeCode: targetTx.gradeCode,
        cropYear: targetTx.cropYear,
        operator: user.username,
        note: `Void #${targetTx.id}: ${cleanReason}`,
      };

      const auditEntry: AuditLogEntry = {
        id: nextAuditId,
        time: timestamp,
        user: user.username,
        action: 'VOID_TXN',
        target: `stock_transactions (#${targetTx.id} -> #${nextTxId})`,
        detail: `Reversal TRANSFER_WAREHOUSE ${qtyMoved} kg (${formatSlocLabel(fromSloc)} -> ${formatSlocLabel(toSloc)}) on ${item.code} | Reason: ${cleanReason}`,
      };

      setState((prev) => ({
        ...prev,
        transactions: [
          reversalTx,
          ...prev.transactions.map((tx) =>
            tx.id === txId ? { ...tx, reversed: true, reversedById: nextTxId } : tx
          ),
        ],
        auditLogs: [
          { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
          ...prev.auditLogs,
        ],
      }));

      return {
        ok: true,
        message: t.messages.voidRecorded(targetTx.id, nextTxId),
      };
    }

    const reversalDelta = -targetTx.qtyDelta;
    const reversalType: TransactionType = reversalDelta >= 0 ? 'ADJUST_ADD' : 'ADJUST_SUB';
    const beforeStock = item.stock;
    const afterStock = Number((beforeStock + reversalDelta).toFixed(2));

    if (afterStock < 0) {
      return {
        ok: false,
        message: t.messages.voidNegativeStock(item.name, afterStock),
      };
    }

    const revFromLoc =
      targetTx.type === 'STOCK_IN'
        ? targetTx.toLocation || 'CHAMBER_1'
        : targetTx.type === 'MOVE_TO_PRODUCTION'
        ? targetTx.toLocation || '7100'
        : undefined;
    const revToLoc =
      targetTx.type === 'MOVE_TO_PRODUCTION'
        ? targetTx.fromLocation || '8000'
        : targetTx.type === 'STOCK_OUT'
        ? targetTx.fromLocation || '8000'
        : undefined;

    const reversalTx: StockTransaction = {
      id: nextTxId,
      time: timestamp,
      type: reversalType,
      itemCode: item.code,
      itemName: item.name,
      qtyDelta: reversalDelta,
      beforeStock,
      afterStock,
      fromLocation: revFromLoc,
      toLocation: revToLoc,
      barcode: targetTx.barcode,
      batchNo: targetTx.batchNo,
      lotId: targetTx.lotId,
      cartonNo: targetTx.cartonNo,
      gradeCode: targetTx.gradeCode,
      cropYear: targetTx.cropYear,
      operator: user.username,
      note: `Void #${targetTx.id}: ${cleanReason}`,
    };

    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: 'VOID_TXN',
      target: `stock_transactions (#${targetTx.id} -> #${nextTxId})`,
      detail: `Reversal ${reversalType} ${Math.abs(
        reversalDelta
      )} kg on ${item.code} | Reason: ${cleanReason}`,
    };

    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.code === item.code ? { ...i, stock: afterStock } : i
      ),
      transactions: [
        reversalTx,
        ...prev.transactions.map((tx) =>
          tx.id === txId ? { ...tx, reversed: true, reversedById: nextTxId } : tx
        ),
      ],
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.voidRecorded(targetTx.id, nextTxId),
    };
  };

  const submitRevisionRequest = (input: SubmitRevisionInput): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }
    const cleanReason = input.reason.trim();
    if (!cleanReason) {
      return { ok: false, message: t.messages.revisionReasonRequired };
    }

    const targetTx = state.transactions.find((tx) => tx.id === input.txId);
    if (!targetTx) {
      return { ok: false, message: t.messages.voidTxNotFound };
    }
    if (targetTx.reversed) {
      return { ok: false, message: t.messages.voidAlreadyReversed(targetTx.id) };
    }

    const duplicatePending = state.revisionRequests.find(
      (r) =>
        r.txId === targetTx.id &&
        (r.status === 'PENDING_MANAGER' || r.status === 'APPROVED_FOR_ADMIN')
    );
    if (duplicatePending) {
      return {
        ok: false,
        message: t.messages.revisionAlreadyActive(duplicatePending.code, targetTx.id),
      };
    }

    const origAbsQty =
      targetTx.type === 'TRANSFER_WAREHOUSE' || targetTx.type === 'GOODS_ISSUE_MES'
        ? Math.abs(targetTx.transferQty ?? targetTx.qtyDelta)
        : Math.abs(targetTx.qtyDelta);

    if (input.kind === 'QTY_REVISION') {
      const pQty = Number(input.proposedQty ?? 0);
      if (!pQty || Number.isNaN(pQty) || pQty <= 0) {
        return { ok: false, message: t.messages.qtyPositiveRequired };
      }
    }

    const nextId = nextUniqueId(state.revisionRequests, 0);
    const revCode = `REV-${String(nextId).padStart(3, '0')}`;
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    const req: RevisionRequest = {
      id: nextId,
      code: revCode,
      txId: targetTx.id,
      kind: input.kind,
      status: 'PENDING_MANAGER',
      requestedBy: user.username,
      requestedAt: timestamp,
      reason: cleanReason,
      originalQty: origAbsQty,
      originalQtyDelta: targetTx.qtyDelta,
      originalBatchNo: targetTx.batchNo,
      originalLotId: targetTx.lotId,
      originalDocRef: targetTx.docRef,
      originalNote: targetTx.note,
      proposedQty:
        input.kind === 'QTY_REVISION'
          ? Number(Number(input.proposedQty ?? origAbsQty).toFixed(2))
          : origAbsQty,
      proposedBatchNo:
        input.kind !== 'VOID_REVERSAL'
          ? input.proposedBatchNo?.trim() || targetTx.batchNo
          : targetTx.batchNo,
      proposedLotId:
        input.kind !== 'VOID_REVERSAL'
          ? input.proposedLotId?.trim() || targetTx.lotId
          : targetTx.lotId,
      proposedDocRef:
        input.kind !== 'VOID_REVERSAL'
          ? input.proposedDocRef?.trim() || targetTx.docRef
          : targetTx.docRef,
      proposedNote:
        input.kind !== 'VOID_REVERSAL'
          ? input.proposedNote?.trim() || targetTx.note
          : targetTx.note,
    };

    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: 'SUBMIT_REVISION_REQUEST',
      target: `${revCode} (Tx #${targetTx.id})`,
      detail: `${input.kind} on ${targetTx.itemCode} | Reason: ${cleanReason}`,
    };

    setState((prev) => ({
      ...prev,
      revisionRequests: [req, ...prev.revisionRequests],
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.revisionSubmitted(revCode, targetTx.id),
    };
  };

  const reviewRevisionRequest = (
    revId: number,
    approve: boolean,
    managerNote: string
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role !== 'MANAGER') {
      return { ok: false, message: t.messages.revisionManagerOnly };
    }

    const rev = state.revisionRequests.find((r) => r.id === revId);
    if (!rev || rev.status !== 'PENDING_MANAGER') {
      return { ok: false, message: t.messages.revisionNotPending };
    }
    if (approve && rev.requestedBy.toLowerCase() === user.username.toLowerCase()) {
      return { ok: false, message: t.messages.revisionSelfApproveBlocked };
    }

    const cleanNote = managerNote.trim();
    if (!approve && !cleanNote) {
      return { ok: false, message: t.messages.revisionNoteRequired };
    }

    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    const nextStatus = approve ? 'APPROVED_FOR_ADMIN' : 'REJECTED_BY_MANAGER';

    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: approve ? 'MANAGER_APPROVE_REVISION' : 'MANAGER_REJECT_REVISION',
      target: `${rev.code} (Tx #${rev.txId})`,
      detail: `${approve ? 'Approved for Admin execution' : 'Rejected by Manager'}${
        cleanNote ? ` | Note: ${cleanNote}` : ''
      }`,
    };

    setState((prev) => ({
      ...prev,
      revisionRequests: prev.revisionRequests.map((r) =>
        r.id === revId
          ? {
              ...r,
              status: nextStatus,
              checkedByManager: user.username,
              checkedAt: timestamp,
              managerNote:
                cleanNote ||
                (approve ? 'Dicek & disetujui Manager untuk eksekusi ADMIN.' : ''),
            }
          : r
      ),
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: approve
        ? t.messages.revisionApprovedManager(rev.code)
        : t.messages.revisionRejectedManager(rev.code),
    };
  };

  const executeRevisionRequest = (
    revId: number,
    approve: boolean,
    adminNote: string
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role !== 'ADMIN') {
      return { ok: false, message: t.messages.revisionAdminOnly };
    }

    const rev = state.revisionRequests.find((r) => r.id === revId);
    if (!rev || rev.status !== 'APPROVED_FOR_ADMIN') {
      return { ok: false, message: t.messages.revisionNotApproved };
    }

    const cleanAdminNote = adminNote.trim();
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    if (!approve) {
      if (!cleanAdminNote) {
        return { ok: false, message: t.messages.revisionNoteRequired };
      }
      const auditEntry: AuditLogEntry = {
        id: nextAuditId,
        time: timestamp,
        user: user.username,
        action: 'ADMIN_REJECT_REVISION',
        target: `${rev.code} (Tx #${rev.txId})`,
        detail: `Admin cancelled execution | Note: ${cleanAdminNote}`,
      };
      setState((prev) => ({
        ...prev,
        revisionRequests: prev.revisionRequests.map((r) =>
          r.id === revId
            ? {
                ...r,
                status: 'REJECTED_BY_ADMIN',
                executedByAdmin: user.username,
                executedAt: timestamp,
                adminNote: cleanAdminNote,
              }
            : r
        ),
        auditLogs: [
          { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
          ...prev.auditLogs,
        ],
      }));
      return { ok: true, message: t.messages.revisionRejectedAdmin(rev.code) };
    }

    const targetTx = state.transactions.find((tx) => tx.id === rev.txId);
    if (!targetTx) {
      return { ok: false, message: t.messages.voidTxNotFound };
    }
    if (targetTx.reversed) {
      return { ok: false, message: t.messages.voidAlreadyReversed(targetTx.id) };
    }
    const item = state.items.find((i) => i.code === targetTx.itemCode);
    if (!item) {
      return { ok: false, message: t.messages.itemNotFound };
    }

    const nextTxId = nextUniqueId(state.transactions, 650);

    if (rev.kind === 'VOID_REVERSAL') {
      if (targetTx.type === 'GOODS_ISSUE_MES') {
        const qtyRestored = Math.abs(targetTx.transferQty ?? rev.originalQty);
        const sloc = computeSlocBalances(state.transactions, item.code, item.stock, isDustCategoryItem(item) ? '8100' : '8000');
        const reversalTx: StockTransaction = {
          id: nextTxId,
          time: timestamp,
          type: 'ADJUST_ADD',
          itemCode: item.code,
          itemName: item.name,
          qtyDelta: 0,
          transferQty: qtyRestored,
          beforeStock: sloc.shopFloor7100,
          afterStock: Number((sloc.shopFloor7100 + qtyRestored).toFixed(2)),
          toLocation: '7100',
          barcode: targetTx.barcode,
          batchNo: targetTx.batchNo,
          lotId: targetTx.lotId,
          gradeCode: targetTx.gradeCode,
          operator: user.username,
          revisionCode: rev.code,
          note: `Revisi ${rev.code} Void GI MES #${targetTx.id} (+${qtyRestored} kg ke 7100): ${rev.reason}`,
        };
        const auditEntry: AuditLogEntry = {
          id: nextAuditId,
          time: timestamp,
          user: user.username,
          action: 'EXECUTE_REVISION_VOID',
          target: `${rev.code} (Tx #${targetTx.id} -> #${nextTxId})`,
          detail: `Executed Manager-approved VOID GOODS_ISSUE_MES ${qtyRestored} kg returned to 7100 | Mgr: ${rev.checkedByManager ?? '-'}`,
        };
        setState((prev) => ({
          ...prev,
          transactions: [
            reversalTx,
            ...prev.transactions.map((tx) =>
              tx.id === targetTx.id
                ? { ...tx, reversed: true, reversedById: nextTxId, revisionCode: rev.code }
                : tx
            ),
          ],
          revisionRequests: prev.revisionRequests.map((r) =>
            r.id === revId
              ? {
                  ...r,
                  status: 'EXECUTED',
                  executedByAdmin: user.username,
                  executedAt: timestamp,
                  adminNote: cleanAdminNote || 'Dieksekusi oleh ADMIN.',
                  resultingTxId: nextTxId,
                }
              : r
          ),
          auditLogs: [
            { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
            ...prev.auditLogs,
          ],
        }));
        return { ok: true, message: t.messages.revisionExecuted(rev.code, nextTxId) };
      }

      if (targetTx.type === 'TRANSFER_WAREHOUSE') {
        const qtyMoved = Math.abs(targetTx.transferQty ?? targetTx.qtyDelta);
        const fromSloc = targetTx.toLocation || '8000';
        const toSloc = targetTx.fromLocation || 'CHAMBER_1';
        const sloc = computeSlocBalances(state.transactions, item.code, item.stock, isDustCategoryItem(item) ? '8100' : '8000');
        const availFrom =
          fromSloc === '8000'
            ? sloc.warehouse8000
            : fromSloc === '8100'
            ? sloc.warehouse8100
            : isChamberCode(fromSloc)
            ? sloc.chambers[fromSloc] ?? 0
            : 0;
        if (availFrom < qtyMoved) {
          return {
            ok: false,
            message: t.messages.insufficientSlocStock(
              formatSlocLabel(fromSloc),
              item.name,
              availFrom.toLocaleString('id-ID'),
              qtyMoved.toLocaleString('id-ID')
            ),
          };
        }

        const reversalTx: StockTransaction = {
          id: nextTxId,
          time: timestamp,
          type: 'TRANSFER_WAREHOUSE',
          itemCode: item.code,
          itemName: item.name,
          qtyDelta: 0,
          transferQty: qtyMoved,
          beforeStock: item.stock,
          afterStock: item.stock,
          fromLocation: fromSloc,
          toLocation: toSloc,
          barcode: targetTx.barcode,
          gradeCode: targetTx.gradeCode,
          cropYear: targetTx.cropYear,
          operator: user.username,
          revisionCode: rev.code,
          note: `Revisi ${rev.code} Void #${targetTx.id}: ${rev.reason}`,
        };

        const auditEntry: AuditLogEntry = {
          id: nextAuditId,
          time: timestamp,
          user: user.username,
          action: 'EXECUTE_REVISION_VOID',
          target: `${rev.code} (Tx #${targetTx.id} -> #${nextTxId})`,
          detail: `Executed Manager-approved VOID TRANSFER_WAREHOUSE ${qtyMoved} kg on ${item.code} | Mgr: ${rev.checkedByManager ?? '-'}`,
        };

        setState((prev) => ({
          ...prev,
          transactions: [
            reversalTx,
            ...prev.transactions.map((tx) =>
              tx.id === targetTx.id
                ? { ...tx, reversed: true, reversedById: nextTxId, revisionCode: rev.code }
                : tx
            ),
          ],
          revisionRequests: prev.revisionRequests.map((r) =>
            r.id === revId
              ? {
                  ...r,
                  status: 'EXECUTED',
                  executedByAdmin: user.username,
                  executedAt: timestamp,
                  adminNote: cleanAdminNote || 'Dieksekusi oleh ADMIN.',
                  resultingTxId: nextTxId,
                }
              : r
          ),
          auditLogs: [
            { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
            ...prev.auditLogs,
          ],
        }));

        return { ok: true, message: t.messages.revisionExecuted(rev.code, nextTxId) };
      }

      const reversalDelta = -targetTx.qtyDelta;
      const reversalType: TransactionType = reversalDelta >= 0 ? 'ADJUST_ADD' : 'ADJUST_SUB';
      const beforeStock = item.stock;
      const afterStock = Number((beforeStock + reversalDelta).toFixed(2));
      if (afterStock < 0) {
        return { ok: false, message: t.messages.voidNegativeStock(item.name, afterStock) };
      }

      const revFromLoc =
        targetTx.type === 'STOCK_IN'
          ? targetTx.toLocation || 'CHAMBER_1'
          : targetTx.type === 'MOVE_TO_PRODUCTION'
          ? targetTx.toLocation || '7100'
          : undefined;
      const revToLoc =
        targetTx.type === 'MOVE_TO_PRODUCTION' || targetTx.type === 'STOCK_OUT'
          ? targetTx.fromLocation || (isDustCategoryItem(item) ? '8100' : '8000')
          : undefined;

      const reversalTx: StockTransaction = {
        id: nextTxId,
        time: timestamp,
        type: reversalType,
        itemCode: item.code,
        itemName: item.name,
        qtyDelta: reversalDelta,
        beforeStock,
        afterStock,
        fromLocation: revFromLoc,
        toLocation: revToLoc,
        barcode: targetTx.barcode,
        batchNo: targetTx.batchNo,
        lotId: targetTx.lotId,
        cartonNo: targetTx.cartonNo,
        gradeCode: targetTx.gradeCode,
        cropYear: targetTx.cropYear,
        operator: user.username,
        revisionCode: rev.code,
        note: `Revisi ${rev.code} Void #${targetTx.id}: ${rev.reason}`,
      };

      const auditEntry: AuditLogEntry = {
        id: nextAuditId,
        time: timestamp,
        user: user.username,
        action: 'EXECUTE_REVISION_VOID',
        target: `${rev.code} (Tx #${targetTx.id} -> #${nextTxId})`,
        detail: `Executed Manager-approved VOID ${reversalType} ${Math.abs(
          reversalDelta
        )} kg on ${item.code} | Mgr: ${rev.checkedByManager ?? '-'}`,
      };

      setState((prev) => ({
        ...prev,
        items: prev.items.map((i) =>
          i.code === item.code ? { ...i, stock: afterStock } : i
        ),
        transactions: [
          reversalTx,
          ...prev.transactions.map((tx) =>
            tx.id === targetTx.id
              ? { ...tx, reversed: true, reversedById: nextTxId, revisionCode: rev.code }
              : tx
          ),
        ],
        revisionRequests: prev.revisionRequests.map((r) =>
          r.id === revId
            ? {
                ...r,
                status: 'EXECUTED',
                executedByAdmin: user.username,
                executedAt: timestamp,
                adminNote: cleanAdminNote || 'Dieksekusi oleh ADMIN.',
                resultingTxId: nextTxId,
              }
            : r
        ),
        auditLogs: [
          { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
          ...prev.auditLogs,
        ],
      }));

      return { ok: true, message: t.messages.revisionExecuted(rev.code, nextTxId) };
    }

    // QTY_REVISION or METADATA_REVISION
    const proposedQty = Number(rev.proposedQty ?? rev.originalQty);
    let resultingTx: StockTransaction | null = null;
    let nextStock = item.stock;

    if (rev.kind === 'QTY_REVISION') {
      if (targetTx.type === 'TRANSFER_WAREHOUSE') {
        const origTransfer = Math.abs(targetTx.transferQty ?? rev.originalQty);
        const diff = Number((proposedQty - origTransfer).toFixed(2));
        if (diff !== 0) {
          const sloc = computeSlocBalances(
            state.transactions,
            item.code,
            item.stock,
            isDustCategoryItem(item) ? '8100' : '8000'
          );
          const fromLoc = diff > 0 ? targetTx.fromLocation || 'CHAMBER_1' : targetTx.toLocation || '8000';
          const toLoc = diff > 0 ? targetTx.toLocation || '8000' : targetTx.fromLocation || 'CHAMBER_1';
          const absDiff = Math.abs(diff);
          const availFrom =
            fromLoc === '8000'
              ? sloc.warehouse8000
              : fromLoc === '8100'
              ? sloc.warehouse8100
              : fromLoc === '7100'
              ? sloc.shopFloor7100
              : isChamberCode(fromLoc)
              ? sloc.chambers[fromLoc] ?? 0
              : 0;
          if (availFrom < absDiff) {
            return {
              ok: false,
              message: t.messages.insufficientSlocStock(
                formatSlocLabel(fromLoc),
                item.name,
                availFrom.toLocaleString('id-ID'),
                absDiff.toLocaleString('id-ID')
              ),
            };
          }
          if (state.interfaceSettings.wms.enforceChamberC48Limit && isChamberCode(toLoc)) {
            const occ = computeAllChamberOccupancy(state.items, state.transactions)[toLoc];
            const cap = CHAMBER_CAPACITIES[toLoc];
            if (occ && cap && occ.usedKg + absDiff > cap.maxKg) {
              return {
                ok: false,
                message: t.messages.chamberCapacityExceeded(
                  cap.label,
                  occ.usedKg.toLocaleString('id-ID'),
                  cap.maxKg.toLocaleString('id-ID'),
                  cap.maxBoxes.toLocaleString('id-ID'),
                  absDiff.toLocaleString('id-ID')
                ),
              };
            }
          }
          resultingTx = {
            id: nextTxId,
            time: timestamp,
            type: 'TRANSFER_WAREHOUSE',
            itemCode: item.code,
            itemName: item.name,
            qtyDelta: 0,
            transferQty: absDiff,
            beforeStock: item.stock,
            afterStock: item.stock,
            fromLocation: fromLoc,
            toLocation: toLoc,
            barcode: targetTx.barcode,
            batchNo: rev.proposedBatchNo ?? targetTx.batchNo,
            lotId: rev.proposedLotId ?? targetTx.lotId,
            gradeCode: targetTx.gradeCode,
            cropYear: targetTx.cropYear,
            operator: user.username,
            revisionCode: rev.code,
            note: `Revisi Qty ${rev.code} (#${targetTx.id}: ${origTransfer} → ${proposedQty} kg): ${rev.reason}`,
          };
        }
      } else if (targetTx.type === 'GOODS_ISSUE_MES') {
        const origGi = Math.abs(targetTx.transferQty ?? rev.originalQty);
        const diff = Number((proposedQty - origGi).toFixed(2));
        if (diff !== 0) {
          const sloc = computeSlocBalances(
            state.transactions,
            item.code,
            item.stock,
            isDustCategoryItem(item) ? '8100' : '8000'
          );
          const absDiff = Math.abs(diff);
          if (diff > 0 && sloc.shopFloor7100 < absDiff) {
            return {
              ok: false,
              message: t.messages.insufficientSlocStock(
                formatSlocLabel('7100'),
                item.name,
                sloc.shopFloor7100.toLocaleString('id-ID'),
                absDiff.toLocaleString('id-ID')
              ),
            };
          }
          const adjType: TransactionType = diff > 0 ? 'ADJUST_SUB' : 'ADJUST_ADD';
          resultingTx = {
            id: nextTxId,
            time: timestamp,
            type: adjType,
            itemCode: item.code,
            itemName: item.name,
            qtyDelta: 0,
            transferQty: absDiff,
            beforeStock: sloc.shopFloor7100,
            afterStock: Number((sloc.shopFloor7100 - diff).toFixed(2)),
            fromLocation: diff > 0 ? '7100' : undefined,
            toLocation: diff < 0 ? '7100' : undefined,
            barcode: targetTx.barcode,
            batchNo: rev.proposedBatchNo ?? targetTx.batchNo,
            lotId: rev.proposedLotId ?? targetTx.lotId,
            gradeCode: targetTx.gradeCode,
            docRef: rev.proposedDocRef ?? targetTx.docRef,
            operator: user.username,
            revisionCode: rev.code,
            note: `Revisi Qty GI MES ${rev.code} (#${targetTx.id}: ${origGi} → ${proposedQty} kg di 7100): ${rev.reason}`,
          };
        }
      } else {
        const sign = targetTx.qtyDelta >= 0 ? 1 : -1;
        const proposedSigned = Number((sign * proposedQty).toFixed(2));
        const ledgerDelta = Number((proposedSigned - targetTx.qtyDelta).toFixed(2));

        if (ledgerDelta !== 0) {
          nextStock = Number((item.stock + ledgerDelta).toFixed(2));
          if (nextStock < 0) {
            return { ok: false, message: t.messages.voidNegativeStock(item.name, nextStock) };
          }
          const adjType: TransactionType = ledgerDelta >= 0 ? 'ADJUST_ADD' : 'ADJUST_SUB';
          const affectedLoc =
            targetTx.type === 'STOCK_IN'
              ? targetTx.toLocation || (isDustCategoryItem(item) ? '8100' : 'CHAMBER_1')
              : targetTx.fromLocation || (isDustCategoryItem(item) ? '8100' : '8000');

          resultingTx = {
            id: nextTxId,
            time: timestamp,
            type: adjType,
            itemCode: item.code,
            itemName: item.name,
            qtyDelta: ledgerDelta,
            beforeStock: item.stock,
            afterStock: nextStock,
            fromLocation: adjType === 'ADJUST_SUB' ? affectedLoc : undefined,
            toLocation: adjType === 'ADJUST_ADD' ? affectedLoc : undefined,
            barcode: targetTx.barcode,
            batchNo: rev.proposedBatchNo ?? targetTx.batchNo,
            lotId: rev.proposedLotId ?? targetTx.lotId,
            cartonNo: targetTx.cartonNo,
            gradeCode: targetTx.gradeCode,
            cropYear: targetTx.cropYear,
            docRef: rev.proposedDocRef ?? targetTx.docRef,
            operator: user.username,
            revisionCode: rev.code,
            note: `Revisi Qty ${rev.code} (#${targetTx.id}: ${rev.originalQty} → ${proposedQty} kg): ${rev.reason}`,
          };
        }
      }
    }

    const updatedTxList = state.transactions.map((tx) => {
      if (tx.id !== targetTx.id) return tx;
      return {
        ...tx,
        batchNo: rev.proposedBatchNo ?? tx.batchNo,
        lotId: rev.proposedLotId ?? tx.lotId,
        docRef: rev.proposedDocRef ?? tx.docRef,
        note: rev.proposedNote
          ? `${rev.proposedNote} [${rev.code}]`
          : `${tx.note} [${rev.code}]`,
        revisionCode: rev.code,
      };
    });

    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: 'EXECUTE_REVISION',
      target: `${rev.code} (Tx #${targetTx.id}${resultingTx ? ` -> #${nextTxId}` : ''})`,
      detail: `Executed Manager-approved ${rev.kind} on ${item.code} (${rev.originalQty} -> ${proposedQty} kg) | Mgr: ${rev.checkedByManager ?? '-'}`,
    };

    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.code === item.code ? { ...i, stock: nextStock } : i
      ),
      transactions: resultingTx ? [resultingTx, ...updatedTxList] : updatedTxList,
      revisionRequests: prev.revisionRequests.map((r) =>
        r.id === revId
          ? {
              ...r,
              status: 'EXECUTED',
              executedByAdmin: user.username,
              executedAt: timestamp,
              adminNote: cleanAdminNote || 'Dieksekusi oleh ADMIN.',
              resultingTxId: resultingTx?.id,
            }
          : r
      ),
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.revisionExecuted(rev.code, resultingTx?.id ?? targetTx.id),
    };
  };

  const upsertItem = (code: string, name: string, category: string): ActionResult => {
    if (!canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const cleanCode = code.trim();
    const cleanName = name.trim();
    const cleanCat = category.trim();
    if (!cleanCode || !cleanName || !cleanCat) {
      return { ok: false, message: t.messages.itemFieldsRequired };
    }
    const user = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    const existing = state.items.find((i) => i.code === cleanCode);

    setState((prev) => ({
      ...prev,
      items: existing
        ? prev.items.map((i) =>
            i.code === cleanCode ? { ...i, name: cleanName, category: cleanCat } : i
          )
        : [
            ...prev.items,
            {
              code: cleanCode,
              name: cleanName,
              category: cleanCat,
              grade: '-',
              stock: 0,
              minThreshold: 500,
              qtyRule: 'Manual / Barcode Standar',
            },
          ],
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user,
          action: 'UPSERT_ITEM',
          target: `master_items (#${cleanCode})`,
          detail: `${existing ? 'Update' : 'Add'} Item ${cleanName} (${cleanCat})`,
        },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.itemSaved(cleanCode, cleanName),
    };
  };

  const upsertGrade = (
    code: string,
    defaultQty: number,
    targetItemCode: string,
    gradeType: string
  ): ActionResult => {
    if (!canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const cleanCode = code.trim().toUpperCase();
    const cleanType = gradeType.trim();
    if (!cleanCode || !targetItemCode || !cleanType) {
      return { ok: false, message: t.messages.gradeFieldsRequired };
    }
    const qty = Number.isNaN(defaultQty) || defaultQty < 0 ? 0 : defaultQty;
    const user = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    const existing = state.grades.find(
      (g) => g.code.toUpperCase() === cleanCode
    );

    setState((prev) => ({
      ...prev,
      grades: existing
        ? prev.grades.map((g) =>
            g.code.toUpperCase() === cleanCode
              ? { code: cleanCode, defaultQty: qty, targetItemCode, gradeType: cleanType }
              : g
          )
        : [
            ...prev.grades,
            { code: cleanCode, defaultQty: qty, targetItemCode, gradeType: cleanType },
          ],
      items: prev.items.map((i) =>
        i.code === targetItemCode && i.grade === '-' ? { ...i, grade: cleanCode } : i
      ),
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user,
          action: 'UPSERT_GRADE',
          target: `master_grades (#${cleanCode})`,
          detail: `Update Default Qty ${cleanType} ${cleanCode} -> ${qty} kg (Item ${targetItemCode})`,
        },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.gradeSaved(cleanCode, targetItemCode, qty),
    };
  };

  const upsertReference = (
    refType: ReferenceType,
    code: string,
    label: string
  ): ActionResult => {
    if (!canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const cleanCode = code.trim();
    const cleanLabel = label.trim();
    if (!cleanCode || !cleanLabel) {
      return { ok: false, message: t.messages.refFieldsRequired };
    }
    const user = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    setState((prev) => ({
      ...prev,
      references: {
        ...prev.references,
        [refType]: {
          ...prev.references[refType],
          [cleanCode]: cleanLabel,
        },
      },
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user,
          action: 'UPSERT_REF',
          target: `ref_${refType} (#${cleanCode})`,
          detail: `Set ${refType} code ${cleanCode} = ${cleanLabel}`,
        },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.refSaved(refType, cleanCode, cleanLabel),
    };
  };

  const bulkUpsertItems = (rows: BulkItemRow[]): ActionResult => {
    if (!canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const sanitized = rows
      .map((r) => ({
        code: r.code.trim(),
        name: r.name.trim(),
        category: r.category.trim(),
        grade: r.grade?.trim(),
        minThreshold:
          r.minThreshold !== undefined && !Number.isNaN(r.minThreshold) && r.minThreshold >= 0
            ? r.minThreshold
            : undefined,
        qtyRule: r.qtyRule?.trim(),
      }))
      .filter((r) => r.code && r.name && r.category);

    if (sanitized.length === 0) {
      return { ok: false, message: t.setting.errExcelEmpty };
    }

    const deduped = new Map<string, typeof sanitized[number]>();
    sanitized.forEach((row) => deduped.set(row.code, row));
    const entries = Array.from(deduped.values());

    const existingCodes = new Set(state.items.map((i) => i.code));
    let added = 0;
    let updated = 0;
    entries.forEach((entry) => {
      if (existingCodes.has(entry.code)) {
        updated += 1;
      } else {
        added += 1;
      }
    });

    const user = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    setState((prev) => {
      const nextItems = [...prev.items];
      entries.forEach((entry) => {
        const idx = nextItems.findIndex((i) => i.code === entry.code);
        if (idx >= 0) {
          nextItems[idx] = {
            ...nextItems[idx],
            name: entry.name,
            category: entry.category,
            grade: entry.grade && entry.grade !== '' ? entry.grade : nextItems[idx].grade,
            minThreshold:
              entry.minThreshold !== undefined
                ? entry.minThreshold
                : nextItems[idx].minThreshold,
            qtyRule: entry.qtyRule && entry.qtyRule !== '' ? entry.qtyRule : nextItems[idx].qtyRule,
          };
        } else {
          nextItems.push({
            code: entry.code,
            name: entry.name,
            category: entry.category,
            grade: entry.grade && entry.grade !== '' ? entry.grade : '-',
            stock: 0,
            minThreshold: entry.minThreshold ?? 500,
            qtyRule: entry.qtyRule && entry.qtyRule !== '' ? entry.qtyRule : 'Manual / Barcode Standar',
          });
        }
      });

      return {
        ...prev,
        items: nextItems,
        auditLogs: [
          {
            id: nextUniqueId(prev.auditLogs, 100),
            time: timestamp,
            user,
            action: 'BULK_UPSERT_ITEMS',
            target: 'master_items (Excel)',
            detail: `Bulk Excel Master Item: +${added} added, ${updated} updated`,
          },
          ...prev.auditLogs,
        ],
      };
    });

    return {
      ok: true,
      message: t.messages.bulkItemsSaved(added, updated),
    };
  };

  const bulkUpsertGrades = (rows: BulkGradeRow[]): ActionResult => {
    if (!canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const sanitized = rows
      .map((r) => ({
        code: r.code.trim().toUpperCase(),
        defaultQty: Number.isNaN(r.defaultQty) || r.defaultQty < 0 ? 0 : r.defaultQty,
        targetItemCode: r.targetItemCode.trim(),
        gradeType: r.gradeType.trim(),
      }))
      .filter((r) => r.code && r.targetItemCode && r.gradeType);

    if (sanitized.length === 0) {
      return { ok: false, message: t.setting.errExcelEmpty };
    }

    const deduped = new Map<string, BulkGradeRow>();
    sanitized.forEach((row) => deduped.set(row.code, row));
    const entries = Array.from(deduped.values());

    const existingCodes = new Set(state.grades.map((g) => g.code.toUpperCase()));
    let added = 0;
    let updated = 0;
    entries.forEach((entry) => {
      if (existingCodes.has(entry.code)) {
        updated += 1;
      } else {
        added += 1;
      }
    });

    const user = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    setState((prev) => {
      const nextGrades = [...prev.grades];
      entries.forEach((entry) => {
        const idx = nextGrades.findIndex((g) => g.code.toUpperCase() === entry.code);
        if (idx >= 0) {
          nextGrades[idx] = entry;
        } else {
          nextGrades.push(entry);
        }
      });

      const itemFirstGrade = new Map<string, string>();
      entries.forEach((entry) => {
        if (!itemFirstGrade.has(entry.targetItemCode)) {
          itemFirstGrade.set(entry.targetItemCode, entry.code);
        }
      });

      const nextItems = prev.items.map((item) => {
        const mappedGrade = itemFirstGrade.get(item.code);
        if (mappedGrade && item.grade === '-') {
          return { ...item, grade: mappedGrade };
        }
        return item;
      });

      return {
        ...prev,
        grades: nextGrades,
        items: nextItems,
        auditLogs: [
          {
            id: nextUniqueId(prev.auditLogs, 100),
            time: timestamp,
            user,
            action: 'BULK_UPSERT_GRADES',
            target: 'master_grades (Excel)',
            detail: `Bulk Excel Master Grade: +${added} added, ${updated} updated`,
          },
          ...prev.auditLogs,
        ],
      };
    });

    return {
      ok: true,
      message: t.messages.bulkGradesSaved(added, updated),
    };
  };

  const bulkUpsertReferences = (rows: BulkReferenceRow[]): ActionResult => {
    if (!canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const validTypes = new Set<ReferenceType>(['origin', 'supplier', 'type', 'crop_year']);
    const sanitized = rows
      .map((r) => ({
        refType: r.refType,
        code: r.code.trim(),
        label: r.label.trim(),
      }))
      .filter((r) => validTypes.has(r.refType) && r.code && r.label);

    if (sanitized.length === 0) {
      return { ok: false, message: t.setting.errExcelEmpty };
    }

    const user = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    setState((prev) => {
      const nextRefs: ReferenceMaps = {
        origin: { ...prev.references.origin },
        supplier: { ...prev.references.supplier },
        type: { ...prev.references.type },
        crop_year: { ...prev.references.crop_year },
      };

      sanitized.forEach((entry) => {
        nextRefs[entry.refType][entry.code] = entry.label;
      });

      return {
        ...prev,
        references: nextRefs,
        auditLogs: [
          {
            id: nextUniqueId(prev.auditLogs, 100),
            time: timestamp,
            user,
            action: 'BULK_UPSERT_REFS',
            target: 'barcode_references (Excel)',
            detail: `Bulk Excel Reference Codes: ${sanitized.length} rows processed`,
          },
          ...prev.auditLogs,
        ],
      };
    });

    return {
      ok: true,
      message: t.messages.bulkRefsSaved(sanitized.length),
    };
  };

  const upsertUser = (
    username: string,
    password: string,
    role: UserRole,
    workspaceScope: UserWorkspaceScope = 'PRIMARY'
  ): ActionResult => {
    if (!canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const cleanUser = username.trim();
    const existing = state.users.find(
      (u) => u.username.toLowerCase() === cleanUser.toLowerCase()
    );
    if (!cleanUser || (!existing && password.length < 4) || (password.length > 0 && password.length < 4)) {
      return {
        ok: false,
        message: t.messages.userFieldsRequired,
      };
    }
    const safeScope: UserWorkspaceScope =
      workspaceScope === 'SECONDARY' || workspaceScope === 'ALL'
        ? workspaceScope
        : 'PRIMARY';
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextDigest =
      password.length >= 4
        ? sha256HexSync(password)
        : existing?.credentialDigest || sha256HexSync(existing?.password || cleanUser);

    setState((prev) => ({
      ...prev,
      users: existing
        ? prev.users.map((u) =>
            u.username.toLowerCase() === cleanUser.toLowerCase()
              ? {
                  username: cleanUser,
                  password: '',
                  credentialDigest: nextDigest,
                  role,
                  workspaceScope: safeScope,
                  ...(existing.avatarDataUrl ? { avatarDataUrl: existing.avatarDataUrl } : {}),
                }
              : u
          )
        : [
            ...prev.users,
            {
              username: cleanUser,
              password: '',
              credentialDigest: nextDigest,
              role,
              workspaceScope: safeScope,
            },
          ],
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: actor,
          action: existing ? 'RESET_USER' : 'CREATE_USER',
          target: `users (${cleanUser} · ${safeScope})`,
          detail: `${existing ? 'Update account' : 'Create account'} ${cleanUser} as ${role} (${safeScope})`,
        },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.userSaved(cleanUser, `${role} · ${safeScope}`, Boolean(existing)),
    };
  };

  const saveAlertSettings = (
    rules: AlertSettings,
    thresholds: Record<string, number>
  ): ActionResult => {
    if (!canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    setState((prev) => ({
      ...prev,
      alertSettings: rules,
      items: prev.items.map((i) => ({
        ...i,
        minThreshold:
          thresholds[i.code] !== undefined && !Number.isNaN(thresholds[i.code])
            ? Math.max(0, thresholds[i.code])
            : i.minThreshold,
      })),
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: actor,
          action: 'UPDATE_ALERTS',
          target: 'alert_settings',
          detail: `Save minimum stock thresholds & notification rules`,
        },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.alertsSaved,
    };
  };

  const saveInterfaceSettings = (next: SystemInterfaceSettings): ActionResult => {
    if (!canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const validateEndpoint = (url: string) => {
      const trimmed = url.trim();
      if (!trimmed) return true;
      return /^https?:\/\/[^\s]+$/i.test(trimmed);
    };
    if (!validateEndpoint(next.sap.endpointUrl) || !validateEndpoint(next.mes.endpointUrl)) {
      return { ok: false, message: t.setting.interfaceEndpointInvalid };
    }

    const sanitized: SystemInterfaceSettings = {
      sap: {
        ...next.sap,
        plantCode: next.sap.plantCode.trim().toUpperCase() || 'TSPM',
        endpointUrl: next.sap.endpointUrl.trim(),
      },
      mes: {
        ...next.mes,
        endpointUrl: next.mes.endpointUrl.trim(),
      },
      wms: {
        ...next.wms,
      },
    };
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();

    setState((prev) => ({
      ...prev,
      interfaceSettings: sanitized,
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: actor,
          action: 'UPDATE_INTERFACE_SETTINGS',
          target: 'system_interfaces (SAP · MES · WMS)',
          detail: `SAP=${sanitized.sap.enabled ? 'ON' : 'OFF'} (${sanitized.sap.plantCode}) · MES=${sanitized.mes.enabled ? 'ON' : 'OFF'} (${sanitized.mes.defaultGiSloc}) · Dust8100=${sanitized.wms.autoSyncDustTo8100 ? 'ON' : 'OFF'}`,
        },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.setting.interfaceSavedMsg,
    };
  };

  const resetInterfaceSettings = (): ActionResult => {
    if (!canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    setState((prev) => ({
      ...prev,
      interfaceSettings: INITIAL_INTERFACE_SETTINGS,
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: actor,
          action: 'RESET_INTERFACE_SETTINGS',
          target: 'system_interfaces (SAP · MES · WMS)',
          detail: 'Reset SAP, MES & WMS interface settings to factory defaults',
        },
        ...prev.auditLogs,
      ],
    }));
    return {
      ok: true,
      message: t.setting.interfaceResetMsg,
    };
  };

  const exportWorkspaceBackup = (): string => {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'KT&G TSPM WMS',
        version: 1,
        state: {
          ...state,
          currentUser: null,
        },
      },
      null,
      2
    );
  };

  const importWorkspaceBackup = (jsonText: string): ActionResult => {
    if (!canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    if (typeof jsonText !== 'string' || jsonText.length > 10 * 1024 * 1024) {
      return { ok: false, message: t.setting.backupInvalidMsg };
    }
    try {
      const parsed = JSON.parse(jsonText, (key, value) => {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
          return undefined;
        }
        return value;
      }) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, message: t.setting.backupInvalidMsg };
      }
      const raw = parsed as { state?: Partial<WmsState> } & Partial<WmsState>;
      const payload =
        raw.state && typeof raw.state === 'object' && !Array.isArray(raw.state)
          ? raw.state
          : raw;
      if (!payload || !Array.isArray(payload.items) || !Array.isArray(payload.transactions)) {
        return { ok: false, message: t.setting.backupInvalidMsg };
      }
      const actor = state.currentUser?.username ?? 'admin';
      const timestamp = formatNowTimestamp();

      setState((prev) => ({
        ...prev,
        users: mergeSeedUsers(payload.users),
        items: mergeSeedItems(payload.items ?? []),
        grades: mergeSeedGrades(payload.grades ?? prev.grades),
        references: mergeInitialReferences(payload.references),
        transactions: dedupeNumericIdList(payload.transactions ?? [], 650),
        auditLogs: [
          {
            id: nextUniqueId(payload.auditLogs ?? prev.auditLogs, 100),
            time: timestamp,
            user: actor,
            action: 'RESTORE_LOCAL_BACKUP',
            target: 'workspace_backup',
            detail: `Restored ${payload.items?.length ?? 0} items & ${payload.transactions?.length ?? 0} transactions from JSON backup`,
          },
          ...dedupeNumericIdList(payload.auditLogs ?? prev.auditLogs, 100),
        ],
        alertSettings: payload.alertSettings ?? prev.alertSettings,
        interfaceSettings: payload.interfaceSettings
          ? {
              sap: { ...INITIAL_INTERFACE_SETTINGS.sap, ...(payload.interfaceSettings.sap ?? {}) },
              mes: { ...INITIAL_INTERFACE_SETTINGS.mes, ...(payload.interfaceSettings.mes ?? {}) },
              wms: { ...INITIAL_INTERFACE_SETTINGS.wms, ...(payload.interfaceSettings.wms ?? {}) },
            }
          : prev.interfaceSettings,
        rolePermissions: normalizeRolePermissions(payload.rolePermissions),
        wasteRecords: Array.isArray(payload.wasteRecords) ? payload.wasteRecords : prev.wasteRecords,
        wasteBoms: Array.isArray(payload.wasteBoms) ? payload.wasteBoms : prev.wasteBoms,
        bomHierarchy: Array.isArray(payload.bomHierarchy) ? payload.bomHierarchy : prev.bomHierarchy,
        secondaryBoms: Array.isArray(payload.secondaryBoms) ? payload.secondaryBoms : prev.secondaryBoms,
        secondaryGrRecords: Array.isArray(payload.secondaryGrRecords)
          ? payload.secondaryGrRecords
          : prev.secondaryGrRecords,
        finishProductCatalog: mergeFinishProductCatalog(payload.finishProductCatalog),
        bomUploadMeta: payload.bomUploadMeta ?? prev.bomUploadMeta,
        ntmLotMappings: Array.isArray(payload.ntmLotMappings)
          ? payload.ntmLotMappings
          : prev.ntmLotMappings,
        ntmConversionRules: Array.isArray(payload.ntmConversionRules)
          ? payload.ntmConversionRules
          : prev.ntmConversionRules,
        ntmWasteRecords: Array.isArray(payload.ntmWasteRecords)
          ? payload.ntmWasteRecords
          : prev.ntmWasteRecords,
        ntmBomRatios: Array.isArray(payload.ntmBomRatios)
          ? payload.ntmBomRatios
          : prev.ntmBomRatios,
        ntmProdGrRecords: Array.isArray(payload.ntmProdGrRecords)
          ? payload.ntmProdGrRecords
          : prev.ntmProdGrRecords,
        ntmProdGiRecords: Array.isArray(payload.ntmProdGiRecords)
          ? payload.ntmProdGiRecords
          : prev.ntmProdGiRecords,
        revisionRequests: dedupeNumericIdList(
          Array.isArray(payload.revisionRequests) ? payload.revisionRequests : prev.revisionRequests,
          0
        ),
        mb51SyncHistory: Array.isArray(payload.mb51SyncHistory)
          ? payload.mb51SyncHistory
          : prev.mb51SyncHistory,
        mb51AppliedSignatures: Array.isArray(payload.mb51AppliedSignatures)
          ? payload.mb51AppliedSignatures
          : prev.mb51AppliedSignatures,
        aiSupportReports: Array.isArray(payload.aiSupportReports)
          ? dedupeNumericIdList(payload.aiSupportReports, 0)
          : prev.aiSupportReports,
      }));

      return {
        ok: true,
        message: t.setting.backupRestoredMsg(
          payload.items.length,
          payload.transactions.length
        ),
      };
    } catch {
      return { ok: false, message: t.setting.backupInvalidMsg };
    }
  };

  const canViewPage = (page: PageId, role?: UserRole): boolean => {
    const targetRole = role ?? state.currentUser?.role;
    if (!targetRole) return false;
    const key = mapPageToPermissionKey(page);
    if (key === 'setting') {
      if (!role && state.currentUser) {
        return canAccessMasterSetting(state.currentUser);
      }
      return targetRole === 'ADMIN';
    }
    return Boolean(state.rolePermissions[targetRole]?.[key]);
  };

  const saveRolePermissions = (permissions: RoleViewPermissions): ActionResult => {
    if (!state.currentUser || !canAccessMasterSetting(state.currentUser)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const normalized = normalizeRolePermissions(permissions);
    const actor = state.currentUser.username;
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);

    const adminViews = Object.entries(normalized.ADMIN)
      .filter(([, allowed]) => allowed)
      .map(([k]) => k)
      .join(', ');
    const operatorViews = Object.entries(normalized.OPERATOR)
      .filter(([, allowed]) => allowed)
      .map(([k]) => k)
      .join(', ');
    const managerViews = Object.entries(normalized.MANAGER)
      .filter(([, allowed]) => allowed)
      .map(([k]) => k)
      .join(', ');
    const viewerViews = Object.entries(normalized.VIEWER)
      .filter(([, allowed]) => allowed)
      .map(([k]) => k)
      .join(', ');

    setState((prev) => ({
      ...prev,
      rolePermissions: normalized,
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: actor,
          action: 'UPDATE_VIEW_RULES',
          target: 'role_view_permissions',
          detail: `ADMIN: [${adminViews}] | MANAGER: [${managerViews || 'none'}] | OPERATOR: [${operatorViews || 'none'}] | VIEWER: [${viewerViews || 'none'}]`,
        },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.viewRulesSaved,
    };
  };

  const uploadWasteRecords = (records: WasteRecord[], sourceFile: string) => {
    if (state.currentUser?.role === 'VIEWER') return;
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    const totalKg = records.reduce((acc, r) => acc + r.wasteQty, 0);

    setState((prev) => ({
      ...prev,
      wasteRecords: records,
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: actor,
          action: 'UPLOAD_WASTE_EXCEL',
          target: `waste_traceability (${sourceFile})`,
          detail: `Upload ${records.length} waste rows (${totalKg.toLocaleString('id-ID')} kg) for FIFO traceability`,
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const clearWasteRecords = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      const clearedCount = prev.wasteRecords.length;
      const clearedKg = prev.wasteRecords.reduce((acc, r) => acc + r.wasteQty, 0);
      return {
        ...prev,
        wasteRecords: [],
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'CLEAR_WASTE_RECORDS',
            target: 'waste_traceability',
            detail: `Cleared ${clearedCount} waste traceability rows (${clearedKg.toLocaleString('id-ID')} kg)`,
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const connectSecondaryDustRecords = (
    dustRows: BulkDustStockInRow[],
    wasteRows: WasteRecord[],
    sourceFile: string
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }

    const existingBarcodeSet = new Set<string>();
    for (const tx of state.transactions) {
      if (tx.reversed || tx.type !== 'STOCK_IN') continue;
      const b = tx.barcode.trim().toUpperCase();
      if (b && b !== '-') {
        existingBarcodeSet.add(`${tx.itemCode}::${b}`);
      }
    }

    const nextItems = [...state.items];
    const itemMap = new Map<string, StockItem>();
    nextItems.forEach((item) => itemMap.set(item.code, { ...item }));

    let nextTxId = nextUniqueId(state.transactions, 650);
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    const newTxs: StockTransaction[] = [];
    let addedCount = 0;
    let totalAddedKg = 0;
    const seenInUpload = new Set<string>();

    for (const row of dustRows) {
      const barcodeId = row.barcodeId.trim().toUpperCase();
      const materialId = row.materialId.trim();
      const materialName = row.materialName.trim();
      const qty = Number(row.weight);

      if (!barcodeId || !materialId || !materialName || !qty || Number.isNaN(qty) || qty <= 0) {
        continue;
      }

      const dupKey = `${materialId}::${barcodeId}`;
      if (existingBarcodeSet.has(dupKey) || seenInUpload.has(dupKey)) {
        continue;
      }
      seenInUpload.add(dupKey);

      const syncDustToWh = state.interfaceSettings.wms.autoSyncDustTo8100;
      const targetDustLoc = state.interfaceSettings.wms.defaultDustSloc || '8100';

      if (syncDustToWh) {
        let item = itemMap.get(materialId);
        if (!item) {
          item = {
            code: materialId,
            name: materialName,
            category: 'DUST',
            grade: 'DST',
            stock: 0,
            minThreshold: 200,
            qtyRule: 'Gudang Dust/Scrap 8100 (Secondary → Primary Link)',
          };
          itemMap.set(materialId, item);
        }

        const beforeStock = item.stock;
        const afterStock = Number((beforeStock + qty).toFixed(2));
        item.stock = afterStock;

        const boxSeq = row.isActualPeriod
          ? 'ACT'
          : extractBoxSeqFromDustBarcode(barcodeId);
        const packCompact =
          (row.packingDate || row.endDate || '').replace(/-/g, '').slice(2, 8) || '261210';
        const lotId = row.isActualPeriod
          ? `DST-SEC-${packCompact}`
          : `DST-${packCompact}-${boxSeq}`;
        const refDate = row.endDate || row.packingDate;
        const txTime =
          refDate && /^\d{4}-\d{2}-\d{2}$/.test(refDate.trim())
            ? `${refDate.trim()} 08:00`
            : formatNowTimestamp();

        newTxs.push({
          id: nextTxId++,
          time: txTime,
          type: 'STOCK_IN',
          itemCode: materialId,
          itemName: item.name,
          qtyDelta: Number(qty.toFixed(2)),
          beforeStock,
          afterStock,
          toLocation: targetDustLoc,
          barcode: barcodeId,
          batchNo: row.isActualPeriod
            ? `${row.startDate || ''}..${row.endDate || ''}`
            : row.packingDate || undefined,
          lotId,
          cartonNo: boxSeq,
          gradeCode: item.grade,
          actualPeriodStart: row.startDate || undefined,
          actualPeriodEnd: row.endDate || undefined,
          operator: user.username,
          note: `Secondary Dust → Connect Primary ${targetDustLoc} (${sourceFile})`,
          dustMeta: {
            unit: row.unit || 'kg',
            materialType: row.materialType || 'SCRAP',
            packingDate: row.packingDate || row.endDate || undefined,
            bestBeforeDate:
              row.bestBeforeDate || addMonthsIso(row.packingDate || row.endDate || '', 6) || undefined,
            startDate: row.startDate || undefined,
            endDate: row.endDate || undefined,
            isActualPeriod: Boolean(row.isActualPeriod),
          },
        });
      }

      addedCount += 1;
      totalAddedKg = Number((totalAddedKg + qty).toFixed(2));
    }

    if (addedCount === 0 && wasteRows.length === 0) {
      return {
        ok: false,
        message: t.traceability.secDustInvalidOrEmpty,
      };
    }

    const updatedItems = Array.from(itemMap.values());
    const timestamp = formatNowTimestamp();
    const auditEntry: AuditLogEntry = {
      id: nextAuditId,
      time: timestamp,
      user: user.username,
      action: 'CONNECT_SECONDARY_DUST_PRIMARY',
      target: `primary_8100 + secondary_trace (${sourceFile})`,
      detail: `Secondary Dust upload synced: +${addedCount} Primary SLOC 8100 entries (${totalAddedKg.toLocaleString(
        'id-ID'
      )} kg) & +${wasteRows.length} FIFO trace rows`,
    };

    const mergedTxs = [...newTxs.reverse(), ...state.transactions].sort((a, b) => {
      const cmp = b.time.localeCompare(a.time);
      return cmp !== 0 ? cmp : b.id - a.id;
    });

    setState((prev) => ({
      ...prev,
      items: updatedItems,
      transactions: mergedTxs,
      wasteRecords: [...wasteRows, ...prev.wasteRecords],
      auditLogs: [
        { ...auditEntry, id: nextUniqueId(prev.auditLogs, 100) },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.secondaryDustConnected(
        addedCount || wasteRows.length,
        totalAddedKg.toLocaleString('id-ID')
      ),
    };
  };

  const uploadWasteBoms = (
    boms: WasteBomEntry[],
    sourceFile: string,
    hierarchy?: CutragBomNode[],
    mode: 'merge' | 'replace' = 'merge'
  ) => {
    if (state.currentUser?.role !== 'ADMIN') return;
    const actor = state.currentUser.username;
    const timestamp = formatNowTimestamp();
    const wasteCount = new Set(boms.map((b) => b.wasteCode)).size;

    const uploadedFgMap = new Map<string, string>();
    boms.forEach((b) => {
      const normFg = b.finishedGoodCode?.trim().toUpperCase();
      if (normFg) {
        uploadedFgMap.set(normFg, b.finishedGoodName || normFg);
      }
    });
    (hierarchy ?? []).forEach((n) => {
      const normFg = n.fgCode?.trim().toUpperCase();
      if (normFg) {
        uploadedFgMap.set(normFg, n.fgName || normFg);
      }
    });
    const uploadedFgCodes = new Set(uploadedFgMap.keys());
    const derivedSecondary = hierarchy ? deriveSecondaryBomFromHierarchy(hierarchy) : [];

    setState((prev) => {
      const baseWaste =
        mode === 'replace'
          ? []
          : prev.wasteBoms.filter(
              (b) => !uploadedFgCodes.has(b.finishedGoodCode.trim().toUpperCase())
            );
      const nextWasteBoms = [...baseWaste, ...boms];

      const nextHierarchy =
        hierarchy && hierarchy.length > 0
          ? mode === 'replace'
            ? hierarchy
            : [
                ...prev.bomHierarchy.filter(
                  (n) => !uploadedFgCodes.has(n.fgCode.trim().toUpperCase())
                ),
                ...hierarchy,
              ]
          : prev.bomHierarchy;

      const derivedFgSet = new Set(
        derivedSecondary.map((s) => s.fgCode.trim().toUpperCase())
      );
      const nextSecondaryBoms =
        derivedSecondary.length > 0
          ? [
              ...prev.secondaryBoms.filter(
                (s) => !derivedFgSet.has(s.fgCode.trim().toUpperCase())
              ),
              ...derivedSecondary,
            ]
          : prev.secondaryBoms;

      const nextMeta: Record<string, BomUploadMeta> =
        mode === 'replace' ? {} : { ...prev.bomUploadMeta };
      for (const fg of uploadedFgCodes) {
        nextMeta[fg] = {
          fgCode: fg,
          sourceFile,
          uploadedAt: timestamp,
          uploadedBy: actor,
        };
      }

      const existingCatalogCodes = new Set(
        prev.finishProductCatalog.map((c) => c.fgCode.trim().toUpperCase())
      );
      const nextCatalog = [...prev.finishProductCatalog];
      for (const [fgCode, fgName] of uploadedFgMap.entries()) {
        if (!existingCatalogCodes.has(fgCode)) {
          existingCatalogCodes.add(fgCode);
          const hasSecMatch = derivedFgSet.has(fgCode);
          nextCatalog.push({
            fgCode,
            fgName,
            stage: hasSecMatch ? 'SECONDARY' : 'PRIMARY',
            uom: hasSecMatch ? 'BOX' : 'KG',
          });
        }
      }

      return {
        ...prev,
        wasteBoms: nextWasteBoms,
        bomHierarchy: nextHierarchy,
        secondaryBoms: nextSecondaryBoms,
        bomUploadMeta: nextMeta,
        finishProductCatalog: nextCatalog,
        auditLogs: [
          {
            id: nextUniqueId(prev.auditLogs, 100),
            time: timestamp,
            user: actor,
            action: 'UPLOAD_WASTE_BOM',
            target: `waste_bom (${Array.from(uploadedFgCodes).join(', ') || sourceFile})`,
            detail: `${mode === 'merge' ? 'Merged' : 'Loaded'} ${boms.length} BOM rows (${hierarchy?.length ?? 0} hierarchy nodes) across ${wasteCount} waste codes from ${sourceFile}`,
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const resetDefaultWasteBoms = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    uploadWasteBoms(
      INITIAL_WASTE_BOM,
      'sap_cutrag_1000051968_bom.xlsx',
      INITIAL_BOM_HIERARCHY,
      'merge'
    );
  };

  const clearWasteBoms = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    const actor = state.currentUser.username;
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      const clearedFgs = new Set([
        ...prev.wasteBoms.map((b) => b.finishedGoodCode),
        ...prev.bomHierarchy.map((n) => n.fgCode),
      ]);
      const nextMeta = { ...prev.bomUploadMeta };
      for (const fg of clearedFgs) {
        const stillInSec = prev.secondaryBoms.some((s) => s.fgCode === fg);
        if (!stillInSec) delete nextMeta[fg];
      }
      return {
        ...prev,
        wasteBoms: [],
        bomHierarchy: [],
        bomUploadMeta: nextMeta,
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'CLEAR_WASTE_BOM',
            target: 'waste_bom',
            detail: `Cleared ${prev.wasteBoms.length} waste BOM rules and ${prev.bomHierarchy.length} hierarchy nodes`,
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const uploadSecondaryBoms = (
    boms: SecondaryBomEntry[],
    sourceFile: string,
    mode: 'merge' | 'replace' = 'merge'
  ) => {
    if (state.currentUser?.role !== 'ADMIN') return;
    const actor = state.currentUser.username;
    const timestamp = formatNowTimestamp();
    const uploadedFgs = new Map<string, { fgName: string; cutRagCode: string }>();
    for (const b of boms) {
      const normFg = b.fgCode?.trim().toUpperCase();
      if (normFg) {
        uploadedFgs.set(normFg, { fgName: b.fgName || normFg, cutRagCode: b.cutRagCode });
      }
    }
    const fgSet = new Set(uploadedFgs.keys());

    setState((prev) => {
      const nextSecondary =
        mode === 'replace'
          ? boms
          : [
              ...prev.secondaryBoms.filter(
                (s) => !fgSet.has(s.fgCode.trim().toUpperCase())
              ),
              ...boms,
            ];

      const nextMeta: Record<string, BomUploadMeta> = { ...prev.bomUploadMeta };
      if (mode === 'replace') {
        const primaryKeep = new Set([
          ...prev.wasteBoms.map((w) => w.finishedGoodCode.trim().toUpperCase()),
          ...prev.bomHierarchy.map((n) => n.fgCode.trim().toUpperCase()),
        ]);
        Object.keys(nextMeta).forEach((k) => {
          const normKey = k.trim().toUpperCase();
          if (!fgSet.has(normKey) && !primaryKeep.has(normKey)) {
            delete nextMeta[k];
          }
        });
      }
      for (const fg of fgSet) {
        nextMeta[fg] = {
          fgCode: fg,
          sourceFile,
          uploadedAt: timestamp,
          uploadedBy: actor,
        };
      }

      const existingCatalogCodes = new Set(
        prev.finishProductCatalog.map((c) => c.fgCode.trim().toUpperCase())
      );
      const nextCatalog = [...prev.finishProductCatalog];
      for (const [fgCode, meta] of uploadedFgs.entries()) {
        if (!existingCatalogCodes.has(fgCode)) {
          existingCatalogCodes.add(fgCode);
          nextCatalog.push({
            fgCode,
            fgName: meta.fgName,
            stage: 'SECONDARY',
            cutRagCode: meta.cutRagCode,
            uom: 'BOX',
          });
        }
      }

      return {
        ...prev,
        secondaryBoms: nextSecondary,
        bomUploadMeta: nextMeta,
        finishProductCatalog: nextCatalog,
        auditLogs: [
          {
            id: nextUniqueId(prev.auditLogs, 100),
            time: timestamp,
            user: actor,
            action: 'UPLOAD_SECONDARY_BOM',
            target: `secondary_bom (${Array.from(fgSet).join(', ') || sourceFile})`,
            detail: `${mode === 'merge' ? 'Merged' : 'Loaded'} ${boms.length} Secondary BOM rows across ${fgSet.size} Finish Products from ${sourceFile}`,
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const resetDefaultSecondaryBoms = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    uploadSecondaryBoms(
      INITIAL_SECONDARY_BOMS,
      'secondary_finish_product_bom.xlsx',
      'merge'
    );
  };

  const clearSecondaryBoms = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    const actor = state.currentUser.username;
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      const clearedFgs = new Set(prev.secondaryBoms.map((s) => s.fgCode));
      const nextMeta = { ...prev.bomUploadMeta };
      for (const fg of clearedFgs) {
        const stillInHier =
          prev.bomHierarchy.some((n) => n.fgCode === fg) ||
          prev.wasteBoms.some((w) => w.finishedGoodCode === fg);
        if (!stillInHier) delete nextMeta[fg];
      }
      return {
        ...prev,
        secondaryBoms: [],
        bomUploadMeta: nextMeta,
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'CLEAR_SECONDARY_BOM',
            target: 'secondary_bom',
            detail: `Cleared ${prev.secondaryBoms.length} Secondary Finish Product BOM rules`,
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const registerFinishProductTarget = (
    target: FinishProductBomTarget
  ): ActionResult => {
    if (state.currentUser?.role !== 'ADMIN') {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const cleanCode = target.fgCode.trim().toUpperCase();
    const cleanName = target.fgName.trim();
    if (!cleanCode || !cleanName) {
      return { ok: false, message: t.messages.finishProductCodeRequired };
    }
    const actor = state.currentUser.username;
    const timestamp = formatNowTimestamp();
    const normalized: FinishProductBomTarget = {
      ...target,
      fgCode: cleanCode,
      fgName: cleanName,
      cutRagCode: target.cutRagCode?.trim() || undefined,
      uom: target.uom?.trim().toUpperCase() || (target.stage === 'PRIMARY' ? 'KG' : 'BOX'),
    };
    setState((prev) => {
      const exists = prev.finishProductCatalog.some(
        (c) => c.fgCode.trim().toUpperCase() === cleanCode
      );
      const nextCatalog = exists
        ? prev.finishProductCatalog.map((c) =>
            c.fgCode.trim().toUpperCase() === cleanCode ? normalized : c
          )
        : [normalized, ...prev.finishProductCatalog];
      return {
        ...prev,
        finishProductCatalog: nextCatalog,
        auditLogs: [
          {
            id: nextUniqueId(prev.auditLogs, 100),
            time: timestamp,
            user: actor,
            action: 'REGISTER_FG_BOM_TARGET',
            target: `bom_catalog (${cleanCode})`,
            detail: `Registered Finish Product BOM target ${cleanCode} — ${cleanName} (${normalized.stage})`,
          },
          ...prev.auditLogs,
        ],
      };
    });
    return {
      ok: true,
      message: t.messages.finishProductTargetSaved(cleanCode, normalized.stage),
    };
  };

  const removeFinishProductTarget = (fgCode: string): ActionResult => {
    if (state.currentUser?.role !== 'ADMIN') {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const cleanCode = fgCode.trim().toUpperCase();
    const actor = state.currentUser.username;
    const timestamp = formatNowTimestamp();
    setState((prev) => ({
      ...prev,
      finishProductCatalog: prev.finishProductCatalog.filter(
        (c) => c.fgCode.trim().toUpperCase() !== cleanCode
      ),
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: actor,
          action: 'REMOVE_FG_BOM_TARGET',
          target: `bom_catalog (${cleanCode})`,
          detail: `Removed Finish Product ${cleanCode} from BOM Registry target list`,
        },
        ...prev.auditLogs,
      ],
    }));
    return { ok: true, message: t.messages.finishProductTargetRemoved(cleanCode) };
  };

  const deleteBomForFg = (fgCode: string): ActionResult => {
    if (state.currentUser?.role !== 'ADMIN') {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const cleanCode = fgCode.trim().toUpperCase();
    const actor = state.currentUser.username;
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextMeta = { ...prev.bomUploadMeta };
      Object.keys(nextMeta).forEach((k) => {
        if (k.trim().toUpperCase() === cleanCode) delete nextMeta[k];
      });
      return {
        ...prev,
        wasteBoms: prev.wasteBoms.filter(
          (w) => w.finishedGoodCode.trim().toUpperCase() !== cleanCode
        ),
        bomHierarchy: prev.bomHierarchy.filter(
          (n) => n.fgCode.trim().toUpperCase() !== cleanCode
        ),
        secondaryBoms: prev.secondaryBoms.filter(
          (s) => s.fgCode.trim().toUpperCase() !== cleanCode
        ),
        bomUploadMeta: nextMeta,
        auditLogs: [
          {
            id: nextUniqueId(prev.auditLogs, 100),
            time: timestamp,
            user: actor,
            action: 'DELETE_FG_BOM',
            target: `bom (${cleanCode})`,
            detail: `Deleted uploaded BOM data for Finish Product ${cleanCode}`,
          },
          ...prev.auditLogs,
        ],
      };
    });
    return { ok: true, message: t.messages.bomFgRemoved(cleanCode) };
  };

  const uploadSecondaryGrRecords = (
    records: SecondaryProductionRecord[],
    sourceFile: string
  ) => {
    if (state.currentUser?.role === 'VIEWER') return;
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    const totalCutRagKg = records.reduce((acc, r) => acc + r.cutRagConsumedKg, 0);

    setState((prev) => ({
      ...prev,
      secondaryGrRecords: records,
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: actor,
          action: 'UPLOAD_SECONDARY_GR',
          target: `secondary_gr (${sourceFile})`,
          detail: `Upload ${records.length} Secondary Finish Product GR rows (${totalCutRagKg.toLocaleString(
            'id-ID'
          )} kg Cut Rag consumed)`,
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const clearSecondaryGrRecords = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      return {
        ...prev,
        secondaryGrRecords: [],
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'CLEAR_SECONDARY_GR',
            target: 'secondary_gr',
            detail: `Cleared ${prev.secondaryGrRecords.length} Secondary Finish Product GR records`,
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const uploadNtmLotMappings = (records: NtmLotMapping[], sourceFile: string) => {
    if (state.currentUser?.role === 'VIEWER') return;
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    setState((prev) => ({
      ...prev,
      ntmLotMappings: records,
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: actor,
          action: 'UPLOAD_NTM_LOTS',
          target: `ntm_lots (${sourceFile})`,
          detail: `Upload ${records.length} NTM Purchase GR FIFO rows`,
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const applyNtmAjuMappings = (
    lookups: NtmAjuLookupRow[],
    sourceFile: string
  ): { matchedCount: number; insertedCount: number } => {
    if (state.currentUser?.role === 'VIEWER') {
      return { matchedCount: 0, insertedCount: 0 };
    }
    const result = mergeNtmLotWithAju(state.ntmLotMappings, lookups, sourceFile);
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    setState((prev) => {
      const mergedLive = mergeNtmLotWithAju(prev.ntmLotMappings, lookups, sourceFile);
      return {
        ...prev,
        ntmLotMappings: mergedLive.merged,
        auditLogs: [
          {
            id: nextUniqueId(prev.auditLogs, 100),
            time: timestamp,
            user: actor,
            action: 'MAP_NTM_AJU',
            target: `ntm_aju_map (${sourceFile})`,
            detail: `Mapped No. AJU to NTM lots: ${mergedLive.matchedCount} matched, ${mergedLive.insertedCount} appended`,
          },
          ...prev.auditLogs,
        ],
      };
    });
    return { matchedCount: result.matchedCount, insertedCount: result.insertedCount };
  };

  const assignNtmLotAju = (
    lotId: string,
    ajuNo: string,
    poNo?: string
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }
    const cleanAju = ajuNo.trim();
    if (!cleanAju) {
      return { ok: false, message: t.messages.ntmAjuRequired };
    }
    const targetLot = state.ntmLotMappings.find((l) => l.id === lotId);
    if (!targetLot) {
      return { ok: false, message: t.messages.itemNotFound };
    }
    const cleanPo = poNo?.trim() || undefined;
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      return {
        ...prev,
        ntmLotMappings: prev.ntmLotMappings.map((l) => {
          if (l.id !== lotId) return l;
          return {
            ...l,
            ajuNo: cleanAju,
            poNo: cleanPo ?? l.poNo,
            status: computeLotMappingStatus(l.originalLot, cleanAju, l.matDoc101),
          };
        }),
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: user.username,
            action: 'ASSIGN_NTM_AJU',
            target: `ntm_lot (${targetLot.matDoc101 || targetLot.originalLot})`,
            detail: `AJU: "${targetLot.ajuNo || '-'}" -> "${cleanAju}"${
              cleanPo ? ` | PO: ${cleanPo}` : ''
            }`,
          },
          ...prev.auditLogs,
        ],
      };
    });
    return {
      ok: true,
      message: t.messages.ntmAjuUpdated(targetLot.matDoc101 || targetLot.originalLot, cleanAju),
    };
  };

  const resetDefaultNtmLots = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    uploadNtmLotMappings(INITIAL_NTM_LOT_MAPPINGS, 'it_inventory_send_gr_ntm_1cycle.xlsx');
  };

  const clearNtmLots = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      return {
        ...prev,
        ntmLotMappings: [],
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'CLEAR_NTM_LOTS',
            target: 'ntm_lots',
            detail: `Cleared ${prev.ntmLotMappings.length} NTM Purchase GR FIFO lots`,
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const uploadNtmConversionRules = (rules: NtmConversionRule[], sourceFile: string) => {
    const role = state.currentUser?.role;
    if (role !== 'ADMIN' && role !== 'MANAGER') return;
    const actor = state.currentUser?.username ?? 'supervisor';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    setState((prev) => ({
      ...prev,
      ntmConversionRules: rules,
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: actor,
          action: 'UPLOAD_NTM_CONVERSION',
          target: `ntm_conversion (${sourceFile})`,
          detail: `Supervisor Secondary uploaded ${rules.length} NTM Waste (KG) <-> Material Asal conversion rules`,
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const upsertNtmConversionRule = (
    input: Omit<NtmConversionRule, 'id'> & { id?: string }
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role !== 'MANAGER' && user.role !== 'ADMIN') {
      return { ok: false, message: t.messages.ntmSupervisorOnly };
    }

    const wasteCode = input.wasteCode.trim().toUpperCase();
    const wasteName = input.wasteName.trim() || wasteCode;
    const ntmCode = input.ntmCode.trim();
    const ntmName = input.ntmName.trim() || ntmCode;
    const sourceUom = input.sourceUom.trim().toUpperCase();
    const kgPerSourceUnit = Number(input.kgPerSourceUnit);
    const wasteToSourceFactor = Number(input.wasteToSourceFactor);
    const processName = input.processName.trim() || 'Secondary Maker / Packer';

    if (
      !wasteCode ||
      !ntmCode ||
      !sourceUom ||
      Number.isNaN(kgPerSourceUnit) ||
      kgPerSourceUnit <= 0 ||
      Number.isNaN(wasteToSourceFactor) ||
      wasteToSourceFactor <= 0
    ) {
      return { ok: false, message: t.messages.ntmConversionInvalid };
    }

    const existing = input.id
      ? state.ntmConversionRules.find((r) => r.id === input.id)
      : state.ntmConversionRules.find(
          (r) =>
            r.wasteCode.trim().toUpperCase() === wasteCode &&
            r.ntmCode.trim().toUpperCase() === ntmCode.toUpperCase()
        );

    const savedRule: NtmConversionRule = {
      id: existing?.id ?? `ntm-conv-sup-${Date.now()}`,
      wasteCode,
      wasteName,
      wasteUom: input.wasteUom?.trim().toUpperCase() || 'KG',
      ntmCode,
      ntmName,
      ntmCategory: input.ntmCategory,
      sourceUom,
      kgPerSourceUnit: Number(kgPerSourceUnit.toFixed(3)),
      wasteToSourceFactor: Number(wasteToSourceFactor.toFixed(4)),
      processName,
    };

    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      const nextRules = existing
        ? prev.ntmConversionRules.map((r) => (r.id === existing.id ? savedRule : r))
        : [savedRule, ...prev.ntmConversionRules];
      return {
        ...prev,
        ntmConversionRules: nextRules,
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: user.username,
            action: 'UPSERT_NTM_CONVERSION',
            target: `ntm_conversion (${wasteCode} -> ${ntmCode})`,
            detail: `Supervisor ${user.role} set Factor=${savedRule.wasteToSourceFactor}, Native UOM=${savedRule.sourceUom} (${savedRule.kgPerSourceUnit} kg/${savedRule.sourceUom})${
              existing
                ? ` [prev Factor=${existing.wasteToSourceFactor}, UOM=${existing.sourceUom}]`
                : ' [new rule]'
            }`,
          },
          ...prev.auditLogs,
        ],
      };
    });

    return {
      ok: true,
      message: t.messages.ntmConversionSaved(
        wasteCode,
        savedRule.wasteToSourceFactor,
        savedRule.sourceUom
      ),
    };
  };

  const resetDefaultNtmConversionRules = () => {
    const role = state.currentUser?.role;
    if (role !== 'ADMIN' && role !== 'MANAGER') return;
    uploadNtmConversionRules(INITIAL_NTM_CONVERSION_RULES, 'ntm_conversion_default.xlsx');
  };

  const uploadNtmWasteRecords = (records: NtmWasteRecord[], sourceFile: string) => {
    if (state.currentUser?.role === 'VIEWER') return;
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = nextUniqueId(state.auditLogs, 100);
    const totalKg = records.reduce((acc, r) => acc + r.wasteKg, 0);
    setState((prev) => ({
      ...prev,
      ntmWasteRecords: records,
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: actor,
          action: 'UPLOAD_NTM_WASTE',
          target: `ntm_waste (${sourceFile})`,
          detail: `Upload ${records.length} Secondary NTM waste rows (${totalKg.toLocaleString('id-ID')} kg)`,
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const loadDefaultNtmWasteRecords = () => {
    if (state.currentUser?.role === 'VIEWER') return;
    uploadNtmWasteRecords(INITIAL_NTM_WASTE_RECORDS, 'ntm_secondary_waste_1cycle.xlsx');
  };

  const clearNtmWasteRecords = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      const totalKg = prev.ntmWasteRecords.reduce((acc, r) => acc + r.wasteKg, 0);
      return {
        ...prev,
        ntmWasteRecords: [],
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'CLEAR_NTM_WASTE',
            target: 'ntm_waste',
            detail: `Cleared ${prev.ntmWasteRecords.length} NTM waste rows (${totalKg.toLocaleString('id-ID')} kg)`,
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const uploadNtmBomRatios = (rules: NtmBomRatioRule[], sourceFile: string) => {
    if (state.currentUser?.role === 'VIEWER') return;
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      return {
        ...prev,
        ntmBomRatios: rules,
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'UPLOAD_NTM_BOM_RATIO',
            target: `ntm_bom_ratio (${sourceFile})`,
            detail: `Uploaded ${rules.length} Secondary NTM BOM Ratio rules`,
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const uploadNtmProdGrRecords = (
    records: NtmSapProdGrRecord[],
    sourceFile: string
  ): ActionResult => {
    if (state.currentUser?.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }
    if (!state.interfaceSettings.sap.enabled) {
      return { ok: false, message: t.messages.interfaceSapDisabled };
    }
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      return {
        ...prev,
        ntmProdGrRecords: records,
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'UPLOAD_NTM_SAP_PROD_GR',
            target: `ntm_sap_prod_gr (${sourceFile})`,
            detail: `Uploaded ${records.length} SAP Secondary Production GR rows`,
          },
          ...prev.auditLogs,
        ],
      };
    });
    return {
      ok: true,
      message: `Uploaded ${records.length} SAP Production GR rows (${sourceFile})`,
    };
  };

  const uploadNtmProdGiRecords = (
    records: NtmSapProdGiRecord[],
    sourceFile: string
  ): ActionResult => {
    if (state.currentUser?.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }
    if (!state.interfaceSettings.sap.enabled) {
      return { ok: false, message: t.messages.interfaceSapDisabled };
    }
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const totalKg = records.reduce((acc, r) => acc + r.giKg, 0);
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      return {
        ...prev,
        ntmProdGiRecords: records,
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'UPLOAD_NTM_SAP_PROD_GI',
            target: `ntm_sap_prod_gi (${sourceFile})`,
            detail: `Uploaded ${records.length} SAP Secondary Production GI rows (${totalKg.toLocaleString('id-ID')} kg)`,
          },
          ...prev.auditLogs,
        ],
      };
    });
    return {
      ok: true,
      message: `Uploaded ${records.length} SAP Production GI rows (${totalKg.toLocaleString('id-ID')} kg)`,
    };
  };

  const resetDefaultNtmProdGrGi = () => {
    if (state.currentUser?.role === 'VIEWER') return;
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      return {
        ...prev,
        ntmBomRatios: INITIAL_NTM_BOM_RATIOS,
        ntmProdGrRecords: INITIAL_NTM_PROD_GR_RECORDS,
        ntmProdGiRecords: INITIAL_NTM_PROD_GI_RECORDS,
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'RESET_NTM_SAP_GR_GI',
            target: 'ntm_sap_gr_gi',
            detail: 'Loaded 1-Cycle SAP Production GR/GI & NTM BOM Ratio dataset',
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const clearNtmProdGrGi = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      return {
        ...prev,
        ntmProdGrRecords: [],
        ntmProdGiRecords: [],
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'CLEAR_NTM_SAP_GR_GI',
            target: 'ntm_sap_gr_gi',
            detail: 'Cleared SAP Secondary Production GR & GI records',
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const syncSapSecondaryBoms = (): ActionResult => {
    if (state.currentUser?.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
    }
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      return {
        ...prev,
        finishProductCatalog: mergeFinishProductCatalog(prev.finishProductCatalog),
        secondaryBoms: mergeSecondaryBoms(prev.secondaryBoms),
        ntmBomRatios: mergeNtmBomRatios(prev.ntmBomRatios),
        ntmConversionRules: mergeNtmConversionRules(prev.ntmConversionRules),
        bomUploadMeta: {
          ...INITIAL_BOM_UPLOAD_META,
          ...prev.bomUploadMeta,
        },
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: actor,
            action: 'SYNC_SAP_SECONDARY_BOMS',
            target: 'secondary_sap_boms',
            detail:
              'Synchronized SAP Master BOM Finish Good (62 SKUs) & Filter In-house (30 SKUs) into Secondary catalog, Cut-Rag BOM, NTM ratios, and waste conversion rules',
          },
          ...prev.auditLogs,
        ],
      };
    });
    return {
      ok: true,
      message: t.traceability.sapMasterBomSynced,
    };
  };

  const recordMb51ValidationCheck = (
    fileName: string,
    signature: string,
    report: Mb51ValidationReport,
    slocMappingSummary: string
  ): ActionResult => {
    const user = state.currentUser;
    if (!user || !canAccessMasterSetting(user)) {
      return { ok: false, message: t.messages.mb51AdminOnly };
    }
    const timestamp = formatNowTimestamp();
    const snapshot: Mb51SyncSnapshot = {
      id: `mb51-val-${Date.now()}`,
      syncedAt: timestamp,
      syncedBy: user.username,
      fileName: fileName || 'sap_mb51_history.xlsx',
      signature,
      mode: 'VALIDATE_ONLY',
      cutoverDate: timestamp.slice(0, 10),
      totalRows: report.validRows,
      uniqueDocuments: report.uniqueDocuments,
      appliedItemsCount: 0,
      newItemsCreated: 0,
      totalDeltaKg: 0,
      slocMappingSummary,
      notes: `Matched ${report.matchedGroups}, Variance/Missing ${report.discrepancyGroups}, Docs matched ${report.matchedDocCount}/${report.uniqueDocuments}`,
    };

    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      return {
        ...prev,
        mb51SyncHistory: [snapshot, ...prev.mb51SyncHistory].slice(0, 50),
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: user.username,
            action: 'MB51_VALIDATE_HISTORY',
            target: `mb51 (${fileName})`,
            detail: `SAP MB51 In/Out validation: ${report.validRows} rows · ${report.uniqueDocuments} docs (${report.matchedDocCount} matched in WMS) · ${report.matchedGroups} groups matched, ${report.discrepancyGroups} discrepancies`,
          },
          ...prev.auditLogs,
        ],
      };
    });

    return {
      ok: true,
      message: t.messages.mb51ValidatedLogged(
        fileName || 'sap_mb51_history.xlsx',
        report.uniqueDocuments,
        report.matchedGroups,
        report.discrepancyGroups
      ),
    };
  };

  const applyMb51BeginningBalance = (
    entries: Mb51BeginningBalanceEntry[],
    options: Mb51BeginningBalanceApplyOptions
  ): ActionResult => {
    const user = state.currentUser;
    if (!user || !canAccessMasterSetting(user)) {
      return { ok: false, message: t.messages.mb51AdminOnly };
    }
    if (
      !options.allowReapplyDuplicateSignature &&
      options.uploadSignature &&
      state.mb51AppliedSignatures.includes(options.uploadSignature)
    ) {
      return {
        ok: false,
        message: t.messages.mb51DuplicateBlocked(options.sourceFile || 'mb51.xlsx'),
      };
    }
    if (!entries || entries.length === 0) {
      return { ok: false, message: t.messages.mb51NoRowsSelected };
    }

    const timestamp = formatNowTimestamp();
    const cutoverDate = options.cutoverDate?.trim() || timestamp.slice(0, 10);
    const cutoverTime = `${cutoverDate} 08:00`;

    const itemMap = new Map<string, StockItem>();
    state.items.forEach((it) => {
      itemMap.set(it.code.trim().toUpperCase(), { ...it });
    });

    const workingTxs: StockTransaction[] = [...state.transactions];
    let nextTxId = nextUniqueId(workingTxs, 650);

    const createdTxs: StockTransaction[] = [];
    let appliedCount = 0;
    let newItemsCreated = 0;
    let totalAbsDelta = 0;
    const mappingUsed = new Set<string>();

    for (const entry of entries) {
      const codeRaw = entry.material.trim();
      const codeKey = codeRaw.toUpperCase();
      if (!codeRaw || entry.targetQty < -0.0001) continue;

      let item = itemMap.get(codeKey);
      if (!item) {
        if (!options.autoCreateMissingItems) continue;
        const descUpper = (entry.materialDescription || '').toUpperCase();
        const inferredCat =
          entry.targetSloc === '8100'
            ? 'Dust / Scrap'
            : descUpper.includes('FILTER')
            ? 'Filter / NTM'
            : descUpper.includes('TIP PAPER') ||
              descUpper.includes('LINER') ||
              descUpper.includes('FRAME') ||
              descUpper.includes('CARTON') ||
              descUpper.includes('PACK')
            ? 'NTM Packaging'
            : codeKey.startsWith('9')
            ? 'Sparepart / Eng'
            : 'SAP Material';
        const inferredGrade =
          entry.targetSloc === '8100'
            ? 'DST'
            : inferredCat === 'Filter / NTM'
            ? 'FLT'
            : inferredCat === 'NTM Packaging'
            ? 'NTM'
            : inferredCat === 'Sparepart / Eng'
            ? 'SP'
            : 'SAP';

        item = {
          code: codeRaw,
          name: entry.materialDescription.trim() || codeRaw,
          category: inferredCat,
          grade: inferredGrade,
          stock: 0,
          minThreshold: 100,
          qtyRule: `MB51 Beginning Balance (${entry.baseUom || 'KG'})`,
        };
        itemMap.set(codeKey, item);
        newItemsCreated += 1;
      }

      const slocBals = computeSlocBalances(
        workingTxs,
        item.code,
        item.stock,
        isDustCategoryItem(item) ? '8100' : '8000'
      );
      const currentSlocBal = Number(
        getSlocQtyFromSummary(slocBals, entry.targetSloc).toFixed(2)
      );
      const rawDelta = Number((entry.targetQty - currentSlocBal).toFixed(2));

      if (options.skipMatched && Math.abs(rawDelta) <= 0.01) continue;
      if (options.mode === 'SEED_POSITIVE_ONLY' && rawDelta <= 0.01) continue;
      if (Math.abs(rawDelta) <= 0.01) continue;

      const is7100 = entry.targetSloc === '7100';
      const docRef = entry.sampleDocs[0]
        ? `MB51-${entry.sampleDocs[0]}`
        : `MB51-BEG-${cutoverDate}`;
      const noteText = `[MB51 Beginning Balance · ${options.mode}] SAP SLOC ${entry.sapSloc} → ${formatSlocLabel(
        entry.targetSloc
      )} · In +${entry.inQty.toLocaleString('id-ID')} / Out -${entry.outQty.toLocaleString(
        'id-ID'
      )} ${entry.baseUom} · Net ${entry.targetQty.toLocaleString('id-ID')} (WMS prev ${currentSlocBal.toLocaleString(
        'id-ID'
      )})`;

      if (is7100) {
        const isAdd = rawDelta > 0;
        const absDelta = Number(Math.abs(rawDelta).toFixed(2));
        const tx: StockTransaction = {
          id: nextTxId++,
          time: cutoverTime,
          type: isAdd ? 'ADJUST_ADD' : 'ADJUST_SUB',
          itemCode: item.code,
          itemName: item.name,
          qtyDelta: 0,
          transferQty: absDelta,
          beforeStock: currentSlocBal,
          afterStock: Number(Math.max(0, entry.targetQty).toFixed(2)),
          barcode: docRef,
          toLocation: isAdd ? '7100' : undefined,
          fromLocation: isAdd ? undefined : '7100',
          batchNo: entry.sampleBatches[0] || undefined,
          poNo: entry.sampleDocs[0] || entry.sampleOrders[0] || undefined,
          docRef,
          gradeCode: item.grade,
          operator: user.username,
          note: noteText,
        };
        createdTxs.push(tx);
        workingTxs.unshift(tx);
        appliedCount += 1;
        totalAbsDelta = Number((totalAbsDelta + absDelta).toFixed(2));
        mappingUsed.add(`${entry.sapSloc}→7100`);
      } else {
        const beforeStock = item.stock;
        const afterStock = Math.max(0, Number((beforeStock + rawDelta).toFixed(2)));
        const effectiveSigned = Number((afterStock - beforeStock).toFixed(2));
        if (Math.abs(effectiveSigned) <= 0.01) continue;
        item.stock = afterStock;
        const isAdd = effectiveSigned > 0;
        const absDelta = Number(Math.abs(effectiveSigned).toFixed(2));
        const tx: StockTransaction = {
          id: nextTxId++,
          time: cutoverTime,
          type: isAdd ? 'ADJUST_ADD' : 'ADJUST_SUB',
          itemCode: item.code,
          itemName: item.name,
          qtyDelta: effectiveSigned,
          beforeStock,
          afterStock,
          barcode: docRef,
          toLocation: isAdd ? entry.targetSloc : undefined,
          fromLocation: isAdd ? undefined : entry.targetSloc,
          batchNo: entry.sampleBatches[0] || undefined,
          poNo: entry.sampleDocs[0] || entry.sampleOrders[0] || undefined,
          docRef,
          gradeCode: item.grade,
          operator: user.username,
          note: noteText,
        };
        createdTxs.push(tx);
        workingTxs.unshift(tx);
        appliedCount += 1;
        totalAbsDelta = Number((totalAbsDelta + absDelta).toFixed(2));
        mappingUsed.add(`${entry.sapSloc}→${entry.targetSloc}`);
      }
    }

    if (appliedCount === 0) {
      return { ok: false, message: t.messages.mb51NoRowsSelected };
    }

    const updatedItems = Array.from(itemMap.values());
    const mergedTxs = [...createdTxs.reverse(), ...state.transactions].sort((a, b) => {
      const cmp = b.time.localeCompare(a.time);
      return cmp !== 0 ? cmp : b.id - a.id;
    });

    const slocMappingSummary = Array.from(mappingUsed).join(', ');
    const snapshot: Mb51SyncSnapshot = {
      id: `mb51-sync-${Date.now()}`,
      syncedAt: timestamp,
      syncedBy: user.username,
      fileName: options.sourceFile || 'sap_mb51_history.xlsx',
      signature: options.uploadSignature,
      mode: options.mode,
      cutoverDate,
      totalRows: entries.length,
      uniqueDocuments: new Set(entries.flatMap((e) => e.sampleDocs)).size,
      appliedItemsCount: appliedCount,
      newItemsCreated,
      totalDeltaKg: totalAbsDelta,
      slocMappingSummary,
      notes: `Cut-over ${cutoverDate} · ${appliedCount} adjustment(s), ${newItemsCreated} new items`,
    };

    setState((prev) => {
      const nextAuditId = nextUniqueId(prev.auditLogs, 100);
      const sigSet = new Set(prev.mb51AppliedSignatures);
      if (options.uploadSignature) sigSet.add(options.uploadSignature);
      return {
        ...prev,
        items: updatedItems,
        transactions: mergedTxs,
        mb51SyncHistory: [snapshot, ...prev.mb51SyncHistory].slice(0, 50),
        mb51AppliedSignatures: Array.from(sigSet),
        auditLogs: [
          {
            id: nextAuditId,
            time: timestamp,
            user: user.username,
            action: 'MB51_BEGINNING_BALANCE',
            target: `stock_transactions (${options.sourceFile})`,
            detail: `ADMIN Beginning Balance (${options.mode} · ${cutoverDate}): ${appliedCount} SLOC groups adjusted (${totalAbsDelta.toLocaleString(
              'id-ID'
            )} total delta), ${newItemsCreated} new items registered [${slocMappingSummary}]`,
          },
          ...prev.auditLogs,
        ],
      };
    });

    return {
      ok: true,
      message: t.messages.mb51AppliedSuccess(
        appliedCount,
        totalAbsDelta.toLocaleString('id-ID'),
        newItemsCreated
      ),
    };
  };

  const submitAiSupportReport = (payload: {
    question: string;
    aiAnswer?: string;
    reason: AiSupportReportReason;
    userNote?: string;
    activePage: PageId;
  }): ActionResult & { reportCode?: string } => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    const question = payload.question.trim().slice(0, 2000);
    if (!question) {
      return { ok: false, message: t.assistant.reportQuestionRequired };
    }
    const aiAnswer = payload.aiAnswer ? payload.aiAnswer.trim().slice(0, 4000) : undefined;
    const userNote = payload.userNote ? payload.userNote.trim().slice(0, 1000) : undefined;

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
    const timeStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

    const nextId =
      state.aiSupportReports.reduce((max, r) => (r.id > max ? r.id : max), 0) + 1;
    const seqToday =
      state.aiSupportReports.filter((r) => r.code.startsWith(`ASK-${dateStamp}-`)).length + 1;
    const code = `ASK-${dateStamp}-${String(seqToday).padStart(3, '0')}`;

    const newReport: AiSupportReport = {
      id: nextId,
      code,
      createdAt: timeStr,
      appMode,
      workspace: state.activeWorkspace,
      activePage: payload.activePage,
      reportedBy: user.username,
      reportedRole: user.role,
      question,
      ...(aiAnswer ? { aiAnswer } : {}),
      reason: payload.reason,
      ...(userNote ? { userNote } : {}),
      status: 'OPEN',
      assignedTo: 'dwi',
    };

    const logId = state.auditLogs.reduce((max, l) => (l.id > max ? l.id : max), 0) + 1;
    const newLog: AuditLogEntry = {
      id: logId,
      time: timeStr,
      user: user.username,
      action: 'AI_REPORT_SUBMIT',
      target: code,
      detail: `Laporan pertanyaan AI ke dwi (${payload.reason}): ${question.slice(0, 120)}`,
    };

    setState((prev) => ({
      ...prev,
      aiSupportReports: [newReport, ...prev.aiSupportReports],
      auditLogs: [newLog, ...prev.auditLogs],
    }));

    return {
      ok: true,
      reportCode: code,
      message: t.assistant.reportSentSuccess(code),
    };
  };

  const resolveAiSupportReport = (reportId: number, adminReply: string): ActionResult => {
    const user = state.currentUser;
    if (!user || !canAccessMasterSetting(user)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const target = state.aiSupportReports.find((r) => r.id === reportId);
    if (!target) {
      return { ok: false, message: t.assistant.reportNotFound };
    }
    const trimmedReply = adminReply.trim().slice(0, 2000);
    if (!trimmedReply) {
      return { ok: false, message: t.assistant.adminReplyRequired };
    }
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const timeStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

    const logId = state.auditLogs.reduce((max, l) => (l.id > max ? l.id : max), 0) + 1;
    const newLog: AuditLogEntry = {
      id: logId,
      time: timeStr,
      user: user.username,
      action: 'AI_REPORT_RESOLVE',
      target: target.code,
      detail: `Dijawab oleh ${user.username}: ${trimmedReply.slice(0, 120)}`,
    };

    setState((prev) => ({
      ...prev,
      aiSupportReports: prev.aiSupportReports.map((r) =>
        r.id === reportId
          ? {
              ...r,
              status: 'RESOLVED',
              resolvedBy: user.username,
              resolvedAt: timeStr,
              adminReply: trimmedReply,
            }
          : r
      ),
      auditLogs: [newLog, ...prev.auditLogs],
    }));

    return {
      ok: true,
      message: t.assistant.adminResolveSuccess(target.code),
    };
  };

  const reopenAiSupportReport = (reportId: number): ActionResult => {
    const user = state.currentUser;
    if (!user || !canAccessMasterSetting(user)) {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const target = state.aiSupportReports.find((r) => r.id === reportId);
    if (!target) {
      return { ok: false, message: t.assistant.reportNotFound };
    }
    setState((prev) => ({
      ...prev,
      aiSupportReports: prev.aiSupportReports.map((r) =>
        r.id === reportId
          ? {
              ...r,
              status: 'OPEN',
            }
          : r
      ),
    }));
    return { ok: true, message: t.assistant.adminReopenSuccess(target.code) };
  };

  const changeOwnPassword = (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ): ActionResult => {
    const current = latestStateRef.current.currentUser;
    if (!current) {
      return { ok: false, message: t.login.errRequired };
    }
    if (!currentPassword || !newPassword || !confirmPassword) {
      return { ok: false, message: t.profile.errRequired };
    }
    const userRecord = latestStateRef.current.users.find(
      (u) => u.username.toLowerCase() === current.username.toLowerCase()
    );
    if (!userRecord) {
      return { ok: false, message: t.profile.errCurrentInvalid };
    }
    const currentDigest = sha256HexSync(currentPassword);
    const currentMatches =
      (userRecord.credentialDigest && userRecord.credentialDigest === currentDigest) ||
      (userRecord.password.length > 0 && userRecord.password === currentPassword);
    if (!currentMatches) {
      return { ok: false, message: t.profile.errCurrentInvalid };
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      return { ok: false, message: t.profile.errMinLength };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, message: t.profile.errMismatch };
    }
    if (newPassword === currentPassword) {
      return { ok: false, message: t.profile.errSameAsCurrent };
    }

    const nextDigest = sha256HexSync(newPassword);
    const timestamp = formatNowTimestamp();
    const targetLower = current.username.toLowerCase();

    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.username.toLowerCase() === targetLower
          ? { ...u, password: '', credentialDigest: nextDigest }
          : u
      ),
      currentUser:
        prev.currentUser && prev.currentUser.username.toLowerCase() === targetLower
          ? { ...prev.currentUser, password: '', credentialDigest: nextDigest }
          : prev.currentUser,
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: current.username,
          action: 'PASSWORD_CHANGE',
          target: `users (${current.username})`,
          detail: `User ${current.username} updated their own password`,
        },
        ...prev.auditLogs,
      ],
    }));

    return { ok: true, message: t.profile.passwordUpdated };
  };

  const updateOwnAvatar = (avatarDataUrl: string | null): ActionResult => {
    const current = latestStateRef.current.currentUser;
    if (!current) {
      return { ok: false, message: t.login.errRequired };
    }
    if (avatarDataUrl !== null) {
      if (!isSafeAvatarDataUrl(avatarDataUrl)) {
        return { ok: false, message: t.profile.avatarInvalidType };
      }
    }

    const timestamp = formatNowTimestamp();
    const targetLower = current.username.toLowerCase();
    const applyAvatar = (u: User): User => {
      if (avatarDataUrl === null) {
        const next: User = { ...u };
        delete next.avatarDataUrl;
        return next;
      }
      return { ...u, avatarDataUrl };
    };

    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.username.toLowerCase() === targetLower ? applyAvatar(u) : u
      ),
      currentUser:
        prev.currentUser && prev.currentUser.username.toLowerCase() === targetLower
          ? applyAvatar(prev.currentUser)
          : prev.currentUser,
      auditLogs: [
        {
          id: nextUniqueId(prev.auditLogs, 100),
          time: timestamp,
          user: current.username,
          action: 'AVATAR_UPDATE',
          target: `users (${current.username})`,
          detail:
            avatarDataUrl === null
              ? `User ${current.username} removed their profile photo`
              : `User ${current.username} updated their profile photo`,
        },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: avatarDataUrl ? t.profile.avatarUpdated : t.profile.avatarRemoved,
    };
  };

  return (
    <WmsContext.Provider
      value={{
        ...state,
        appMode,
        setAppMode,
        resetDemoData,
        language,
        setLanguage,
        theme,
        setTheme,
        t,
        login,
        setWorkspace,
        logout,
        recordTransaction,
        recordStockIn,
        bulkRecordProductionStockIn,
        bulkRecordMesGiFrom7100,
        bulkRecordReclaimStockIn,
        bulkDispatchReclaimTo7100,
        bulkRecordDustStockIn,
        bulkStockOutDustCartons,
        toggleBlockStockStatus,
        reverseTransaction,
        submitRevisionRequest,
        reviewRevisionRequest,
        executeRevisionRequest,
        upsertItem,
        bulkUpsertItems,
        upsertGrade,
        bulkUpsertGrades,
        upsertReference,
        bulkUpsertReferences,
        upsertUser,
        saveAlertSettings,
        saveInterfaceSettings,
        resetInterfaceSettings,
        exportWorkspaceBackup,
        importWorkspaceBackup,
        canViewPage,
        saveRolePermissions,
        isDuplicateCarton,
        uploadWasteRecords,
        clearWasteRecords,
        connectSecondaryDustRecords,
        uploadWasteBoms,
        resetDefaultWasteBoms,
        clearWasteBoms,
        uploadSecondaryBoms,
        resetDefaultSecondaryBoms,
        clearSecondaryBoms,
        registerFinishProductTarget,
        removeFinishProductTarget,
        deleteBomForFg,
        uploadSecondaryGrRecords,
        clearSecondaryGrRecords,
        uploadNtmLotMappings,
        applyNtmAjuMappings,
        assignNtmLotAju,
        resetDefaultNtmLots,
        clearNtmLots,
        uploadNtmConversionRules,
        upsertNtmConversionRule,
        resetDefaultNtmConversionRules,
        uploadNtmWasteRecords,
        loadDefaultNtmWasteRecords,
        clearNtmWasteRecords,
        uploadNtmBomRatios,
        uploadNtmProdGrRecords,
        uploadNtmProdGiRecords,
        resetDefaultNtmProdGrGi,
        clearNtmProdGrGi,
        syncSapSecondaryBoms,
        mb51SyncHistory: state.mb51SyncHistory,
        mb51AppliedSignatures: state.mb51AppliedSignatures,
        recordMb51ValidationCheck,
        applyMb51BeginningBalance,
        aiSupportReports: state.aiSupportReports,
        submitAiSupportReport,
        resolveAiSupportReport,
        reopenAiSupportReport,
        changeOwnPassword,
        updateOwnAvatar,
      }}
    >
      {children}
    </WmsContext.Provider>
  );
}

export function useWms(): WmsContextValue {
  const ctx = useContext(WmsContext);
  if (!ctx) {
    throw new Error('useWms must be used within WmsProvider');
  }
  return ctx;
}
