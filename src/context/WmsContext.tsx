import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  INITIAL_ALERT_SETTINGS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BOM_HIERARCHY,
  INITIAL_GRADES,
  INITIAL_ITEMS,
  INITIAL_REFERENCES,
  INITIAL_REVISION_REQUESTS,
  INITIAL_ROLE_PERMISSIONS,
  INITIAL_TRANSACTIONS,
  INITIAL_USERS,
  INITIAL_WASTE_BOM,
  INITIAL_WASTE_RECORDS,
} from '../data/initialData';
import { Language, TRANSLATIONS, Translations } from '../i18n/translations';
import {
  AlertSettings,
  AuditLogEntry,
  BulkDustStockInRow,
  BulkProductionStockInRow,
  BulkReclaimStockInRow,
  CutragBomNode,
  DustMetadata,
  DustStockOutCarton,
  GuiTheme,
  MasterGrade,
  PageId,
  ReclaimDispatchCarton,
  ReclaimMetadata,
  ReferenceMaps,
  ReferenceType,
  RevisionKind,
  RevisionRequest,
  RoleViewPermissions,
  StockItem,
  StockOutPurpose,
  StockTransaction,
  StorageLocationCode,
  TransactionType,
  User,
  UserRole,
  ViewPermissionKey,
  WasteBomEntry,
  WasteRecord,
} from '../types/wms';
import { extractCartonFromReclaimBarcode } from '../utils/reclaimParser';
import { addMonthsIso, extractBoxSeqFromDustBarcode } from '../utils/dustParser';
import {
  CHAMBER_CAPACITIES,
  computeAllChamberOccupancy,
  computeCropYearBalances,
  computeSlocBalances,
  computeStockStatus,
  formatNowTimestamp,
  formatSlocLabel,
  isChamberCode,
  isRawMaterial21DigitItem,
  normalizeChamberCode,
} from '../utils/barcode';

interface WmsState {
  currentUser: User | null;
  users: User[];
  items: StockItem[];
  grades: MasterGrade[];
  references: ReferenceMaps;
  transactions: StockTransaction[];
  auditLogs: AuditLogEntry[];
  alertSettings: AlertSettings;
  rolePermissions: RoleViewPermissions;
  wasteRecords: WasteRecord[];
  wasteBoms: WasteBomEntry[];
  bomHierarchy: CutragBomNode[];
  revisionRequests: RevisionRequest[];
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
  ajuNo?: string;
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
  ajuNo: string;
  location: string;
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

interface WmsContextValue extends WmsState {
  language: Language;
  setLanguage: (lang: Language) => void;
  theme: GuiTheme;
  setTheme: (theme: GuiTheme) => void;
  t: Translations;
  login: (username: string, password: string) => ActionResult;
  logout: () => void;
  recordTransaction: (input: RecordTransactionInput) => ActionResult;
  recordStockIn: (input: RecordStockInInput) => ActionResult;
  bulkRecordProductionStockIn: (
    rows: BulkProductionStockInRow[],
    sourceFile: string,
    skipDuplicates?: boolean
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
  upsertUser: (username: string, password: string, role: UserRole) => ActionResult;
  saveAlertSettings: (
    rules: AlertSettings,
    thresholds: Record<string, number>
  ) => ActionResult;
  canViewPage: (page: PageId, role?: UserRole) => boolean;
  saveRolePermissions: (permissions: RoleViewPermissions) => ActionResult;
  isDuplicateCarton: (barcode: string, cartonNo?: string, lotId?: string) => boolean;
  uploadWasteRecords: (records: WasteRecord[], sourceFile: string) => void;
  clearWasteRecords: () => void;
  uploadWasteBoms: (
    boms: WasteBomEntry[],
    sourceFile: string,
    hierarchy?: CutragBomNode[]
  ) => void;
  resetDefaultWasteBoms: () => void;
  clearWasteBoms: () => void;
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
  const existingNames = new Set(stored.map((u) => u.username.toLowerCase()));
  const missing = INITIAL_USERS.filter((u) => !existingNames.has(u.username.toLowerCase()));
  return [...stored, ...missing];
}

function mapPageToPermissionKey(page: PageId): ViewPermissionKey {
  if (page === 'detail') return 'saldo';
  if (page === 'peringatan') return 'setting';
  return page;
}

const STORAGE_KEY = 'wms_primary_state_v1';
const LANG_STORAGE_KEY = 'wms_primary_lang_v1';
const THEME_STORAGE_KEY = 'wms_primary_theme_v1';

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
    if (saved === 'light' || saved === 'dark' || saved === 'industrial') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'light';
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

function mergeSeedItems(stored: StockItem[]): StockItem[] {
  const existingCodes = new Set(stored.map((i) => i.code));
  const missing = INITIAL_ITEMS.filter((i) => !existingCodes.has(i.code));
  return [...stored, ...missing];
}

function mergeSeedGrades(stored: MasterGrade[]): MasterGrade[] {
  const existingCodes = new Set(stored.map((g) => g.code.toUpperCase()));
  const missing = INITIAL_GRADES.filter(
    (g) => !existingCodes.has(g.code.toUpperCase())
  );
  return [...stored, ...missing];
}

function mergeSeedTransactions(stored: StockTransaction[]): StockTransaction[] {
  const mergedExisting = mergeInitialDocMetadata(stored);
  const existingIds = new Set(mergedExisting.map((t) => t.id));
  const missing = INITIAL_TRANSACTIONS.filter((t) => !existingIds.has(t.id));
  if (missing.length === 0) return mergedExisting;
  return [...mergedExisting, ...missing].sort((a, b) => {
    const cmp = b.time.localeCompare(a.time);
    return cmp !== 0 ? cmp : b.id - a.id;
  });
}

function loadInitialState(): WmsState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WmsState>;
      if (parsed && Array.isArray(parsed.items) && Array.isArray(parsed.transactions)) {
        const hasFullBomOctDecSeed = parsed.items.some((i) => i.code === '1000044607');
        const hasSlocChamberFlowSeed = parsed.transactions.some(
          (tx) => tx.type === 'TRANSFER_WAREHOUSE' || tx.toLocation === '8000'
        );
        const hasChamber6Seed = parsed.transactions.some(
          (tx) => tx.toLocation === 'CHAMBER_6'
        );
        const hasDustAndSalesSeed =
          parsed.items.some((i) => i.code === '1000053817') &&
          parsed.items.some((i) => i.code === '1000051968');
        const storedWaste = parsed.wasteRecords ?? [];
        const isOldAutoSeed =
          storedWaste.length === 0 ||
          storedWaste.every(
            (w) =>
              w.sourceFile === 'sap_waste_fifo_reference.xlsx' ||
              w.sourceFile === 'sap_bom_waste_fifo.xlsx'
          );
        const hasOldBomSeed =
          Array.isArray(parsed.wasteBoms) &&
          parsed.wasteBoms.length > 0 &&
          parsed.wasteBoms.length <= 12 &&
          parsed.wasteBoms.every((b) => b.bomBaseKg === undefined);

        const resolvedWasteBoms =
          !Array.isArray(parsed.wasteBoms) || parsed.wasteBoms.length === 0 || hasOldBomSeed
            ? INITIAL_WASTE_BOM
            : parsed.wasteBoms;

        const resolvedHierarchy =
          hasOldBomSeed ||
          !Array.isArray(parsed.bomHierarchy) ||
          parsed.bomHierarchy.length === 0
            ? resolvedWasteBoms.length > 0
              ? INITIAL_BOM_HIERARCHY
              : []
            : parsed.bomHierarchy;

        // Upgrade older seeds lacking the 39 BOM items, Chamber -> 8000 -> 7100 SLOC ledger, or Chamber 6 distribution
        if (!hasFullBomOctDecSeed || !hasSlocChamberFlowSeed || !hasChamber6Seed) {
          const customTxs = parsed.transactions.filter((tx) => tx.id > 600);
          return {
            currentUser: parsed.currentUser ?? null,
            users: mergeSeedUsers(parsed.users),
            items: INITIAL_ITEMS,
            grades: INITIAL_GRADES,
            references: mergeInitialReferences(parsed.references),
            transactions: [...customTxs, ...INITIAL_TRANSACTIONS],
            auditLogs: parsed.auditLogs ?? INITIAL_AUDIT_LOGS,
            alertSettings: parsed.alertSettings ?? INITIAL_ALERT_SETTINGS,
            rolePermissions: normalizeRolePermissions(parsed.rolePermissions),
            wasteRecords: isOldAutoSeed ? INITIAL_WASTE_RECORDS : storedWaste,
            wasteBoms: resolvedWasteBoms,
            bomHierarchy: resolvedHierarchy,
            revisionRequests: Array.isArray(parsed.revisionRequests)
              ? parsed.revisionRequests
              : INITIAL_REVISION_REQUESTS,
          };
        }

        const mergedItems = mergeSeedItems(parsed.items);
        const mergedGrades = mergeSeedGrades(parsed.grades ?? INITIAL_GRADES);
        const mergedTransactions = mergeSeedTransactions(parsed.transactions);
        if (!hasDustAndSalesSeed) {
          // Ensure newly seeded Dust & Semi-Product Sales items stay in sync with their seed stock
          const existingItems = parsed.items ?? [];
          const newSeedMap = new Map(
            INITIAL_ITEMS.filter((i) => !existingItems.some((p) => p.code === i.code)).map((i) => [
              i.code,
              i,
            ])
          );
          for (let idx = 0; idx < mergedItems.length; idx += 1) {
            const seedItem = newSeedMap.get(mergedItems[idx].code);
            if (seedItem) {
              mergedItems[idx] = seedItem;
            }
          }
        }

        return {
          currentUser: parsed.currentUser ?? null,
          users: mergeSeedUsers(parsed.users),
          items: mergedItems,
          grades: mergedGrades,
          references: mergeInitialReferences(parsed.references),
          transactions: mergedTransactions,
          auditLogs: parsed.auditLogs ?? INITIAL_AUDIT_LOGS,
          alertSettings: parsed.alertSettings ?? INITIAL_ALERT_SETTINGS,
          rolePermissions: normalizeRolePermissions(parsed.rolePermissions),
          wasteRecords: isOldAutoSeed ? INITIAL_WASTE_RECORDS : storedWaste,
          wasteBoms: resolvedWasteBoms,
          bomHierarchy: resolvedHierarchy,
          revisionRequests: Array.isArray(parsed.revisionRequests)
            ? parsed.revisionRequests
            : INITIAL_REVISION_REQUESTS,
        };
      }
    }
  } catch {
    // Fallback to initial seed
  }
  return {
    currentUser: null,
    users: INITIAL_USERS,
    items: INITIAL_ITEMS,
    grades: INITIAL_GRADES,
    references: INITIAL_REFERENCES,
    transactions: INITIAL_TRANSACTIONS,
    auditLogs: INITIAL_AUDIT_LOGS,
    alertSettings: INITIAL_ALERT_SETTINGS,
    rolePermissions: normalizeRolePermissions(),
    wasteRecords: INITIAL_WASTE_RECORDS,
    wasteBoms: INITIAL_WASTE_BOM,
    bomHierarchy: INITIAL_BOM_HIERARCHY,
    revisionRequests: INITIAL_REVISION_REQUESTS,
  };
}

const WmsContext = createContext<WmsContextValue | null>(null);

export function WmsProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<WmsState>(loadInitialState);
  const [language, setLanguage] = useState<Language>(loadInitialLanguage);
  const [theme, setTheme] = useState<GuiTheme>(loadInitialTheme);

  const t = TRANSLATIONS[language];

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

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
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const login = (username: string, password: string): ActionResult => {
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      return { ok: false, message: t.login.errRequired };
    }
    const found = state.users.find(
      (u) => u.username.toLowerCase() === cleanUser.toLowerCase() && u.password === password
    );
    if (!found) {
      return { ok: false, message: t.login.errInvalid };
    }
    const timestamp = formatNowTimestamp();
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;
    setState((prev) => ({
      ...prev,
      currentUser: found,
      auditLogs: [
        {
          id: nextAuditId,
          time: timestamp,
          user: found.username,
          action: 'USER_LOGIN',
          target: `users (${found.role})`,
          detail: `Operator/Admin ${found.username} login WMS Primary`,
        },
        ...prev.auditLogs,
      ],
    }));
    return { ok: true, message: t.login.successLogin(found.username) };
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
    const cleanAju = input.ajuNo?.trim() || '';
    if (input.type === 'STOCK_IN') {
      if (!cleanPo) {
        return { ok: false, message: t.messages.poRequired };
      }
      if (!cleanAju) {
        return { ok: false, message: t.messages.ajuRequired };
      }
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

    const slocBalances = computeSlocBalances(state.transactions, item.code, item.stock);

    let resolvedFromLoc: string | undefined = input.fromLocation?.trim() || undefined;
    let resolvedToLoc: string | undefined = input.toLocation?.trim() || undefined;

    if (input.type === 'STOCK_IN') {
      resolvedFromLoc = undefined;
      const targetChamber = normalizeChamberCode(input.toLocation, 'CHAMBER_1');
      const occupancy = computeAllChamberOccupancy(state.items, state.transactions)[targetChamber];
      const cap = CHAMBER_CAPACITIES[targetChamber];
      if (occupancy && occupancy.usedKg + input.qty > cap.maxKg) {
        return {
          ok: false,
          message: t.messages.chamberCapacityExceeded(
            formatSlocLabel(targetChamber),
            occupancy.usedKg.toLocaleString('id-ID'),
            cap.maxKg.toLocaleString('id-ID'),
            cap.maxBoxes.toLocaleString('id-ID'),
            input.qty.toLocaleString('id-ID')
          ),
        };
      }
      resolvedToLoc = targetChamber;
    } else if (input.type === 'TRANSFER_WAREHOUSE') {
      if (!isChamberCode(resolvedFromLoc)) {
        return { ok: false, message: t.messages.invalidTransferLocation };
      }
      const chamberAvail = slocBalances.chambers[resolvedFromLoc] ?? 0;
      if (chamberAvail < input.qty) {
        return {
          ok: false,
          message: t.messages.insufficientSlocStock(
            formatSlocLabel(resolvedFromLoc),
            item.name,
            chamberAvail.toLocaleString('id-ID'),
            input.qty.toLocaleString('id-ID')
          ),
        };
      }
      resolvedToLoc = '8000';
    } else if (input.type === 'MOVE_TO_PRODUCTION') {
      resolvedFromLoc = resolvedFromLoc || '8000';
      resolvedToLoc = '7100';
    } else if (input.type === 'STOCK_OUT' || input.type === 'ADJUST_SUB') {
      resolvedFromLoc = resolvedFromLoc || '8000';
      resolvedToLoc = undefined;
    } else if (input.type === 'ADJUST_ADD') {
      resolvedFromLoc = undefined;
      resolvedToLoc = resolvedToLoc || '8000';
    }

    const isTransfer = input.type === 'TRANSFER_WAREHOUSE';
    const isInbound = input.type === 'STOCK_IN' || input.type === 'ADJUST_ADD';
    const qtyDelta = isTransfer ? 0 : isInbound ? input.qty : -input.qty;
    const beforeStock = item.stock;
    const afterStock = Number((beforeStock + qtyDelta).toFixed(2));

    if (!isInbound && !isTransfer && afterStock < 0) {
      return {
        ok: false,
        message: t.messages.insufficientStock(
          item.name,
          beforeStock.toLocaleString('id-ID'),
          input.qty.toLocaleString('id-ID')
        ),
      };
    }

    if (
      input.type === 'MOVE_TO_PRODUCTION' ||
      input.type === 'STOCK_OUT' ||
      input.type === 'ADJUST_SUB'
    ) {
      if (resolvedFromLoc === '8000') {
        const avail8000 = slocBalances.warehouse8000;
        if (avail8000 < input.qty) {
          return {
            ok: false,
            message: t.messages.insufficientSlocStock(
              formatSlocLabel('8000'),
              item.name,
              avail8000.toLocaleString('id-ID'),
              input.qty.toLocaleString('id-ID')
            ),
          };
        }
      } else if (isChamberCode(resolvedFromLoc)) {
        const availChamber = slocBalances.chambers[resolvedFromLoc] ?? 0;
        if (availChamber < input.qty) {
          return {
            ok: false,
            message: t.messages.insufficientSlocStock(
              formatSlocLabel(resolvedFromLoc),
              item.name,
              availChamber.toLocaleString('id-ID'),
              input.qty.toLocaleString('id-ID')
            ),
          };
        }
      }
    }

    if (!isInbound && !isTransfer && cleanCropYear) {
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
    const nextTxId = (state.transactions[0]?.id ?? 400) + 1;
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

    // Manual STOCK_IN does NOT generate or require Batch No. or Lot ID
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
      transferQty: isTransfer ? input.qty : undefined,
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
      poNo: cleanPo || undefined,
      ajuNo: cleanAju || undefined,
      operator: user.username,
      note:
        (input.note ?? '').trim() ||
        (isTransfer && resolvedFromLoc
          ? `${formatSlocLabel(resolvedFromLoc)} → ${formatSlocLabel('8000')}`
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
      action: 'CREATE_TXN',
      target: `stock_transactions (#${nextTxId})`,
      detail: `${input.type}${purposeDetail} | Item: ${item.code}${slocDetail}${cleanCropYear ? ` | CY: ${cleanCropYear}` : ''}${resolvedBatchNo ? ` | Batch: ${resolvedBatchNo}` : ''}${resolvedLotId ? ` | Lot: ${resolvedLotId}` : ''} | Qty: ${input.qty} | Saldo: ${beforeStock} -> ${afterStock}`,
    };

    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.code === item.code ? { ...i, stock: afterStock } : i
      ),
      transactions: [newTx, ...prev.transactions],
      auditLogs: [newAudit, ...prev.auditLogs],
    }));

    return {
      ok: true,
      message: t.messages.txRecorded(nextTxId, input.type),
    };
  };

  const recordStockIn = (input: RecordStockInInput): ActionResult => {
    const supplierName = state.references.supplier[input.supplierCode] || input.supplierCode;
    const cleanPo = input.docNo.trim();
    const cleanAju = (input.ajuNo ?? '').trim();
    const cleanCy = (input.cropYear ?? '').trim();
    const chamberCode = normalizeChamberCode(input.location, 'CHAMBER_1');
    const chamberLabel = formatSlocLabel(chamberCode);
    const combinedNote = [
      cleanPo,
      cleanAju ? `AJU: ${cleanAju}` : '',
      cleanCy ? `CY ${cleanCy}` : '',
      supplierName ? `Supplier: ${supplierName}` : '',
      chamberLabel,
      input.note.trim(),
    ]
      .filter(Boolean)
      .join(' · ');

    return recordTransaction({
      type: 'STOCK_IN',
      itemCode: input.itemCode,
      qty: input.qty,
      toLocation: chamberCode,
      barcode: '-',
      cropYear: cleanCy || undefined,
      poNo: cleanPo || undefined,
      ajuNo: cleanAju || undefined,
      note: combinedNote,
    });
  };

  const bulkRecordProductionStockIn = (
    rows: BulkProductionStockInRow[],
    sourceFile: string,
    skipDuplicates = true
  ): ActionResult => {
    const user = state.currentUser;
    if (!user) {
      return { ok: false, message: t.messages.sessionExpired };
    }
    if (user.role === 'VIEWER') {
      return { ok: false, message: t.messages.readOnlyBlocked };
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

    let nextTxId = (state.transactions[0]?.id ?? 400) + 1;
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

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
        item = {
          code: sapCode,
          name: itemName,
          category: row.category,
          grade: row.category === 'DIET' ? 'DIET' : row.category === 'TOAST' ? 'TOAST' : 'CTR',
          stock: 0,
          minThreshold: 500,
          qtyRule: 'MES Semi Packing Lot (Excel)',
        };
        itemMap.set(sapCode, item);
      }

      const beforeStock = item.stock;
      const afterStock = Number((beforeStock + qty).toFixed(2));
      item.stock = afterStock;

      const noteParts = [
        batchNo ? `Batch ${batchNo}` : '',
        `Lot ${lotId}`,
        row.workOrder ? `WO ${row.workOrder}` : '',
        row.worker ? row.worker : '',
        row.operationId ? `(${row.operationId})` : '',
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
        toLocation: '8000',
        barcode: lotId,
        batchNo: batchNo || undefined,
        lotId,
        cartonNo: lotId,
        gradeCode: item.grade,
        poNo: row.workOrder?.trim() || undefined,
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
      detail: `Excel Semi-Product Stock In: +${addedCount} lots (${totalAddedKg.toLocaleString(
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
      auditLogs: [auditEntry, ...prev.auditLogs],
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

    let nextTxId = Math.max(600, state.transactions[0]?.id ?? 600) + 1;
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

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
      auditLogs: [auditEntry, ...prev.auditLogs],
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
    let nextTxId = Math.max(600, state.transactions[0]?.id ?? 600) + 1;
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;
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
      auditLogs: [auditEntry, ...prev.auditLogs],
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

    let nextTxId = Math.max(600, state.transactions[0]?.id ?? 600) + 1;
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

    const newTxs: StockTransaction[] = [];
    let addedCount = 0;
    let skippedCount = 0;
    let newItemsCount = 0;
    let totalAddedKg = 0;
    const seenInUpload = new Set<string>();
    const destLoc = toLocation === '7100' ? '8000' : toLocation;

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
          qtyRule: 'Barcode Dust 29-Digit (SCRAP 200 kg)',
        };
        itemMap.set(materialId, item);
      }

      const beforeStock = item.stock;
      const afterStock = Number((beforeStock + qty).toFixed(2));
      item.stock = afterStock;

      const boxSeq = extractBoxSeqFromDustBarcode(barcodeId);
      const packCompact = (row.packingDate || '').replace(/-/g, '').slice(2, 8) || '260302';
      const lotId = `DST-${packCompact}-${boxSeq}`;
      const txTime =
        row.packingDate && /^\d{4}-\d{2}-\d{2}$/.test(row.packingDate.trim())
          ? `${row.packingDate.trim()} 08:00`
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
        toLocation: destLoc,
        barcode: barcodeId,
        batchNo: row.packingDate || undefined,
        lotId,
        cartonNo: boxSeq,
        gradeCode: item.grade,
        operator: user.username,
        note: `Dust Label Print In (${destLoc}) · ${row.materialType || 'SCRAP'} ${materialId}`,
        dustMeta: {
          unit: row.unit || 'kg',
          materialType: row.materialType || 'SCRAP',
          packingDate: row.packingDate || undefined,
          bestBeforeDate: row.bestBeforeDate || addMonthsIso(row.packingDate, 6) || undefined,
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
      detail: `Excel Dust Stock In (${formatSlocLabel(destLoc)}): +${addedCount} box (${totalAddedKg.toLocaleString(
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
      auditLogs: [auditEntry, ...prev.auditLogs],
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
    let nextTxId = Math.max(600, state.transactions[0]?.id ?? 600) + 1;
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;
    const cleanDoc = docRef.trim();
    const cleanNote =
      note.trim() ||
      `${purpose === 'SALES' ? 'Sales Dust' : purpose === 'DISPOSE' ? 'Dispose Dust' : 'Outflow Dust'}${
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
        fromLocation: '8000',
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
      target: `stock_transactions (${cartons.length} box)`,
      detail: `Dust Stock Out (${purpose}): ${cartons.length} box (${totalOutKg.toLocaleString(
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
      auditLogs: [auditEntry, ...prev.auditLogs],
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
    const nextTxId = (state.transactions[0]?.id ?? 400) + 1;
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

    if (targetTx.type === 'TRANSFER_WAREHOUSE') {
      const qtyMoved = Math.abs(targetTx.transferQty ?? targetTx.qtyDelta);
      const fromSloc = targetTx.toLocation || '8000';
      const toSloc = targetTx.fromLocation || 'CHAMBER_1';
      const sloc = computeSlocBalances(state.transactions, item.code, item.stock);
      if (fromSloc === '8000' && sloc.warehouse8000 < qtyMoved) {
        return {
          ok: false,
          message: t.messages.insufficientSlocStock(
            formatSlocLabel('8000'),
            item.name,
            sloc.warehouse8000.toLocaleString('id-ID'),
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
        auditLogs: [auditEntry, ...prev.auditLogs],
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
      auditLogs: [auditEntry, ...prev.auditLogs],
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
      targetTx.type === 'TRANSFER_WAREHOUSE'
        ? Math.abs(targetTx.transferQty ?? targetTx.qtyDelta)
        : Math.abs(targetTx.qtyDelta);

    if (input.kind === 'QTY_REVISION') {
      const pQty = Number(input.proposedQty ?? 0);
      if (!pQty || Number.isNaN(pQty) || pQty <= 0) {
        return { ok: false, message: t.messages.qtyPositiveRequired };
      }
    }

    const nextId = (state.revisionRequests[0]?.id ?? 0) + 1;
    const revCode = `REV-${String(nextId).padStart(3, '0')}`;
    const timestamp = formatNowTimestamp();
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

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
      auditLogs: [auditEntry, ...prev.auditLogs],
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

    const cleanNote = managerNote.trim();
    if (!approve && !cleanNote) {
      return { ok: false, message: t.messages.revisionNoteRequired };
    }

    const timestamp = formatNowTimestamp();
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;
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
      auditLogs: [auditEntry, ...prev.auditLogs],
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
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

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
        auditLogs: [auditEntry, ...prev.auditLogs],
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

    const nextTxId = Math.max(600, state.transactions[0]?.id ?? 600) + 1;

    if (rev.kind === 'VOID_REVERSAL') {
      if (targetTx.type === 'TRANSFER_WAREHOUSE') {
        const qtyMoved = Math.abs(targetTx.transferQty ?? targetTx.qtyDelta);
        const fromSloc = targetTx.toLocation || '8000';
        const toSloc = targetTx.fromLocation || 'CHAMBER_1';
        const sloc = computeSlocBalances(state.transactions, item.code, item.stock);
        if (fromSloc === '8000' && sloc.warehouse8000 < qtyMoved) {
          return {
            ok: false,
            message: t.messages.insufficientSlocStock(
              formatSlocLabel('8000'),
              item.name,
              sloc.warehouse8000.toLocaleString('id-ID'),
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
          auditLogs: [auditEntry, ...prev.auditLogs],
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
        auditLogs: [auditEntry, ...prev.auditLogs],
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
          const sloc = computeSlocBalances(state.transactions, item.code, item.stock);
          const fromLoc = diff > 0 ? targetTx.fromLocation || 'CHAMBER_1' : targetTx.toLocation || '8000';
          const toLoc = diff > 0 ? targetTx.toLocation || '8000' : targetTx.fromLocation || 'CHAMBER_1';
          const absDiff = Math.abs(diff);
          if (fromLoc === '8000' && sloc.warehouse8000 < absDiff) {
            return {
              ok: false,
              message: t.messages.insufficientSlocStock(
                formatSlocLabel('8000'),
                item.name,
                sloc.warehouse8000.toLocaleString('id-ID'),
                absDiff.toLocaleString('id-ID')
              ),
            };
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
              ? targetTx.toLocation || 'CHAMBER_1'
              : targetTx.fromLocation || '8000';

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
      auditLogs: [auditEntry, ...prev.auditLogs],
    }));

    return {
      ok: true,
      message: t.messages.revisionExecuted(rev.code, resultingTx?.id ?? targetTx.id),
    };
  };

  const upsertItem = (code: string, name: string, category: string): ActionResult => {
    if (state.currentUser?.role !== 'ADMIN') {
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
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;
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
          id: nextAuditId,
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
    if (state.currentUser?.role !== 'ADMIN') {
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
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;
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
          id: nextAuditId,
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
    if (state.currentUser?.role !== 'ADMIN') {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const cleanCode = code.trim();
    const cleanLabel = label.trim();
    if (!cleanCode || !cleanLabel) {
      return { ok: false, message: t.messages.refFieldsRequired };
    }
    const user = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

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
          id: nextAuditId,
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
    if (state.currentUser?.role !== 'ADMIN') {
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
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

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
            id: nextAuditId,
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
    if (state.currentUser?.role !== 'ADMIN') {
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
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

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
            id: nextAuditId,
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
    if (state.currentUser?.role !== 'ADMIN') {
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
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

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
            id: nextAuditId,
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

  const upsertUser = (username: string, password: string, role: UserRole): ActionResult => {
    if (state.currentUser?.role !== 'ADMIN') {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const cleanUser = username.trim();
    if (!cleanUser || password.length < 4) {
      return {
        ok: false,
        message: t.messages.userFieldsRequired,
      };
    }
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;
    const existing = state.users.find(
      (u) => u.username.toLowerCase() === cleanUser.toLowerCase()
    );

    setState((prev) => ({
      ...prev,
      users: existing
        ? prev.users.map((u) =>
            u.username.toLowerCase() === cleanUser.toLowerCase()
              ? { username: cleanUser, password, role }
              : u
          )
        : [...prev.users, { username: cleanUser, password, role }],
      auditLogs: [
        {
          id: nextAuditId,
          time: timestamp,
          user: actor,
          action: existing ? 'RESET_USER' : 'CREATE_USER',
          target: `users (${cleanUser})`,
          detail: `${existing ? 'Reset password & role' : 'Create account'} ${cleanUser} as ${role}`,
        },
        ...prev.auditLogs,
      ],
    }));

    return {
      ok: true,
      message: t.messages.userSaved(cleanUser, role, Boolean(existing)),
    };
  };

  const saveAlertSettings = (
    rules: AlertSettings,
    thresholds: Record<string, number>
  ): ActionResult => {
    if (state.currentUser?.role !== 'ADMIN') {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const actor = state.currentUser?.username ?? 'admin';
    const timestamp = formatNowTimestamp();
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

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
          id: nextAuditId,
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

  const canViewPage = (page: PageId, role?: UserRole): boolean => {
    const targetRole = role ?? state.currentUser?.role;
    if (!targetRole) return false;
    const key = mapPageToPermissionKey(page);
    if (key === 'setting') {
      return targetRole === 'ADMIN';
    }
    return Boolean(state.rolePermissions[targetRole]?.[key]);
  };

  const saveRolePermissions = (permissions: RoleViewPermissions): ActionResult => {
    if (state.currentUser?.role !== 'ADMIN') {
      return { ok: false, message: t.messages.settingAdminOnly };
    }
    const normalized = normalizeRolePermissions(permissions);
    const actor = state.currentUser.username;
    const timestamp = formatNowTimestamp();
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;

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
          id: nextAuditId,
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
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;
    const totalKg = records.reduce((acc, r) => acc + r.wasteQty, 0);

    setState((prev) => ({
      ...prev,
      wasteRecords: records,
      auditLogs: [
        {
          id: nextAuditId,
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
    if (state.currentUser?.role === 'VIEWER') return;
    setState((prev) => ({
      ...prev,
      wasteRecords: [],
    }));
  };

  const uploadWasteBoms = (
    boms: WasteBomEntry[],
    sourceFile: string,
    hierarchy?: CutragBomNode[]
  ) => {
    if (state.currentUser?.role !== 'ADMIN') return;
    const actor = state.currentUser.username;
    const timestamp = formatNowTimestamp();
    const nextAuditId = (state.auditLogs[0]?.id ?? 100) + 1;
    const wasteCount = new Set(boms.map((b) => b.wasteCode)).size;

    setState((prev) => ({
      ...prev,
      wasteBoms: boms,
      bomHierarchy: hierarchy ?? prev.bomHierarchy,
      auditLogs: [
        {
          id: nextAuditId,
          time: timestamp,
          user: actor,
          action: 'UPLOAD_WASTE_BOM',
          target: `waste_bom (${sourceFile})`,
          detail: `Upload ${boms.length} BOM rows across ${wasteCount} waste codes`,
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const resetDefaultWasteBoms = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    uploadWasteBoms(
      INITIAL_WASTE_BOM,
      'sap_cutrag_1000051968_bom.xlsx',
      INITIAL_BOM_HIERARCHY
    );
  };

  const clearWasteBoms = () => {
    if (state.currentUser?.role !== 'ADMIN') return;
    setState((prev) => ({
      ...prev,
      wasteBoms: [],
      bomHierarchy: [],
    }));
  };

  return (
    <WmsContext.Provider
      value={{
        ...state,
        language,
        setLanguage,
        theme,
        setTheme,
        t,
        login,
        logout,
        recordTransaction,
        recordStockIn,
        bulkRecordProductionStockIn,
        bulkRecordReclaimStockIn,
        bulkDispatchReclaimTo7100,
        bulkRecordDustStockIn,
        bulkStockOutDustCartons,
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
        canViewPage,
        saveRolePermissions,
        isDuplicateCarton,
        uploadWasteRecords,
        clearWasteRecords,
        uploadWasteBoms,
        resetDefaultWasteBoms,
        clearWasteBoms,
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
