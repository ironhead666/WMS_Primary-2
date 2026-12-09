export type UserRole = 'ADMIN' | 'OPERATOR' | 'MANAGER' | 'VIEWER';

export interface User {
  username: string;
  password: string;
  role: UserRole;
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

export type StorageLocationCode = ChamberCode | '8000' | '7100';

export type SlocFilterKey = 'ALL' | 'CHAMBERS_ALL' | ChamberCode | '8000';

export type SaldoViewMode = 'summary' | 'matrix';

export type GuiTheme = 'light' | 'dark' | 'industrial';

export type TransactionType =
  | 'MOVE_TO_PRODUCTION'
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
}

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
  ajuNo?: string;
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

export type SemiProductCategory = 'CUTRAG PRODUKSI' | 'DIET' | 'TOAST';

export interface BulkProductionStockInRow {
  sapCode: string;
  itemName: string;
  batchNo: string;
  lotId: string;
  qty: number;
  category: SemiProductCategory;
  workOrder?: string;
  workDate?: string;
  worker?: string;
  operationId?: string;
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
