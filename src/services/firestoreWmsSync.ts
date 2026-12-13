import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AlertSettings,
  AuditLogEntry,
  BomUploadMeta,
  CutragBomNode,
  FinishProductBomTarget,
  MasterGrade,
  NtmConversionRule,
  NtmLotMapping,
  NtmWasteRecord,
  ReferenceMaps,
  RevisionRequest,
  RoleViewPermissions,
  SecondaryBomEntry,
  SecondaryProductionRecord,
  StockItem,
  StockTransaction,
  User,
  WasteBomEntry,
  WasteRecord,
} from '../types/wms';

export const MAIN_WORKSPACE_ID = 'ktng_tspm_main';
export const BOOTSTRAP_ADMIN_EMAIL = 'dwilpras@gmail.com';

// Pure TypeScript SHA-256 hex digest so WMS operational passwords are never stored in plaintext in Firestore.
export function sha256HexSync(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, W[i - 15]) ^ rotr(18, W[i - 15]) ^ (W[i - 15] >>> 3);
      const s1 = rotr(17, W[i - 2]) ^ rotr(19, W[i - 2]) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export function toSafeDocId(prefix: string, rawKey: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanKey = rawKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  const needsHash = cleanKey !== rawKey || cleanKey.length === 0 || cleanKey.length > 80;
  if (!needsHash) {
    return `${cleanPrefix}_${cleanKey}`.slice(0, 128);
  }
  const hash = sha256HexSync(rawKey).slice(0, 16);
  const head = cleanKey.slice(0, 48) || 'id';
  return `${cleanPrefix}_${head}_${hash}`.slice(0, 128);
}

// Recursively strip undefined keys so Firestore never rejects payloads with undefined values
function sanitizeForFirestore<T>(val: T): T {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = sanitizeForFirestore(v);
    }
  }
  return out as T;
}

function trunc(val: string | undefined, max: number): string {
  return (val ?? '').slice(0, max);
}

export type SyncCollectionName =
  | 'items'
  | 'transactions'
  | 'auditLogs'
  | 'wasteRecords'
  | 'revisions'
  | 'bomTargets'
  | 'bomEntries'
  | 'secondaryTrace'
  | 'wmsUsers'
  | 'grades'
  | 'settings';

export type KnownDocRegistry = Record<SyncCollectionName, Set<string>>;

export function createEmptyKnownDocRegistry(): KnownDocRegistry {
  return {
    items: new Set(),
    transactions: new Set(),
    auditLogs: new Set(),
    wasteRecords: new Set(),
    revisions: new Set(),
    bomTargets: new Set(),
    bomEntries: new Set(),
    secondaryTrace: new Set(),
    wmsUsers: new Set(),
    grades: new Set(),
    settings: new Set(),
  };
}

export interface SyncableWmsSnapshot {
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
  secondaryBoms: SecondaryBomEntry[];
  secondaryGrRecords: SecondaryProductionRecord[];
  finishProductCatalog: FinishProductBomTarget[];
  bomUploadMeta: Record<string, BomUploadMeta>;
  ntmLotMappings: NtmLotMapping[];
  ntmConversionRules: NtmConversionRule[];
  ntmWasteRecords: NtmWasteRecord[];
  revisionRequests: RevisionRequest[];
}

export interface LoadedWorkspacePayload {
  workspaceId: string;
  seeded: boolean;
  knownDocs: KnownDocRegistry;
  cloudPatch: Partial<SyncableWmsSnapshot>;
  hasAnyCloudData: boolean;
}

export async function ensureAuthProfileAndWorkspace(
  fbUser: FirebaseUser
): Promise<{ workspaceId: string; seeded: boolean }> {
  const uid = fbUser.uid;
  const userDocRef = doc(db, 'users', uid);
  const privateDocRef = doc(db, 'users', uid, 'private', 'info');

  let activeWorkspaceId = MAIN_WORKSPACE_ID;

  // 1. Check whether user can access main shared workspace; external uninvited users get a personal workspace fallback
  const mainWsRef = doc(db, 'workspaces', MAIN_WORKSPACE_ID);
  let mainWsExists = false;
  let canUseMainWs = true;
  try {
    const snap = await getDoc(mainWsRef);
    mainWsExists = snap.exists();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
      canUseMainWs = false;
      activeWorkspaceId = toSafeDocId('ws', uid);
    } else {
      handleFirestoreError(err, OperationType.GET, `workspaces/${MAIN_WORKSPACE_ID}`);
    }
  }

  // 2. Ensure non-PII user profile & PII-isolated private/info
  try {
    const userSnap = await getDoc(userDocRef);
    const displayName = trunc(fbUser.displayName || fbUser.email?.split('@')[0] || 'Operator', 120);
    if (!userSnap.exists()) {
      await setDoc(userDocRef, {
        uid,
        displayName,
        defaultWorkspaceId: activeWorkspaceId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userDocRef, {
        displayName,
        defaultWorkspaceId: activeWorkspaceId,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  try {
    const privSnap = await getDoc(privateDocRef);
    const payload = {
      uid,
      email: trunc(fbUser.email || '', 200),
      emailVerified: Boolean(fbUser.emailVerified),
      updatedAt: serverTimestamp(),
    };
    if (!privSnap.exists()) {
      await setDoc(privateDocRef, payload);
    } else {
      await updateDoc(privateDocRef, {
        email: payload.email,
        emailVerified: payload.emailVerified,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/private/info`);
  }

  // 3. Ensure bootstrapped admin doc when signed in as runtime admin
  if (
    fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
    fbUser.emailVerified
  ) {
    const adminRef = doc(db, 'admins', uid);
    try {
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          grantedBy: BOOTSTRAP_ADMIN_EMAIL,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
    }
  }

  // 4. Ensure active workspace document exists
  const wsRef = doc(db, 'workspaces', activeWorkspaceId);
  if (canUseMainWs && activeWorkspaceId === MAIN_WORKSPACE_ID) {
    if (!mainWsExists) {
      try {
        await setDoc(wsRef, {
          workspaceId: MAIN_WORKSPACE_ID,
          name: 'KT&G TSPM WMS',
          ownerId: uid,
          seeded: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { workspaceId: MAIN_WORKSPACE_ID, seeded: false };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `workspaces/${MAIN_WORKSPACE_ID}`);
      }
    }
    const snap = await getDoc(wsRef);
    return {
      workspaceId: MAIN_WORKSPACE_ID,
      seeded: Boolean(snap.data()?.seeded),
    };
  } else {
    try {
      const snap = await getDoc(wsRef);
      if (!snap.exists()) {
        await setDoc(wsRef, {
          workspaceId: activeWorkspaceId,
          name: 'KT&G TSPM WMS (Personal)',
          ownerId: uid,
          seeded: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { workspaceId: activeWorkspaceId, seeded: false };
      }
      return {
        workspaceId: activeWorkspaceId,
        seeded: Boolean(snap.data()?.seeded),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `workspaces/${activeWorkspaceId}`);
    }
  }
}

export async function addWorkspaceMemberByUid(
  workspaceId: string,
  addedByUid: string,
  memberUid: string,
  role: 'ADMIN' | 'MANAGER' | 'OPERATOR' | 'VIEWER'
): Promise<void> {
  const cleanUid = memberUid.trim();
  const ref = doc(db, 'workspaces', workspaceId, 'members', cleanUid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: cleanUid,
        role,
        addedBy: addedByUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        role,
        addedBy: addedByUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceId}/members/${cleanUid}`);
  }
}

export async function loadWorkspaceFromFirestore(
  workspaceId: string,
  seeded: boolean
): Promise<LoadedWorkspacePayload> {
  const knownDocs = createEmptyKnownDocRegistry();
  const cloudPatch: Partial<SyncableWmsSnapshot> = {};
  let hasAnyCloudData = false;

  const fetchBounded = async (
    col: SyncCollectionName,
    maxDocs: number,
    orderField?: string
  ) => {
    const colPath = `workspaces/${workspaceId}/${col}`;
    try {
      const colRef = collection(db, 'workspaces', workspaceId, col);
      const q = orderField
        ? query(colRef, orderBy(orderField, 'desc'), limit(maxDocs))
        : query(colRef, limit(maxDocs));
      const snap = await getDocs(q);
      snap.docs.forEach((d) => knownDocs[col].add(d.id));
      if (!snap.empty) hasAnyCloudData = true;
      return snap.docs;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colPath);
    }
  };

  const [
    itemDocs,
    txDocs,
    auditDocs,
    wasteDocs,
    revDocs,
    bomTargetDocs,
    bomEntryDocs,
    secTraceDocs,
    userDocs,
    gradeDocs,
    settingDocs,
  ] = await Promise.all([
    fetchBounded('items', 400),
    fetchBounded('transactions', 500, 'txId'),
    fetchBounded('auditLogs', 400, 'logId'),
    fetchBounded('wasteRecords', 400),
    fetchBounded('revisions', 300),
    fetchBounded('bomTargets', 150),
    fetchBounded('bomEntries', 1200),
    fetchBounded('secondaryTrace', 500),
    fetchBounded('wmsUsers', 150),
    fetchBounded('grades', 300),
    fetchBounded('settings', 10),
  ]);

  if (itemDocs.length > 0 || seeded) {
    cloudPatch.items = itemDocs.map((d) => {
      const data = d.data();
      return {
        code: String(data.code),
        name: String(data.name),
        category: String(data.category),
        grade: String(data.grade),
        stock: Number(data.stock),
        minThreshold: Number(data.minThreshold),
        qtyRule: String(data.qtyRule),
      } satisfies StockItem;
    });
  }

  if (txDocs.length > 0 || seeded) {
    cloudPatch.transactions = txDocs.map((d) => {
      const data = d.data();
      const meta = (data.meta && typeof data.meta === 'object' ? data.meta : {}) as Record<
        string,
        unknown
      >;
      return {
        ...(meta as Partial<StockTransaction>),
        id: Number(data.txId),
        time: String(data.time),
        type: data.type as StockTransaction['type'],
        itemCode: String(data.itemCode),
        itemName: String(data.itemName),
        qtyDelta: Number(data.qtyDelta),
        beforeStock: Number(data.beforeStock),
        afterStock: Number(data.afterStock),
        barcode: String(data.barcode),
        operator: String(data.operator),
        note: String(data.note),
      } satisfies StockTransaction;
    });
  }

  if (auditDocs.length > 0 || seeded) {
    cloudPatch.auditLogs = auditDocs.map((d) => {
      const data = d.data();
      return {
        id: Number(data.logId),
        time: String(data.time),
        user: String(data.user),
        action: String(data.action),
        target: String(data.target),
        detail: String(data.detail),
      } satisfies AuditLogEntry;
    });
  }

  if (wasteDocs.length > 0 || seeded) {
    cloudPatch.wasteRecords = wasteDocs.map((d) => {
      const data = d.data();
      const meta = (data.meta && typeof data.meta === 'object' ? data.meta : {}) as Record<
        string,
        unknown
      >;
      return {
        ...(meta as Partial<WasteRecord>),
        id: String(data.recordId),
        wasteDate: String(data.wasteDate),
        itemCode: String(data.itemCode),
        itemName: String(data.itemName),
        wasteQty: Number(data.wasteQty),
        lineOrReason: String(data.lineOrReason),
        batchRef: String(data.batchRef),
        sourceFile: String(data.sourceFile),
        uploadedAt: String(data.uploadedAt),
      } satisfies WasteRecord;
    });
  }

  if (revDocs.length > 0 || seeded) {
    cloudPatch.revisionRequests = revDocs.map((d) => {
      const data = d.data();
      const meta = (data.meta && typeof data.meta === 'object' ? data.meta : {}) as Record<
        string,
        unknown
      >;
      return {
        ...(meta as Partial<RevisionRequest>),
        id: Number(data.revId),
        code: String(data.code),
        txId: Number(data.txId),
        kind: data.kind as RevisionRequest['kind'],
        status: data.status as RevisionRequest['status'],
        requestedBy: String(data.requestedBy),
        requestedAt: String(data.requestedAt),
        reason: String(data.reason),
        originalQty: Number(data.originalQty),
        originalQtyDelta: Number(data.originalQtyDelta),
        originalNote: String(data.originalNote),
      } satisfies RevisionRequest;
    });
  }

  if (bomTargetDocs.length > 0 || seeded) {
    const targets: FinishProductBomTarget[] = [];
    const uploadMeta: Record<string, BomUploadMeta> = {};
    bomTargetDocs.forEach((d) => {
      const data = d.data();
      const fgCode = String(data.fgCode);
      targets.push({
        fgCode,
        fgName: String(data.fgName),
        stage: (data.stage === 'PRIMARY' ? 'PRIMARY' : 'SECONDARY'),
        cutRagCode: data.cutRagCode ? String(data.cutRagCode) : undefined,
        uom: data.uom ? String(data.uom) : undefined,
        notes: data.notes ? String(data.notes) : undefined,
      });
      if (data.uploadMeta && typeof data.uploadMeta === 'object') {
        const meta = data.uploadMeta as Record<string, unknown>;
        if (meta.sourceFile) {
          uploadMeta[fgCode] = {
            fgCode,
            sourceFile: String(meta.sourceFile),
            uploadedAt: String(meta.uploadedAt ?? ''),
            uploadedBy: String(meta.uploadedBy ?? ''),
          };
        }
      }
    });
    cloudPatch.finishProductCatalog = targets;
    cloudPatch.bomUploadMeta = uploadMeta;
  }

  if (bomEntryDocs.length > 0 || seeded) {
    const wasteBoms: WasteBomEntry[] = [];
    const bomHierarchy: CutragBomNode[] = [];
    const secondaryBoms: SecondaryBomEntry[] = [];
    bomEntryDocs.forEach((d) => {
      const data = d.data();
      const payload = (data.payload ?? {}) as Record<string, unknown>;
      if (data.kind === 'WASTE_BOM') {
        wasteBoms.push(payload as unknown as WasteBomEntry);
      } else if (data.kind === 'HIERARCHY_NODE') {
        bomHierarchy.push(payload as unknown as CutragBomNode);
      } else if (data.kind === 'SECONDARY_BOM') {
        secondaryBoms.push(payload as unknown as SecondaryBomEntry);
      }
    });
    if (wasteBoms.length > 0 || seeded) cloudPatch.wasteBoms = wasteBoms;
    if (bomHierarchy.length > 0 || seeded) cloudPatch.bomHierarchy = bomHierarchy;
    if (secondaryBoms.length > 0 || seeded) cloudPatch.secondaryBoms = secondaryBoms;
  }

  if (secTraceDocs.length > 0 || seeded) {
    const gr: SecondaryProductionRecord[] = [];
    const lots: NtmLotMapping[] = [];
    const rules: NtmConversionRule[] = [];
    const ntmWaste: NtmWasteRecord[] = [];
    secTraceDocs.forEach((d) => {
      const data = d.data();
      const payload = (data.payload ?? {}) as Record<string, unknown>;
      if (data.kind === 'SECONDARY_GR') gr.push(payload as unknown as SecondaryProductionRecord);
      else if (data.kind === 'NTM_LOT') lots.push(payload as unknown as NtmLotMapping);
      else if (data.kind === 'NTM_RULE') rules.push(payload as unknown as NtmConversionRule);
      else if (data.kind === 'NTM_WASTE') ntmWaste.push(payload as unknown as NtmWasteRecord);
    });
    if (gr.length > 0 || seeded) cloudPatch.secondaryGrRecords = gr;
    if (lots.length > 0 || seeded) cloudPatch.ntmLotMappings = lots;
    if (rules.length > 0 || seeded) cloudPatch.ntmConversionRules = rules;
    if (ntmWaste.length > 0 || seeded) cloudPatch.ntmWasteRecords = ntmWaste;
  }

  if (userDocs.length > 0) {
    cloudPatch.users = userDocs.map((d) => {
      const data = d.data();
      return {
        username: String(data.username),
        password: '',
        credentialDigest: String(data.credentialDigest),
        role: data.role as User['role'],
        workspaceScope: data.workspaceScope as User['workspaceScope'],
      } satisfies User;
    });
  }

  if (gradeDocs.length > 0 || seeded) {
    cloudPatch.grades = gradeDocs.map((d) => {
      const data = d.data();
      return {
        code: String(data.code),
        defaultQty: Number(data.defaultQty),
        targetItemCode: String(data.targetItemCode),
        gradeType: String(data.gradeType),
      } satisfies MasterGrade;
    });
  }

  settingDocs.forEach((d) => {
    const data = d.data();
    const key = String(data.settingKey);
    const payload = data.payload as Record<string, unknown>;
    if (key === 'references' && payload) {
      cloudPatch.references = payload as unknown as ReferenceMaps;
    } else if (key === 'alerts' && payload) {
      cloudPatch.alertSettings = payload as unknown as AlertSettings;
    } else if (key === 'role_permissions' && payload) {
      cloudPatch.rolePermissions = payload as unknown as RoleViewPermissions;
    }
  });

  return {
    workspaceId,
    seeded,
    knownDocs,
    cloudPatch,
    hasAnyCloudData,
  };
}

interface PendingOp {
  col: SyncCollectionName;
  docId: string;
  kind: 'UPSERT' | 'DELETE';
  createData?: Record<string, unknown>;
  updateData?: Record<string, unknown>;
}

function buildItemFields(item: StockItem, uid: string) {
  return {
    code: trunc(item.code, 64),
    name: trunc(item.name, 200),
    category: trunc(item.category, 64),
    grade: trunc(item.grade, 64),
    stock: Number(item.stock),
    minThreshold: Number(item.minThreshold),
    qtyRule: trunc(item.qtyRule, 160),
    updatedByUid: uid,
  };
}

function buildTxFields(tx: StockTransaction, uid: string) {
  const {
    id,
    time,
    type,
    itemCode,
    itemName,
    qtyDelta,
    beforeStock,
    afterStock,
    barcode,
    operator,
    note,
    ...rest
  } = tx;
  return {
    txId: Number(id),
    time: trunc(time, 40),
    type,
    itemCode: trunc(itemCode, 64),
    itemName: trunc(itemName, 200),
    qtyDelta: Number(qtyDelta),
    beforeStock: Number(beforeStock),
    afterStock: Number(afterStock),
    barcode: trunc(barcode, 160),
    operator: trunc(operator, 80),
    note: trunc(note, 600),
    meta: sanitizeForFirestore(rest),
    updatedByUid: uid,
  };
}

function buildAuditFields(log: AuditLogEntry, uid: string) {
  return {
    logId: Number(log.id),
    time: trunc(log.time, 40),
    user: trunc(log.user, 80),
    action: trunc(log.action, 80),
    target: trunc(log.target, 200),
    detail: trunc(log.detail, 600),
    updatedByUid: uid,
  };
}

function buildWasteFields(rec: WasteRecord, uid: string) {
  const {
    id,
    wasteDate,
    itemCode,
    itemName,
    wasteQty,
    lineOrReason,
    batchRef,
    sourceFile,
    uploadedAt,
    ...rest
  } = rec;
  return {
    recordId: trunc(id, 128),
    wasteDate: trunc(wasteDate, 40),
    itemCode: trunc(itemCode, 64),
    itemName: trunc(itemName, 200),
    wasteQty: Number(wasteQty),
    lineOrReason: trunc(lineOrReason, 240),
    batchRef: trunc(batchRef, 128),
    sourceFile: trunc(sourceFile, 200),
    uploadedAt: trunc(uploadedAt, 40),
    meta: sanitizeForFirestore(rest),
    updatedByUid: uid,
  };
}

function buildRevisionFields(rev: RevisionRequest, uid: string) {
  const {
    id,
    code,
    txId,
    kind,
    status,
    requestedBy,
    requestedAt,
    reason,
    originalQty,
    originalQtyDelta,
    originalNote,
    ...rest
  } = rev;
  return {
    revId: Number(id),
    code: trunc(code, 64),
    txId: Number(txId),
    kind,
    status,
    requestedBy: trunc(requestedBy, 80),
    requestedAt: trunc(requestedAt, 40),
    reason: trunc(reason, 500),
    originalQty: Number(originalQty),
    originalQtyDelta: Number(originalQtyDelta),
    originalNote: trunc(originalNote, 600),
    meta: sanitizeForFirestore(rest),
    updatedByUid: uid,
  };
}

function buildBomTargetFields(
  target: FinishProductBomTarget,
  meta: BomUploadMeta | undefined,
  uid: string
) {
  return {
    fgCode: trunc(target.fgCode, 64),
    fgName: trunc(target.fgName, 200),
    stage: target.stage,
    cutRagCode: trunc(target.cutRagCode, 64),
    uom: trunc(target.uom, 32),
    notes: trunc(target.notes, 300),
    uploadMeta: meta ? sanitizeForFirestore({ ...meta }) : {},
    updatedByUid: uid,
  };
}

function buildWmsUserFields(u: User, uid: string) {
  const digest =
    u.credentialDigest && u.credentialDigest.length > 0
      ? u.credentialDigest
      : sha256HexSync(u.password || u.username);
  return {
    username: trunc(u.username, 64),
    role: u.role,
    workspaceScope: u.workspaceScope ?? 'PRIMARY',
    credentialDigest: trunc(digest, 128),
    updatedByUid: uid,
  };
}

function buildGradeFields(g: MasterGrade, uid: string) {
  return {
    code: trunc(g.code, 64),
    defaultQty: Number(g.defaultQty),
    targetItemCode: trunc(g.targetItemCode, 64),
    gradeType: trunc(g.gradeType, 64),
    updatedByUid: uid,
  };
}

async function commitPendingOps(
  workspaceId: string,
  ops: PendingOp[],
  knownDocs: KnownDocRegistry
): Promise<void> {
  if (ops.length === 0) return;

  const CHUNK_SIZE = 350;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, 'workspaces', workspaceId, op.col, op.docId);
      if (op.kind === 'DELETE') {
        if (knownDocs[op.col].has(op.docId)) {
          batch.delete(ref);
        }
      } else {
        const exists = knownDocs[op.col].has(op.docId);
        if (exists && op.updateData) {
          batch.update(ref, {
            ...op.updateData,
            updatedAt: serverTimestamp(),
          });
        } else if (op.createData) {
          batch.set(ref, {
            ...op.createData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
    try {
      await batch.commit();
      for (const op of chunk) {
        if (op.kind === 'DELETE') {
          knownDocs[op.col].delete(op.docId);
        } else {
          knownDocs[op.col].add(op.docId);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceId}`);
    }
  }
}

function serializeMap<T>(
  rows: T[],
  getKey: (row: T) => string
): Map<string, { row: T; sig: string }> {
  const map = new Map<string, { row: T; sig: string }>();
  for (const row of rows) {
    const key = getKey(row);
    map.set(key, { row, sig: JSON.stringify(row) });
  }
  return map;
}

export async function diffAndCommitWmsState(
  workspaceId: string,
  uid: string,
  prev: SyncableWmsSnapshot,
  next: SyncableWmsSnapshot,
  knownDocs: KnownDocRegistry
): Promise<number> {
  const ops: PendingOp[] = [];

  const diffCollection = <T>(
    col: SyncCollectionName,
    prevRows: T[],
    nextRows: T[],
    getDocId: (row: T) => string,
    toCreate: (row: T) => Record<string, unknown>,
    toUpdate: (row: T) => Record<string, unknown>,
    allowDelete = true
  ) => {
    const prevMap = serializeMap(prevRows, getDocId);
    const nextMap = serializeMap(nextRows, getDocId);
    for (const [docId, entry] of nextMap.entries()) {
      const old = prevMap.get(docId);
      if (!old || old.sig !== entry.sig) {
        ops.push({
          col,
          docId,
          kind: 'UPSERT',
          createData: toCreate(entry.row),
          updateData: toUpdate(entry.row),
        });
      }
    }
    if (allowDelete) {
      for (const docId of prevMap.keys()) {
        if (!nextMap.has(docId)) {
          ops.push({ col, docId, kind: 'DELETE' });
        }
      }
    }
  };

  // 1. Items
  diffCollection(
    'items',
    prev.items,
    next.items,
    (it) => toSafeDocId('item', it.code),
    (it) => buildItemFields(it, uid),
    (it) => {
      const f = buildItemFields(it, uid);
      return {
        stock: f.stock,
        name: f.name,
        category: f.category,
        grade: f.grade,
        minThreshold: f.minThreshold,
        qtyRule: f.qtyRule,
        updatedByUid: f.updatedByUid,
      };
    }
  );

  // 2. Transactions
  diffCollection(
    'transactions',
    prev.transactions,
    next.transactions,
    (tx) => toSafeDocId('tx', String(tx.id)),
    (tx) => buildTxFields(tx, uid),
    (tx) => {
      const f = buildTxFields(tx, uid);
      return {
        qtyDelta: f.qtyDelta,
        afterStock: f.afterStock,
        note: f.note,
        meta: f.meta,
        updatedByUid: f.updatedByUid,
      };
    },
    false
  );

  // 3. Audit Logs
  diffCollection(
    'auditLogs',
    prev.auditLogs,
    next.auditLogs,
    (l) => toSafeDocId('log', String(l.id)),
    (l) => buildAuditFields(l, uid),
    (l) => buildAuditFields(l, uid),
    false
  );

  // 4. Waste Records
  diffCollection(
    'wasteRecords',
    prev.wasteRecords,
    next.wasteRecords,
    (r) => toSafeDocId('wst', r.id),
    (r) => buildWasteFields(r, uid),
    (r) => {
      const f = buildWasteFields(r, uid);
      return {
        wasteQty: f.wasteQty,
        lineOrReason: f.lineOrReason,
        batchRef: f.batchRef,
        sourceFile: f.sourceFile,
        uploadedAt: f.uploadedAt,
        meta: f.meta,
        updatedByUid: f.updatedByUid,
      };
    }
  );

  // 5. Revisions
  diffCollection(
    'revisions',
    prev.revisionRequests,
    next.revisionRequests,
    (r) => toSafeDocId('rev', String(r.id)),
    (r) => buildRevisionFields(r, uid),
    (r) => {
      const f = buildRevisionFields(r, uid);
      return {
        status: f.status,
        meta: f.meta,
        updatedByUid: f.updatedByUid,
      };
    },
    false
  );

  // 6. BOM Targets + Upload Meta
  const prevTargets = prev.finishProductCatalog.map((t) => ({
    target: t,
    meta: prev.bomUploadMeta[t.fgCode],
  }));
  const nextTargets = next.finishProductCatalog.map((t) => ({
    target: t,
    meta: next.bomUploadMeta[t.fgCode],
  }));
  diffCollection(
    'bomTargets',
    prevTargets,
    nextTargets,
    (entry) => toSafeDocId('fg', entry.target.fgCode),
    (entry) => buildBomTargetFields(entry.target, entry.meta, uid),
    (entry) => {
      const f = buildBomTargetFields(entry.target, entry.meta, uid);
      return {
        fgName: f.fgName,
        stage: f.stage,
        cutRagCode: f.cutRagCode,
        uom: f.uom,
        notes: f.notes,
        uploadMeta: f.uploadMeta,
        updatedByUid: f.updatedByUid,
      };
    }
  );

  // 7. BOM Entries (Waste BOM, Hierarchy Nodes, Secondary BOM)
  type TaggedBomEntry = {
    docId: string;
    kind: 'WASTE_BOM' | 'HIERARCHY_NODE' | 'SECONDARY_BOM';
    fgCode: string;
    payload: Record<string, unknown>;
  };
  const tagBomEntries = (s: SyncableWmsSnapshot): TaggedBomEntry[] => {
    const seen = new Map<string, number>();
    const uniqueDocId = (prefix: string, rawKey: string) => {
      const base = toSafeDocId(prefix, rawKey);
      const count = (seen.get(base) ?? 0) + 1;
      seen.set(base, count);
      return count === 1 ? base : toSafeDocId(prefix, `${rawKey}__dup${count}`);
    };
    return [
      ...s.wasteBoms.map((b) => ({
        docId: uniqueDocId('wb', b.id || `${b.finishedGoodCode}_${b.wasteCode}_${b.sourceItemCode}`),
        kind: 'WASTE_BOM' as const,
        fgCode: trunc(b.finishedGoodCode, 64),
        payload: sanitizeForFirestore(b as unknown as Record<string, unknown>),
      })),
      ...s.bomHierarchy.map((n) => ({
        docId: uniqueDocId('hn', n.id || `${n.fgCode}_${n.level}_${n.componentCode}`),
        kind: 'HIERARCHY_NODE' as const,
        fgCode: trunc(n.fgCode, 64),
        payload: sanitizeForFirestore(n as unknown as Record<string, unknown>),
      })),
      ...s.secondaryBoms.map((sb) => ({
        docId: uniqueDocId('sb', sb.id || `${sb.fgCode}_${sb.cutRagCode}_${sb.wasteCode}`),
        kind: 'SECONDARY_BOM' as const,
        fgCode: trunc(sb.fgCode, 64),
        payload: sanitizeForFirestore(sb as unknown as Record<string, unknown>),
      })),
    ];
  };
  diffCollection(
    'bomEntries',
    tagBomEntries(prev),
    tagBomEntries(next),
    (e) => e.docId,
    (e) => ({
      entryId: e.docId,
      kind: e.kind,
      fgCode: e.fgCode,
      payload: e.payload,
      updatedByUid: uid,
    }),
    (e) => ({
      payload: e.payload,
      updatedByUid: uid,
    })
  );

  // 8. Secondary Traceability (GR, NTM Lots, Rules, Waste)
  type TaggedTrace = {
    docId: string;
    kind: 'SECONDARY_GR' | 'NTM_LOT' | 'NTM_RULE' | 'NTM_WASTE';
    payload: Record<string, unknown>;
  };
  const tagSecTrace = (s: SyncableWmsSnapshot): TaggedTrace[] => [
    ...s.secondaryGrRecords.map((r) => ({
      docId: toSafeDocId('sgr', r.id),
      kind: 'SECONDARY_GR' as const,
      payload: sanitizeForFirestore(r as unknown as Record<string, unknown>),
    })),
    ...s.ntmLotMappings.map((l) => ({
      docId: toSafeDocId('nlot', l.id),
      kind: 'NTM_LOT' as const,
      payload: sanitizeForFirestore(l as unknown as Record<string, unknown>),
    })),
    ...s.ntmConversionRules.map((rl) => ({
      docId: toSafeDocId('nrule', rl.id),
      kind: 'NTM_RULE' as const,
      payload: sanitizeForFirestore(rl as unknown as Record<string, unknown>),
    })),
    ...s.ntmWasteRecords.map((nw) => ({
      docId: toSafeDocId('nwst', nw.id),
      kind: 'NTM_WASTE' as const,
      payload: sanitizeForFirestore(nw as unknown as Record<string, unknown>),
    })),
  ];
  diffCollection(
    'secondaryTrace',
    tagSecTrace(prev),
    tagSecTrace(next),
    (e) => e.docId,
    (e) => ({
      docKey: e.docId,
      kind: e.kind,
      payload: e.payload,
      updatedByUid: uid,
    }),
    (e) => ({
      payload: e.payload,
      updatedByUid: uid,
    })
  );

  // 9. WMS Users
  diffCollection(
    'wmsUsers',
    prev.users,
    next.users,
    (u) => toSafeDocId('usr', u.username.toLowerCase()),
    (u) => buildWmsUserFields(u, uid),
    (u) => {
      const f = buildWmsUserFields(u, uid);
      return {
        role: f.role,
        workspaceScope: f.workspaceScope,
        credentialDigest: f.credentialDigest,
        updatedByUid: f.updatedByUid,
      };
    }
  );

  // 10. Grades
  diffCollection(
    'grades',
    prev.grades,
    next.grades,
    (g) => toSafeDocId('grd', g.code),
    (g) => buildGradeFields(g, uid),
    (g) => {
      const f = buildGradeFields(g, uid);
      return {
        defaultQty: f.defaultQty,
        targetItemCode: f.targetItemCode,
        gradeType: f.gradeType,
        updatedByUid: f.updatedByUid,
      };
    }
  );

  // 11. Settings (references, alerts, role_permissions)
  const checkSetting = (
    key: 'references' | 'alerts' | 'role_permissions',
    prevVal: unknown,
    nextVal: unknown
  ) => {
    if (JSON.stringify(prevVal) !== JSON.stringify(nextVal)) {
      const payload = sanitizeForFirestore(nextVal as Record<string, unknown>);
      ops.push({
        col: 'settings',
        docId: key,
        kind: 'UPSERT',
        createData: { settingKey: key, payload, updatedByUid: uid },
        updateData: { payload, updatedByUid: uid },
      });
    }
  };
  checkSetting('references', prev.references, next.references);
  checkSetting('alerts', prev.alertSettings, next.alertSettings);
  checkSetting('role_permissions', prev.rolePermissions, next.rolePermissions);

  await commitPendingOps(workspaceId, ops, knownDocs);
  return ops.length;
}

export async function seedFullWorkspaceToFirestore(
  workspaceId: string,
  uid: string,
  state: SyncableWmsSnapshot,
  knownDocs: KnownDocRegistry
): Promise<number> {
  const emptyPrev: SyncableWmsSnapshot = {
    users: [],
    items: [],
    grades: [],
    references: {} as ReferenceMaps,
    transactions: [],
    auditLogs: [],
    alertSettings: {} as AlertSettings,
    rolePermissions: {} as RoleViewPermissions,
    wasteRecords: [],
    wasteBoms: [],
    bomHierarchy: [],
    secondaryBoms: [],
    secondaryGrRecords: [],
    finishProductCatalog: [],
    bomUploadMeta: {},
    ntmLotMappings: [],
    ntmConversionRules: [],
    ntmWasteRecords: [],
    revisionRequests: [],
  };

  const count = await diffAndCommitWmsState(
    workspaceId,
    uid,
    emptyPrev,
    state,
    knownDocs
  );

  try {
    await updateDoc(doc(db, 'workspaces', workspaceId), {
      seeded: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${workspaceId}`);
  }

  return count;
}

export async function clearDeleteDocExample(
  workspaceId: string,
  col: SyncCollectionName,
  docId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, col, docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `workspaces/${workspaceId}/${col}/${docId}`);
  }
}
