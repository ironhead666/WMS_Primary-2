import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  Lock,
  Pencil,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Upload,
  UserPlus,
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
  UserRole,
  UserWorkspaceScope,
  ViewPermissionKey,
} from '../types/wms';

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
    rolePermissions,
    upsertItem,
    bulkUpsertItems,
    upsertGrade,
    bulkUpsertGrades,
    upsertReference,
    bulkUpsertReferences,
    upsertUser,
    saveRolePermissions,
    cloudUser,
    cloudWorkspaceId,
    cloudSeeded,
    cloudBusy,
    connectGoogleCloud,
    syncBaselineToCloud,
    inviteCloudMember,
    t,
  } = useWms();

  const [itemCode, setItemCode] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState('Expanded Stem');
  const [itemMsg, setItemMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const itemFileRef = useRef<HTMLInputElement | null>(null);

  const [gradeCode, setGradeCode] = useState('');
  const [defaultQty, setDefaultQty] = useState('200');
  const [targetItemCode, setTargetItemCode] = useState(
    items[1]?.code ?? items[0]?.code ?? ''
  );
  const [gradeType, setGradeType] = useState('Expanded Stem');
  const [gradeMsg, setGradeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const gradeFileRef = useRef<HTMLInputElement | null>(null);

  const [refType, setRefType] = useState<ReferenceType>('origin');
  const [refListFilter, setRefListFilter] = useState<'ALL' | ReferenceType>('ALL');
  const [refCode, setRefCode] = useState('');
  const [refLabel, setRefLabel] = useState('');
  const [refMsg, setRefMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const refFileRef = useRef<HTMLInputElement | null>(null);

  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('OPERATOR');
  const [newWorkspaceScope, setNewWorkspaceScope] = useState<UserWorkspaceScope>('PRIMARY');
  const [userScopeFilter, setUserScopeFilter] = useState<'ALL_FILTER' | UserWorkspaceScope>('ALL_FILTER');
  const [userMsg, setUserMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [draftPermissions, setDraftPermissions] =
    useState<RoleViewPermissions>(rolePermissions);
  const [viewRulesMsg, setViewRulesMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [cloudMsg, setCloudMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [inviteUid, setInviteUid] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('OPERATOR');

  useEffect(() => {
    setDraftPermissions(rolePermissions);
  }, [rolePermissions]);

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

  const filteredReferences = useMemo(() => {
    if (refListFilter === 'ALL') return flatReferences;
    return flatReferences.filter((row) => row.type === refListFilter);
  }, [flatReferences, refListFilter]);

  const itemNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    items.forEach((i) => map.set(i.code, i.name));
    return map;
  }, [items]);

  const filteredUsers = useMemo(() => {
    if (userScopeFilter === 'ALL_FILTER') return users;
    return users.filter((u) => resolveUserWorkspaceScope(u) === userScopeFilter);
  }, [users, userScopeFilter]);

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

      {/* Role View Access Rules Card */}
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

      {/* 2x2 Equal Grid of Master Setting Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-stretch">
        {/* Card 1: Master Item */}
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
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.setting.registeredItemsCount(items.length)}
                </span>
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
                    {items.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-4 text-center text-light-on-surface-variant"
                        >
                          {t.setting.emptyRegistered}
                        </td>
                      </tr>
                    ) : (
                      items.map((item) => {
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

          <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-end">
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
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.setting.registeredGradesCount(grades.length)}
              </span>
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
                    {grades.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-4 text-center text-light-on-surface-variant"
                        >
                          {t.setting.emptyRegistered}
                        </td>
                      </tr>
                    ) : (
                      grades.map((g) => {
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

          <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-end">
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

          <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-end">
            <button
              type="button"
              onClick={handleSaveRef}
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
            >
              {t.setting.saveRef}
            </button>
          </footer>
        </article>

        {/* Card 4: Manajemen User */}
        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md">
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
              <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                {filteredUsers.length} / {users.length}
              </span>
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

          <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-end">
            <button
              type="button"
              onClick={handleSaveUser}
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
            >
              {t.setting.saveUser}
            </button>
          </footer>
        </article>
      </div>

      {/* Cloud Database Sync & Workspace Access */}
      <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-xs">
            <Database className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
            <div>
              <h3 className="font-headline text-headline-md text-light-on-surface">
                Database Cloud (Firestore)
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Simpan seluruh data master, saldo stok, transaksi, BOM, NTM, dan approval ke database cloud.
              </p>
            </div>
          </div>
          {cloudUser ? (
            <button
              type="button"
              disabled={cloudBusy}
              onClick={async () => {
                const res = await syncBaselineToCloud();
                setCloudMsg({ ok: res.ok, text: res.message });
              }}
              className="inline-flex items-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Cloud className="w-4 h-4" aria-hidden="true" />
              <span>
                {cloudBusy
                  ? 'Menyimpan...'
                  : cloudSeeded
                  ? 'Sinkronkan Ulang Semua Data ke Cloud'
                  : 'Simpan Semua Data ke Cloud Database'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={cloudBusy}
              onClick={async () => {
                const res = await connectGoogleCloud();
                setCloudMsg({ ok: res.ok, text: res.message });
              }}
              className="inline-flex items-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Cloud className="w-4 h-4" aria-hidden="true" />
              <span>Hubungkan Google untuk Cloud Sync</span>
            </button>
          )}
        </header>

        {cloudUser && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm items-end pt-gutter-sm border-t border-light-outline-variant">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Akun Terhubung &amp; Workspace
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface truncate">
                {cloudUser.email} · {cloudWorkspaceId}
              </span>
              <span className="font-mono text-label-sm text-light-on-surface-variant truncate">
                UID: {cloudUser.uid}
              </span>
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface">
                Tambah Anggota Cloud (Firebase UID)
              </span>
              <input
                type="text"
                value={inviteUid}
                onChange={(e) => setInviteUid(e.target.value)}
                placeholder="Masukkan Firebase UID rekan..."
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <div className="flex items-center gap-gutter-xs">
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as UserRole)}
                className="px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
              >
                <option value="OPERATOR">{t.common.operator}</option>
                <option value="MANAGER">{t.common.manager}</option>
                <option value="VIEWER">{t.common.viewer}</option>
                <option value="ADMIN">{t.common.admin}</option>
              </select>
              <button
                type="button"
                disabled={cloudBusy || !inviteUid.trim()}
                onClick={async () => {
                  const res = await inviteCloudMember(inviteUid, inviteRole);
                  setCloudMsg({ ok: res.ok, text: res.message });
                  if (res.ok) setInviteUid('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-label text-label-sm hover:border-light-primary whitespace-nowrap disabled:opacity-50"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>Tambah UID</span>
              </button>
            </div>
          </div>
        )}

        {renderInlineMsg(cloudMsg)}
      </article>
    </>
  );
}
