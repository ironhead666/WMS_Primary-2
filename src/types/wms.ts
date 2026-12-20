export type UserRole = 'ADMIN' | 'OPERATOR' | 'MANAGER' | 'VIEWER';

export type UserWorkspaceScope = 'PRIMARY' | 'SECONDARY' | 'ALL';

export type AppMode = 'DEMO' | 'LIVE';

export interface User {
  username: string;
  password: string;
  credentialDigest?: string;
  role: UserRole;
  workspaceScope?: UserWorkspaceScope;
  avatarDataUrl?: string;
}

export interface FinishProductBomTarget {
  fgCode: string;
  fgName: string;
  stage: ProcessStage;
  cutRagCode?: string;
  uom?: string;
  notes?: string;
}

export interface BomUploadMeta {
  fgCode: string;
  sourceFile: string;
  uploadedAt: string;
  uploadedBy: string;
}

export type PageId =
  | 'dashboard'
  | 'transaksi'
  | 'tambah-stok'
  | 'saldo'
  | 'detail'
  | 'laporan'
  | 'pembatalan'
  | 'setting'
  | 'peringatan'
  | 'traceability'
  | 'manual';

export type ViewPermissionKey =
  | 'dashboard'
  | 'transaksi'
  | 'tambah-stok'
  | 'saldo'
  | 'laporan'
  | 'pembatalan'
  | 'traceability'
  | 'manual'
  | 'setting';

export type RoleViewPermissions = Record<UserRole, Record<ViewPermissionKey, boolean>>;

export type ChamberCode =
  | 'CHAMBER_1'
  | 'CHAMBER_2'
  | 'CHAMBER_3'
  | 'CHAMBER_4'
  | 'CHAMBER_5'
  | 'CHAMBER_6';

export type StorageLocationCode = ChamberCode | '8000' | '8100' | '7100';

export type SlocFilterKey = 'ALL' | 'CHAMBERS_ALL' | ChamberCode | '8000' | '8100' | '7100';

export type SaldoViewMode = 'summary' | 'matrix' | 'wip-7100';

export type GuiTheme = 'horizon-light' | 'horizon-dark' | 'quartz-light' | 'quartz-dark';

export type TransactionType =
  | 'MOVE_TO_PRODUCTION'
  | 'GOODS_ISSUE_MES'
  | 'TRANSFER_WAREHOUSE'
  | 'STOCK_IN'
  | 'STOCK_OUT'
  | 'ADJUST_ADD'
  | 'ADJUST_SUB';

export type StockStatus = 'Aman' | 'Menipis' | 'Kritis';

export interface StockItem {
  code: string;
  name: string;
  category: string;
  grade: string;
  stock: number;
  minThreshold: number;
  qtyRule: string;
}

export interface MasterGrade {
  code: string;
  defaultQty: number;
  targetItemCode: string;
  gradeType: string;
}

export type ReferenceType = 'origin' | 'supplier' | 'type' | 'crop_year';

export type ReferenceMaps = Record<ReferenceType, Record<string, string>>;

export type StockOutPurpose = 'SALES' | 'DISPOSE' | 'SAMPLE_OTHER';

export type SalesDisposeGroup = 'CUTRAG' | 'DIET' | 'TOAST' | 'DUST';

export interface ReclaimMetadata {
  finishedGoodsCode?: string;
  finishedGoodsName?: string;
  cutRagCode?: string;
  cutRagName?: string;
  packingDate?: string;
  bestBeforeDate?: string;
  cutWidth?: string;
  specialLeaf?: string;
  wipType?: string;
  expiredDate?: string;
  createDate?: string;
  masterData?: string;
}

export interface DustMetadata {
  unit?: string;
  materialType?: string;
  packingDate?: string;
  bestBeforeDate?: string;
  startDate?: string;
  endDate?: string;
  isActualPeriod?: boolean;
}

export type ProcessStage = 'PRIMARY' | 'SECONDARY';

export interface StockTransaction {
  id: number;
  time: string;
  type: TransactionType;
  itemCode: string;
  itemName: string;
  qtyDelta: number;
  transferQty?: number;
  beforeStock: number;
  afterStock: number;
  fromLocation?: string;
  toLocation?: string;
  barcode: string;
  batchNo?: string;
  lotId?: string;
  cartonNo?: string;
  gradeCode?: string;
  cropYear?: string;
  poNo?: string;
  blNo?: string;
  ajuNo?: string;
  ppgNo?: string;
  sapProcess?: string;
  machineGroup?: string;
  matGroupDesc?: string;
  processStage?: ProcessStage;
  chamberStartDate?: string;
  chamberEndDate?: string;
  fumigationStartDate?: string;
  fumigationEndDate?: string;
  stuffingDate?: string;
  actualPeriodStart?: string;
  actualPeriodEnd?: string;
  isBlockStock?: boolean;
  blockStatus?: 'BLOCKED' | 'RELEASED';
  tmDocNo?: string;
  operator: string;
  note: string;
  reversed?: boolean;
  reversedById?: number;
  outflowPurpose?: StockOutPurpose;
  docRef?: string;
  revisionCode?: string;
  reclaimMeta?: ReclaimMetadata;
  dustMeta?: DustMetadata;
}

export interface AuditLogEntry {
  id: number;
  time: string;
  user: string;
  action: string;
  target: string;
  detail: string;
}

export interface AlertSettings {
  bannerOnTransaction: boolean;
  warnDuplicateCarton: boolean;
  blockCriticalStockOut: boolean;
}

export interface SapInterfaceConfig {
  enabled: boolean;
  plantCode: string;
  defaultAutoSloc: boolean;
  skipDuplicateLotOnImport: boolean;
  allowBomCs12Import: boolean;
  endpointUrl: string;
}

export interface MesInterfaceConfig {
  enabled: boolean;
  defaultGiSloc: StorageLocationCode;
  autoTagWoBarcode: boolean;
  allowGiBatchUpload: boolean;
  endpointUrl: string;
}

export interface WmsInterfaceConfig {
  autoSyncDustTo8100: boolean;
  autoBridgeReclaimTo8000: boolean;
  enforceChamberC48Limit: boolean;
  defaultWarehouseSloc: '8000' | '8100';
  defaultDustSloc: '8100' | '8000';
}

export interface SystemInterfaceSettings {
  sap: SapInterfaceConfig;
  mes: MesInterfaceConfig;
  wms: WmsInterfaceConfig;
}

export type SemiProductCategory =
  | 'CUTRAG PRODUKSI'
  | 'DIET'
  | 'TOAST'
  | 'MIX TOB'
  | 'CASING FLAVOR';

export interface BulkProductionStockInRow {
  sapCode: string;
  itemName: string;
  batchNo: string;
  lotId: string;
  qty: number;
  category: SemiProductCategory;
  sourceSystem?: 'MES' | 'SAP';
  destinationLocation?: StorageLocationCode | '7910';
  chamberStartDate?: string;
  chamberEndDate?: string;
  workOrder?: string;
  workDate?: string;
  worker?: string;
  operationId?: string;
  plant?: string;
  prodProcess?: string;
  prodProcessDesc?: string;
  machineGroup?: string;
  materialGroup?: string;
  matGroupDesc?: string;
  ppgNo?: string;
  sapStorageLocation?: string;
  orderEndDate?: string;
  postingDate?: string;
  sapStatus?: string;
  trialProduct?: string;
  processStage?: ProcessStage;
  poNo?: string;
  blNo?: string;
  ajuNo?: string;
  regDate?: string;
  customsType?: string;
}

export interface BulkReclaimStockInRow {
  barcodeId: string;
  finishedGoodsCode: string;
  finishedGoodsName: string;
  weight: number;
  reclaimCode: string;
  reclaimName: string;
  cutRagCode: string;
  cutRagName: string;
  type?: string;
  packingDate: string;
  bestBeforeDate?: string;
  location?: string;
  cutWidth?: string;
  tjns?: string;
  specialLeaf?: string;
  wipType?: string;
  expiredDate?: string;
  createDate?: string;
  masterData?: string;
}

export interface ReclaimDispatchCarton {
  barcodeId: string;
  reclaimCode: string;
  reclaimName: string;
  qty: number;
  batchNo?: string;
  lotId?: string;
  cartonNo?: string;
  reclaimMeta?: ReclaimMetadata;
}

export interface BulkDustStockInRow {
  barcodeId: string;
  weight: number;
  unit?: string;
  materialId: string;
  materialName: string;
  materialType: string;
  packingDate: string;
  bestBeforeDate?: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  isActualPeriod?: boolean;
}

export interface BulkMesGiRow {
  workOrder: string;
  sapCode: string;
  itemName: string;
  qty: number;
  giDate: string;
  lotId?: string;
  batchNo?: string;
  note?: string;
}

export interface DustStockOutCarton {
  barcodeId: string;
  materialId: string;
  materialName: string;
  qty: number;
  packingDate?: string;
  bestBeforeDate?: string;
  dustMeta?: DustMetadata;
}

export interface WasteRecord {
  id: string;
  wasteDate: string;
  itemCode: string;
  itemName: string;
  wasteQty: number;
  lineOrReason: string;
  batchRef: string;
  lotIdRef?: string;
  cropYearRef?: string;
  poRef?: string;
  ajuRef?: string;
  processStage?: ProcessStage;
  finishedGoodCode?: string;
  finishedGoodName?: string;
  cutRagCodeRef?: string;
  ppgNoRef?: string;
  uploadedAt: string;
  sourceFile: string;
}

export type BomNodeType =
  | 'HEADER'
  | 'SEMI_PRODUCT'
  | 'RAW_MATERIAL'
  | 'PACKAGING'
  | 'WASTE';

export interface CutragBomNode {
  id: string;
  fgCode: string;
  fgName: string;
  level: number;
  itemNumber?: string;
  assemblyIndicator?: string;
  componentCode: string;
  description: string;
  compQtyPer100Kg: number;
  uom: string;
  ratioPer100KgPct: number;
  shareInParentPct: number;
  parentCode: string;
  parentDesc: string;
  isGroupHeader: boolean;
  isWaste: boolean;
  nodeType: BomNodeType;
}

export interface WasteBomEntry {
  id: string;
  finishedGoodCode: string;
  finishedGoodName: string;
  wasteCode: string;
  wasteName: string;
  processName: string;
  sourceItemCode: string;
  sourceItemName: string;
  bomQty: number;
  shareRatio: number;
  level?: number;
  parentCode?: string;
  uom?: string;
  bomBaseKg?: number;
  ratioPer100KgPct?: number;
}

export interface SecondaryBomEntry {
  id: string;
  fgCode: string;
  fgName: string;
  cutRagCode: string;
  cutRagName: string;
  cutRagQtyPerUnitKg: number;
  cutRagShareRatio: number;
  wasteCode: string;
  wasteName: string;
  processName: string;
  stdWastePct: number;
}

export interface SecondaryProductionRecord {
  id: string;
  prodDate: string;
  prodOrder: string;
  batchNo: string;
  fgCode: string;
  fgName: string;
  fgQty: number;
  fgUom: string;
  cutRagCode: string;
  cutRagName: string;
  cutRagConsumedKg: number;
  primaryPpgNo?: string;
  primaryProdOrder?: string;
  uploadedAt?: string;
  sourceFile: string;
}

export type NtmCategory =
  | 'FILTER_ROD'
  | 'CIGARETTE_PAPER'
  | 'TIPPING_PAPER'
  | 'INNER_LINER_FOIL'
  | 'PACK_BLANK'
  | 'BOPP_FILM'
  | 'TEAR_TAPE'
  | 'CARTON_BOX'
  | 'ADHESIVE'
  | 'TOBACCO_CUTRAG';

export interface NtmLotMapping {
  id: string;
  originalLot: string;
  ajuNo: string;
  customsDocType?: string;
  regNo?: string;
  regDate?: string;
  currency?: string;
  customsValue?: number;
  poNo?: string;
  blNo?: string;
  matDoc101?: string;
  ntmCode: string;
  ntmName: string;
  ntmCategory: NtmCategory;
  receivedDate: string;
  receivedQty: number;
  receivedUom: string;
  kgPerUnit: number;
  receivedKg: number;
  supplierName?: string;
  originCountry?: string;
  status: 'MAPPED' | 'MISSING_AJU';
  uploadedAt: string;
  sourceFile: string;
}

export interface NtmBomRatioRule {
  id: string;
  fgCode: string;
  fgName: string;
  bomBaseQty: number;
  bomBaseUom: string;
  ntmCode: string;
  ntmName: string;
  bomQtyPerBase: number;
  bomUom: string;
  kgPerUnit: number;
  wasteCode?: string;
}

export interface NtmSapProdGrRecord {
  id: string;
  prodDate: string;
  sapGrDoc?: string;
  prodOrder: string;
  batchNo?: string;
  fgCode: string;
  fgName: string;
  fgQty: number;
  fgUom: string;
  bomBaseQtyOverride?: number;
  plant?: string;
  sloc?: string;
  uploadedAt: string;
  sourceFile: string;
}

export interface NtmSapProdGiRecord {
  id: string;
  giDate: string;
  sapGiDoc?: string;
  prodOrder: string;
  fgCode?: string;
  fgName?: string;
  ntmCode: string;
  ntmName: string;
  giQty: number;
  giUom: string;
  kgPerUnit: number;
  giKg: number;
  originalLotRef?: string;
  sloc?: string;
  uploadedAt: string;
  sourceFile: string;
}

export interface NtmConversionRule {
  id: string;
  wasteCode: string;
  wasteName: string;
  wasteUom?: string;
  ntmCode: string;
  ntmName: string;
  ntmCategory: NtmCategory;
  sourceUom: string;
  kgPerSourceUnit: number;
  wasteToSourceFactor: number;
  processName: string;
}

export interface NtmWasteRecord {
  id: string;
  wasteDate: string;
  matDoc531?: string;
  matDoc261?: string;
  fgCode: string;
  fgName: string;
  prodOrder?: string;
  wasteCode: string;
  wasteName: string;
  ntmCode?: string;
  ntmName?: string;
  wasteKg: number;
  originalLotRef?: string;
  ajuRef?: string;
  lineOrMachine: string;
  uploadedAt: string;
  sourceFile: string;
}

export type RevisionKind = 'VOID_REVERSAL' | 'QTY_REVISION' | 'METADATA_REVISION';

export type RevisionStatus =
  | 'PENDING_MANAGER'
  | 'APPROVED_FOR_ADMIN'
  | 'REJECTED_BY_MANAGER'
  | 'EXECUTED'
  | 'REJECTED_BY_ADMIN';

export interface RevisionRequest {
  id: number;
  code: string;
  txId: number;
  kind: RevisionKind;
  status: RevisionStatus;
  requestedBy: string;
  requestedAt: string;
  reason: string;
  originalQty: number;
  originalQtyDelta: number;
  originalBatchNo?: string;
  originalLotId?: string;
  originalDocRef?: string;
  originalNote: string;
  proposedQty?: number;
  proposedBatchNo?: string;
  proposedLotId?: string;
  proposedDocRef?: string;
  proposedNote?: string;
  checkedByManager?: string;
  checkedAt?: string;
  managerNote?: string;
  executedByAdmin?: string;
  executedAt?: string;
  adminNote?: string;
  resultingTxId?: number;
}

export interface Mb51SyncSnapshot {
  id: string;
  syncedAt: string;
  syncedBy: string;
  fileName: string;
  signature: string;
  mode: 'SET_EXACT' | 'SEED_POSITIVE_ONLY' | 'VALIDATE_ONLY';
  cutoverDate: string;
  totalRows: number;
  uniqueDocuments: number;
  appliedItemsCount: number;
  newItemsCreated: number;
  totalDeltaKg: number;
  slocMappingSummary: string;
  notes?: string;
}

export type AiSupportReportStatus = 'OPEN' | 'RESOLVED';

export type AiSupportReportReason =
  | 'AI_UNAVAILABLE'
  | 'AI_CANNOT_ANSWER'
  | 'USER_ESCALATION';

export interface AiSupportReport {
  id: number;
  code: string;
  createdAt: string;
  appMode: AppMode;
  workspace: ProcessStage;
  activePage: PageId;
  reportedBy: string;
  reportedRole: UserRole;
  question: string;
  aiAnswer?: string;
  reason: AiSupportReportReason;
  userNote?: string;
  status: AiSupportReportStatus;
  assignedTo: string;
  resolvedBy?: string;
  resolvedAt?: string;
  adminReply?: string;
}

