import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  CheckSquare,
  Database,
  Download,
  FileSpreadsheet,
  History,
  Layers,
  Lock,
  Pencil,
  RotateCcw,
  Save,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import {
  INITIAL_ROLE_PERMISSIONS,
  resolveUserWorkspaceScope,
} from '../data/initialData';
import {
  MasterGrade,
  PageId,
  ReferenceType,
  RoleViewPermissions,
  StockItem,
  StorageLocationCode,
  SystemInterfaceSettings,
  UserRole,
  UserWorkspaceScope,
  ViewPermissionKey,
} from '../types/wms';
import {
  buildMb51UploadSignature,
  downloadMb51Template,
  getDefaultMb51SlocTarget,
  Mb51BeginningBalanceEntry,
  Mb51HistoryRow,
  Mb51SlocTarget,
  Mb51SlocTargetMap,
  parseMb51Workbook,
  SAMPLE_MB51_ROWS,
  validateMb51AgainstWms,
} from '../utils/mb51History';

interface MasterSettingPageProps {
  onNavigate: (page: PageId) => void;
}

const VIEW_PERMISSION_KEYS: ViewPermissionKey[] = [
  'dashboard',
  'transaksi',
  'tambah-stok',
  'saldo',
  'laporan',
  'pembatalan',
  'traceability',
  'manual',
  'setting',
];

const REFERENCE_TYPES: ReferenceType[] = ['origin', 'supplier', 'type', 'crop_year'];

function normalizeHeader(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pickCol(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const found = entries.find(([k]) => normalizeHeader(k) === cand);
    if (found && found[1] !== undefined && found[1] !== null && String(found[1]).trim() !== '') {
      return String(found[1]).trim();
    }
  }
  return '';
}

function normalizeRefType(raw: string, fallback: ReferenceType): ReferenceType | null {
  if (!raw) return fallback;
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (cleaned === 'origin' || cleaned === 'asal') return 'origin';
  if (cleaned === 'supplier' || cleaned === 'pemasok') return 'supplier';
  if (cleaned === 'type' || cleaned === 'tipe' || cleaned === 'jenis') return 'type';
  if (
    cleaned === 'crop_year' ||
    cleaned === 'cropyear' ||
    cleaned === 'tahun' ||
    cleaned === 'year'
  ) {
    return 'crop_year';
  }
  return null;
}

export function MasterSettingPage({ onNavigate }: MasterSettingPageProps) {
  const {
    currentUser,
    items,
    grades,
    references,
    users,
    transactions,
    rolePermissions,
    upsertItem,
    bulkUpsertItems,
    upsertGrade,
    bulkUpsertGrades,
    upsertReference,
    bulkUpsertReferences,
    upsertUser,
    saveRolePermissions,
    interfaceSettings,
    saveInterfaceSettings,
    resetInterfaceSettings,
    exportWorkspaceBackup,
    importWorkspaceBackup,
    mb51SyncHistory,
    mb51AppliedSignatures,
    recordMb51ValidationCheck,
    applyMb51BeginningBalance,
    t,
  } = useWms();

  const [activeSection, setActiveSection] = useState<
    'ALL' | 'MASTER' | 'ACCESS' | 'INTERFACE' | 'MB51'
  >('ALL');

  const [itemCode, setItemCode] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState('Expanded Stem');
  const [itemSearch, setItemSearch] = useState('');
  const [itemMsg, setItemMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const itemFileRef = useRef<HTMLInputElement | null>(null);

  const [gradeCode, setGradeCode] = useState('');
  const [defaultQty, setDefaultQty] = useState('200');
  const [targetItemCode, setTargetItemCode] = useState(
    items[1]?.code ?? items[0]?.code ?? ''
  );
  const [gradeType, setGradeType] = useState('Expanded Stem');
  const [gradeSearch, setGradeSearch] = useState('');
  const [gradeMsg, setGradeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const gradeFileRef = useRef<HTMLInputElement | null>(null);

  const [refType, setRefType] = useState<ReferenceType>('origin');
  const [refListFilter, setRefListFilter] = useState<'ALL' | ReferenceType>('ALL');
  const [refCode, setRefCode] = useState('');
  const [refLabel, setRefLabel] = useState('');
  const [refSearch, setRefSearch] = useState('');
  const [refMsg, setRefMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const refFileRef = useRef<HTMLInputElement | null>(null);

  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('OPERATOR');
  const [newWorkspaceScope, setNewWorkspaceScope] = useState<UserWorkspaceScope>('PRIMARY');
  const [userScopeFilter, setUserScopeFilter] = useState<'ALL_FILTER' | UserWorkspaceScope>('ALL_FILTER');
  const [userSearch, setUserSearch] = useState('');
  const [userMsg, setUserMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [draftPermissions, setDraftPermissions] =
    useState<RoleViewPermissions>(rolePermissions);
  const [viewRulesMsg, setViewRulesMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [draftInterface, setDraftInterface] =
    useState<SystemInterfaceSettings>(interfaceSettings);
  const [interfaceMsg, setInterfaceMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const backupFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftPermissions(rolePermissions);
  }, [rolePermissions]);

  useEffect(() => {
    setDraftInterface(interfaceSettings);
  }, [interfaceSettings]);

  const flatReferences = useMemo(() => {
    const rows: { type: ReferenceType; code: string; label: string }[] = [];
    REFERENCE_TYPES.forEach((type) => {
      const entries = Object.entries(references[type] ?? {}).sort(([a], [b]) =>
        a.localeCompare(b, undefined, { numeric: true })
      );
      entries.forEach(([code, label]) => {
        rows.push({ type, code, label });
      });
    });
    return rows;
  }, [references]);

  const itemNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    items.forEach((i) => map.set(i.code, i.name));
    return map;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.code.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q)
    );
  }, [items, itemSearch]);

  const filteredGrades = useMemo(() => {
    const q = gradeSearch.trim().toLowerCase();
    if (!q) return grades;
    return grades.filter(
      (g) =>
        g.code.toLowerCase().includes(q) ||
        g.targetItemCode.toLowerCase().includes(q) ||
        (itemNameByCode.get(g.targetItemCode) ?? '').toLowerCase().includes(q) ||
        g.gradeType.toLowerCase().includes(q)
    );
  }, [grades, gradeSearch, itemNameByCode]);

  const filteredReferences = useMemo(() => {
    const q = refSearch.trim().toLowerCase();
    return flatReferences.filter((row) => {
      if (refListFilter !== 'ALL' && row.type !== refListFilter) return false;
      if (!q) return true;
      return (
        row.code.toLowerCase().includes(q) ||
        row.label.toLowerCase().includes(q) ||
        row.type.toLowerCase().includes(q)
      );
    });
  }, [flatReferences, refListFilter, refSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userScopeFilter !== 'ALL_FILTER' && resolveUserWorkspaceScope(u) !== userScopeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [users, userScopeFilter, userSearch]);

  const [mb51Rows, setMb51Rows] = useState<Mb51HistoryRow[]>([]);
  const [mb51FileName, setMb51FileName] = useState('');
  const [mb51SlocMap, setMb51SlocMap] = useState<Mb51SlocTargetMap>({});
  const [mb51CutoverDate, setMb51CutoverDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [mb51Mode, setMb51Mode] = useState<'SET_EXACT' | 'SEED_POSITIVE_ONLY'>('SET_EXACT');
  const [mb51AutoCreate, setMb51AutoCreate] = useState(true);
  const [mb51SkipMatched, setMb51SkipMatched] = useState(true);
  const [mb51AllowReapply, setMb51AllowReapply] = useState(false);
  const [mb51SelectedKeys, setMb51SelectedKeys] = useState<Record<string, boolean>>({});
  const [mb51Tab, setMb51Tab] = useState<'materials' | 'documents' | 'history'>('materials');
  const [mb51Search, setMb51Search] = useState('');
  const [mb51StatusFilter, setMb51StatusFilter] = useState<string>('ALL');
  const [mb51Msg, setMb51Msg] = useState<{ ok: boolean; text: string } | null>(null);
  const mb51FileRef = useRef<HTMLInputElement | null>(null);

  const isAdmin = currentUser?.role === 'ADMIN';
  const mb51Signature = useMemo(() => buildMb51UploadSignature(mb51Rows), [mb51Rows]);
  const mb51IsDupSig = Boolean(
    mb51Signature && mb51AppliedSignatures.includes(mb51Signature)
  );
  const mb51Report = useMemo(
    () => validateMb51AgainstWms(mb51Rows, items, transactions, mb51SlocMap),
    [mb51Rows, items, transactions, mb51SlocMap]
  );

  const filteredMb51Materials = useMemo(() => {
    const q = mb51Search.trim().toLowerCase();
    return mb51Report.materialRows.filter((r) => {
      if (mb51StatusFilter !== 'ALL' && r.status !== mb51StatusFilter) return false;
      if (!q) return true;
      return (
        r.material.toLowerCase().includes(q) ||
        r.materialDescription.toLowerCase().includes(q) ||
        r.sapSloc.toLowerCase().includes(q) ||
        r.mappedSloc.toLowerCase().includes(q) ||
        r.sampleDocs.some((d) => d.toLowerCase().includes(q)) ||
        r.sampleOrders.some((o) => o.toLowerCase().includes(q))
      );
    });
  }, [mb51Report.materialRows, mb51Search, mb51StatusFilter]);

  const filteredMb51Docs = useMemo(() => {
    const q = mb51Search.trim().toLowerCase();
    return mb51Report.docRows.filter((d) => {
      if (mb51StatusFilter === 'DOC_FOUND' && !d.foundInWms) return false;
      if (mb51StatusFilter === 'DOC_UNMATCHED' && d.foundInWms) return false;
      if (!q) return true;
      return (
        d.materialDocument.toLowerCase().includes(q) ||
        d.movementTypeText.toLowerCase().includes(q) ||
        d.sapSlocs.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [mb51Report.docRows, mb51Search, mb51StatusFilter]);

  const selectedMb51Count = useMemo(
    () =>
      mb51Report.materialRows.filter(
        (r) =>
          mb51SelectedKeys[r.key] &&
          r.mappedSloc !== 'IGNORE' &&
          r.netMb51Qty >= 0 &&
          (!mb51SkipMatched || r.status !== 'MATCHED')
      ).length,
    [mb51Report.materialRows, mb51SelectedKeys, mb51SkipMatched]
  );

  if (currentUser?.role !== 'ADMIN') {
    return (
      <section
        role="alert"
        className="rounded-md bg-light-surface-container-lowest border border-light-error/30 p-gutter-xl shadow-sm flex flex-col items-start gap-gutter-md max-w-2xl mx-auto my-gutter-lg"
      >
        <div className="flex items-center gap-gutter-sm text-light-error">
          <ShieldAlert className="w-6 h-6 shrink-0" aria-hidden="true" />
          <h2 className="font-headline text-headline-md text-light-on-surface">
            {t.common.accessDeniedTitle}
          </h2>
        </div>
        <p className="font-body text-body-md text-light-on-surface-variant">
          {t.messages.settingAdminOnly}
        </p>
      </section>
    );
  }

  const handleSaveItem = () => {
    const res = upsertItem(itemCode, itemName, itemCategory);
    setItemMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      setItemCode('');
      setItemName('');
    }
  };

  const handleEditItem = (item: StockItem) => {
    setItemCode(item.code);
    setItemName(item.name);
    setItemCategory(item.category);
    setItemMsg(null);
  };

  const handleResetItemForm = () => {
    setItemCode('');
    setItemName('');
    setItemCategory('Expanded Stem');
    setItemMsg(null);
  };

  const handleResetItemForm = () => {
    setItemCode('');
    setItemName('');
    setItemCategory('Expanded Stem');
    setItemMsg(null);
  };

  const handleDownloadItemsExcel = () => {
    const rows = items.map((item) => ({
      Item_Code: item.code,
      Item_Name: item.name,
      Category: item.category,
      Grade: item.grade,
      Min_Threshold: item.minThreshold,
      Qty_Rule: item.qtyRule,
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Master_Items');
    XLSX.writeFile(wb, 'WMS_Master_Items.xlsx');
  };

  const handleUploadItemsExcel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) {
        setItemMsg({ ok: false, text: t.setting.errExcelEmpty });
        return;
      }
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        defval: '',
      });

      const parsed = jsonRows
        .map((row) => {
          const code = pickCol(row, ['itemcode', 'kodeitem', 'code', 'kode']);
          const name = pickCol(row, ['itemname', 'namaitem', 'name', 'nama', 'material']);
          const category = pickCol(row, ['category', 'kategori']);
          const grade = pickCol(row, ['grade', 'gradecode']);
          const minThresholdStr = pickCol(row, [
            'minthreshold',
            'batasminimum',
            'minlimit',
            'threshold',
          ]);
          const qtyRule = pickCol(row, ['qtyrule', 'aturanqty', 'rule']);
          const minNum = minThresholdStr ? Number(minThresholdStr.replace(',', '.')) : undefined;

          return {
            code,
            name,
            category,
            grade: grade || undefined,
            minThreshold: minNum !== undefined && !Number.isNaN(minNum) ? minNum : undefined,
            qtyRule: qtyRule || undefined,
          };
        })
        .filter((r) => r.code && r.name && r.category);

      const res = bulkUpsertItems(parsed);
      setItemMsg({ ok: res.ok, text: res.message });
    } catch {
      setItemMsg({ ok: false, text: t.setting.errExcelParse });
    }
  };

  const handleSaveGrade = () => {
    const res = upsertGrade(gradeCode, Number(defaultQty), targetItemCode, gradeType);
    setGradeMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      setGradeCode('');
    }
  };

  const handleEditGrade = (g: MasterGrade) => {
    setGradeCode(g.code);
    setDefaultQty(String(g.defaultQty));
    setTargetItemCode(g.targetItemCode);
    setGradeType(g.gradeType);
    setGradeMsg(null);
  };

  const handleResetGradeForm = () => {
    setGradeCode('');
    setDefaultQty('200');
    setTargetItemCode(items[1]?.code ?? items[0]?.code ?? '');
    setGradeType('Expanded Stem');
    setGradeMsg(null);
  };

  const handleResetGradeForm = () => {
    setGradeCode('');
    setDefaultQty('200');
    setTargetItemCode(items[1]?.code ?? items[0]?.code ?? '');
    setGradeType('Expanded Stem');
    setGradeMsg(null);
  };

  const handleDownloadGradesExcel = () => {
    const rows = grades.map((g) => ({
      Grade_Code: g.code,
      Default_Qty: g.defaultQty,
      Target_Item_Code: g.targetItemCode,
      Grade_Type: g.gradeType,
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Master_Grades');
    XLSX.writeFile(wb, 'WMS_Master_Grades.xlsx');
  };

  const handleUploadGradesExcel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) {
        setGradeMsg({ ok: false, text: t.setting.errExcelEmpty });
        return;
      }
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        defval: '',
      });

      const parsed = jsonRows
        .map((row) => {
          const code = pickCol(row, ['gradecode', 'kodegrade', 'grade', 'code', 'kode']);
          const qtyRaw = pickCol(row, [
            'defaultqty',
            'qty',
            'beratdefault',
            'defaultqtykg',
          ]);
          const targetCode = pickCol(row, [
            'targetitemcode',
            'targetitem',
            'itemcode',
            'kodeitem',
          ]);
          const type = pickCol(row, ['gradetype', 'tipegrade', 'type', 'tipe', 'category']);
          const parsedQty = Number(String(qtyRaw || '0').replace(',', '.'));
          return {
            code,
            defaultQty: Number.isNaN(parsedQty) ? 0 : parsedQty,
            targetItemCode: targetCode,
            gradeType: type,
          };
        })
        .filter((r) => r.code && r.targetItemCode && r.gradeType);

      const res = bulkUpsertGrades(parsed);
      setGradeMsg({ ok: res.ok, text: res.message });
    } catch {
      setGradeMsg({ ok: false, text: t.setting.errExcelParse });
    }
  };

  const handleSaveRef = () => {
    const res = upsertReference(refType, refCode, refLabel);
    setRefMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      setRefCode('');
      setRefLabel('');
    }
  };

  const handleEditRef = (row: { type: ReferenceType; code: string; label: string }) => {
    setRefType(row.type);
    setRefCode(row.code);
    setRefLabel(row.label);
    setRefMsg(null);
  };

  const handleResetRefForm = () => {
    setRefType('origin');
    setRefCode('');
    setRefLabel('');
    setRefMsg(null);
  };

  const handleResetRefForm = () => {
    setRefType('origin');
    setRefCode('');
    setRefLabel('');
    setRefMsg(null);
  };

  const handleDownloadRefsExcel = () => {
    const rows = flatReferences.map((r) => ({
      Ref_Type: r.type,
      Code: r.code,
      Label: r.label,
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Barcode_References');
    XLSX.writeFile(wb, 'WMS_Barcode_References.xlsx');
  };

  const handleUploadRefsExcel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) {
        setRefMsg({ ok: false, text: t.setting.errExcelEmpty });
        return;
      }
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        defval: '',
      });

      const parsed = jsonRows
        .map((row) => {
          const rawType = pickCol(row, ['reftype', 'jeniskode', 'jenis', 'type', 'category']);
          const resolvedType = normalizeRefType(rawType, refType);
          const code = pickCol(row, ['code', 'kode', 'refcode']);
          const label = pickCol(row, ['label', 'name', 'nama', 'namatahun', 'value']);
          if (!resolvedType || !code || !label) return null;
          return {
            refType: resolvedType,
            code,
            label,
          };
        })
        .filter((r): r is { refType: ReferenceType; code: string; label: string } => r !== null);

      const res = bulkUpsertReferences(parsed);
      setRefMsg({ ok: res.ok, text: res.message });
    } catch {
      setRefMsg({ ok: false, text: t.setting.errExcelParse });
    }
  };

  const handleSaveUser = () => {
    const res = upsertUser(newUsername, newPassword, newRole, newWorkspaceScope);
    setUserMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      setNewUsername('');
      setNewPassword('');
    }
  };

  const handleEditUser = (u: {
    username: string;
    password: string;
    role: UserRole;
    workspaceScope?: UserWorkspaceScope;
  }) => {
    setNewUsername(u.username);
    setNewPassword(u.password);
    setNewRole(u.role);
    setNewWorkspaceScope(resolveUserWorkspaceScope(u));
    setUserMsg(null);
  };

  const handleTogglePermission = (
    role: UserRole,
    key: ViewPermissionKey,
    checked: boolean
  ) => {
    if (key === 'setting') return;
    setViewRulesMsg(null);
    setDraftPermissions((prev) => ({
      ...prev,
      [role]: {
        ...prev[role],
        [key]: checked,
      },
    }));
  };

  const handleResetDefaultPermissions = () => {
    setDraftPermissions(INITIAL_ROLE_PERMISSIONS);
    setViewRulesMsg(null);
  };

  const handleSaveViewRules = () => {
    const res = saveRolePermissions(draftPermissions);
    setViewRulesMsg({ ok: res.ok, text: res.message });
  };

  const handleSaveInterface = () => {
    const res = saveInterfaceSettings(draftInterface);
    setInterfaceMsg({ ok: res.ok, text: res.message });
  };

  const handleResetInterface = () => {
    const res = resetInterfaceSettings();
    setInterfaceMsg({ ok: res.ok, text: res.message });
  };

  const handleExportJsonBackup = () => {
    const json = exportWorkspaceBackup();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `WMS_TSPM_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setInterfaceMsg({ ok: true, text: t.setting.backupExportedMsg });
  };

  const handleImportJsonBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const res = importWorkspaceBackup(text);
      setInterfaceMsg({ ok: res.ok, text: res.message });
    } catch {
      setInterfaceMsg({ ok: false, text: t.setting.backupInvalidMsg });
    }
  };

  const applyMb51RowsToState = (rows: Mb51HistoryRow[], fileName: string) => {
    const nextSlocMap: Mb51SlocTargetMap = {};
    for (const r of rows) {
      const s = r.storageLocation.trim() || '8000';
      if (!nextSlocMap[s]) {
        nextSlocMap[s] = getDefaultMb51SlocTarget(s);
      }
    }
    const previewReport = validateMb51AgainstWms(rows, items, transactions, nextSlocMap);
    const nextSelected: Record<string, boolean> = {};
    for (const m of previewReport.materialRows) {
      if (
        m.mappedSloc !== 'IGNORE' &&
        m.status !== 'NEGATIVE_MB51' &&
        (m.status === 'MISSING_IN_WMS' || m.status === 'QTY_VARIANCE')
      ) {
        nextSelected[m.key] = true;
      }
    }
    setMb51Rows(rows);
    setMb51FileName(fileName);
    setMb51SlocMap(nextSlocMap);
    setMb51SelectedKeys(nextSelected);
    setMb51AllowReapply(false);
    setMb51Tab('materials');
    setMb51Search('');
    setMb51StatusFilter('ALL');
    setMb51Msg({ ok: true, text: t.setting.mb51LoadedMsg(rows.length, fileName) });
  };

  const handleUploadMb51Excel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseMb51Workbook(buffer);
      if (parsed.length === 0) {
        setMb51Msg({ ok: false, text: t.setting.mb51ParseEmpty });
        return;
      }
      applyMb51RowsToState(parsed, file.name);
    } catch {
      setMb51Msg({ ok: false, text: t.setting.errExcelParse });
    }
  };

  const handleLoadSampleMb51 = () => {
    applyMb51RowsToState(SAMPLE_MB51_ROWS, 'sample_sap_mb51_history.xlsx');
  };

  const handleUpdateMb51SlocTarget = (sapSloc: string, target: Mb51SlocTarget) => {
    setMb51SlocMap((prev) => ({ ...prev, [sapSloc]: target }));
  };

  const handleToggleMb51SelectAllVisible = (checked: boolean) => {
    setMb51SelectedKeys((prev) => {
      const next = { ...prev };
      for (const r of filteredMb51Materials) {
        if (r.mappedSloc === 'IGNORE' || r.status === 'NEGATIVE_MB51') continue;
        next[r.key] = checked;
      }
      return next;
    });
  };

  const handleSaveMb51Validation = () => {
    const slocSummary = mb51Report.distinctSapSlocs
      .map((s) => `${s}→${mb51SlocMap[s] ?? getDefaultMb51SlocTarget(s)}`)
      .join(', ');
    const res = recordMb51ValidationCheck(
      mb51FileName,
      mb51Signature,
      mb51Report,
      slocSummary
    );
    setMb51Msg({ ok: res.ok, text: res.message });
  };

  const handleExportMb51Report = () => {
    if (mb51Rows.length === 0) return;
    const matRows = mb51Report.materialRows.map((r) => ({
      Material: r.material,
      Description: r.materialDescription,
      SAP_SLOC: r.sapSloc,
      WMS_Target_SLOC: r.mappedSloc,
      Base_UoM: r.baseUom,
      Doc_Count: r.docCount,
      In_Qty: r.inQty,
      Out_Qty: r.outQty,
      Net_MB51_Qty: r.netMb51Qty,
      WMS_Current_Qty: r.currentWmsSlocQty,
      Variance_Qty: r.varianceQty,
      Status: r.status,
      Sample_Docs: r.sampleDocs.join(', '),
      Sample_Batches: r.sampleBatches.join(', '),
    }));
    const docRows = mb51Report.docRows.map((d) => ({
      Material_Document: d.materialDocument,
      Posting_Date: d.postingDate || '-',
      Movement_Description: d.movementTypeText || '-',
      SAP_SLOCs: d.sapSlocs.join(', '),
      Line_Count: d.lineCount,
      Net_Qty: d.netQty,
      WMS_Match: d.foundInWms ? 'Found in WMS' : 'Not in WMS',
      Matched_Tx_Count: d.matchedTxCount,
    }));
    const histRows = mb51SyncHistory.map((h) => ({
      Synced_At: h.syncedAt,
      User: h.syncedBy,
      Mode: h.mode,
      Cutover_Date: h.cutoverDate,
      File: h.fileName,
      SLOC_Mapping: h.slocMappingSummary || '-',
      Applied_Items: h.appliedItemsCount,
      New_Items: h.newItemsCreated,
      Total_Delta_Kg: h.totalDeltaKg,
      Notes: h.notes,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(matRows.length ? matRows : [{ Info: 'No rows' }]),
      'Material_Reconciliation'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(docRows.length ? docRows : [{ Info: 'No rows' }]),
      'Material_Documents'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(histRows.length ? histRows : [{ Info: 'No history' }]),
      'Sync_History'
    );
    XLSX.writeFile(
      wb,
      `SAP_MB51_Reconciliation_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const handleApplyMb51BeginningBalance = () => {
    const entries: Mb51BeginningBalanceEntry[] = mb51Report.materialRows
      .filter(
        (r) =>
          mb51SelectedKeys[r.key] &&
          r.mappedSloc !== 'IGNORE' &&
          r.netMb51Qty >= 0
      )
      .map((r) => ({
        material: r.material,
        materialDescription: r.materialDescription,
        sapSloc: r.sapSloc,
        targetSloc: r.mappedSloc as StorageLocationCode,
        baseUom: r.baseUom,
        targetQty: Number(Math.max(0, r.netMb51Qty).toFixed(2)),
        inQty: r.inQty,
        outQty: r.outQty,
        sampleDocs: r.sampleDocs,
        sampleBatches: r.sampleBatches,
        sampleOrders: r.sampleOrders,
      }));

    const res = applyMb51BeginningBalance(entries, {
      mode: mb51Mode,
      autoCreateMissingItems: mb51AutoCreate,
      skipMatched: mb51SkipMatched,
      sourceFile: mb51FileName,
      cutoverDate: mb51CutoverDate,
      uploadSignature: mb51Signature,
      allowReapplyDuplicateSignature: mb51AllowReapply,
    });
    setMb51Msg({ ok: res.ok, text: res.message });
  };

  const handleExportMb51Report = () => {
    if (mb51Rows.length === 0) return;
    const matRows = mb51Report.materialRows.map((r) => ({
      Material: r.material,
      Description: r.materialDescription,
      SAP_SLOC: r.sapSloc,
      WMS_Target_SLOC: r.mappedSloc,
      Base_UoM: r.baseUom,
      Doc_Count: r.docCount,
      In_Qty: r.inQty,
      Out_Qty: r.outQty,
      Net_MB51_Qty: r.netMb51Qty,
      WMS_Current_Qty: r.currentWmsSlocQty,
      Variance_Qty: r.varianceQty,
      Status: r.status,
      Sample_Docs: r.sampleDocs.join(', '),
      Sample_Batches: r.sampleBatches.join(', '),
    }));
    const docRows = mb51Report.docRows.map((d) => ({
      Material_Document: d.materialDocument,
      Posting_Date: d.postingDate || '-',
      Movement_Description: d.movementTypeText || '-',
      SAP_SLOCs: d.sapSlocs.join(', '),
      Line_Count: d.lineCount,
      Net_Qty: d.netQty,
      WMS_Match: d.foundInWms ? 'Found in WMS' : 'Not in WMS',
      Matched_Tx_Count: d.matchedTxCount,
    }));
    const histRows = mb51SyncHistory.map((h) => ({
      Synced_At: h.syncedAt,
      User: h.syncedBy,
      Mode: h.mode,
      Cutover_Date: h.cutoverDate,
      File: h.fileName,
      SLOC_Mapping: h.slocMappingSummary || '-',
      Applied_Items: h.appliedItemsCount,
      New_Items: h.newItemsCreated,
      Total_Delta_Kg: h.totalDeltaKg,
      Notes: h.notes,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(matRows.length ? matRows : [{ Info: 'No rows' }]),
      'Material_Reconciliation'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(docRows.length ? docRows : [{ Info: 'No rows' }]),
      'Material_Documents'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(histRows.length ? histRows : [{ Info: 'No history' }]),
      'Sync_History'
    );
    XLSX.writeFile(
      wb,
      `SAP_MB51_Reconciliation_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const renderInlineMsg = (msg: { ok: boolean; text: string } | null) => {
    if (!msg) return null;
    return (
      <div
        role="status"
        className={`rounded-DEFAULT border px-3 py-2 font-body text-body-md flex items-center gap-gutter-xs ${
          msg.ok
            ? 'bg-success-container text-on-success-container border-success/20'
            : 'bg-light-error-container text-light-on-error-container border-light-error/20'
        }`}
      >
        {msg.ok ? (
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : (
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span>{msg.text}</span>
      </div>
    );
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2 className="font-headline text-headline-lg text-light-on-surface">
              {t.setting.title}
            </h2>
            <span
              role="status"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.setting.adminOnlyBanner}</span>
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.setting.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('peringatan')}
          className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
        >
          <BellRing className="w-[18px] h-[18px]" aria-hidden="true" />
          <span>{t.setting.alertSettingsBtn}</span>
        </button>
      </div>

      {/* Section Navigation Bar */}
      <nav
        aria-label={t.setting.title}
        className="flex flex-wrap items-center gap-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-1 w-fit"
      >
        {(
          [
            { id: 'ALL', label: t.setting.secTabAll },
            { id: 'MASTER', label: t.setting.secTabMaster },
            { id: 'ACCESS', label: t.setting.secTabAccess },
            { id: 'INTERFACE', label: t.setting.secTabInterface },
            { id: 'MB51', label: t.setting.secTabMb51 },
          ] as const
        ).map((sec) => (
          <button
            key={sec.id}
            type="button"
            onClick={() => setActiveSection(sec.id)}
            className={`px-3 py-1.5 rounded-sm font-label text-label-md whitespace-nowrap transition-colors duration-state-change ${
              activeSection === sec.id
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-lowest'
            }`}
          >
            {sec.label}
          </button>
        ))}
      </nav>

      {/* Role View Access Rules Card */}
      {(activeSection === 'ALL' || activeSection === 'ACCESS') && (
      <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <header className="flex flex-wrap items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.setting.viewRulesTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.setting.viewRulesSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              onClick={handleResetDefaultPermissions}
              className="inline-flex items-center justify-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>{t.setting.viewRulesResetDefault}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveViewRules}
              className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{t.setting.saveViewRules}</span>
            </button>
          </div>
        </header>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.setting.viewRulesColView}
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-center w-28">
                  {t.setting.viewRulesColAdmin}
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-center w-28">
                  {t.setting.viewRulesColManager}
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-center w-28">
                  {t.setting.viewRulesColOperator}
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-center w-28">
                  {t.setting.viewRulesColViewer}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
              {VIEW_PERMISSION_KEYS.map((key) => {
                const meta = t.setting.viewLabels[key];
                const isSettingLocked = key === 'setting';
                const adminChecked = isSettingLocked
                  ? true
                  : Boolean(draftPermissions.ADMIN[key]);
                const managerChecked = isSettingLocked
                  ? false
                  : Boolean(draftPermissions.MANAGER[key]);
                const operatorChecked = isSettingLocked
                  ? false
                  : Boolean(draftPermissions.OPERATOR[key]);
                const viewerChecked = isSettingLocked
                  ? false
                  : Boolean(draftPermissions.VIEWER[key]);

                return (
                  <tr
                    key={key}
                    className={
                      isSettingLocked
                        ? 'bg-light-surface-container-low/60'
                        : 'hover:bg-light-surface-container-low/40 transition-colors duration-state-change'
                    }
                  >
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <span className="font-label text-label-lg text-light-on-surface">
                          {meta.label}
                        </span>
                        {isSettingLocked && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm">
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            <span>{t.setting.viewRulesLockedAdminOnly}</span>
                          </span>
                        )}
                      </div>
                      <p className="font-body text-body-md text-light-on-surface-variant mt-0.5">
                        {meta.desc}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <label className="inline-flex items-center justify-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={adminChecked}
                          disabled={isSettingLocked}
                          onChange={(e) =>
                            handleTogglePermission('ADMIN', key, e.target.checked)
                          }
                          aria-label={`${meta.label} — ${t.setting.viewRulesColAdmin}`}
                          className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                      </label>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <label
                        className={`inline-flex items-center justify-center ${
                          isSettingLocked ? 'cursor-not-allowed' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={managerChecked}
                          disabled={isSettingLocked}
                          onChange={(e) =>
                            handleTogglePermission('MANAGER', key, e.target.checked)
                          }
                          aria-label={`${meta.label} — ${t.setting.viewRulesColManager}`}
                          className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary disabled:opacity-40 disabled:cursor-not-allowed"
                        />
                      </label>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <label
                        className={`inline-flex items-center justify-center ${
                          isSettingLocked ? 'cursor-not-allowed' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={operatorChecked}
                          disabled={isSettingLocked}
                          onChange={(e) =>
                            handleTogglePermission('OPERATOR', key, e.target.checked)
                          }
                          aria-label={`${meta.label} — ${t.setting.viewRulesColOperator}`}
                          className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary disabled:opacity-40 disabled:cursor-not-allowed"
                        />
                      </label>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <label
                        className={`inline-flex items-center justify-center ${
                          isSettingLocked ? 'cursor-not-allowed' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={viewerChecked}
                          disabled={isSettingLocked}
                          onChange={(e) =>
                            handleTogglePermission('VIEWER', key, e.target.checked)
                          }
                          aria-label={`${meta.label} — ${t.setting.viewRulesColViewer}`}
                          className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary disabled:opacity-40 disabled:cursor-not-allowed"
                        />
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {renderInlineMsg(viewRulesMsg)}
      </article>
      )}

      {/* 2x2 Equal Grid of Master Setting Cards */}
      {(activeSection === 'ALL' || activeSection === 'MASTER' || activeSection === 'ACCESS') && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-stretch">
        {/* Card 1: Master Item */}
        {(activeSection === 'ALL' || activeSection === 'MASTER') && (
        <>
        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.setting.itemTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.setting.itemSubtitle}
                </p>
              </div>
              <div className="flex items-center gap-gutter-xs">
                <button
                  type="button"
                  onClick={handleDownloadItemsExcel}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-high transition-colors duration-state-change whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.setting.downloadExcel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => itemFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-DEFAULT bg-light-primary/10 text-light-primary border border-light-primary/25 font-label text-label-sm hover:bg-light-primary/20 transition-colors duration-state-change whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.setting.uploadExcel}</span>
                </button>
                <input
                  ref={itemFileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleUploadItemsExcel}
                  className="hidden"
                />
              </div>
            </header>

            <p className="font-mono text-mono-sm text-light-on-surface-variant bg-light-surface-container-low/70 rounded-DEFAULT px-2.5 py-1.5 border border-light-outline-variant/60">
              {t.setting.bulkHintItem}
            </p>

            <div className="flex flex-col gap-gutter-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.setting.itemCode}
                  </span>
                  <input
                    type="text"
                    value={itemCode}
                    onChange={(e) => setItemCode(e.target.value)}
                    placeholder={t.setting.itemCodePlaceholder}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.setting.itemCategory}
                  </span>
                  <input
                    type="text"
                    value={itemCategory}
                    onChange={(e) => setItemCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.setting.itemName}
                </span>
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder={t.setting.itemNamePlaceholder}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              {renderInlineMsg(itemMsg)}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.setting.registeredItemsCount(filteredItems.length)}
                </span>
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-light-on-surface-variant absolute left-2 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder={t.setting.searchItemPlaceholder}
                    className="pl-7 pr-2.5 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-sm focus:border-light-primary focus:outline-none w-52"
                  />
                </div>
              </div>
              <div className="max-h-52 overflow-y-auto rounded-DEFAULT border border-light-outline-variant">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 bg-light-surface-container-low z-10">
                    <tr className="border-b border-light-outline-variant">
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.setting.colItemCode}
                      </th>
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.setting.colItemName}
                      </th>
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.setting.colCategory}
                      </th>
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.setting.colStock}
                      </th>
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant text-center">
                        {t.setting.colAction}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                    {filteredItems.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-4 text-center text-light-on-surface-variant"
                        >
                          {t.setting.emptyRegistered}
                        </td>
                      </tr>
                    ) : (
                      filteredItems.map((item) => {
                        const isSelected = itemCode.trim() === item.code;
                        return (
                          <tr
                            key={item.code}
                            onClick={() => handleEditItem(item)}
                            className={`cursor-pointer transition-colors duration-state-change ${
                              isSelected
                                ? 'bg-light-primary/10'
                                : 'hover:bg-light-surface-container-low/60'
                            }`}
                          >
                            <td className="px-2.5 py-2 font-mono text-mono-sm whitespace-nowrap">
                              {item.code}
                            </td>
                            <td className="px-2.5 py-2">{item.name}</td>
                            <td className="px-2.5 py-2 text-light-on-surface-variant">
                              {item.category}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                              {item.stock.toLocaleString('id-ID')}
                            </td>
                            <td className="px-2.5 py-2 text-center">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditItem(item);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                <span>{t.setting.editAction}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
            <button
              type="button"
              onClick={handleResetItemForm}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-DEFAULT bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-md hover:bg-light-surface-container-high transition-colors duration-state-change whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.setting.resetFormBtn}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveItem}
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
            >
              {t.setting.saveItem}
            </button>
          </footer>
        </article>

        {/* Card 2: Master Grade & Default Qty */}
        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.setting.gradeTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.setting.gradeSubtitle}
                </p>
              </div>
              <div className="flex items-center gap-gutter-xs">
                <button
                  type="button"
                  onClick={handleDownloadGradesExcel}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-high transition-colors duration-state-change whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.setting.downloadExcel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => gradeFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-DEFAULT bg-light-primary/10 text-light-primary border border-light-primary/25 font-label text-label-sm hover:bg-light-primary/20 transition-colors duration-state-change whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.setting.uploadExcel}</span>
                </button>
                <input
                  ref={gradeFileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleUploadGradesExcel}
                  className="hidden"
                />
              </div>
            </header>

            <p className="font-mono text-mono-sm text-light-on-surface-variant bg-light-surface-container-low/70 rounded-DEFAULT px-2.5 py-1.5 border border-light-outline-variant/60">
              {t.setting.bulkHintGrade}
            </p>

            <div className="flex flex-col gap-gutter-sm">
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.setting.gradeCode}
                  </span>
                  <input
                    type="text"
                    value={gradeCode}
                    onChange={(e) => setGradeCode(e.target.value)}
                    placeholder={t.setting.gradeCodePlaceholder}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.setting.defaultQty}
                  </span>
                  <input
                    type="number"
                    value={defaultQty}
                    onChange={(e) => setDefaultQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.setting.targetItem}
                  </span>
                  <select
                    value={targetItemCode}
                    onChange={(e) => setTargetItemCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  >
                    {items.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.name} ({item.code})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.setting.gradeType}
                  </span>
                  <input
                    type="text"
                    value={gradeType}
                    onChange={(e) => setGradeType(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>
              </div>

              {renderInlineMsg(gradeMsg)}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.setting.registeredGradesCount(filteredGrades.length)}
                </span>
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-light-on-surface-variant absolute left-2 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={gradeSearch}
                    onChange={(e) => setGradeSearch(e.target.value)}
                    placeholder={t.setting.searchGradePlaceholder}
                    className="pl-7 pr-2.5 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-sm focus:border-light-primary focus:outline-none w-52"
                  />
                </div>
              </div>
              <div className="max-h-52 overflow-y-auto rounded-DEFAULT border border-light-outline-variant">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 bg-light-surface-container-low z-10">
                    <tr className="border-b border-light-outline-variant">
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.setting.colGrade}
                      </th>
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.setting.colDefaultQty}
                      </th>
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.setting.colTargetItem}
                      </th>
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.setting.colGradeType}
                      </th>
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant text-center">
                        {t.setting.colAction}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                    {filteredGrades.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-4 text-center text-light-on-surface-variant"
                        >
                          {t.setting.emptyRegistered}
                        </td>
                      </tr>
                    ) : (
                      filteredGrades.map((g) => {
                        const isSelected = gradeCode.trim().toUpperCase() === g.code.toUpperCase();
                        return (
                          <tr
                            key={g.code}
                            onClick={() => handleEditGrade(g)}
                            className={`cursor-pointer transition-colors duration-state-change ${
                              isSelected
                                ? 'bg-light-primary/10'
                                : 'hover:bg-light-surface-container-low/60'
                            }`}
                          >
                            <td className="px-2.5 py-2 font-mono text-mono-sm whitespace-nowrap">
                              {g.code}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                              {g.defaultQty.toLocaleString('id-ID')}
                            </td>
                            <td className="px-2.5 py-2">
                              <span className="font-mono text-mono-sm text-light-on-surface">
                                {g.targetItemCode}
                              </span>
                              {itemNameByCode.get(g.targetItemCode) && (
                                <span className="block text-label-sm text-light-on-surface-variant">
                                  {itemNameByCode.get(g.targetItemCode)}
                                </span>
                              )}
                            </td>
                            <td className="px-2.5 py-2 text-light-on-surface-variant">
                              {g.gradeType}
                            </td>
                            <td className="px-2.5 py-2 text-center">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditGrade(g);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                <span>{t.setting.editAction}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
            <button
              type="button"
              onClick={handleResetGradeForm}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-DEFAULT bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-md hover:bg-light-surface-container-high transition-colors duration-state-change whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.setting.resetFormBtn}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveGrade}
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
            >
              {t.setting.saveGrade}
            </button>
          </footer>
        </article>

        {/* Card 3: Kode Referensi Barcode */}
        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.setting.refTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.setting.refSubtitle}
                </p>
              </div>
              <div className="flex items-center gap-gutter-xs">
                <button
                  type="button"
                  onClick={handleDownloadRefsExcel}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-high transition-colors duration-state-change whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.setting.downloadExcel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => refFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-DEFAULT bg-light-primary/10 text-light-primary border border-light-primary/25 font-label text-label-sm hover:bg-light-primary/20 transition-colors duration-state-change whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.setting.uploadExcel}</span>
                </button>
                <input
                  ref={refFileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleUploadRefsExcel}
                  className="hidden"
                />
              </div>
            </header>

            <p className="font-mono text-mono-sm text-light-on-surface-variant bg-light-surface-container-low/70 rounded-DEFAULT px-2.5 py-1.5 border border-light-outline-variant/60">
              {t.setting.bulkHintRef}
            </p>

            <div className="flex flex-col gap-gutter-sm">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.setting.refTypeLabel}
                </span>
                <select
                  value={refType}
                  onChange={(e) => setRefType(e.target.value as ReferenceType)}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="origin">{t.setting.refTypes.origin}</option>
                  <option value="supplier">{t.setting.refTypes.supplier}</option>
                  <option value="type">{t.setting.refTypes.type}</option>
                  <option value="crop_year">{t.setting.refTypes.crop_year}</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.setting.refCode}
                  </span>
                  <input
                    type="text"
                    value={refCode}
                    onChange={(e) => setRefCode(e.target.value)}
                    placeholder={t.setting.refCodePlaceholder}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.setting.refLabel}
                  </span>
                  <input
                    type="text"
                    value={refLabel}
                    onChange={(e) => setRefLabel(e.target.value)}
                    placeholder={t.setting.refLabelPlaceholder}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>
              </div>

              {renderInlineMsg(refMsg)}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.setting.registeredRefsCount(filteredReferences.length)}
                </span>
                <div className="flex flex-wrap items-center gap-gutter-xs">
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-light-on-surface-variant absolute left-2 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={refSearch}
                      onChange={(e) => setRefSearch(e.target.value)}
                      placeholder={t.setting.searchRefPlaceholder}
                      className="pl-7 pr-2.5 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-sm focus:border-light-primary focus:outline-none w-40"
                    />
                  </div>
                  <select
                    value={refListFilter}
                    onChange={(e) =>
                      setRefListFilter(e.target.value as 'ALL' | ReferenceType)
                    }
                    aria-label={t.setting.refTypeLabel}
                    className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-label text-label-sm focus:border-light-primary focus:outline-none"
                  >
                    <option value="ALL">{t.setting.allRefTypes}</option>
                    <option value="origin">{t.setting.refTypes.origin}</option>
                    <option value="supplier">{t.setting.refTypes.supplier}</option>
                    <option value="type">{t.setting.refTypes.type}</option>
                    <option value="crop_year">{t.setting.refTypes.crop_year}</option>
                  </select>
                </div>
              </div>
              <div className="max-h-52 overflow-y-auto rounded-DEFAULT border border-light-outline-variant">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 bg-light-surface-container-low z-10">
                    <tr className="border-b border-light-outline-variant">
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.setting.colRefType}
                      </th>
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.setting.colRefCode}
                      </th>
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.setting.colRefLabel}
                      </th>
                      <th className="px-2.5 py-2 font-label text-label-sm text-light-on-surface-variant text-center">
                        {t.setting.colAction}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                    {filteredReferences.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-3 py-4 text-center text-light-on-surface-variant"
                        >
                          {t.setting.emptyRegistered}
                        </td>
                      </tr>
                    ) : (
                      filteredReferences.map((row) => {
                        const isSelected =
                          refType === row.type && refCode.trim() === row.code;
                        return (
                          <tr
                            key={`${row.type}-${row.code}`}
                            onClick={() => handleEditRef(row)}
                            className={`cursor-pointer transition-colors duration-state-change ${
                              isSelected
                                ? 'bg-light-primary/10'
                                : 'hover:bg-light-surface-container-low/60'
                            }`}
                          >
                            <td className="px-2.5 py-2">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-high text-light-on-surface font-label text-label-sm whitespace-nowrap">
                                {t.setting.refTypes[row.type]}
                              </span>
                            </td>
                            <td className="px-2.5 py-2 font-mono text-mono-sm whitespace-nowrap">
                              {row.code}
                            </td>
                            <td className="px-2.5 py-2">{row.label}</td>
                            <td className="px-2.5 py-2 text-center">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditRef(row);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                <span>{t.setting.editAction}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
            <button
              type="button"
              onClick={handleResetRefForm}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-DEFAULT bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-md hover:bg-light-surface-container-high transition-colors duration-state-change whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.setting.resetFormBtn}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveRef}
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
            >
              {t.setting.saveRef}
            </button>
          </footer>
        </article>
        </>
        )}

        {/* Card 4: Manajemen User */}
        {(activeSection === 'ALL' || activeSection === 'ACCESS') && (
        <article className={`h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md ${activeSection === 'ACCESS' ? 'lg:col-span-2' : ''}`}>
          <div className="flex flex-col gap-gutter-md">
            <header className="flex flex-col gap-gutter-xs">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.setting.userTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.setting.userSubtitle}
              </p>
            </header>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.setting.username}
                </span>
                <input
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder={t.setting.usernamePlaceholder}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.setting.password}
                </span>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t.setting.passwordPlaceholder}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
                {users.some(
                  (u) => u.username.toLowerCase() === newUsername.trim().toLowerCase()
                ) && (
                  <span className="font-body text-label-sm text-light-on-surface-variant">
                    {t.setting.passwordEditHint}
                  </span>
                )}
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.setting.role}
                </span>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="OPERATOR">{t.common.operator}</option>
                  <option value="MANAGER">{t.common.manager}</option>
                  <option value="VIEWER">{t.common.viewer}</option>
                  <option value="ADMIN">{t.common.admin}</option>
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.setting.workspaceScope}
                </span>
                <select
                  value={newWorkspaceScope}
                  onChange={(e) =>
                    setNewWorkspaceScope(e.target.value as UserWorkspaceScope)
                  }
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="PRIMARY">{t.setting.scopePrimary}</option>
                  <option value="SECONDARY">{t.setting.scopeSecondary}</option>
                  <option value="ALL">{t.setting.scopeAll}</option>
                </select>
              </label>
            </div>

            {renderInlineMsg(userMsg)}

            <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
              <div className="inline-flex flex-wrap rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-0.5 gap-0.5">
                {(
                  [
                    { id: 'ALL_FILTER', label: t.setting.filterAllUsers },
                    { id: 'PRIMARY', label: t.common.workspacePrimaryShort },
                    { id: 'SECONDARY', label: t.common.workspaceSecondaryShort },
                    { id: 'ALL', label: t.common.workspaceAllShort },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setUserScopeFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-sm font-label text-label-sm whitespace-nowrap transition-colors duration-state-change ${
                      userScopeFilter === tab.id
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-gutter-xs">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-light-on-surface-variant absolute left-2 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder={t.setting.searchUserPlaceholder}
                    className="pl-7 pr-2.5 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-sm focus:border-light-primary focus:outline-none w-44"
                  />
                </div>
                <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                  {filteredUsers.length} / {users.length}
                </span>
              </div>
            </div>

            <div className="max-h-56 overflow-auto rounded-DEFAULT border border-light-outline-variant">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 bg-light-surface-container-low z-10">
                  <tr className="border-b border-light-outline-variant">
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.setting.colUsername}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.setting.colRole}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.setting.colWorkspace}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-center">
                      {t.setting.colAction}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {filteredUsers.map((u) => {
                    const scope = resolveUserWorkspaceScope(u);
                    const isSelected =
                      newUsername.trim().toLowerCase() === u.username.toLowerCase();
                    return (
                      <tr
                        key={u.username}
                        onClick={() => handleEditUser(u)}
                        className={`cursor-pointer transition-colors duration-state-change ${
                          isSelected
                            ? 'bg-light-primary/10'
                            : 'hover:bg-light-surface-container-low/60'
                        }`}
                      >
                        <td className="px-3 py-2 font-mono text-mono-sm whitespace-nowrap">
                          {u.username}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-DEFAULT font-label text-label-sm ${
                              u.role === 'ADMIN'
                                ? 'bg-light-primary text-light-on-primary'
                                : u.role === 'MANAGER'
                                ? 'bg-warning-container text-on-warning-container'
                                : u.role === 'VIEWER'
                                ? 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant'
                                : 'bg-light-surface-container-high text-light-on-surface'
                            }`}
                          >
                            {u.role === 'VIEWER' ? t.common.viewer : u.role}
                          </span>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-DEFAULT font-mono text-label-sm border ${
                              scope === 'ALL'
                                ? 'bg-light-primary/10 border-light-primary/30 text-light-primary'
                                : scope === 'SECONDARY'
                                ? 'bg-light-secondary/10 border-light-secondary/30 text-light-secondary'
                                : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant'
                            }`}
                          >
                            {scope === 'ALL'
                              ? t.common.workspaceAllShort
                              : scope === 'SECONDARY'
                              ? t.common.workspaceSecondaryShort
                              : t.common.workspacePrimaryShort}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEditUser(u);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            <span>{t.setting.editAction}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
            <button
              type="button"
              onClick={() => {
                setNewUsername('');
                setNewPassword('');
                setNewRole('OPERATOR');
                setNewWorkspaceScope('PRIMARY');
                setUserMsg(null);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-DEFAULT bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-md hover:bg-light-surface-container-high transition-colors duration-state-change whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.setting.resetFormBtn}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveUser}
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
            >
              {t.setting.saveUser}
            </button>
          </footer>
        </article>
        </>
        )}
      </div>
      )}

      {/* System Interface Configuration (SAP · MES · WMS) & Local JSON Backup */}
      {(activeSection === 'ALL' || activeSection === 'INTERFACE') && (
      <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-lg">
        <header className="flex flex-wrap items-start justify-between gap-gutter-md">
          <div className="flex items-start gap-gutter-xs max-w-2xl">
            <Server className="w-5 h-5 text-light-primary shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-gutter-xs">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.setting.interfaceTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.setting.interfaceSubtitle}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              onClick={handleResetInterface}
              className="inline-flex items-center justify-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>{t.setting.interfaceResetDefault}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveInterface}
              className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{t.setting.saveInterfaceBtn}</span>
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-md items-stretch">
          {/* 1. SAP Interface */}
          <section className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/40 p-gutter-md flex flex-col gap-gutter-sm">
            <h4 className="font-headline text-title-md text-light-on-surface border-b border-light-outline-variant pb-2">
              {t.setting.sapSectionTitle}
            </h4>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftInterface.sap.enabled}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    sap: { ...prev.sap, enabled: e.target.checked },
                  }))
                }
                className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <span className="font-label text-label-lg text-light-on-surface">
                {t.setting.sapEnabledLabel}
              </span>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.setting.sapPlantLabel}
              </span>
              <input
                type="text"
                value={draftInterface.sap.plantCode}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    sap: { ...prev.sap, plantCode: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
              />
            </label>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftInterface.sap.defaultAutoSloc}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    sap: { ...prev.sap, defaultAutoSloc: e.target.checked },
                  }))
                }
                className="w-4 h-4 mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <span className="font-body text-body-md text-light-on-surface">
                {t.setting.sapAutoSlocLabel}
              </span>
            </label>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftInterface.sap.skipDuplicateLotOnImport}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    sap: { ...prev.sap, skipDuplicateLotOnImport: e.target.checked },
                  }))
                }
                className="w-4 h-4 mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <span className="font-body text-body-md text-light-on-surface">
                {t.setting.sapSkipDupLabel}
              </span>
            </label>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftInterface.sap.allowBomCs12Import}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    sap: { ...prev.sap, allowBomCs12Import: e.target.checked },
                  }))
                }
                className="w-4 h-4 mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <span className="font-body text-body-md text-light-on-surface">
                {t.setting.sapBomCs12Label}
              </span>
            </label>

            <label className="flex flex-col gap-1 mt-auto pt-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.setting.sapEndpointLabel}
              </span>
              <input
                type="url"
                value={draftInterface.sap.endpointUrl}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    sap: { ...prev.sap, endpointUrl: e.target.value },
                  }))
                }
                placeholder={t.setting.sapEndpointPlaceholder}
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none"
              />
            </label>
          </section>

          {/* 2. MES Interface */}
          <section className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/40 p-gutter-md flex flex-col gap-gutter-sm">
            <h4 className="font-headline text-title-md text-light-on-surface border-b border-light-outline-variant pb-2">
              {t.setting.mesSectionTitle}
            </h4>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftInterface.mes.enabled}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    mes: { ...prev.mes, enabled: e.target.checked },
                  }))
                }
                className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <span className="font-label text-label-lg text-light-on-surface">
                {t.setting.mesEnabledLabel}
              </span>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.setting.mesDefaultGiSlocLabel}
              </span>
              <select
                value={draftInterface.mes.defaultGiSloc}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    mes: {
                      ...prev.mes,
                      defaultGiSloc: e.target.value as StorageLocationCode,
                    },
                  }))
                }
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
              >
                <option value="7100">7100 — Shop Floor (WIP)</option>
                <option value="8000">8000 — Gudang Besar</option>
                <option value="8100">8100 — Gudang Dust / Scrap</option>
              </select>
            </label>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftInterface.mes.autoTagWoBarcode}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    mes: { ...prev.mes, autoTagWoBarcode: e.target.checked },
                  }))
                }
                className="w-4 h-4 mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <span className="font-body text-body-md text-light-on-surface">
                {t.setting.mesAutoWoBarcodeLabel}
              </span>
            </label>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftInterface.mes.allowGiBatchUpload}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    mes: { ...prev.mes, allowGiBatchUpload: e.target.checked },
                  }))
                }
                className="w-4 h-4 mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <span className="font-body text-body-md text-light-on-surface">
                {t.setting.mesAllowGiBatchLabel}
              </span>
            </label>

            <label className="flex flex-col gap-1 mt-auto pt-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.setting.mesEndpointLabel}
              </span>
              <input
                type="url"
                value={draftInterface.mes.endpointUrl}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    mes: { ...prev.mes, endpointUrl: e.target.value },
                  }))
                }
                placeholder={t.setting.mesEndpointPlaceholder}
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none"
              />
            </label>
          </section>

          {/* 3. WMS Internal Interface */}
          <section className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/40 p-gutter-md flex flex-col gap-gutter-sm">
            <h4 className="font-headline text-title-md text-light-on-surface border-b border-light-outline-variant pb-2">
              {t.setting.wmsSectionTitle}
            </h4>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftInterface.wms.autoSyncDustTo8100}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    wms: { ...prev.wms, autoSyncDustTo8100: e.target.checked },
                  }))
                }
                className="w-4 h-4 mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <span className="font-body text-body-md text-light-on-surface">
                {t.setting.wmsDustSyncLabel}
              </span>
            </label>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftInterface.wms.autoBridgeReclaimTo8000}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    wms: { ...prev.wms, autoBridgeReclaimTo8000: e.target.checked },
                  }))
                }
                className="w-4 h-4 mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <span className="font-body text-body-md text-light-on-surface">
                {t.setting.wmsReclaimBridgeLabel}
              </span>
            </label>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftInterface.wms.enforceChamberC48Limit}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    wms: { ...prev.wms, enforceChamberC48Limit: e.target.checked },
                  }))
                }
                className="w-4 h-4 mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <span className="font-body text-body-md text-light-on-surface">
                {t.setting.wmsChamberLimitLabel}
              </span>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.setting.wmsDefaultWhLabel}
              </span>
              <select
                value={draftInterface.wms.defaultWarehouseSloc}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    wms: {
                      ...prev.wms,
                      defaultWarehouseSloc: e.target.value as '8000' | '8100',
                    },
                  }))
                }
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
              >
                <option value="8000">8000 — Gudang Besar</option>
                <option value="8100">8100 — Gudang Dust / Scrap</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 mt-auto">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.setting.wmsDefaultDustLabel}
              </span>
              <select
                value={draftInterface.wms.defaultDustSloc}
                onChange={(e) =>
                  setDraftInterface((prev) => ({
                    ...prev,
                    wms: {
                      ...prev.wms,
                      defaultDustSloc: e.target.value as '8100' | '8000',
                    },
                  }))
                }
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
              >
                <option value="8100">8100 — Gudang Dust / Scrap</option>
                <option value="8000">8000 — Gudang Besar</option>
              </select>
            </label>
          </section>
        </div>

        {/* Local JSON Backup / Restore */}
        <div className="pt-gutter-md border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-start gap-gutter-xs max-w-2xl">
            <Database className="w-5 h-5 text-light-primary shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <h4 className="font-headline text-title-md text-light-on-surface">
                {t.setting.backupSectionTitle}
              </h4>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.setting.backupSectionSubtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              onClick={handleExportJsonBackup}
              className="inline-flex items-center gap-gutter-xs px-3.5 py-2 rounded-DEFAULT bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-high transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{t.setting.exportBackupBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => backupFileRef.current?.click()}
              className="inline-flex items-center gap-gutter-xs px-3.5 py-2 rounded-DEFAULT bg-light-primary/10 text-light-primary border border-light-primary/30 font-label text-label-lg hover:bg-light-primary/20 transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>{t.setting.importBackupBtn}</span>
            </button>
            <input
              ref={backupFileRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJsonBackup}
              className="hidden"
            />
          </div>
        </div>

        {renderInlineMsg(interfaceMsg)}
      </article>
      )}

      {/* Section: SAP MB51 History Validation & Beginning Balance (Admin Authority Only) */}
      {(activeSection === 'ALL' || activeSection === 'MB51') && (
      <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <header className="flex flex-wrap items-start justify-between gap-gutter-md">
          <div className="flex items-start gap-gutter-sm max-w-2xl">
            <FileSpreadsheet className="w-5 h-5 text-light-primary shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.setting.mb51Title}
                </h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.setting.mb51AdminBadge}</span>
                </span>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.setting.mb51Subtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              onClick={downloadMb51Template}
              className="inline-flex items-center justify-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{t.setting.mb51DownloadTemplate}</span>
            </button>
            <button
              type="button"
              onClick={handleLoadSampleMb51}
              className="inline-flex items-center justify-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-high transition-colors whitespace-nowrap"
            >
              <Layers className="w-4 h-4" aria-hidden="true" />
              <span>{t.setting.mb51LoadSample}</span>
            </button>
            <button
              type="button"
              onClick={() => mb51FileRef.current?.click()}
              className="inline-flex items-center justify-center gap-gutter-xs px-3.5 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>{t.setting.mb51UploadBtn}</span>
            </button>
            <input
              ref={mb51FileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleUploadMb51Excel}
              className="hidden"
            />
          </div>
        </header>

        {renderInlineMsg(mb51Msg)}

        {mb51IsDupSig && (
          <div
            role="alert"
            className="rounded-DEFAULT border border-warning/40 bg-warning-container/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-gutter-sm"
          >
            <div className="flex items-center gap-2 font-body text-body-md text-light-on-surface">
              <AlertCircle className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
              <span>{t.setting.mb51DuplicateWarning}</span>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer font-label text-label-md text-light-on-surface">
              <input
                type="checkbox"
                checked={mb51AllowReapply}
                onChange={(e) => setMb51AllowReapply(e.target.checked)}
                className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
              <span>{t.setting.mb51AllowReapplyLabel}</span>
            </label>
          </div>
        )}

        {mb51Rows.length > 0 ? (
          <>
            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-gutter-sm">
              <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/50 p-3 flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.setting.mb51KpiRows}
                </span>
                <span className="font-headline text-title-lg text-light-on-surface font-mono tabular-nums">
                  {mb51Report.validRows.toLocaleString('id-ID')}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                  {mb51FileName}
                </span>
              </div>
              <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/50 p-3 flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.setting.mb51KpiDocs}
                </span>
                <span className="font-headline text-title-lg text-light-on-surface font-mono tabular-nums">
                  {mb51Report.uniqueDocuments.toLocaleString('id-ID')}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {t.setting.mb51KpiDocsSub(
                    mb51Report.matchedDocCount,
                    mb51Report.unmatchedDocCount
                  )}
                </span>
              </div>
              <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/50 p-3 flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.setting.mb51KpiIn}
                </span>
                <span className="font-headline text-title-lg text-success font-mono tabular-nums">
                  +{mb51Report.totalInQty.toLocaleString('id-ID', { maximumFractionDigits: 2 })}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {mb51Report.uniqueMaterials} SKUs
                </span>
              </div>
              <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/50 p-3 flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.setting.mb51KpiOut}
                </span>
                <span className="font-headline text-title-lg text-light-error font-mono tabular-nums">
                  -{mb51Report.totalOutQty.toLocaleString('id-ID', { maximumFractionDigits: 2 })}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Net {mb51Report.netQty.toLocaleString('id-ID', { maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/50 p-3 flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.setting.mb51KpiStatus}
                </span>
                <span className="font-headline text-title-lg text-light-on-surface font-mono tabular-nums">
                  {mb51Report.matchedGroups} / {mb51Report.discrepancyGroups}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {t.setting.mb51KpiStatusSub(
                    mb51Report.missingItemGroups,
                    mb51Report.negativeNetGroups
                  )}
                </span>
              </div>
            </div>

            {/* SLOC Mapping & Beginning Balance Config */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
              <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/40 p-gutter-md flex flex-col gap-gutter-sm">
                <h4 className="font-headline text-title-md text-light-on-surface">
                  {t.setting.mb51SlocMapTitle}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {mb51Report.distinctSapSlocs.map((sapSloc) => (
                    <label
                      key={sapSloc}
                      className="flex items-center justify-between gap-2 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5"
                    >
                      <span className="font-mono text-mono-sm font-medium text-light-on-surface">
                        SAP {sapSloc} →
                      </span>
                      <select
                        value={mb51SlocMap[sapSloc] ?? getDefaultMb51SlocTarget(sapSloc)}
                        onChange={(e) =>
                          handleUpdateMb51SlocTarget(
                            sapSloc,
                            e.target.value as Mb51SlocTarget
                          )
                        }
                        className="px-2 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                      >
                        <option value="8000">8000 (Gudang Besar)</option>
                        <option value="7100">7100 (Shop Floor)</option>
                        <option value="8100">8100 (Dust / Scrap)</option>
                        <option value="CHAMBER_1">CHAMBER_1</option>
                        <option value="CHAMBER_2">CHAMBER_2</option>
                        <option value="CHAMBER_3">CHAMBER_3</option>
                        <option value="CHAMBER_4">CHAMBER_4</option>
                        <option value="CHAMBER_5">CHAMBER_5</option>
                        <option value="CHAMBER_6">CHAMBER_6</option>
                        <option value="IGNORE">IGNORE (Skip)</option>
                      </select>
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/40 p-gutter-md flex flex-col gap-gutter-sm">
                <h4 className="font-headline text-title-md text-light-on-surface">
                  {t.setting.mb51CutoverTitle}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.setting.mb51CutoverDateLabel}
                    </span>
                    <input
                      type="date"
                      value={mb51CutoverDate}
                      onChange={(e) => setMb51CutoverDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.setting.mb51ModeLabel}
                    </span>
                    <select
                      value={mb51Mode}
                      onChange={(e) =>
                        setMb51Mode(
                          e.target.value as 'SET_EXACT' | 'SEED_POSITIVE_ONLY'
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
                    >
                      <option value="SET_EXACT">{t.setting.mb51ModeExact}</option>
                      <option value="SEED_POSITIVE_ONLY">
                        {t.setting.mb51ModeSeedOnly}
                      </option>
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-gutter-md pt-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mb51AutoCreate}
                      onChange={(e) => setMb51AutoCreate(e.target.checked)}
                      className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
                    />
                    <span className="font-body text-body-md text-light-on-surface">
                      {t.setting.mb51AutoCreateLabel}
                    </span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mb51SkipMatched}
                      onChange={(e) => setMb51SkipMatched(e.target.checked)}
                      className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
                    />
                    <span className="font-body text-body-md text-light-on-surface">
                      {t.setting.mb51SkipMatchedLabel}
                    </span>
                  </label>
                </div>
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/60 px-3.5 py-2.5">
              <div className="flex items-center gap-2 font-body text-body-md text-light-on-surface">
                <CheckSquare className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                <span>{t.setting.mb51SelectionSummary(selectedMb51Count)}</span>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <button
                  type="button"
                  onClick={handleExportMb51Report}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-high transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>{t.setting.mb51ExportBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveMb51Validation}
                  disabled={!isAdmin}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-high disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <History className="w-4 h-4" aria-hidden="true" />
                  <span>{t.setting.mb51SaveValidationBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={handleApplyMb51BeginningBalance}
                  disabled={!isAdmin || selectedMb51Count === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{t.setting.mb51ApplyBegBalBtn(selectedMb51Count)}</span>
                </button>
              </div>
            </div>

            {/* Sub-Tabs & Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMb51Tab('materials');
                    setMb51StatusFilter('ALL');
                  }}
                  className={`px-3 py-1.5 rounded-DEFAULT font-label text-label-md transition-colors ${
                    mb51Tab === 'materials'
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container-high'
                  }`}
                >
                  {t.setting.mb51TabMaterials(mb51Report.materialRows.length)}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMb51Tab('documents');
                    setMb51StatusFilter('ALL');
                  }}
                  className={`px-3 py-1.5 rounded-DEFAULT font-label text-label-md transition-colors ${
                    mb51Tab === 'documents'
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container-high'
                  }`}
                >
                  {t.setting.mb51TabDocuments(mb51Report.docRows.length)}
                </button>
                <button
                  type="button"
                  onClick={() => setMb51Tab('history')}
                  className={`px-3 py-1.5 rounded-DEFAULT font-label text-label-md transition-colors ${
                    mb51Tab === 'history'
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container-high'
                  }`}
                >
                  {t.setting.mb51TabHistory(mb51SyncHistory.length)}
                </button>
              </div>

              {mb51Tab !== 'history' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      className="w-4 h-4 text-light-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={mb51Search}
                      onChange={(e) => setMb51Search(e.target.value)}
                      placeholder={t.setting.mb51SearchPlaceholder}
                      className="pl-8 pr-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none w-56"
                    />
                  </div>
                  <select
                    value={mb51StatusFilter}
                    onChange={(e) => setMb51StatusFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
                  >
                    <option value="ALL">{t.setting.mb51FilterAll}</option>
                    {mb51Tab === 'materials' ? (
                      <>
                        <option value="MATCHED">MATCHED</option>
                        <option value="QTY_VARIANCE">QTY_VARIANCE</option>
                        <option value="MISSING_IN_WMS">MISSING_IN_WMS</option>
                        <option value="NEGATIVE_MB51">NEGATIVE_MB51</option>
                        <option value="IGNORED">IGNORED</option>
                      </>
                    ) : (
                      <>
                        <option value="DOC_FOUND">{t.setting.mb51DocMatched}</option>
                        <option value="DOC_UNMATCHED">{t.setting.mb51DocUnmatched}</option>
                      </>
                    )}
                  </select>
                </div>
              )}
            </div>

            {/* Tab 1: Materials & SLOC Reconciliation */}
            {mb51Tab === 'materials' && (
              <div className="overflow-x-auto rounded-DEFAULT border border-light-outline-variant max-h-96 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant sticky top-0 z-10">
                    <tr>
                      <th className="p-2.5 w-10">
                        <input
                          type="checkbox"
                          aria-label="Select all visible rows"
                          checked={
                            filteredMb51Materials.length > 0 &&
                            filteredMb51Materials
                              .filter(
                                (r) =>
                                  r.mappedSloc !== 'IGNORE' &&
                                  r.status !== 'NEGATIVE_MB51'
                              )
                              .every((r) => mb51SelectedKeys[r.key])
                          }
                          onChange={(e) =>
                            handleToggleMb51SelectAllVisible(e.target.checked)
                          }
                          className="w-4 h-4 rounded-sm border-light-outline text-light-primary"
                        />
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        Material
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        SAP → WMS SLOC
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        In (+)
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        Out (-)
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        Net MB51
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        WMS SLOC
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        Variance
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {filteredMb51Materials.map((row) => {
                      const disabledSelect =
                        row.mappedSloc === 'IGNORE' ||
                        row.status === 'NEGATIVE_MB51';
                      const statusStyle =
                        row.status === 'MATCHED'
                          ? 'bg-success-container text-on-success-container'
                          : row.status === 'MISSING_IN_WMS'
                          ? 'bg-light-primary-container/30 text-light-primary'
                          : row.status === 'QTY_VARIANCE'
                          ? 'bg-warning-container/60 text-light-on-surface'
                          : row.status === 'NEGATIVE_MB51'
                          ? 'bg-light-error-container text-light-on-error-container'
                          : 'bg-light-surface-container-high text-light-on-surface-variant';
                      return (
                        <tr
                          key={row.key}
                          className="hover:bg-light-surface-container-low/40"
                        >
                          <td className="p-2.5">
                            <input
                              type="checkbox"
                              disabled={disabledSelect}
                              checked={Boolean(mb51SelectedKeys[row.key])}
                              onChange={(e) =>
                                setMb51SelectedKeys((prev) => ({
                                  ...prev,
                                  [row.key]: e.target.checked,
                                }))
                              }
                              className="w-4 h-4 rounded-sm border-light-outline text-light-primary disabled:opacity-40"
                            />
                          </td>
                          <td className="p-2.5">
                            <div className="font-mono text-mono-sm font-semibold text-light-on-surface">
                              {row.material}
                            </div>
                            <div className="font-body text-body-sm text-light-on-surface-variant truncate max-w-xs">
                              {row.materialDescription}
                            </div>
                          </td>
                          <td className="p-2.5 font-mono text-mono-sm text-light-on-surface whitespace-nowrap">
                            {row.sapSloc} → {row.mappedSloc}
                            <div className="font-body text-body-sm text-light-on-surface-variant">
                              {row.docCount} docs · {row.baseUom}
                            </div>
                          </td>
                          <td className="p-2.5 font-mono text-mono-sm text-success text-right tabular-nums">
                            +{row.inQty.toLocaleString('id-ID', { maximumFractionDigits: 2 })}
                          </td>
                          <td className="p-2.5 font-mono text-mono-sm text-light-error text-right tabular-nums">
                            -{row.outQty.toLocaleString('id-ID', { maximumFractionDigits: 2 })}
                          </td>
                          <td className="p-2.5 font-mono text-mono-sm font-semibold text-light-on-surface text-right tabular-nums">
                            {row.netMb51Qty.toLocaleString('id-ID', { maximumFractionDigits: 2 })}
                          </td>
                          <td className="p-2.5 font-mono text-mono-sm text-light-on-surface text-right tabular-nums">
                            {row.currentWmsSlocQty.toLocaleString('id-ID', {
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td
                            className={`p-2.5 font-mono text-mono-sm text-right tabular-nums ${
                              Math.abs(row.varianceQty) > 0.01
                                ? 'font-semibold text-light-primary'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {row.varianceQty > 0 ? '+' : ''}
                            {row.varianceQty.toLocaleString('id-ID', {
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="p-2.5">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-DEFAULT font-label text-label-sm ${statusStyle}`}
                            >
                              {row.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 2: Material Document Cross-Check */}
            {mb51Tab === 'documents' && (
              <div className="overflow-x-auto rounded-DEFAULT border border-light-outline-variant max-h-96 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant sticky top-0 z-10">
                    <tr>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        Material Document
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        Posting Date
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        Movement Description
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        SAP SLOC
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        Lines
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        Net Qty
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        WMS Match
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {filteredMb51Docs.map((doc) => (
                      <tr
                        key={doc.materialDocument}
                        className="hover:bg-light-surface-container-low/40"
                      >
                        <td className="p-2.5 font-mono text-mono-sm font-semibold text-light-on-surface">
                          {doc.materialDocument}
                        </td>
                        <td className="p-2.5 font-mono text-mono-sm text-light-on-surface-variant">
                          {doc.postingDate || '-'}
                        </td>
                        <td className="p-2.5 font-body text-body-md text-light-on-surface">
                          {doc.movementTypeText || '-'}
                        </td>
                        <td className="p-2.5 font-mono text-mono-sm text-light-on-surface-variant">
                          {doc.sapSlocs.join(', ')}
                        </td>
                        <td className="p-2.5 font-mono text-mono-sm text-right tabular-nums">
                          {doc.lineCount}
                        </td>
                        <td className="p-2.5 font-mono text-mono-sm text-right tabular-nums">
                          {doc.netQty.toLocaleString('id-ID', {
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="p-2.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-DEFAULT font-label text-label-sm ${
                              doc.foundInWms
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-warning-container/60 text-light-on-surface'
                            }`}
                          >
                            {doc.foundInWms
                              ? `${t.setting.mb51DocMatched} (${doc.matchedTxCount})`
                              : t.setting.mb51DocUnmatched}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          <div className="rounded-DEFAULT border border-dashed border-light-outline-variant bg-light-surface-container-low/30 p-gutter-md text-center font-body text-body-md text-light-on-surface-variant">
            {t.setting.mb51EmptyPrompt}
          </div>
        )}

        {/* History Table (shown when tab is history OR when no file is loaded yet and history exists) */}
        {(mb51Tab === 'history' || (mb51Rows.length === 0 && mb51SyncHistory.length > 0)) && (
          <div className="flex flex-col gap-gutter-xs">
            <h4 className="font-headline text-title-md text-light-on-surface">
              {t.setting.mb51HistoryTitle}
            </h4>
            {mb51SyncHistory.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.setting.mb51HistoryEmpty}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-DEFAULT border border-light-outline-variant max-h-64 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant sticky top-0">
                    <tr>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        Timestamp
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        User / Mode
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        File
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant">
                        SLOC Mapping
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        Applied / New
                      </th>
                      <th className="p-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        Total Delta
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {mb51SyncHistory.map((h) => (
                      <tr key={h.id} className="hover:bg-light-surface-container-low/40">
                        <td className="p-2.5 font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                          {h.syncedAt}
                        </td>
                        <td className="p-2.5">
                          <div className="font-label text-label-md text-light-on-surface">
                            {h.syncedBy}
                          </div>
                          <div className="font-mono text-mono-sm text-light-primary">
                            {h.mode} ({h.cutoverDate})
                          </div>
                        </td>
                        <td className="p-2.5 font-body text-body-md text-light-on-surface">
                          {h.fileName}
                          <div className="font-body text-body-sm text-light-on-surface-variant">
                            {h.notes}
                          </div>
                        </td>
                        <td className="p-2.5 font-mono text-mono-sm text-light-on-surface-variant">
                          {h.slocMappingSummary || '-'}
                        </td>
                        <td className="p-2.5 font-mono text-mono-sm text-right tabular-nums">
                          {h.appliedItemsCount} / +{h.newItemsCreated}
                        </td>
                        <td className="p-2.5 font-mono text-mono-sm text-right tabular-nums">
                          {h.totalDeltaKg.toLocaleString('id-ID', {
                            maximumFractionDigits: 2,
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </article>
      )}
    </>
  );
}
