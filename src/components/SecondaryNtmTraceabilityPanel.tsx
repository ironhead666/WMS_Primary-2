import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FlaskConical,
  GitBranch,
  Layers,
  Link2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { canViewBom } from '../data/initialData';
import {
  explodeFilterSapBom,
  explodeFgSapBom,
  getFgNonPackagingBreakdown,
  getFilterFormingBreakdown,
  SAP_FILTER_ALIAS_MAP,
  SAP_FILTER_INHOUSE_BOMS,
  SAP_FINISH_GOOD_BOMS,
} from '../data/secondarySapBoms';
import { NtmCategory, NtmConversionRule } from '../types/wms';
import { exportToCsv } from '../utils/barcode';
import {
  buildNtmAuditSummarySheet,
  calcNtmDaysAge,
  computeNtmTraceability,
  downloadNtmAjuLookupTemplate,
  downloadNtmItInventoryGrTemplate,
  downloadNtmWasteConversionTemplate,
  downloadSapSecondaryGrGiTemplate,
  getNtmReferenceDate,
  lookupNtmChain,
  parseNtmAjuLookupWorkbook,
  parseNtmBomRatioWorkbook,
  parseNtmConversionWorkbook,
  parseNtmItInventoryBzBuffer,
  parseNtmLotMappingWorkbook,
  parseNtmWasteWorkbook,
  parseSapSecondaryProdGiWorkbook,
  parseSapSecondaryProdGrWorkbook,
} from '../utils/ntmTraceability';

type NtmSubTab = 'trace' | 'gi_fifo' | 'lots' | 'rules' | 'bom_master';
type TraceStatusFilter = 'ALL' | 'TRACED' | 'MISSING_AJU' | 'PARTIAL' | 'UNTRACED';

export function SecondaryNtmTraceabilityPanel() {
  const {
    currentUser,
    bomHierarchy,
    ntmLotMappings,
    ntmConversionRules,
    ntmWasteRecords,
    ntmBomRatios,
    ntmProdGrRecords,
    ntmProdGiRecords,
    interfaceSettings,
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
    t,
  } = useWms();

  const isViewer = currentUser?.role === 'VIEWER';
  const showBom = canViewBom(currentUser);
  const isSupervisorSecondary =
    currentUser?.role === 'MANAGER' || currentUser?.role === 'ADMIN';
  const sapEnabled = interfaceSettings.sap.enabled;

  const lotFileRef = useRef<HTMLInputElement>(null);
  const ajuFileRef = useRef<HTMLInputElement>(null);
  const sapGrGiFileRef = useRef<HTMLInputElement>(null);
  const sapGrOnlyFileRef = useRef<HTMLInputElement>(null);
  const sapGiOnlyFileRef = useRef<HTMLInputElement>(null);
  const wasteFileRef = useRef<HTMLInputElement>(null);
  const ruleFileRef = useRef<HTMLInputElement>(null);
  const converterCardRef = useRef<HTMLElement>(null);

  const [subTab, setSubTab] = useState<NtmSubTab>('trace');
  const [statusFilter, setStatusFilter] = useState<TraceStatusFilter>('ALL');
  const [lotMissingAjuOnly, setLotMissingAjuOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [confirmClearNtm, setConfirmClearNtm] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Interactive Waste (KG) <-> Material Asal Calculator & Supervisor Secondary Setting
  const [calcRuleId, setCalcRuleId] = useState<string>(
    ntmConversionRules[0]?.id ?? ''
  );
  const [calcWasteKg, setCalcWasteKg] = useState<string>('10');
  const [calcFgCode, setCalcFgCode] = useState<string>(
    SAP_FINISH_GOOD_BOMS[0]?.fgCode ?? '10000214A0'
  );
  const [calcFilterCode, setCalcFilterCode] = useState<string>(
    SAP_FILTER_INHOUSE_BOMS[0]?.filterCode ?? '1000050224'
  );
  const [supEditorMode, setSupEditorMode] = useState<'closed' | 'edit' | 'new'>('closed');
  const [draftRuleId, setDraftRuleId] = useState<string | undefined>(undefined);
  const [draftWasteCode, setDraftWasteCode] = useState('');
  const [draftWasteName, setDraftWasteName] = useState('');
  const [draftNtmCode, setDraftNtmCode] = useState('');
  const [draftNtmName, setDraftNtmName] = useState('');
  const [draftCategory, setDraftCategory] = useState<NtmCategory>('FILTER_ROD');
  const [draftSourceUom, setDraftSourceUom] = useState('BOX');
  const [draftKgPerUnit, setDraftKgPerUnit] = useState('14');
  const [draftFactor, setDraftFactor] = useState('1');
  const [draftProcess, setDraftProcess] = useState('');

  // Inline AJU Editor for Lot Mapping rows
  const [editingLotId, setEditingLotId] = useState<string | null>(null);
  const [editAjuInput, setEditAjuInput] = useState('');
  const [editPoInput, setEditPoInput] = useState('');

  // 360 Audit Inspector Modal query (LPB / Original Lot / AJU / Prod Order)
  const [inspectorQuery, setInspectorQuery] = useState<string | null>(null);

  // Master BOM 2-Level Explorer state (62 Finish Goods + 30 In-house Filters)
  const [bomExplorerMode, setBomExplorerMode] = useState<'fg' | 'filter'>('fg');
  const [selectedBomFgCode, setSelectedBomFgCode] = useState<string>(
    SAP_FINISH_GOOD_BOMS[0]?.fgCode ?? ''
  );
  const [selectedBomFilterCode, setSelectedBomFilterCode] = useState<string>(
    SAP_FILTER_INHOUSE_BOMS[0]?.filterCode ?? ''
  );
  const [bomTargetMcs, setBomTargetMcs] = useState<string>('100');
  const [bomTargetKst, setBomTargetKst] = useState<string>('1000');
  const [showAlternateBomLines, setShowAlternateBomLines] = useState<boolean>(true);

  const summary = useMemo(
    () =>
      computeNtmTraceability(
        ntmLotMappings,
        ntmConversionRules,
        ntmWasteRecords,
        ntmProdGrRecords,
        ntmProdGiRecords,
        ntmBomRatios,
        bomHierarchy
      ),
    [
      ntmLotMappings,
      ntmConversionRules,
      ntmWasteRecords,
      ntmProdGrRecords,
      ntmProdGiRecords,
      ntmBomRatios,
      bomHierarchy,
    ]
  );

  const activeCalcRule = useMemo(() => {
    return (
      ntmConversionRules.find((r) => r.id === calcRuleId) ??
      ntmConversionRules[0] ??
      null
    );
  }, [ntmConversionRules, calcRuleId]);

  const openSupervisorRuleEditor = (rule: NtmConversionRule | null, isNew = false) => {
    if (!isSupervisorSecondary) return;
    if (isNew || !rule) {
      setSupEditorMode('new');
      setDraftRuleId(undefined);
      setDraftWasteCode('WST-NTM-');
      setDraftWasteName('');
      setDraftNtmCode('300001');
      setDraftNtmName('');
      setDraftCategory('FILTER_ROD');
      setDraftSourceUom('BOX');
      setDraftKgPerUnit('10');
      setDraftFactor('1');
      setDraftProcess('Secondary Maker / Packer');
      return;
    }
    setCalcRuleId(rule.id);
    setSupEditorMode('edit');
    setDraftRuleId(rule.id);
    setDraftWasteCode(rule.wasteCode);
    setDraftWasteName(rule.wasteName);
    setDraftNtmCode(rule.ntmCode);
    setDraftNtmName(rule.ntmName);
    setDraftCategory(rule.ntmCategory);
    setDraftSourceUom(rule.sourceUom);
    setDraftKgPerUnit(String(rule.kgPerSourceUnit));
    setDraftFactor(String(rule.wasteToSourceFactor));
    setDraftProcess(rule.processName);
  };

  const handleSaveSupervisorRule = (e: React.FormEvent) => {
    e.preventDefault();
    const res = upsertNtmConversionRule({
      id: supEditorMode === 'edit' ? draftRuleId : undefined,
      wasteCode: draftWasteCode,
      wasteName: draftWasteName,
      wasteUom: 'KG',
      ntmCode: draftNtmCode,
      ntmName: draftNtmName,
      ntmCategory: draftCategory,
      sourceUom: draftSourceUom,
      kgPerSourceUnit: Number(draftKgPerUnit),
      wasteToSourceFactor: Number(draftFactor),
      processName: draftProcess,
    });
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setSupEditorMode('closed');
    }
  };

  const calcPreview = useMemo(() => {
    const kg = Math.max(0, Number(calcWasteKg) || 0);
    if (supEditorMode !== 'closed') {
      const dFactor = Number(draftFactor) > 0 ? Number(draftFactor) : 1;
      const dKgPerUnit = Number(draftKgPerUnit) > 0 ? Number(draftKgPerUnit) : 1;
      const sourceKg = Number((kg * dFactor).toFixed(3));
      const sourceUnits = Number((sourceKg / dKgPerUnit).toFixed(3));
      return {
        wasteKg: kg,
        sourceKg,
        sourceUnits,
        sourceUom: draftSourceUom.trim().toUpperCase() || 'BOX',
        factor: dFactor,
      };
    }
    if (!activeCalcRule) {
      return { wasteKg: kg, sourceKg: kg, sourceUnits: kg, sourceUom: 'KG', factor: 1 };
    }
    const factor =
      activeCalcRule.wasteToSourceFactor > 0 ? activeCalcRule.wasteToSourceFactor : 1;
    const kgPerUnit =
      activeCalcRule.kgPerSourceUnit > 0 ? activeCalcRule.kgPerSourceUnit : 1;
    const sourceKg = Number((kg * factor).toFixed(3));
    const sourceUnits = Number((sourceKg / kgPerUnit).toFixed(3));
    return {
      wasteKg: kg,
      sourceKg,
      sourceUnits,
      sourceUom: activeCalcRule.sourceUom,
      factor,
    };
  }, [
    calcWasteKg,
    activeCalcRule,
    supEditorMode,
    draftFactor,
    draftKgPerUnit,
    draftSourceUom,
  ]);

  const compositeCalcBreakdown = useMemo(() => {
    if (supEditorMode !== 'closed' || !activeCalcRule) return null;
    const wasteUpper = activeCalcRule.wasteCode.trim().toUpperCase();
    const kg = Math.max(0, Number(calcWasteKg) || 0);
    const rulesForWaste = ntmConversionRules.filter(
      (r) => r.wasteCode.trim().toUpperCase() === wasteUpper
    );
    const factorLookup = (compCode: string) => {
      const cUp = compCode.trim().toUpperCase();
      const matched = rulesForWaste.find(
        (r) => r.ntmCode.trim().toUpperCase() === cUp
      );
      return matched && matched.wasteToSourceFactor > 0
        ? matched.wasteToSourceFactor
        : 1;
    };

    if (wasteUpper === '1000056454') {
      const bd = getFgNonPackagingBreakdown(calcFgCode, kg, factorLookup);
      return bd ? { mode: 'RECLAIM_NON_PKG' as const, data: bd } : null;
    }
    if (wasteUpper === '1000056583') {
      const bd = getFilterFormingBreakdown(calcFilterCode, kg, factorLookup);
      return bd ? { mode: 'FILTER_FORMING' as const, data: bd } : null;
    }
    return null;
  }, [activeCalcRule, calcWasteKg, calcFgCode, calcFilterCode, ntmConversionRules, supEditorMode]);

  const filteredTraceRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summary.traceRows.filter((row) => {
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        row.waste.fgCode,
        row.waste.fgName,
        row.waste.prodOrder ?? '',
        row.waste.matDoc531 ?? '',
        row.waste.matDoc261 ?? '',
        row.waste.wasteCode,
        row.waste.wasteName,
        row.resolvedNtmCode,
        row.resolvedNtmName,
        row.waste.originalLotRef ?? '',
        ...row.allocations.flatMap((a) => [
          a.originalLot,
          a.ajuNo,
          a.poNo ?? '',
          a.matDoc101 ?? '',
        ]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [summary.traceRows, statusFilter, search]);

  const filteredGiRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summary.giTraceRows.filter((row) => {
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (!q) return true;
      return [
        row.prodOrder,
        row.fgCode,
        row.fgName,
        row.sapGrDoc ?? '',
        row.sapGiDoc ?? '',
        row.ntmCode,
        row.ntmName,
        ...row.allocations.flatMap((a) => [
          a.originalLot,
          a.ajuNo,
          a.regNo ?? '',
          a.matDoc101 ?? '',
        ]),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [summary.giTraceRows, statusFilter, search]);

  const filteredLots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summary.lotLedger.filter(({ lot }) => {
      if (lotMissingAjuOnly && lot.ajuNo.trim()) return false;
      if (!q) return true;
      return [
        lot.originalLot,
        lot.ajuNo,
        lot.customsDocType ?? '',
        lot.regNo ?? '',
        lot.poNo ?? '',
        lot.blNo ?? '',
        lot.matDoc101 ?? '',
        lot.ntmCode,
        lot.ntmName,
        lot.supplierName ?? '',
        lot.originCountry ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [summary.lotLedger, lotMissingAjuOnly, search]);

  const duplicateLotCount = useMemo(() => {
    const seenLotKeys = new Set<string>();
    let dupes = 0;
    for (const lot of ntmLotMappings) {
      const doc = (lot.matDoc101 ?? '').trim().toUpperCase();
      const orig = lot.originalLot.trim().toUpperCase();
      const mat = lot.ntmCode.trim().toUpperCase();
      const key = `${doc}|${orig}|${mat}`;
      if ((doc && doc !== '-') || (orig && orig !== '-')) {
        if (seenLotKeys.has(key)) {
          dupes += 1;
        }
        seenLotKeys.add(key);
      }
    }
    return dupes;
  }, [ntmLotMappings]);

  const tracedPct =
    summary.totalConvertedSourceKg > 0
      ? ((summary.totalTracedToAjuKg / summary.totalConvertedSourceKg) * 100).toFixed(1)
      : '0.0';

  const ntmRefDate = useMemo(() => getNtmReferenceDate(summary), [summary]);

  const massBalanceStats = useMemo(() => {
    const received = summary.totalPurchaseReceivedKg;
    const giConsumed = summary.totalGiConsumedKg;
    const directWaste = Number(
      summary.lotLedger
        .reduce((s, r) => s + Math.max(0, r.consumedKg - r.giConsumedKg), 0)
        .toFixed(2)
    );
    const remaining = summary.totalRemainingPurchaseKg;
    const denom = received > 0 ? received : Math.max(1, giConsumed + directWaste + remaining);
    const giPct = Number(((giConsumed / denom) * 100).toFixed(1));
    const directPct = Number(((directWaste / denom) * 100).toFixed(1));
    const remainPct = Number(Math.max(0, 100 - giPct - directPct).toFixed(1));
    const bomVarianceKg = Number((giConsumed - summary.totalBomStdKg).toFixed(2));
    const bomVariancePct =
      summary.totalBomStdKg > 0
        ? Number(((bomVarianceKg / summary.totalBomStdKg) * 100).toFixed(1))
        : 0;
    return {
      received,
      giConsumed,
      directWaste,
      remaining,
      giPct,
      directPct,
      remainPct,
      bomVarianceKg,
      bomVariancePct,
    };
  }, [summary]);

  const auditChain = useMemo(
    () => (inspectorQuery ? lookupNtmChain(summary, inspectorQuery) : null),
    [summary, inspectorQuery]
  );

  const filteredMasterFgs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return SAP_FINISH_GOOD_BOMS;
    return SAP_FINISH_GOOD_BOMS.filter((fg) =>
      [
        fg.fgCode,
        fg.fgName,
        fg.primaryCutRagCode,
        fg.primaryCutRagName,
        fg.primaryFilterCode,
        fg.resolvedInhouseFilterCode ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [search]);

  const filteredMasterFilters = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return SAP_FILTER_INHOUSE_BOMS;
    return SAP_FILTER_INHOUSE_BOMS.filter((fl) =>
      [
        fl.filterCode,
        fl.filterName,
        ...fl.items.map((it) => `${it.componentCode} ${it.componentName}`),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [search]);

  const activeMasterFgCode = useMemo(() => {
    if (filteredMasterFgs.some((f) => f.fgCode === selectedBomFgCode)) {
      return selectedBomFgCode;
    }
    return filteredMasterFgs[0]?.fgCode ?? SAP_FINISH_GOOD_BOMS[0]?.fgCode ?? '';
  }, [filteredMasterFgs, selectedBomFgCode]);

  const activeMasterFilterCode = useMemo(() => {
    if (filteredMasterFilters.some((f) => f.filterCode === selectedBomFilterCode)) {
      return selectedBomFilterCode;
    }
    return filteredMasterFilters[0]?.filterCode ?? SAP_FILTER_INHOUSE_BOMS[0]?.filterCode ?? '';
  }, [filteredMasterFilters, selectedBomFilterCode]);

  const explodedFg = useMemo(() => {
    const qty = Number(bomTargetMcs);
    return explodeFgSapBom(
      activeMasterFgCode,
      Number.isFinite(qty) && qty > 0 ? qty : 100,
      showAlternateBomLines
    );
  }, [activeMasterFgCode, bomTargetMcs, showAlternateBomLines]);

  const explodedFilter = useMemo(() => {
    const qty = Number(bomTargetKst);
    return explodeFilterSapBom(
      activeMasterFilterCode,
      Number.isFinite(qty) && qty > 0 ? qty : 1000,
      showAlternateBomLines
    );
  }, [activeMasterFilterCode, bomTargetKst, showAlternateBomLines]);

  const handleExportMasterBomWorkbook = () => {
    const fgSheetRows = SAP_FINISH_GOOD_BOMS.flatMap((fg) =>
      fg.components.map((c) => ({
        FG_Code: fg.fgCode,
        FG_Name: fg.fgName,
        Base_Qty_MCS: fg.baseQtyMcs,
        Primary_CutRag_Code: fg.primaryCutRagCode,
        Primary_Filter_Code: fg.primaryFilterCode,
        Resolved_Inhouse_Filter: fg.resolvedInhouseFilterCode ?? '-',
        Component_Code: c.componentCode,
        Component_Name: c.componentName,
        Material_Group: c.family || '-',
        Qty_Per_100Mcs: c.qtyPer100Mcs,
        UoM: c.uom,
        Kg_Per_Unit: c.kgPerUnit,
        Role: c.isWaste ? 'WASTE' : c.isAlternate ? 'ALTERNATE' : 'PRIMARY',
      }))
    );

    const filterSheetRows = SAP_FILTER_INHOUSE_BOMS.flatMap((fl) =>
      fl.items.map((it) => ({
        Filter_Code: fl.filterCode,
        Filter_Name: fl.filterName,
        Alt_BOM: fl.altBom,
        Base_Qty_KST: fl.baseQtyKst,
        Item_ID: it.itemId,
        Mat_Group: it.matGroupDesc,
        Component_Code: it.componentCode,
        Component_Name: it.componentName,
        Qty_Per_1000KST: it.qtyPer1000Kst,
        UoM: it.uom,
        Role: it.isWaste ? 'WASTE' : it.isAlternate ? 'ALTERNATE' : 'PRIMARY',
      }))
    );

    const aliasRows = Object.entries(SAP_FILTER_ALIAS_MAP).map(([overseas, inhouse]) => ({
      FG_Filter_Code: overseas,
      Resolved_Inhouse_Filter_1ID4: inhouse,
    }));

    const selectedRows: Record<string, string | number>[] = [];
    if (bomExplorerMode === 'fg' && explodedFg) {
      for (const row of [
        ...explodedFg.cutRagItems,
        ...explodedFg.filterItems,
        ...explodedFg.ntmItems,
        ...explodedFg.wasteItems,
      ]) {
        selectedRows.push({
          Level: 'L1_FINISH_GOOD',
          Parent_Code: explodedFg.fg.fgCode,
          Target_Output: `${explodedFg.targetMcs} MCS`,
          Component_Code: row.componentCode,
          Component_Name: row.componentName,
          Material_Group: row.family || '-',
          Std_Per_Base: row.qtyPer100Mcs,
          Scaled_Qty: row.scaledQty,
          UoM: row.uom,
          Role: row.isWaste ? 'WASTE' : row.isAlternate ? 'ALTERNATE' : 'PRIMARY',
        });
      }
      if (explodedFg.filterInhouseBom) {
        for (const l2 of [...explodedFg.level2FilterMaterials, ...explodedFg.level2FilterWastes]) {
          selectedRows.push({
            Level: 'L2_FILTER_INHOUSE',
            Parent_Code: explodedFg.filterInhouseBom.filterCode,
            Target_Output: `${explodedFg.filterRequiredKst} KST`,
            Component_Code: l2.componentCode,
            Component_Name: l2.componentName,
            Material_Group: l2.matGroupDesc,
            Std_Per_Base: l2.qtyPer1000Kst,
            Scaled_Qty: l2.scaledQty,
            UoM: l2.uom,
            Role: l2.isWaste ? 'WASTE' : l2.isAlternate ? 'ALTERNATE' : 'PRIMARY',
          });
        }
      }
    } else if (bomExplorerMode === 'filter' && explodedFilter) {
      for (const l2 of [...explodedFilter.materials, ...explodedFilter.wastes]) {
        selectedRows.push({
          Level: 'L2_FILTER_INHOUSE',
          Parent_Code: explodedFilter.filter.filterCode,
          Target_Output: `${explodedFilter.targetKst} KST`,
          Component_Code: l2.componentCode,
          Component_Name: l2.componentName,
          Material_Group: l2.matGroupDesc,
          Std_Per_Base: l2.qtyPer1000Kst,
          Scaled_Qty: l2.scaledQty,
          UoM: l2.uom,
          Role: l2.isWaste ? 'WASTE' : l2.isAlternate ? 'ALTERNATE' : 'PRIMARY',
        });
      }
    }

    const wb = XLSX.utils.book_new();
    const safeSheet = (rows: Record<string, string | number>[]) =>
      XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Info: '-' }]);
    XLSX.utils.book_append_sheet(wb, safeSheet(selectedRows), 'Exploded_Selection');
    XLSX.utils.book_append_sheet(wb, safeSheet(fgSheetRows), 'FG_BOM_100Mcs');
    XLSX.utils.book_append_sheet(wb, safeSheet(filterSheetRows), 'Filter_Inhouse_1000KST');
    XLSX.utils.book_append_sheet(wb, safeSheet(aliasRows), 'Filter_Alias_Map');
    XLSX.writeFile(wb, 'secondary_master_bom_fg_filter.xlsx');
  };

  const readFirstSheet = async (file: File): Promise<Record<string, unknown>[]> => {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheet = workbook.SheetNames[0];
    if (!firstSheet) return [];
    return XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[firstSheet],
      { defval: '' }
    );
  };

  const handleUploadLots = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const bzBundle = parseNtmItInventoryBzBuffer(
        buffer,
        file.name,
        ntmLotMappings,
        ntmConversionRules
      );
      if (bzBundle.isBzFormat) {
        const lotsCount = bzBundle.lots.length;
        if (lotsCount > 0) {
          uploadNtmLotMappings(bzBundle.lots, file.name);
        }
        if (bzBundle.prodGr.length > 0) {
          uploadNtmProdGrRecords(bzBundle.prodGr, file.name);
        }
        if (bzBundle.prodGi.length > 0) {
          uploadNtmProdGiRecords(bzBundle.prodGi, file.name);
        }
        if (bzBundle.waste.length > 0) {
          uploadNtmWasteRecords(bzBundle.waste, file.name);
        }
        if (
          lotsCount === 0 &&
          bzBundle.prodGr.length === 0 &&
          bzBundle.prodGi.length === 0 &&
          bzBundle.waste.length === 0
        ) {
          setFeedback({ ok: false, text: t.traceability.ntmUploadError });
          return;
        }
        setSubTab(lotsCount > 0 ? 'lots' : bzBundle.waste.length > 0 ? 'trace' : 'gi_fifo');
        setFeedback({
          ok: true,
          text: t.traceability.ntmLotsUploaded(
            lotsCount || bzBundle.prodGr.length + bzBundle.prodGi.length + bzBundle.waste.length,
            file.name
          ),
        });
        return;
      }

      const rows = await readFirstSheet(file);
      const parsed = parseNtmLotMappingWorkbook(rows, file.name);
      if (parsed.length === 0) {
        setFeedback({ ok: false, text: t.traceability.ntmUploadError });
        return;
      }
      uploadNtmLotMappings(parsed, file.name);
      setSubTab('lots');
      setFeedback({ ok: true, text: t.traceability.ntmLotsUploaded(parsed.length, file.name) });
    } catch {
      setFeedback({ ok: false, text: t.traceability.ntmUploadError });
    }
  };

  const handleUploadAjuLookup = async (file: File) => {
    try {
      const rows = await readFirstSheet(file);
      const lookups = parseNtmAjuLookupWorkbook(rows);
      if (lookups.length === 0) {
        setFeedback({ ok: false, text: t.traceability.ntmUploadError });
        return;
      }
      const { matchedCount, insertedCount } = applyNtmAjuMappings(lookups, file.name);
      setSubTab('lots');
      setFeedback({
        ok: true,
        text: t.traceability.ntmAjuMerged(matchedCount, insertedCount, file.name),
      });
    } catch {
      setFeedback({ ok: false, text: t.traceability.ntmUploadError });
    }
  };

  const handleUploadWaste = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const bzBundle = parseNtmItInventoryBzBuffer(
        buffer,
        file.name,
        ntmLotMappings,
        ntmConversionRules
      );
      const workbook = XLSX.read(buffer, { type: 'array' });

      // If workbook also contains Conversion/Mapping sheet, parse & update it simultaneously
      const convSheetName = workbook.SheetNames.find(
        (n) =>
          n.toLowerCase().includes('conv') ||
          n.toLowerCase().includes('rule') ||
          n.toLowerCase().includes('mapping')
      );
      let convCount = 0;
      if (convSheetName) {
        const convRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
          workbook.Sheets[convSheetName],
          { defval: '' }
        );
        const parsedRules = parseNtmConversionWorkbook(convRows);
        if (parsedRules.length > 0) {
          uploadNtmConversionRules(parsedRules, file.name);
          convCount = parsedRules.length;
        }
      }

      if (bzBundle.isBzFormat && bzBundle.waste.length > 0) {
        uploadNtmWasteRecords(bzBundle.waste, file.name);
        setSubTab('trace');
        setFeedback({
          ok: true,
          text: t.traceability.ntmWasteUploaded(bzBundle.waste.length, convCount, file.name),
        });
        return;
      }

      const wasteSheetName =
        workbook.SheetNames.find((n) => n.toLowerCase().includes('waste')) ??
        workbook.SheetNames[0];
      if (!wasteSheetName) {
        setFeedback({ ok: false, text: t.traceability.ntmUploadError });
        return;
      }
      const wasteRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        workbook.Sheets[wasteSheetName],
        { defval: '' }
      );
      const parsedWaste = parseNtmWasteWorkbook(wasteRows, file.name);

      if (parsedWaste.length === 0) {
        setFeedback({ ok: false, text: t.traceability.ntmUploadError });
        return;
      }
      uploadNtmWasteRecords(parsedWaste, file.name);
      setSubTab('trace');
      setFeedback({
        ok: true,
        text: t.traceability.ntmWasteUploaded(parsedWaste.length, convCount, file.name),
      });
    } catch {
      setFeedback({ ok: false, text: t.traceability.ntmUploadError });
    }
  };

  const handleUploadRules = async (file: File) => {
    try {
      const rows = await readFirstSheet(file);
      const parsed = parseNtmConversionWorkbook(rows);
      if (parsed.length === 0) {
        setFeedback({ ok: false, text: t.traceability.ntmUploadError });
        return;
      }
      uploadNtmConversionRules(parsed, file.name);
      setSubTab('rules');
      setFeedback({ ok: true, text: t.traceability.ntmRulesUploaded(parsed.length, file.name) });
    } catch {
      setFeedback({ ok: false, text: t.traceability.ntmUploadError });
    }
  };

  const handleUploadSapGrGiWorkbook = async (
    file: File,
    forcedMode: 'AUTO' | 'GR_ONLY' | 'GI_ONLY' = 'AUTO'
  ) => {
    if (!sapEnabled) {
      setFeedback({ ok: false, text: t.messages.interfaceSapDisabled });
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      if (workbook.SheetNames.length === 0) {
        setFeedback({ ok: false, text: t.traceability.ntmUploadError });
        return;
      }

      let grCount = 0;
      let giCount = 0;
      let bomCount = 0;
      let auxCount = 0;

      const bzBundle = parseNtmItInventoryBzBuffer(
        buffer,
        file.name,
        ntmLotMappings,
        ntmConversionRules
      );

      if (bzBundle.isBzFormat) {
        if (forcedMode === 'GR_ONLY') {
          if (bzBundle.prodGr.length === 0) {
            setFeedback({ ok: false, text: t.traceability.ntmUploadError });
            return;
          }
          const res = uploadNtmProdGrRecords(bzBundle.prodGr, file.name);
          if (!res.ok) {
            setFeedback({ ok: res.ok, text: res.message });
            return;
          }
          grCount = bzBundle.prodGr.length;
        } else if (forcedMode === 'GI_ONLY') {
          if (bzBundle.prodGi.length === 0) {
            setFeedback({ ok: false, text: t.traceability.ntmUploadError });
            return;
          }
          const res = uploadNtmProdGiRecords(bzBundle.prodGi, file.name);
          if (!res.ok) {
            setFeedback({ ok: res.ok, text: res.message });
            return;
          }
          giCount = bzBundle.prodGi.length;
        } else {
          if (bzBundle.lots.length > 0) {
            uploadNtmLotMappings(bzBundle.lots, file.name);
            auxCount += bzBundle.lots.length;
          }
          if (bzBundle.prodGr.length > 0) {
            uploadNtmProdGrRecords(bzBundle.prodGr, file.name);
            grCount += bzBundle.prodGr.length;
          }
          if (bzBundle.prodGi.length > 0) {
            uploadNtmProdGiRecords(bzBundle.prodGi, file.name);
            giCount += bzBundle.prodGi.length;
          }
          if (bzBundle.waste.length > 0) {
            uploadNtmWasteRecords(bzBundle.waste, file.name);
            auxCount += bzBundle.waste.length;
          }
          for (const sheetName of workbook.SheetNames) {
            const lower = sheetName.toLowerCase();
            if (!lower.includes('bom') && !lower.includes('ratio')) continue;
            const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
              workbook.Sheets[sheetName],
              { defval: '' }
            );
            const parsedBom = parseNtmBomRatioWorkbook(rows);
            if (parsedBom.length > 0) {
              uploadNtmBomRatios(parsedBom, file.name);
              bomCount += parsedBom.length;
            }
          }
        }
      } else if (forcedMode === 'GR_ONLY') {
        const rows = await readFirstSheet(file);
        const parsedGr = parseSapSecondaryProdGrWorkbook(rows, file.name);
        if (parsedGr.length === 0) {
          setFeedback({ ok: false, text: t.traceability.ntmUploadError });
          return;
        }
        const res = uploadNtmProdGrRecords(parsedGr, file.name);
        if (!res.ok) {
          setFeedback({ ok: res.ok, text: res.message });
          return;
        }
        grCount = parsedGr.length;
      } else if (forcedMode === 'GI_ONLY') {
        const rows = await readFirstSheet(file);
        const parsedGi = parseSapSecondaryProdGiWorkbook(
          rows,
          file.name,
          ntmLotMappings,
          ntmConversionRules
        );
        if (parsedGi.length === 0) {
          setFeedback({ ok: false, text: t.traceability.ntmUploadError });
          return;
        }
        const res = uploadNtmProdGiRecords(parsedGi, file.name);
        if (!res.ok) {
          setFeedback({ ok: res.ok, text: res.message });
          return;
        }
        giCount = parsedGi.length;
      } else {
        for (const sheetName of workbook.SheetNames) {
          const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
            workbook.Sheets[sheetName],
            { defval: '' }
          );
          if (rows.length === 0) continue;
          const lower = sheetName.toLowerCase();
          if (lower.includes('bom') || lower.includes('ratio')) {
            const parsedBom = parseNtmBomRatioWorkbook(rows);
            if (parsedBom.length > 0) {
              uploadNtmBomRatios(parsedBom, file.name);
              bomCount += parsedBom.length;
            }
          } else if (lower.includes('gi')) {
            const parsedGi = parseSapSecondaryProdGiWorkbook(
              rows,
              file.name,
              ntmLotMappings,
              ntmConversionRules
            );
            if (parsedGi.length > 0) {
              uploadNtmProdGiRecords(parsedGi, file.name);
              giCount += parsedGi.length;
            }
          } else if (lower.includes('gr')) {
            const parsedGr = parseSapSecondaryProdGrWorkbook(rows, file.name);
            if (parsedGr.length > 0) {
              uploadNtmProdGrRecords(parsedGr, file.name);
              grCount += parsedGr.length;
            }
          } else {
            // Auto-detect by columns
            const parsedGi = parseSapSecondaryProdGiWorkbook(
              rows,
              file.name,
              ntmLotMappings,
              ntmConversionRules
            );
            const parsedGr = parseSapSecondaryProdGrWorkbook(rows, file.name);
            if (parsedGi.length >= parsedGr.length && parsedGi.length > 0) {
              uploadNtmProdGiRecords(parsedGi, file.name);
              giCount += parsedGi.length;
            } else if (parsedGr.length > 0) {
              uploadNtmProdGrRecords(parsedGr, file.name);
              grCount += parsedGr.length;
            }
          }
        }
      }

      if (grCount === 0 && giCount === 0 && bomCount === 0 && auxCount === 0) {
        setFeedback({ ok: false, text: t.traceability.ntmUploadError });
        return;
      }
      setSubTab('gi_fifo');
      setFeedback({
        ok: true,
        text: t.traceability.ntmSapGrGiUploaded(grCount, giCount, bomCount, file.name),
      });
    } catch {
      setFeedback({ ok: false, text: t.traceability.ntmUploadError });
    }
  };

  const handleExportCsv = () => {
    const rows: (string | number)[][] = [];
    for (const r of filteredTraceRows) {
      if (r.allocations.length === 0) {
        rows.push([
          r.waste.wasteDate,
          r.waste.matDoc531 ?? '-',
          r.waste.matDoc261 ?? '-',
          r.waste.fgCode,
          r.waste.fgName,
          r.waste.prodOrder ?? '-',
          r.waste.wasteCode,
          r.waste.wasteName,
          r.waste.wasteKg,
          r.conversionFactor,
          r.resolvedNtmCode,
          r.resolvedNtmName,
          r.convertedSourceKg,
          r.convertedSourceUnits,
          r.sourceUom,
          r.waste.originalLotRef ?? '-',
          '-',
          r.waste.ajuRef ?? '-',
          '-',
          0,
          r.unallocatedSourceKg,
          r.status,
        ]);
      } else {
        for (const a of r.allocations) {
          rows.push([
            r.waste.wasteDate,
            r.waste.matDoc531 ?? '-',
            r.waste.matDoc261 ?? '-',
            r.waste.fgCode,
            r.waste.fgName,
            r.waste.prodOrder ?? '-',
            r.waste.wasteCode,
            r.waste.wasteName,
            r.waste.wasteKg,
            r.conversionFactor,
            r.resolvedNtmCode,
            r.resolvedNtmName,
            r.convertedSourceKg,
            r.convertedSourceUnits,
            r.sourceUom,
            a.originalLot,
            a.matDoc101 ?? '-',
            a.ajuNo || '-',
            a.poNo ?? '-',
            a.allocatedSourceKg,
            r.unallocatedSourceKg,
            r.status,
          ]);
        }
      }
    }
    exportToCsv(
      'secondary_ntm_waste_traceability.csv',
      [
        'Waste_Date',
        'Waste_Doc_No',
        'Work_Order_Issue_Doc',
        'FG_Code',
        'FG_Name',
        'Work_Order',
        'Waste_Code',
        'Waste_Name',
        'Waste_KG',
        'Conversion_Factor',
        'Underlying_NTM_Code',
        'Underlying_NTM_Name',
        'Converted_Trace_KG',
        'Converted_Native_Qty',
        'Material_UoM',
        'Original_Lot',
        'GR_Doc_No',
        'No_AJU',
        'PO_No',
        'Traced_KG',
        'Unallocated_KG',
        'Status',
      ],
      rows
    );
  };

  const handleExportAuditWorkbook = () => {
    const traceSheetRows: Record<string, string | number>[] = [];
    for (const r of filteredTraceRows) {
      if (r.allocations.length === 0) {
        traceSheetRows.push({
          Waste_Date: r.waste.wasteDate,
          Waste_Doc_No: r.waste.matDoc531 ?? '-',
          Work_Order_Issue_Doc: r.waste.matDoc261 ?? '-',
          FG_Code: r.waste.fgCode,
          FG_Name: r.waste.fgName,
          Work_Order: r.waste.prodOrder ?? '-',
          Waste_Code: r.waste.wasteCode,
          Waste_Name: r.waste.wasteName,
          Waste_KG: r.waste.wasteKg,
          Conversion_Factor: r.conversionFactor,
          Underlying_NTM_Code: r.resolvedNtmCode,
          Underlying_NTM_Name: r.resolvedNtmName,
          Converted_Trace_KG: r.convertedSourceKg,
          Converted_Native_Qty: r.convertedSourceUnits,
          Material_UoM: r.sourceUom,
          Original_Lot: r.waste.originalLotRef ?? '-',
          GR_Doc_No: '-',
          No_AJU: r.waste.ajuRef ?? '-',
          PO_No: '-',
          Traced_KG: 0,
          Unallocated_KG: r.unallocatedSourceKg,
          Status: r.status,
        });
      } else {
        for (const a of r.allocations) {
          traceSheetRows.push({
            Waste_Date: r.waste.wasteDate,
            Waste_Doc_No: r.waste.matDoc531 ?? '-',
            Work_Order_Issue_Doc: r.waste.matDoc261 ?? '-',
            FG_Code: r.waste.fgCode,
            FG_Name: r.waste.fgName,
            Work_Order: r.waste.prodOrder ?? '-',
            Waste_Code: r.waste.wasteCode,
            Waste_Name: r.waste.wasteName,
            Waste_KG: r.waste.wasteKg,
            Conversion_Factor: r.conversionFactor,
            Underlying_NTM_Code: r.resolvedNtmCode,
            Underlying_NTM_Name: r.resolvedNtmName,
            Converted_Trace_KG: r.convertedSourceKg,
            Converted_Native_Qty: r.convertedSourceUnits,
            Material_UoM: r.sourceUom,
            Original_Lot: a.originalLot,
            GR_Doc_No: a.matDoc101 ?? '-',
            No_AJU: a.ajuNo || '-',
            PO_No: a.poNo ?? '-',
            Traced_KG: a.allocatedSourceKg,
            Unallocated_KG: r.unallocatedSourceKg,
            Status: r.status,
          });
        }
      }
    }

    const giSheetRows: Record<string, string | number>[] = [];
    for (const g of filteredGiRows) {
      if (g.allocations.length === 0) {
        giSheetRows.push({
          Posting_Date: g.postingDate,
          Prod_Order: g.prodOrder,
          SAP_GR_Doc: g.sapGrDoc ?? '-',
          SAP_GI_Doc: g.sapGiDoc ?? '-',
          FG_Code: g.fgCode,
          FG_Name: g.fgName,
          FG_Output: g.fgQty > 0 ? `${g.fgQty} ${g.fgUom}` : '-',
          Usage_Source: g.sourceType,
          NTM_Code: g.ntmCode,
          NTM_Name: g.ntmName,
          ...(showBom
            ? {
                BOM_Ratio_Per_Base:
                  g.bomQtyPerBase > 0 ? `${g.bomQtyPerBase} / ${g.bomBaseQty} ${g.bomBaseUom}` : '-',
                BOM_Std_Kg: g.bomStdKg,
              }
            : {}),
          Actual_GI_Kg: g.actualGiKg,
          Effective_Consumed_Kg: g.effectiveConsumedKg,
          Variance_Kg: g.varianceKg,
          Variance_Pct: `${g.variancePct}%`,
          Original_Lot: '-',
          Jenis_Dokumen: '-',
          No_AJU: '-',
          No_Bukti_Penerimaan: '-',
          FIFO_Allocated_Kg: 0,
          Unallocated_Kg: g.unallocatedKg,
          Status: g.status,
        });
      } else {
        for (const a of g.allocations) {
          giSheetRows.push({
            Posting_Date: g.postingDate,
            Prod_Order: g.prodOrder,
            SAP_GR_Doc: g.sapGrDoc ?? '-',
            SAP_GI_Doc: g.sapGiDoc ?? '-',
            FG_Code: g.fgCode,
            FG_Name: g.fgName,
            FG_Output: g.fgQty > 0 ? `${g.fgQty} ${g.fgUom}` : '-',
            Usage_Source: g.sourceType,
            NTM_Code: g.ntmCode,
            NTM_Name: g.ntmName,
            ...(showBom
              ? {
                  BOM_Ratio_Per_Base:
                    g.bomQtyPerBase > 0 ? `${g.bomQtyPerBase} / ${g.bomBaseQty} ${g.bomBaseUom}` : '-',
                  BOM_Std_Kg: g.bomStdKg,
                }
              : {}),
            Actual_GI_Kg: g.actualGiKg,
            Effective_Consumed_Kg: g.effectiveConsumedKg,
            Variance_Kg: g.varianceKg,
            Variance_Pct: `${g.variancePct}%`,
            Original_Lot: a.originalLot,
            Jenis_Dokumen: a.customsDocType ?? '-',
            No_AJU: a.ajuNo || '-',
            No_Bukti_Penerimaan: a.matDoc101 ?? '-',
            FIFO_Allocated_Kg: a.allocatedSourceKg,
            Unallocated_Kg: g.unallocatedKg,
            Status: g.status,
          });
        }
      }
    }

    const lotSheetRows = summary.lotLedger.map(
      ({ lot, giConsumedKg, wasteAttributedKg, remainingKg }) => ({
        No_Bukti_Penerimaan: lot.matDoc101 ?? '-',
        Original_Lot: lot.originalLot,
        Jenis_Dokumen: lot.customsDocType ?? '-',
        Nomor_AJU: lot.ajuNo || '-',
        Nomor_Pendaftaran: lot.regNo ?? '-',
        Tanggal_Pendaftaran: lot.regDate ?? '-',
        Tanggal_Penerimaan: lot.receivedDate,
        PO_No: lot.poNo ?? '-',
        BL_No: lot.blNo ?? '-',
        NTM_Code: lot.ntmCode,
        NTM_Name: lot.ntmName,
        Received_Qty: lot.receivedQty,
        Received_UoM: lot.receivedUom,
        Kg_Per_Unit: lot.kgPerUnit,
        Received_Kg: lot.receivedKg,
        GI_Prod_Consumed_Kg: giConsumedKg,
        Waste_Attributed_Kg: wasteAttributedKg,
        FIFO_Remaining_Kg: remainingKg,
        Status: lot.status,
      })
    );

    const ruleSheetRows = ntmConversionRules.map((r) => ({
      Waste_Code: r.wasteCode,
      Waste_Name: r.wasteName,
      Waste_UoM: r.wasteUom ?? 'KG',
      NTM_Code: r.ntmCode,
      NTM_Name: r.ntmName,
      NTM_Category: r.ntmCategory,
      Material_UoM: r.sourceUom,
      Kg_Per_Source_Unit: r.kgPerSourceUnit,
      Conversion_Factor: r.wasteToSourceFactor,
      Process_Name: r.processName,
    }));

    const summarySheetRows = buildNtmAuditSummarySheet(summary);
    const wb = XLSX.utils.book_new();
    const safeSheet = (rows: Record<string, string | number>[]) =>
      XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Info: '-' }]);
    XLSX.utils.book_append_sheet(wb, safeSheet(summarySheetRows), 'Summary_Mass_Balance');
    XLSX.utils.book_append_sheet(wb, safeSheet(traceSheetRows), 'NTM_Traceability_AJU');
    XLSX.utils.book_append_sheet(wb, safeSheet(giSheetRows), 'NTM_Pemakaian_GI_BOM_FIFO');
    XLSX.utils.book_append_sheet(wb, safeSheet(lotSheetRows), 'NTM_IT_Inv_GR_Lots_FIFO');
    XLSX.utils.book_append_sheet(wb, safeSheet(ruleSheetRows), 'NTM_Conversion_Rules');
    XLSX.writeFile(wb, 'ntm_bonded_zone_audit_pack.xlsx');
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Bonded Zone Best Practice Blueprint Card (Waste KG -> UOM Conv -> Material FIFO -> Receipt -> No. AJU) */}
      <section
        aria-label={t.traceability.bondedZoneTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-1 max-w-3xl">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.traceability.bondedZoneTitle}
              </h3>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.traceability.bondedZoneSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportAuditWorkbook}
              disabled={summary.traceRows.length === 0 && ntmLotMappings.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-50 transition-colors duration-state-change"
            >
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              <span>{t.traceability.ntmExportExcel}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredTraceRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:border-light-primary disabled:opacity-50 transition-colors duration-state-change"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{t.traceability.exportCsv}</span>
            </button>
          </div>
        </div>

        {/* 4-Step Bonded Zone Flow Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-sm">
          <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="font-mono text-label-sm font-semibold text-light-error">
                1 · WASTE (START)
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-light-outline hidden xl:block" aria-hidden="true" />
            </div>
            <span className="font-label text-label-lg text-light-on-surface">
              {t.traceability.bzStep1Title}
            </span>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              {t.traceability.bzStep1Desc}
            </span>
          </div>

          <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="font-mono text-label-sm font-semibold text-warning">
                2 · UOM CONVERSION
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-light-outline hidden xl:block" aria-hidden="true" />
            </div>
            <span className="font-label text-label-lg text-light-on-surface">
              {t.traceability.bzStep2Title}
            </span>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              {t.traceability.bzStep2Desc}
            </span>
          </div>

          <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="font-mono text-label-sm font-semibold text-light-primary">
                3 · MATERIAL FIFO
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-light-outline hidden xl:block" aria-hidden="true" />
            </div>
            <span className="font-label text-label-lg text-light-on-surface">
              {t.traceability.bzStep3Title}
            </span>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              {t.traceability.bzStep3Desc}
            </span>
          </div>

          <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="font-mono text-label-sm font-semibold text-success">
                4 · WORK ORDER → AJU
              </span>
            </div>
            <span className="font-label text-label-lg text-light-on-surface">
              {t.traceability.bzStep4Title}
            </span>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              {t.traceability.bzStep4Desc}
            </span>
          </div>
        </div>

        <div className="rounded-DEFAULT border border-light-primary/30 bg-light-primary/5 px-3.5 py-2.5 font-body text-body-md text-light-on-surface">
          <span className="font-label text-label-lg text-light-primary mr-2">
            {t.traceability.keyRuleLabel}
          </span>
          <span>{t.traceability.bzKeyRule}</span>
        </div>

        {/* Bonded Zone Audit Readiness Banner */}
        <div
          className={`rounded-DEFAULT border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
            summary.missingAjuCount === 0 &&
            summary.totalUntracedKg <= 0.01 &&
            duplicateLotCount === 0
              ? 'border-success/30 bg-success-container/40 text-light-on-surface'
              : 'border-warning/40 bg-warning-container/40 text-light-on-surface'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 font-body text-body-md">
            {summary.missingAjuCount === 0 &&
            summary.totalUntracedKg <= 0.01 &&
            duplicateLotCount === 0 ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                <span className="font-label text-label-lg">{t.traceability.ntmAuditTitle}:</span>
                <span>{t.traceability.ntmAuditClean}</span>
              </>
            ) : (
              <>
                <AlertCircle className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
                <span className="font-label text-label-lg">{t.traceability.ntmAuditTitle}:</span>
                <div className="flex flex-wrap items-center gap-2 font-mono text-label-sm tabular-nums">
                  {summary.missingAjuCount > 0 && (
                    <span className="px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant">
                      {t.traceability.ntmAuditMissingAju(summary.missingAjuCount)}
                    </span>
                  )}
                  {summary.totalUntracedKg > 0.01 && (
                    <span className="px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant">
                      {t.traceability.ntmAuditUntraced(
                        summary.totalUntracedKg.toLocaleString('id-ID')
                      )}
                    </span>
                  )}
                  {duplicateLotCount > 0 && (
                    <span className="px-2 py-0.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container">
                      {t.traceability.ntmAuditDuplicateLots(duplicateLotCount)}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
          {(summary.missingAjuCount > 0 || summary.totalUntracedKg > 0.01) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {summary.missingAjuCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSubTab('lots');
                    setLotMissingAjuOnly(true);
                  }}
                  className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary"
                >
                  {t.traceability.ntmFilterMissingAju}
                </button>
              )}
              {summary.totalUntracedKg > 0.01 && (
                <button
                  type="button"
                  onClick={() => {
                    setSubTab('trace');
                    setStatusFilter('UNTRACED');
                  }}
                  className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary"
                >
                  {t.traceability.ntmFilterUntraced}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.traceability.ntmKpiWasteTitle}
          </span>
          <p className="font-display text-display-lg text-light-on-surface tabular-nums">
            {summary.totalWasteKg.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {t.traceability.ntmKpiConvertedDesc(
              summary.totalConvertedSourceKg.toLocaleString('id-ID')
            )}
          </p>
        </article>

        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.traceability.ntmKpiLotsTitle}
          </span>
          <p className="font-display text-display-lg text-light-primary tabular-nums">
            {summary.totalMappedLots} / {ntmLotMappings.length}
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {t.traceability.ntmKpiLotsDesc(summary.missingAjuCount)}
          </p>
        </article>

        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.traceability.ntmKpiTracedTitle}
          </span>
          <p className="font-display text-display-lg text-success tabular-nums">
            {summary.totalTracedToAjuKg.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {tracedPct}% {t.traceability.ntmKpiTracedPctSuffix}
          </p>
        </article>

        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.traceability.ntmKpiUntracedTitle}
          </span>
          <p
            className={`font-display text-display-lg tabular-nums ${
              summary.totalUntracedKg > 0 ? 'text-warning' : 'text-light-on-surface'
            }`}
          >
            {summary.totalUntracedKg.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.traceability.ntmKpiUntracedDesc}
          </p>
        </article>
      </section>

      {/* Bonded-Zone Mass-Balance Reconciliation Bar */}
      <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.traceability.ntmMbTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.traceability.ntmMbFormula}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-label-sm tabular-nums">
            <span className="text-light-on-surface-variant">
              {t.traceability.ntmMbBomVariance}:{' '}
              <strong
                className={
                  Math.abs(massBalanceStats.bomVariancePct) > 5
                    ? 'text-warning'
                    : 'text-success'
                }
              >
                {massBalanceStats.bomVarianceKg >= 0 ? '+' : ''}
                {massBalanceStats.bomVarianceKg.toLocaleString('id-ID')} kg (
                {massBalanceStats.bomVariancePct >= 0 ? '+' : ''}
                {massBalanceStats.bomVariancePct}%)
              </strong>
            </span>
          </div>
        </div>

        {/* Visual Mass Conservation Bar */}
        <div className="flex flex-col gap-2">
          <div className="h-2.5 w-full rounded-full overflow-hidden bg-light-surface-container-high flex">
            <div
              className="h-full bg-light-primary transition-all duration-300"
              style={{ width: `${Math.min(100, massBalanceStats.giPct)}%` }}
              title={`${t.traceability.ntmMbGiConsumed}: ${massBalanceStats.giPct}%`}
            />
            <div
              className="h-full bg-warning transition-all duration-300"
              style={{ width: `${Math.min(100, massBalanceStats.directPct)}%` }}
              title={`${t.traceability.ntmMbDirectWaste}: ${massBalanceStats.directPct}%`}
            />
            <div
              className="h-full bg-success transition-all duration-300"
              style={{ width: `${Math.min(100, massBalanceStats.remainPct)}%` }}
              title={`${t.traceability.ntmMbRemaining}: ${massBalanceStats.remainPct}%`}
            />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm pt-1">
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.traceability.ntmMbReceived}
              </span>
              <span className="font-mono text-title-md font-semibold text-light-on-surface tabular-nums">
                {massBalanceStats.received.toLocaleString('id-ID')} kg
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-on-surface-variant inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-light-primary inline-block" aria-hidden="true" />
                <span>{t.traceability.ntmMbGiConsumed}</span>
              </span>
              <span className="font-mono text-title-md font-semibold text-light-primary tabular-nums">
                {massBalanceStats.giConsumed.toLocaleString('id-ID')} kg ({massBalanceStats.giPct}%)
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-on-surface-variant inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-warning inline-block" aria-hidden="true" />
                <span>{t.traceability.ntmMbDirectWaste}</span>
              </span>
              <span className="font-mono text-title-md font-semibold text-warning tabular-nums">
                {massBalanceStats.directWaste.toLocaleString('id-ID')} kg ({massBalanceStats.directPct}%)
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-on-surface-variant inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-success inline-block" aria-hidden="true" />
                <span>{t.traceability.ntmMbRemaining}</span>
              </span>
              <span className="font-mono text-title-md font-semibold text-success tabular-nums">
                {massBalanceStats.remaining.toLocaleString('id-ID')} kg ({massBalanceStats.remainPct}%)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Calculator & Excel Uploads */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Waste (KG) <-> Material Asal Live Calculator + Supervisor Secondary Setting */}
        <article
          ref={converterCardRef}
          className="lg:col-span-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calculator className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
              <div className="flex flex-col">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.traceability.ntmCalcTitle}
                </h3>
                <p className="font-body text-label-sm text-light-on-surface-variant">
                  {t.traceability.ntmCalcSubtitle}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-DEFAULT bg-warning-container text-on-warning-container font-mono text-label-sm whitespace-nowrap">
              <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
              <span>{t.traceability.ntmSupSettingBadge}</span>
            </span>
          </div>

          <div className="flex flex-col gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface">
                {t.traceability.ntmCalcSelectRule}
              </span>
              <select
                value={activeCalcRule?.id ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setCalcRuleId(nextId);
                  if (supEditorMode === 'edit') {
                    const found = ntmConversionRules.find((r) => r.id === nextId) ?? null;
                    if (found) openSupervisorRuleEditor(found, false);
                  }
                }}
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              >
                {ntmConversionRules.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.wasteCode} ({r.wasteName}) → {r.ntmName} [{r.sourceUom}]
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface">
                {t.traceability.ntmCalcWasteKgLabel}
              </span>
              <input
                type="number"
                min="0"
                step="0.1"
                value={calcWasteKg}
                onChange={(e) => setCalcWasteKg(e.target.value)}
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>

            <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-3 grid grid-cols-3 gap-2">
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.ntmCalcFactorLabel}
                </span>
                <span className="font-mono text-title-md text-light-on-surface tabular-nums">
                  × {calcPreview.factor}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.ntmCalcSourceKg}
                </span>
                <span className="font-mono text-title-md text-light-primary tabular-nums">
                  {calcPreview.sourceKg.toLocaleString('id-ID')} kg
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.ntmCalcSourceUnits}
                </span>
                <span className="font-mono text-title-md text-success tabular-nums">
                  {calcPreview.sourceUnits.toLocaleString('id-ID')} {calcPreview.sourceUom}
                </span>
              </div>
            </div>

            {compositeCalcBreakdown && (
              <div className="rounded-DEFAULT border border-light-primary/30 bg-light-primary/5 p-3 flex flex-col gap-2">
                <div className="font-label text-label-sm text-light-primary">
                  {compositeCalcBreakdown.mode === 'RECLAIM_NON_PKG'
                    ? t.traceability.ntmCalcReclaimTitle
                    : t.traceability.ntmCalcFilterRodTitle}
                </div>
                {compositeCalcBreakdown.mode === 'RECLAIM_NON_PKG' ? (
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmCalcSelectFgLabel}
                    </span>
                    <select
                      value={calcFgCode}
                      onChange={(e) => setCalcFgCode(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm text-light-on-surface"
                    >
                      {SAP_FINISH_GOOD_BOMS.map((fg) => (
                        <option key={fg.fgCode} value={fg.fgCode}>
                          {fg.fgCode} — {fg.fgName}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmCalcSelectFilterLabel}
                    </span>
                    <select
                      value={calcFilterCode}
                      onChange={(e) => setCalcFilterCode(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm text-light-on-surface"
                    >
                      {SAP_FILTER_INHOUSE_BOMS.map((fl) => (
                        <option key={fl.filterCode} value={fl.filterCode}>
                          Filter {fl.filterCode} — {fl.filterName}
                        </option>
                      ))}
                      {SAP_FINISH_GOOD_BOMS.filter((fg) => fg.resolvedInhouseFilterCode).map(
                        (fg) => (
                          <option key={`fg-${fg.fgCode}`} value={fg.fgCode}>
                            FG {fg.fgCode} → Filter {fg.resolvedInhouseFilterCode} ({fg.fgName})
                          </option>
                        )
                      )}
                    </select>
                  </label>
                )}

                <div className="max-h-56 overflow-auto rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest">
                  <table className="w-full border-collapse text-left">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th className="px-2 py-1.5 font-label text-label-sm text-light-on-surface-variant">
                          {t.traceability.ntmCalcColGroup}
                        </th>
                        <th className="px-2 py-1.5 font-label text-label-sm text-light-on-surface-variant text-right">
                          {t.traceability.ntmCalcColShare}
                        </th>
                        <th className="px-2 py-1.5 font-label text-label-sm text-light-on-surface-variant text-right">
                          {t.traceability.ntmCalcColConverted}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant/60 font-mono text-label-sm">
                      {compositeCalcBreakdown.data.items.map((it, idx) => (
                        <tr key={`${it.code}-${idx}`}>
                          <td className="px-2 py-1.5">
                            <div className="font-semibold text-light-on-surface">
                              {it.group}{' '}
                              <span
                                className={
                                  it.isTobaccoCutRag ? 'text-warning' : 'text-light-primary'
                                }
                              >
                                {it.isTobaccoCutRag
                                  ? t.traceability.ntmCalcTobaccoFifoTag
                                  : t.traceability.ntmCalcNtmFifoTag}
                              </span>
                            </div>
                            <div className="text-[11px] text-light-on-surface-variant truncate max-w-[200px]">
                              {it.code} · {it.name}
                            </div>
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-light-on-surface">
                            {it.sharePct}%
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-light-primary font-semibold whitespace-nowrap">
                            {it.allocatedKg.toLocaleString('id-ID')} kg
                            {it.uom !== 'KG'
                              ? ` (${it.allocatedUnits.toLocaleString('id-ID')} ${it.uom})`
                              : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Supervisor Secondary Setting Control */}
            <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/70 p-3 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-on-surface flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-light-primary" aria-hidden="true" />
                  <span>{t.traceability.ntmSupSettingTitle}</span>
                </span>
                {isSupervisorSecondary ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (supEditorMode === 'edit') {
                          setSupEditorMode('closed');
                        } else {
                          openSupervisorRuleEditor(activeCalcRule, false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-primary hover:border-light-primary"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                      <span>{t.traceability.ntmSupEditToggle}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openSupervisorRuleEditor(null, true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>{t.traceability.ntmSupAddNewBtn}</span>
                    </button>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1 font-body text-label-sm text-light-on-surface-variant">
                    <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.traceability.ntmSupLockedHint}</span>
                  </span>
                )}
              </div>

              {isSupervisorSecondary && supEditorMode !== 'closed' && (
                <form
                  onSubmit={handleSaveSupervisorRule}
                  className="pt-2 border-t border-light-outline-variant grid grid-cols-1 sm:grid-cols-2 gap-2"
                >
                  <label className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmSupWasteCodeLabel}
                    </span>
                    <input
                      type="text"
                      value={draftWasteCode}
                      onChange={(e) => setDraftWasteCode(e.target.value)}
                      required
                      className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmSupWasteNameLabel}
                    </span>
                    <input
                      type="text"
                      value={draftWasteName}
                      onChange={(e) => setDraftWasteName(e.target.value)}
                      className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-body text-label-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmSupNtmCodeLabel}
                    </span>
                    <input
                      type="text"
                      value={draftNtmCode}
                      onChange={(e) => setDraftNtmCode(e.target.value)}
                      required
                      className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmSupNtmNameLabel}
                    </span>
                    <input
                      type="text"
                      value={draftNtmName}
                      onChange={(e) => setDraftNtmName(e.target.value)}
                      className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-body text-label-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmSupCatLabel}
                    </span>
                    <select
                      value={draftCategory}
                      onChange={(e) => setDraftCategory(e.target.value as NtmCategory)}
                      className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm"
                    >
                      <option value="FILTER_ROD">FILTER_ROD</option>
                      <option value="CIGARETTE_PAPER">CIGARETTE_PAPER</option>
                      <option value="TIPPING_PAPER">TIPPING_PAPER</option>
                      <option value="INNER_LINER_FOIL">INNER_LINER_FOIL</option>
                      <option value="PACK_BLANK">PACK_BLANK</option>
                      <option value="BOPP_FILM">BOPP_FILM</option>
                      <option value="TEAR_TAPE">TEAR_TAPE</option>
                      <option value="CARTON_BOX">CARTON_BOX</option>
                      <option value="ADHESIVE">ADHESIVE</option>
                      <option value="TOBACCO_CUTRAG">TOBACCO_CUTRAG</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmSupNativeUomLabel}
                    </span>
                    <select
                      value={draftSourceUom}
                      onChange={(e) => setDraftSourceUom(e.target.value)}
                      className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm"
                    >
                      <option value="BOX">BOX</option>
                      <option value="BOBBIN">BOBBIN</option>
                      <option value="REEL">REEL</option>
                      <option value="ROLL">ROLL</option>
                      <option value="RL">RL</option>
                      <option value="KST">KST</option>
                      <option value="KSH">KSH</option>
                      <option value="SH">SH</option>
                      <option value="CARTON">CARTON</option>
                      <option value="PCS">PCS</option>
                      <option value="KG">KG</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmSupKgPerUnitLabel}
                    </span>
                    <input
                      type="number"
                      min="0.001"
                      step="0.01"
                      value={draftKgPerUnit}
                      onChange={(e) => setDraftKgPerUnit(e.target.value)}
                      required
                      className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmSupFactorLabel}
                    </span>
                    <input
                      type="number"
                      min="0.0001"
                      step="0.01"
                      value={draftFactor}
                      onChange={(e) => setDraftFactor(e.target.value)}
                      required
                      className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-primary font-mono text-label-sm tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmSupProcessLabel}
                    </span>
                    <input
                      type="text"
                      value={draftProcess}
                      onChange={(e) => setDraftProcess(e.target.value)}
                      className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-body text-label-sm"
                    />
                  </label>
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setSupEditorMode('closed')}
                      className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface"
                    >
                      {t.common.cancel}
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container"
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.traceability.ntmSupSaveBtn}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </article>

        {/* Upload Pipeline Checklist (Step 1 -> 5) */}
        <article className="lg:col-span-7 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <Link2 className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.traceability.ntmChainTitle}
              </h3>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.traceability.ntmChainSubtitle}
            </p>
          </div>

          <input
            ref={lotFileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadLots(f);
              e.target.value = '';
            }}
          />
          <input
            ref={ajuFileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadAjuLookup(f);
              e.target.value = '';
            }}
          />
          <input
            ref={sapGrGiFileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadSapGrGiWorkbook(f, 'AUTO');
              e.target.value = '';
            }}
          />
          <input
            ref={sapGrOnlyFileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadSapGrGiWorkbook(f, 'GR_ONLY');
              e.target.value = '';
            }}
          />
          <input
            ref={sapGiOnlyFileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadSapGrGiWorkbook(f, 'GI_ONLY');
              e.target.value = '';
            }}
          />
          <input
            ref={wasteFileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadWaste(f);
              e.target.value = '';
            }}
          />
          <input
            ref={ruleFileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadRules(f);
              e.target.value = '';
            }}
          />

          {/* Clean Numbered Pipeline Rows (Single-elevation surface, no nested card borders) */}
          <div className="divide-y divide-light-outline-variant rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/50">
            {/* Step 1: Purchase GR NTM (IT Inventory Send) */}
            <div className="p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-[220px] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.traceability.ntmBtnUploadLots}
                  </span>
                  <span
                    className={`font-mono text-label-sm tabular-nums ${
                      ntmLotMappings.length > 0 ? 'text-success' : 'text-warning'
                    }`}
                  >
                    {ntmLotMappings.length > 0
                      ? `${t.traceability.ntmStepReady} · ${ntmLotMappings.length} lots · ${summary.totalPurchaseReceivedKg.toLocaleString('id-ID')} kg`
                      : t.traceability.ntmStepPending}
                  </span>
                </div>
                <div className="font-body text-label-sm text-light-on-surface-variant">
                  Dokumen BC, No. AJU, Bukti Penerimaan (LPB), Kode &amp; Netto (kg), Original Lot &amp; Tanggal FIFO
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={downloadNtmItInventoryGrTemplate}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.traceability.ntmItInvTplShort}</span>
                </button>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => lotFileRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.traceability.uploadExcelBtn}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Step 2: Mapping No. AJU / Customs */}
            <div className="p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-[220px] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.traceability.ntmBtnUploadAju}
                  </span>
                  <span
                    className={`font-mono text-label-sm tabular-nums ${
                      summary.missingAjuCount === 0 && ntmLotMappings.length > 0
                        ? 'text-success'
                        : 'text-warning'
                    }`}
                  >
                    {summary.missingAjuCount === 0 && ntmLotMappings.length > 0
                      ? `${t.traceability.ntmStepReady} · ${summary.totalMappedLots}/${ntmLotMappings.length} AJU`
                      : t.traceability.ntmStepMissingAju(summary.missingAjuCount)}
                  </span>
                </div>
                <div className="font-body text-label-sm text-light-on-surface-variant">
                  Kaitkan LPB / Original Lot dengan Jenis Dokumen, Nomor AJU, Nopen &amp; PO
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={downloadNtmAjuLookupTemplate}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.traceability.ntmTemplateShort}</span>
                </button>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => ajuFileRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-secondary text-light-on-primary font-label text-label-sm hover:opacity-90 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.traceability.mapAjuBtn}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Step 3: SAP Production GR & GI (BOM Ratio FIFO) */}
            <div className="p-3 bg-light-primary/5 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-[220px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {t.traceability.ntmBtnUploadSapGrGi}
                    </span>
                    <span className="font-mono text-label-sm text-light-primary tabular-nums">
                      {ntmProdGrRecords.length} GR · {ntmProdGiRecords.length} GI ·{' '}
                      {summary.totalGiConsumedKg.toLocaleString('id-ID')} kg FIFO
                    </span>
                  </div>
                  <div className="font-body text-label-sm text-light-on-surface-variant">
                    Output Finish Product (GR) + Pemakaian Aktual NTM (GI) &amp; Rasio BOM untuk deplesi FIFO
                  </div>
                </div>
              </div>
              {!sapEnabled && (
                <div className="font-body text-label-sm text-warning">
                  {t.messages.interfaceSapDisabled}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={downloadSapSecondaryGrGiTemplate}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.traceability.ntmTemplateShort}</span>
                </button>
                {!isViewer && (
                  <>
                    <button
                      type="button"
                      disabled={!sapEnabled}
                      onClick={() => sapGrGiFileRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-50 whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.traceability.ntmSapBothBtn}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!sapEnabled}
                      onClick={() => sapGrOnlyFileRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary disabled:opacity-50 whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.traceability.ntmSapGrBtn}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!sapEnabled}
                      onClick={() => sapGiOnlyFileRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary disabled:opacity-50 whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.traceability.ntmSapGiBtn}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Step 4: Upload Waste (KG) */}
            <div className="p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-[220px] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.traceability.ntmBtnUploadWaste}
                  </span>
                  <span
                    className={`font-mono text-label-sm tabular-nums ${
                      ntmWasteRecords.length > 0 ? 'text-success' : 'text-warning'
                    }`}
                  >
                    {ntmWasteRecords.length > 0
                      ? `${ntmWasteRecords.length} baris · ${summary.totalWasteKg.toLocaleString('id-ID')} kg`
                      : t.traceability.ntmStepPending}
                  </span>
                </div>
                <div className="font-body text-label-sm text-light-on-surface-variant">
                  Dokumen Waste, Work Order, Finish Product &amp; Berat Waste Aktual (kg)
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={downloadNtmWasteConversionTemplate}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.traceability.ntmTemplateShort}</span>
                </button>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => wasteFileRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.traceability.uploadWasteBtn}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Step 5: Conversion Rules & Quick Reset */}
            <div className="p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-[220px] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.traceability.ntmBtnUploadRules}
                  </span>
                  <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                    {ntmConversionRules.length} aturan konversi
                  </span>
                </div>
                <div className="font-body text-label-sm text-light-on-surface-variant">
                  Mapping Kode Waste (kg) → Material Asal, Satuan &amp; Faktor Konversi
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {!isViewer && (
                  <>
                    {isSupervisorSecondary && (
                      <button
                        type="button"
                        onClick={() => ruleFileRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.traceability.uploadConvBtn}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        resetDefaultNtmLots();
                        resetDefaultNtmProdGrGi();
                        if (isSupervisorSecondary) {
                          resetDefaultNtmConversionRules();
                        }
                        loadDefaultNtmWasteRecords();
                        setConfirmClearNtm(false);
                        setFeedback({ ok: true, text: t.traceability.sampleLoaded });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary whitespace-nowrap"
                    >
                      <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>1-Cycle</span>
                    </button>
                    {currentUser?.role === 'ADMIN' &&
                      (confirmClearNtm ? (
                        <div className="inline-flex items-center gap-1 rounded-DEFAULT border border-light-error bg-light-error-container/70 px-2 py-1">
                          <span className="font-label text-label-sm text-light-on-error-container">
                            {t.common.confirmClearPrompt}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              clearNtmWasteRecords();
                              clearNtmProdGrGi();
                              clearNtmLots();
                              setConfirmClearNtm(false);
                              setFeedback({ ok: true, text: t.traceability.ntmCleared });
                            }}
                            className="px-2 py-0.5 rounded-DEFAULT bg-light-error text-light-on-primary font-label text-label-sm whitespace-nowrap"
                          >
                            {t.common.confirmClear}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearNtm(false)}
                            className="px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface whitespace-nowrap"
                          >
                            {t.common.cancel}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmClearNtm(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm hover:opacity-90 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t.traceability.clearData}</span>
                        </button>
                      ))}
                  </>
                )}
              </div>
            </div>
          </div>

          {feedback && (
            <div
              role="status"
              className={`rounded-DEFAULT px-3 py-2 flex items-center gap-2 font-body text-body-md ${
                feedback.ok
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-light-error-container text-light-on-error-container'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}
        </article>
      </section>

      {/* Main NTM Sub-Tabs & Data Table */}
      <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setSubTab('trace')}
              className={`px-3.5 py-1.5 rounded-DEFAULT font-label text-label-lg transition-colors duration-state-change ${
                subTab === 'trace'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.traceability.ntmTabTrace} ({summary.traceRows.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('gi_fifo')}
              className={`px-3.5 py-1.5 rounded-DEFAULT font-label text-label-lg transition-colors duration-state-change ${
                subTab === 'gi_fifo'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.traceability.ntmTabGiFifo} ({summary.giTraceRows.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('lots')}
              className={`px-3.5 py-1.5 rounded-DEFAULT font-label text-label-lg transition-colors duration-state-change ${
                subTab === 'lots'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.traceability.ntmTabLots} ({ntmLotMappings.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('rules')}
              className={`px-3.5 py-1.5 rounded-DEFAULT font-label text-label-lg whitespace-nowrap shrink-0 transition-colors duration-state-change ${
                subTab === 'rules'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.traceability.ntmTabRules} ({ntmConversionRules.length})
            </button>
            {showBom && (
              <button
                type="button"
                onClick={() => setSubTab('bom_master')}
                className={`px-3.5 py-1.5 rounded-DEFAULT font-label text-label-lg whitespace-nowrap shrink-0 transition-colors duration-state-change ${
                  subTab === 'bom_master'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.traceability.ntmTabBomMaster} ({SAP_FINISH_GOOD_BOMS.length}+{SAP_FILTER_INHOUSE_BOMS.length})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(subTab === 'trace' || subTab === 'gi_fifo') && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as TraceStatusFilter)}
                aria-label="Filter status"
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface"
              >
                <option value="ALL">{t.common.allTypes}</option>
                <option value="TRACED">{t.traceability.statusTraced}</option>
                <option value="MISSING_AJU">{t.traceability.missingAjuLabel}</option>
                <option value="PARTIAL">{t.traceability.statusPartial}</option>
                <option value="UNTRACED">{t.traceability.statusUntraced}</option>
              </select>
            )}
            {subTab === 'lots' && (
              <button
                type="button"
                onClick={() => setLotMissingAjuOnly((prev) => !prev)}
                className={`px-3 py-1.5 rounded-DEFAULT border font-label text-label-sm transition-colors duration-state-change ${
                  lotMissingAjuOnly
                    ? 'bg-warning-container text-on-warning-container border-warning/40'
                    : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary'
                }`}
              >
                {lotMissingAjuOnly ? t.traceability.ntmFilterMissingAju : t.common.allTypes}
              </button>
            )}
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.traceability.ntmSearchPlaceholder}
              className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none w-64"
            />
            {subTab === 'rules' && isSupervisorSecondary && (
              <button
                type="button"
                onClick={() => {
                  resetDefaultNtmConversionRules();
                  setSupEditorMode('closed');
                  setFeedback({ ok: true, text: t.traceability.bomResetSuccess });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.common.reset}</span>
              </button>
            )}
          </div>
        </div>

        {/* Tab 1: NTM Traceability Results (Waste KG -> UOM Conv -> Material FIFO -> Receipt & No. AJU) */}
        {subTab === 'trace' && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColWasteDoc}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColFgOrder}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.ntmColWasteKg}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColConversion}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColLotAju}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.colStatus}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {filteredTraceRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-8 text-center text-light-on-surface-variant"
                    >
                      {t.traceability.ntmEmptyTrace}
                    </td>
                  </tr>
                ) : (
                  filteredTraceRows.map((row) => (
                    <tr
                      key={row.rowKey}
                      className="hover:bg-light-surface-container-low transition-colors duration-state-change align-top"
                    >
                      <td className="px-3 py-2.5">
                        <div className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                          {row.waste.wasteDate}
                        </div>
                        <div className="font-label text-label-lg text-light-error">
                          {row.waste.wasteName}
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant">
                          {row.waste.wasteCode}
                          {row.waste.matDoc531 ? ` · Doc: ${row.waste.matDoc531}` : ''}
                        </div>
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="font-label text-label-lg text-light-on-surface">
                          {row.waste.fgName}
                        </div>
                        <div className="font-mono text-label-sm text-light-primary">
                          {row.waste.fgCode}
                          {row.waste.prodOrder ? ` · WO ${row.waste.prodOrder}` : ''}
                          {row.waste.matDoc261 ? ` · Issue: ${row.waste.matDoc261}` : ''}
                        </div>
                        <div className="font-body text-label-sm text-light-on-surface-variant">
                          {row.waste.lineOrMachine}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-light-on-surface">
                          {row.waste.wasteKg.toLocaleString('id-ID')} kg
                        </div>
                        <div className="text-label-sm text-light-on-surface-variant">
                          × {row.conversionFactor}
                        </div>
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="font-label text-label-lg text-light-on-surface">
                          {row.resolvedNtmName}
                        </div>
                        <div className="font-mono text-label-sm text-light-primary tabular-nums">
                          {row.resolvedNtmCode} →{' '}
                          <span className="font-semibold">
                            {row.convertedSourceKg.toLocaleString('id-ID')} kg
                          </span>{' '}
                          ({row.convertedSourceUnits.toLocaleString('id-ID')} {row.sourceUom})
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                          {row.kgPerSourceUnit} kg/{row.sourceUom}
                          {showBom ? ` · BOM Share: ${row.bomSharePct}%` : ''}
                        </div>
                        {row.cutRagTobaccoShareInfo && (
                          <div className="font-mono text-[11px] text-warning tabular-nums">
                            Cut-Rag {row.cutRagTobaccoShareInfo.cutRagCode}:{' '}
                            {row.cutRagTobaccoShareInfo.sharePct}% (
                            {row.cutRagTobaccoShareInfo.kg.toLocaleString('id-ID')} kg) ·{' '}
                            {t.traceability.ntmCutRagTobaccoFifoNote}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5 font-mono text-label-sm">
                          <span className="font-label text-label-sm text-light-primary font-semibold">
                            {row.traceChannel === 'PROD_GI_FIFO'
                              ? t.traceability.ntmBadgeProdGiFifo
                              : row.traceChannel === 'DIRECT_LOT_REF'
                              ? t.traceability.ntmBadgeDirectLot
                              : t.traceability.ntmBadgePurchaseFifo}
                          </span>
                          {row.linkedSapGiDoc && (
                            <span className="text-light-on-surface-variant">
                              · GI {row.linkedSapGiDoc}
                            </span>
                          )}
                          {row.linkedProdOrder && (
                            <button
                              type="button"
                              onClick={() => setInspectorQuery(row.linkedProdOrder ?? null)}
                              className="text-light-primary hover:underline inline-flex items-center gap-0.5"
                            >
                              <Search className="w-3 h-3" aria-hidden="true" />
                              <span>{t.traceability.inspectChainBtn}</span>
                            </button>
                          )}
                        </div>
                        {row.allocations.length === 0 ? (
                          <span className="font-body text-label-sm text-light-on-surface-variant">
                            {t.traceability.unlinkedDoc}
                            {row.waste.originalLotRef
                              ? ` (Ref: ${row.waste.originalLotRef})`
                              : ''}
                          </span>
                        ) : (
                          <div className="divide-y divide-light-outline-variant/60">
                            {row.allocations.map((a) => (
                              <div
                                key={`${row.rowKey}-${a.lotId}`}
                                className="py-1 first:pt-0 last:pb-0 font-mono text-label-sm"
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInspectorQuery(a.matDoc101 || a.originalLot || a.ajuNo)
                                    }
                                    className="text-left text-light-primary font-semibold hover:underline"
                                  >
                                    {a.matDoc101 ? `LPB ${a.matDoc101} · ` : ''}Orig {a.originalLot}
                                  </button>
                                  <span className="tabular-nums text-light-on-surface whitespace-nowrap shrink-0">
                                    {a.allocatedSourceKg.toLocaleString('id-ID')} kg ({a.allocatedSourceUnits.toLocaleString('id-ID')} {a.sourceUom})
                                  </span>
                                </div>
                                <div className="text-light-on-surface-variant">
                                  {[
                                    a.customsDocType,
                                    `AJU ${a.ajuNo || t.traceability.missingAjuLabel}`,
                                    a.poNo ? `PO ${a.poNo}` : '',
                                    a.matDoc101 ? `LPB ${a.matDoc101}` : '',
                                    a.supplierName,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {row.status === 'TRACED' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-success-container text-on-success-container font-label text-label-sm">
                            {t.traceability.statusTraced}
                          </span>
                        ) : row.status === 'MISSING_AJU' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-warning-container text-on-warning-container font-label text-label-sm">
                            {t.traceability.missingAjuLabel}
                          </span>
                        ) : row.status === 'PARTIAL' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-warning-container text-on-warning-container font-label text-label-sm">
                            {t.traceability.statusPartial}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm">
                            {t.traceability.statusUntraced}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: SAP Production GR/GI & BOM Ratio FIFO Traceability */}
        {subTab === 'gi_fifo' && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColGiOrderFg}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColGiMaterial}
                  </th>
                  {showBom && (
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.traceability.ntmColGiBomStd}
                    </th>
                  )}
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.ntmColGiActualFifo}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColLotAju}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.colStatus}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {filteredGiRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={showBom ? 6 : 5}
                      className="px-3 py-8 text-center text-light-on-surface-variant"
                    >
                      {t.traceability.ntmEmptyGiFifo}
                    </td>
                  </tr>
                ) : (
                  filteredGiRows.map((row) => (
                    <tr
                      key={row.rowKey}
                      className="hover:bg-light-surface-container-low transition-colors duration-state-change align-top"
                    >
                      <td className="px-3 py-2.5">
                        <div className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                          {row.postingDate} · WO {row.prodOrder}
                        </div>
                        <div className="font-label text-label-lg text-light-on-surface">
                          {row.fgName}
                        </div>
                        <div className="font-mono text-label-sm text-light-primary tabular-nums">
                          {row.fgCode}
                          {row.fgQty > 0
                            ? ` · Output: ${row.fgQty.toLocaleString('id-ID')} ${row.fgUom}`
                            : ''}
                          {row.sapGrDoc ? ` · GR: ${row.sapGrDoc}` : ''}
                        </div>
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="font-label text-label-lg text-light-on-surface">
                          {row.ntmName}
                        </div>
                        <div className="font-mono text-label-sm text-light-primary">
                          {row.ntmCode}
                          {row.sapGiDoc ? ` · GI: ${row.sapGiDoc}` : ''}
                        </div>
                        <span
                          className={`mt-1 inline-flex px-1.5 py-0.5 rounded-DEFAULT font-mono text-label-sm ${
                            row.sourceType === 'SAP_GI'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          {row.sourceType === 'SAP_GI'
                            ? t.traceability.ntmSourceSapGi
                            : t.traceability.ntmSourceBomAuto}
                        </span>
                      </td>

                      {showBom && (
                        <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-light-on-surface">
                            {row.bomStdKg.toLocaleString('id-ID')} kg
                          </div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            {row.bomStdQty.toLocaleString('id-ID')} {row.effectiveUom}
                          </div>
                          {row.bomQtyPerBase > 0 && (
                            <div className="text-label-sm text-light-on-surface-variant">
                              Ratio {row.bomQtyPerBase}/{row.bomBaseQty} {row.bomBaseUom}
                            </div>
                          )}
                        </td>
                      )}

                      <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-light-primary">
                          {row.effectiveConsumedKg.toLocaleString('id-ID')} kg
                        </div>
                        <div className="text-label-sm text-light-on-surface-variant">
                          {(row.sourceType === 'SAP_GI'
                            ? row.actualGiQty
                            : row.bomStdQty
                          ).toLocaleString('id-ID')}{' '}
                          {row.effectiveUom}
                        </div>
                        {row.varianceKg !== 0 && (
                          <div
                            className={`text-label-sm font-semibold ${
                              row.varianceKg > 0 ? 'text-warning' : 'text-success'
                            }`}
                          >
                            Var: {row.varianceKg > 0 ? '+' : ''}
                            {row.varianceKg.toLocaleString('id-ID')} kg ({row.variancePct > 0 ? '+' : ''}
                            {row.variancePct}%)
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        {row.allocations.length === 0 ? (
                          <span className="font-body text-label-sm text-light-on-surface-variant">
                            {t.traceability.unlinkedDoc}
                          </span>
                        ) : (
                          <div className="divide-y divide-light-outline-variant/60">
                            {row.allocations.map((a) => (
                              <div
                                key={`${row.rowKey}-${a.lotId}`}
                                className="py-1 first:pt-0 last:pb-0 font-mono text-label-sm"
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInspectorQuery(a.matDoc101 || a.originalLot || a.ajuNo)
                                    }
                                    className="text-left text-light-primary font-semibold hover:underline"
                                  >
                                    {a.matDoc101 ? `LPB ${a.matDoc101} · ` : ''}Orig {a.originalLot}
                                  </button>
                                  <span className="tabular-nums text-light-on-surface whitespace-nowrap shrink-0">
                                    {a.allocatedSourceKg.toLocaleString('id-ID')} kg ({a.allocatedSourceUnits.toLocaleString('id-ID')} {a.sourceUom})
                                  </span>
                                </div>
                                <div className="text-light-on-surface-variant">
                                  {[
                                    a.customsDocType,
                                    `AJU ${a.ajuNo || t.traceability.missingAjuLabel}`,
                                    a.regNo ? `Nopen ${a.regNo}` : '',
                                    a.matDoc101 ? `LPB ${a.matDoc101}` : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {row.status === 'TRACED' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-success-container text-on-success-container font-label text-label-sm">
                            {t.traceability.statusTraced}
                          </span>
                        ) : row.status === 'MISSING_AJU' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-warning-container text-on-warning-container font-label text-label-sm">
                            {t.traceability.missingAjuLabel}
                          </span>
                        ) : row.status === 'PARTIAL' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-warning-container text-on-warning-container font-label text-label-sm">
                            {t.traceability.statusPartial}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm">
                            {t.traceability.statusUntraced}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: Purchase GR Lots (IT Inventory Send <-> FIFO <-> AJU) */}
        {subTab === 'lots' && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColWmsOrigLot}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColNtmMaterial}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColAjuPoDoc}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.colInitialQty}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.ntmColGiConsumed}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.ntmColWasteLinked}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.colRemainingQty}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.colLotStatus}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {filteredLots.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-8 text-center text-light-on-surface-variant"
                    >
                      -
                    </td>
                  </tr>
                ) : (
                  filteredLots.map(({ lot, giConsumedKg, wasteAttributedKg, remainingKg }, idx) => {
                    const isEditing = editingLotId === lot.id;
                    const ageDays = calcNtmDaysAge(lot.receivedDate, ntmRefDate);
                    const totalRec = lot.receivedKg > 0 ? lot.receivedKg : 1;
                    const usedPct = Math.min(
                      100,
                      Math.round(((lot.receivedKg - remainingKg) / totalRec) * 100)
                    );
                    return (
                      <tr
                        key={lot.id}
                        className="hover:bg-light-surface-container-low transition-colors duration-state-change align-top"
                      >
                        <td className="px-3 py-2.5 font-mono text-mono-sm">
                          <div className="flex items-center gap-2">
                            <span className="text-label-sm text-light-on-surface-variant tabular-nums">
                              FIFO-{String(idx + 1).padStart(2, '0')}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setInspectorQuery(lot.matDoc101 || lot.originalLot || lot.ajuNo)
                              }
                              className="font-semibold text-light-primary hover:underline text-left"
                            >
                              {lot.matDoc101 || lot.originalLot}
                            </button>
                          </div>
                          <div className="text-light-on-surface">
                            Orig: {lot.originalLot}
                          </div>
                          <div className="text-label-sm text-light-on-surface-variant tabular-nums">
                            {lot.receivedDate} · {t.traceability.lotAgeDays(ageDays)}
                          </div>
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="font-label text-label-lg text-light-on-surface">
                            {lot.ntmName}
                          </div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {lot.ntmCode} · {lot.kgPerUnit} kg/{lot.receivedUom}
                          </div>
                          {(lot.supplierName || lot.originCountry) && (
                            <div className="font-body text-label-sm text-light-on-surface-variant">
                              {[lot.supplierName, lot.originCountry].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-2.5">
                          {isEditing ? (
                            <div className="flex flex-col gap-1.5 min-w-[200px]">
                              <input
                                type="text"
                                value={editAjuInput}
                                onChange={(e) => setEditAjuInput(e.target.value)}
                                placeholder={t.traceability.ntmPlaceholderAju}
                                className="px-2 py-1 rounded-DEFAULT border border-light-primary bg-light-surface-container-lowest font-mono text-label-sm"
                              />
                              <input
                                type="text"
                                value={editPoInput}
                                onChange={(e) => setEditPoInput(e.target.value)}
                                placeholder={t.traceability.ntmPlaceholderPo}
                                className="px-2 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest font-mono text-label-sm"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = assignNtmLotAju(
                                      lot.id,
                                      editAjuInput,
                                      editPoInput
                                    );
                                    setFeedback({ ok: res.ok, text: res.message });
                                    if (res.ok) {
                                      setEditingLotId(null);
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm"
                                >
                                  {t.traceability.saveBtn}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingLotId(null)}
                                  className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm"
                                >
                                  {t.common.cancel}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-1">
                              <div className="font-mono text-mono-sm">
                                {lot.customsDocType ? (
                                  <span className="mr-1.5 font-semibold text-light-primary text-label-sm">
                                    {lot.customsDocType} ·
                                  </span>
                                ) : null}
                                AJU{' '}
                                <button
                                  type="button"
                                  onClick={() =>
                                    lot.ajuNo && setInspectorQuery(lot.ajuNo)
                                  }
                                  className={
                                    lot.ajuNo
                                      ? 'font-semibold text-success hover:underline'
                                      : 'font-semibold text-light-error'
                                  }
                                >
                                  {lot.ajuNo || t.traceability.unmappedAjuLabel}
                                </button>
                              </div>
                              {(lot.regNo || lot.poNo || lot.blNo) && (
                                <div className="font-mono text-label-sm text-light-on-surface-variant">
                                  {[
                                    lot.regNo ? `Nopen ${lot.regNo}` : '',
                                    lot.poNo ? `PO ${lot.poNo}` : '',
                                    lot.blNo ? `BL ${lot.blNo}` : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              )}
                              {!isViewer && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLotId(lot.id);
                                    setEditAjuInput(lot.ajuNo);
                                    setEditPoInput(lot.poNo ?? '');
                                  }}
                                  className="w-fit font-label text-label-sm text-light-primary hover:underline"
                                >
                                  {lot.ajuNo ? t.traceability.ntmEditAju : t.traceability.ntmAssignAju}
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                          <div>{lot.receivedKg.toLocaleString('id-ID')} kg</div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            {lot.receivedQty.toLocaleString('id-ID')} {lot.receivedUom}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums text-light-primary whitespace-nowrap">
                          {giConsumedKg.toLocaleString('id-ID')} kg
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums text-light-secondary whitespace-nowrap">
                          {wasteAttributedKg.toLocaleString('id-ID')} kg
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-light-on-surface">
                            {remainingKg.toLocaleString('id-ID')} kg
                          </div>
                          <div className="mt-1 ml-auto w-24 h-1.5 rounded-full bg-light-surface-container-high overflow-hidden">
                            <div
                              className={`h-full ${
                                usedPct >= 99
                                  ? 'bg-warning'
                                  : usedPct > 0
                                  ? 'bg-light-primary'
                                  : 'bg-success'
                              }`}
                              style={{ width: `${usedPct}%` }}
                            />
                          </div>
                          <div className="text-[11px] text-light-on-surface-variant">
                            {usedPct}% {t.traceability.lotDepletionLabel}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {lot.status === 'MAPPED' ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-success-container text-on-success-container font-label text-label-sm">
                              {t.traceability.mappedAjuLabel}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-warning-container text-on-warning-container font-label text-label-sm">
                              {lot.status}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: Conversion Table Waste (KG) <-> Underlying Material */}
        {subTab === 'rules' && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColRuleWaste}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColRuleUnderlying}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.ntmColRuleProcess}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.ntmColRuleUomKg}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.ntmColRuleFactor}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.ntmColRuleExample}
                  </th>
                  {isSupervisorSecondary && (
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.traceability.ntmColRuleActions}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {ntmConversionRules.map((r) => {
                  const exKg = Number((10 * r.wasteToSourceFactor).toFixed(2));
                  const exUnit = Number(
                    (exKg / (r.kgPerSourceUnit > 0 ? r.kgPerSourceUnit : 1)).toFixed(3)
                  );
                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-light-surface-container-low transition-colors duration-state-change"
                    >
                      <td className="px-3 py-2.5">
                        <div className="font-label text-label-lg text-light-error">
                          {r.wasteName}
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant">
                          {r.wasteCode} ({r.wasteUom ?? 'KG'})
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-label text-label-lg text-light-on-surface">
                          {r.ntmName}
                        </div>
                        <div className="font-mono text-label-sm text-light-primary">
                          {r.ntmCode} · {r.ntmCategory}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-light-on-surface-variant">
                        {r.processName}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {r.kgPerSourceUnit} kg / {r.sourceUom}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums font-semibold text-light-primary">
                        × {r.wasteToSourceFactor}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {exKg} kg ({exUnit} {r.sourceUom})
                      </td>
                      {isSupervisorSecondary && (
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              openSupervisorRuleEditor(r, false);
                              converterCardRef.current?.scrollIntoView({
                                behavior: 'smooth',
                                block: 'center',
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-primary hover:border-light-primary"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            <span>{t.traceability.ntmEditInConverterBtn}</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 5: Secondary Master BOM 2-Level Explorer (62 Finish Goods + 30 Filter In-house) */}
        {showBom && subTab === 'bom_master' && (
          <div className="flex flex-col gap-gutter-md">
            {/* Header & Primary Controls */}
            <div className="flex flex-wrap items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
              <div className="flex flex-col gap-0.5 max-w-3xl">
                <div className="flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                  <h4 className="font-headline text-title-md text-light-on-surface">
                    {t.traceability.bomMasterTitle}
                  </h4>
                </div>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.traceability.bomMasterSubtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = syncSapSecondaryBoms();
                      setFeedback({ ok: res.ok, text: res.message });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-primary hover:border-light-primary whitespace-nowrap shrink-0 transition-colors duration-state-change"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.traceability.sapSyncMasterBomBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportMasterBomWorkbook}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap shrink-0 transition-colors duration-state-change"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.traceability.bomMasterExportExcelBtn}</span>
                </button>
              </div>
            </div>

            {/* Explorer Mode Switch + Selectors + Target Qty */}
            <div className="flex flex-wrap items-end justify-between gap-gutter-sm bg-light-surface-container-low rounded-DEFAULT border border-light-outline-variant p-3">
              <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
                <div className="inline-flex rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest p-0.5 gap-0.5">
                  <button
                    type="button"
                    onClick={() => setBomExplorerMode('fg')}
                    className={`px-3 py-1.5 rounded-sm font-label text-label-sm whitespace-nowrap shrink-0 transition-colors ${
                      bomExplorerMode === 'fg'
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {t.traceability.bomMasterModeFg}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBomExplorerMode('filter')}
                    className={`px-3 py-1.5 rounded-sm font-label text-label-sm whitespace-nowrap shrink-0 transition-colors ${
                      bomExplorerMode === 'filter'
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {t.traceability.bomMasterModeFilter}
                  </button>
                </div>

                {bomExplorerMode === 'fg' ? (
                  <label className="flex flex-col gap-0.5 flex-1 min-w-[240px]">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomMasterSelectFg} ({filteredMasterFgs.length})
                    </span>
                    <select
                      value={activeMasterFgCode}
                      onChange={(e) => setSelectedBomFgCode(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                    >
                      {filteredMasterFgs.map((fg) => (
                        <option key={fg.fgCode} value={fg.fgCode}>
                          {fg.fgCode} — {fg.fgName}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="flex flex-col gap-0.5 flex-1 min-w-[240px]">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomMasterSelectFilter} ({filteredMasterFilters.length})
                    </span>
                    <select
                      value={activeMasterFilterCode}
                      onChange={(e) => setSelectedBomFilterCode(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                    >
                      {filteredMasterFilters.map((fl) => (
                        <option key={fl.filterCode} value={fl.filterCode}>
                          {fl.filterCode} — {fl.filterName}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              <div className="flex flex-wrap items-end gap-3">
                {bomExplorerMode === 'fg' ? (
                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomMasterTargetMcsLabel}
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={1}
                        step="any"
                        value={bomTargetMcs}
                        onChange={(e) => setBomTargetMcs(e.target.value)}
                        className="w-24 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm text-right tabular-nums focus:border-light-primary focus:outline-none"
                      />
                      {['100', '500', '1000'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setBomTargetMcs(preset)}
                          className={`px-2 py-1.5 rounded-DEFAULT border font-mono text-label-sm tabular-nums whitespace-nowrap shrink-0 ${
                            bomTargetMcs === preset
                              ? 'border-light-primary bg-light-primary/10 text-light-primary'
                              : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomMasterTargetKstLabel}
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={1}
                        step="any"
                        value={bomTargetKst}
                        onChange={(e) => setBomTargetKst(e.target.value)}
                        className="w-28 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm text-right tabular-nums focus:border-light-primary focus:outline-none"
                      />
                      {['250', '1000', '5000'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setBomTargetKst(preset)}
                          className={`px-2 py-1.5 rounded-DEFAULT border font-mono text-label-sm tabular-nums whitespace-nowrap shrink-0 ${
                            bomTargetKst === preset
                              ? 'border-light-primary bg-light-primary/10 text-light-primary'
                              : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showAlternateBomLines}
                    onChange={(e) => setShowAlternateBomLines(e.target.checked)}
                    className="rounded border-light-outline text-light-primary focus:ring-light-primary"
                  />
                  <span className="font-label text-label-sm text-light-on-surface whitespace-nowrap">
                    {t.traceability.bomMasterIncludeAlternates}
                  </span>
                </label>
              </div>
            </div>

            {/* Finish Good 2-Level View */}
            {bomExplorerMode === 'fg' && explodedFg && (
              <div className="flex flex-col gap-gutter-md">
                {/* Summary Strip (Unboxed clean metrics) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-sm border border-light-outline-variant rounded-DEFAULT p-3 bg-light-surface-container-lowest">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomMasterPrimaryCutRag}
                    </span>
                    <span className="font-mono text-title-md font-semibold text-light-primary tabular-nums">
                      {(explodedFg.cutRagItems.find((c) => !c.isAlternate)?.scaledQty ??
                        explodedFg.cutRagItems[0]?.scaledQty ??
                        0
                      ).toLocaleString('id-ID')}{' '}
                      kg
                    </span>
                    <span className="font-mono text-label-sm text-light-on-surface-variant truncate">
                      {explodedFg.fg.primaryCutRagCode} · {explodedFg.fg.primaryCutRagName}
                    </span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomMasterFilterReq}
                    </span>
                    <span className="font-mono text-title-md font-semibold text-light-on-surface tabular-nums">
                      {explodedFg.filterRequiredKst.toLocaleString('id-ID')} KST
                    </span>
                    <span className="font-mono text-label-sm text-light-on-surface-variant truncate">
                      {explodedFg.filterInhouseBom ? (
                        <>
                          {explodedFg.filterInhouseBom.filterCode} ·{' '}
                          {explodedFg.fg.primaryFilterCode ===
                          explodedFg.filterInhouseBom.filterCode
                            ? t.traceability.bomMasterDirectBadge
                            : `${t.traceability.bomMasterAliasBadge} (${explodedFg.fg.primaryFilterCode})`}
                        </>
                      ) : (
                        explodedFg.fg.primaryFilterCode || '-'
                      )}
                    </span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomMasterLevel1WasteTotal}
                    </span>
                    <span className="font-mono text-title-md font-semibold text-light-error tabular-nums">
                      {Number(
                        explodedFg.wasteItems
                          .reduce((acc, w) => acc + Math.abs(w.scaledQty), 0)
                          .toFixed(2)
                      ).toLocaleString('id-ID')}{' '}
                      kg
                    </span>
                    <span className="font-mono text-label-sm text-light-on-surface-variant">
                      {explodedFg.wasteItems.length} item · {explodedFg.targetMcs} Mcs
                    </span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomMasterLevel2TowTotal}
                    </span>
                    <span className="font-mono text-title-md font-semibold text-success tabular-nums">
                      {Number(
                        explodedFg.level2FilterMaterials
                          .filter(
                            (m) =>
                              !m.isAlternate &&
                              (m.matGroupDesc.includes('TOW') ||
                                m.matGroupDesc.includes('CAPSULE'))
                          )
                          .reduce((acc, m) => acc + m.scaledQty, 0)
                          .toFixed(2)
                      ).toLocaleString('id-ID')}{' '}
                      kg
                    </span>
                    <span className="font-mono text-label-sm text-light-on-surface-variant">
                      {explodedFg.filterInhouseBom
                        ? `${explodedFg.level2FilterMaterials.length} mat · ${explodedFg.level2FilterWastes.length} waste`
                        : t.traceability.bomMasterNoFilterLink}
                    </span>
                  </div>
                </div>

                {/* Level 1 Table */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="font-label text-label-lg text-light-on-surface flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-light-primary" aria-hidden="true" />
                      <span>
                        {t.traceability.bomMasterLevel1Title} · {explodedFg.fg.fgCode} (
                        {explodedFg.targetMcs} Mcs)
                      </span>
                    </h5>
                    <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                      {explodedFg.cutRagItems.length +
                        explodedFg.filterItems.length +
                        explodedFg.ntmItems.length +
                        explodedFg.wasteItems.length}{' '}
                      items
                    </span>
                  </div>
                  <div className="max-h-96 overflow-auto border border-light-outline-variant rounded-DEFAULT">
                    <table className="w-full border-collapse text-left">
                      <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant z-10">
                        <tr>
                          <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                            {t.traceability.bomMasterColComp}
                          </th>
                          <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                            {t.traceability.bomMasterColFamily}
                          </th>
                          <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                            {t.traceability.bomMasterColBaseQty} (100 Mcs)
                          </th>
                          <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                            {t.traceability.bomMasterColScaledQty} ({explodedFg.targetMcs} Mcs)
                          </th>
                          <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                            {t.traceability.bomMasterColRole}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                        {[
                          ...explodedFg.cutRagItems,
                          ...explodedFg.filterItems,
                          ...explodedFg.ntmItems,
                          ...explodedFg.wasteItems,
                        ].map((row, idx) => (
                          <tr
                            key={`${row.componentCode}-${idx}`}
                            className={`transition-colors ${
                              row.isWaste
                                ? 'bg-light-error-container/15 hover:bg-light-error-container/25'
                                : row.isAlternate
                                ? 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                                : 'hover:bg-light-surface-container-low'
                            }`}
                          >
                            <td className="px-3 py-2">
                              <div className="font-mono text-label-sm text-light-primary">
                                {row.componentCode}
                              </div>
                              <div className="font-body text-body-md text-light-on-surface">
                                {row.componentName}
                              </div>
                            </td>
                            <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap">
                              {row.family || '-'}
                            </td>
                            <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                              {row.qtyPer100Mcs.toLocaleString('id-ID')} {row.uom}
                            </td>
                            <td
                              className={`px-3 py-2 font-mono text-mono-sm tabular-nums text-right font-semibold whitespace-nowrap ${
                                row.isWaste ? 'text-light-error' : 'text-light-on-surface'
                              }`}
                            >
                              {row.scaledQty.toLocaleString('id-ID')} {row.uom}
                            </td>
                            <td className="px-3 py-2 font-mono text-label-sm whitespace-nowrap">
                              {row.isWaste ? (
                                <span className="text-light-error font-semibold">
                                  {t.traceability.bomMasterRoleWaste}
                                </span>
                              ) : row.isAlternate ? (
                                <span className="text-warning">
                                  {t.traceability.bomMasterRoleAlternate}
                                </span>
                              ) : (
                                <span className="text-success font-semibold">
                                  {t.traceability.bomMasterRolePrimary}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Level 2 In-House Filter Table */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="font-label text-label-lg text-light-on-surface flex items-center gap-1.5">
                      <GitBranch className="w-4 h-4 text-success" aria-hidden="true" />
                      <span>
                        {t.traceability.bomMasterLevel2Title}
                        {explodedFg.filterInhouseBom
                          ? ` · ${explodedFg.filterInhouseBom.filterCode} (${explodedFg.filterRequiredKst.toLocaleString('id-ID')} KST)`
                          : ''}
                      </span>
                    </h5>
                    {explodedFg.filterInhouseBom && (
                      <span className="font-mono text-label-sm text-light-on-surface-variant">
                        {explodedFg.filterInhouseBom.filterName}
                      </span>
                    )}
                  </div>
                  {!explodedFg.filterInhouseBom ? (
                    <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low px-3.5 py-3 font-body text-body-md text-light-on-surface-variant">
                      {t.traceability.bomMasterNoFilterLink}
                    </div>
                  ) : (
                    <div className="max-h-80 overflow-auto border border-light-outline-variant rounded-DEFAULT">
                      <table className="w-full border-collapse text-left">
                        <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant z-10">
                          <tr>
                            <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                              Item
                            </th>
                            <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                              {t.traceability.bomMasterColComp}
                            </th>
                            <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                              {t.traceability.bomMasterColFamily}
                            </th>
                            <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                              {t.traceability.bomMasterColBaseQty} (1.000 KST)
                            </th>
                            <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                              {t.traceability.bomMasterColScaledQty} (
                              {explodedFg.filterRequiredKst.toLocaleString('id-ID')} KST)
                            </th>
                            <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                              {t.traceability.bomMasterColRole}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                          {[
                            ...explodedFg.level2FilterMaterials,
                            ...explodedFg.level2FilterWastes,
                          ].map((row, idx) => (
                            <tr
                              key={`${row.itemId}-${row.componentCode}-${idx}`}
                              className={`transition-colors ${
                                row.isWaste
                                  ? 'bg-light-error-container/15 hover:bg-light-error-container/25'
                                  : row.isAlternate
                                  ? 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                                  : 'hover:bg-light-surface-container-low'
                              }`}
                            >
                              <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                                {row.itemId}
                              </td>
                              <td className="px-3 py-2">
                                <div className="font-mono text-label-sm text-light-primary">
                                  {row.componentCode}
                                </div>
                                <div className="font-body text-body-md text-light-on-surface">
                                  {row.componentName}
                                </div>
                              </td>
                              <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap">
                                {row.matGroupDesc}
                              </td>
                              <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                                {row.qtyPer1000Kst.toLocaleString('id-ID')} {row.uom}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono text-mono-sm tabular-nums text-right font-semibold whitespace-nowrap ${
                                  row.isWaste ? 'text-light-error' : 'text-light-on-surface'
                                }`}
                              >
                                {row.scaledQty.toLocaleString('id-ID')} {row.uom}
                              </td>
                              <td className="px-3 py-2 font-mono text-label-sm whitespace-nowrap">
                                {row.isWaste ? (
                                  <span className="text-light-error font-semibold">
                                    {t.traceability.bomMasterRoleWaste}
                                  </span>
                                ) : row.isAlternate ? (
                                  <span className="text-warning">
                                    {t.traceability.bomMasterRoleAlternate}
                                  </span>
                                ) : (
                                  <span className="text-success font-semibold">
                                    {t.traceability.bomMasterRolePrimary}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Standalone In-House Filter 30 SKUs View */}
            {bomExplorerMode === 'filter' && explodedFilter && (
              <div className="flex flex-col gap-gutter-md">
                <div className="flex flex-wrap items-center justify-between gap-2 border border-light-outline-variant rounded-DEFAULT px-3.5 py-2.5 bg-light-surface-container-lowest">
                  <div className="flex flex-col">
                    <span className="font-mono text-label-sm text-light-primary font-semibold">
                      {explodedFilter.filter.filterCode} · Alt BOM {explodedFilter.filter.altBom} · HFS-DCU
                    </span>
                    <span className="font-label text-label-lg text-light-on-surface">
                      {explodedFilter.filter.filterName}
                    </span>
                  </div>
                  <div className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                    {explodedFilter.materials.length} {t.traceability.bomMasterFilterMaterialsTitle} ·{' '}
                    {explodedFilter.wastes.length} {t.traceability.bomMasterFilterWasteTitle}
                  </div>
                </div>

                <div className="max-h-96 overflow-auto border border-light-outline-variant rounded-DEFAULT">
                  <table className="w-full border-collapse text-left">
                    <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant z-10">
                      <tr>
                        <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                          Item
                        </th>
                        <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                          {t.traceability.bomMasterColComp}
                        </th>
                        <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                          {t.traceability.bomMasterColFamily}
                        </th>
                        <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                          {t.traceability.bomMasterColBaseQty} (1.000 KST)
                        </th>
                        <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                          {t.traceability.bomMasterColScaledQty} (
                          {explodedFilter.targetKst.toLocaleString('id-ID')} KST)
                        </th>
                        <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                          {t.traceability.bomMasterColRole}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                      {[...explodedFilter.materials, ...explodedFilter.wastes].map((row, idx) => (
                        <tr
                          key={`${row.itemId}-${row.componentCode}-${idx}`}
                          className={`transition-colors ${
                            row.isWaste
                              ? 'bg-light-error-container/15 hover:bg-light-error-container/25'
                              : row.isAlternate
                              ? 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                              : 'hover:bg-light-surface-container-low'
                          }`}
                        >
                          <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                            {row.itemId}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-mono text-label-sm text-light-primary">
                              {row.componentCode}
                            </div>
                            <div className="font-body text-body-md text-light-on-surface">
                              {row.componentName}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap">
                            {row.matGroupDesc}
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                            {row.qtyPer1000Kst.toLocaleString('id-ID')} {row.uom}
                          </td>
                          <td
                            className={`px-3 py-2 font-mono text-mono-sm tabular-nums text-right font-semibold whitespace-nowrap ${
                              row.isWaste ? 'text-light-error' : 'text-light-on-surface'
                            }`}
                          >
                            {row.scaledQty.toLocaleString('id-ID')} {row.uom}
                          </td>
                          <td className="px-3 py-2 font-mono text-label-sm whitespace-nowrap">
                            {row.isWaste ? (
                              <span className="text-light-error font-semibold">
                                {t.traceability.bomMasterRoleWaste}
                              </span>
                            ) : row.isAlternate ? (
                              <span className="text-warning">
                                {t.traceability.bomMasterRoleAlternate}
                              </span>
                            ) : (
                              <span className="text-success font-semibold">
                                {t.traceability.bomMasterRolePrimary}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 360 Audit Chain Inspector Modal */}
      {inspectorQuery && auditChain && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.traceability.inspectorModalTitle}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-xl flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant pb-3">
              <div>
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.traceability.inspectorModalTitle}
                </h3>
                <p className="font-mono text-label-sm text-light-primary">
                  {auditChain.query}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectorQuery(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary whitespace-nowrap"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span>{t.traceability.inspectorModalClose}</span>
              </button>
            </div>

            <div className="flex flex-col gap-gutter-md">
              {/* Inbound Lots & Customs Docs */}
              <div>
                <h4 className="font-label text-label-lg text-light-on-surface mb-1.5">
                  {t.traceability.inspectorSectionInbound} ({auditChain.lots.length})
                </h4>
                {auditChain.lots.length === 0 ? (
                  <p className="font-body text-label-sm text-light-on-surface-variant">
                    {t.traceability.inspectorNoRecords}
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant rounded-DEFAULT border border-light-outline-variant">
                    {auditChain.lots.map(({ lot, giConsumedKg, wasteAttributedKg, remainingKg }) => (
                      <div
                        key={lot.id}
                        className="p-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-label-sm"
                      >
                        <div>
                          <div className="font-semibold text-light-primary">
                            {lot.matDoc101 ? `LPB ${lot.matDoc101} · ` : ''}Orig {lot.originalLot}
                          </div>
                          <div className="text-light-on-surface-variant">
                            {[
                              lot.customsDocType,
                              `AJU ${lot.ajuNo || t.traceability.missingAjuLabel}`,
                              lot.poNo ? `PO ${lot.poNo}` : '',
                              lot.matDoc101 ? `LPB ${lot.matDoc101}` : '',
                              lot.receivedDate,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="font-semibold text-light-on-surface">
                            GR {lot.receivedKg.toLocaleString('id-ID')} kg · Rem{' '}
                            <span className="text-success">{remainingKg.toLocaleString('id-ID')} kg</span>
                          </div>
                          <div className="text-light-on-surface-variant">
                            GI {giConsumedKg.toLocaleString('id-ID')} kg · Waste {wasteAttributedKg.toLocaleString('id-ID')} kg
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Production GI Usages */}
              <div>
                <h4 className="font-label text-label-lg text-light-on-surface mb-1.5">
                  {t.traceability.inspectorSectionFifo} ({auditChain.giUsages.length})
                </h4>
                {auditChain.giUsages.length === 0 ? (
                  <p className="font-body text-label-sm text-light-on-surface-variant">
                    {t.traceability.inspectorNoRecords}
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant rounded-DEFAULT border border-light-outline-variant">
                    {auditChain.giUsages.map((g) => (
                      <div
                        key={g.rowKey}
                        className="p-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-label-sm"
                      >
                        <div>
                          <div className="font-semibold text-light-on-surface">
                            {g.postingDate} · WO {g.prodOrder} · {g.fgName}
                          </div>
                          <div className="text-light-on-surface-variant">
                            {g.ntmCode} · {g.ntmName}
                            {g.sapGiDoc ? ` · GI ${g.sapGiDoc}` : ''}
                          </div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="font-semibold text-light-primary">
                            GI {g.effectiveConsumedKg.toLocaleString('id-ID')} kg
                          </div>
                          {showBom && (
                            <div className="text-light-on-surface-variant">
                              BOM Std {g.bomStdKg.toLocaleString('id-ID')} kg (
                              {g.varianceKg >= 0 ? '+' : ''}
                              {g.varianceKg.toLocaleString('id-ID')} kg)
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Linked Wastes */}
              <div>
                <h4 className="font-label text-label-lg text-light-on-surface mb-1.5">
                  {t.traceability.inspectorSectionWaste} ({auditChain.wastes.length})
                </h4>
                {auditChain.wastes.length === 0 ? (
                  <p className="font-body text-label-sm text-light-on-surface-variant">
                    {t.traceability.inspectorNoRecords}
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant rounded-DEFAULT border border-light-outline-variant">
                    {auditChain.wastes.map((w) => (
                      <div
                        key={w.rowKey}
                        className="p-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-label-sm"
                      >
                        <div>
                          <div className="font-semibold text-light-error">
                            {w.waste.wasteDate} · {w.waste.wasteName}
                          </div>
                          <div className="text-light-on-surface-variant">
                            {[
                              w.waste.prodOrder ? `WO ${w.waste.prodOrder}` : '',
                              w.waste.matDoc531 ? `Doc ${w.waste.matDoc531}` : '',
                              w.resolvedNtmName,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="font-semibold text-light-on-surface">
                            Waste {w.waste.wasteKg.toLocaleString('id-ID')} kg →{' '}
                            {w.convertedSourceKg.toLocaleString('id-ID')} kg
                          </div>
                          <div className="text-success">
                            Traced {w.tracedSourceKg.toLocaleString('id-ID')} kg ({w.status})
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
