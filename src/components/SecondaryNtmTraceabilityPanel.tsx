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
  Link2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { NtmCategory, NtmConversionRule } from '../types/wms';
import { exportToCsv } from '../utils/barcode';
import {
  computeNtmTraceability,
  downloadNtmAjuLookupTemplate,
  downloadNtmWasteConversionTemplate,
  downloadNtmWmsOriginalTemplate,
  parseNtmAjuLookupWorkbook,
  parseNtmConversionWorkbook,
  parseNtmLotMappingWorkbook,
  parseNtmWasteWorkbook,
} from '../utils/ntmTraceability';

type NtmSubTab = 'trace' | 'lots' | 'rules';
type TraceStatusFilter = 'ALL' | 'TRACED' | 'MISSING_AJU' | 'PARTIAL' | 'UNTRACED';

export function SecondaryNtmTraceabilityPanel() {
  const {
    currentUser,
    ntmLotMappings,
    ntmConversionRules,
    ntmWasteRecords,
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
    t,
  } = useWms();

  const isViewer = currentUser?.role === 'VIEWER';
  const isSupervisorSecondary =
    currentUser?.role === 'MANAGER' || currentUser?.role === 'ADMIN';

  const lotFileRef = useRef<HTMLInputElement>(null);
  const ajuFileRef = useRef<HTMLInputElement>(null);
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

  const summary = useMemo(
    () =>
      computeNtmTraceability(
        ntmLotMappings,
        ntmConversionRules,
        ntmWasteRecords
      ),
    [ntmLotMappings, ntmConversionRules, ntmWasteRecords]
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
        row.waste.wmsLotRef ?? '',
        row.waste.originalLotRef ?? '',
        ...row.allocations.flatMap((a) => [
          a.wmsLot,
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

  const filteredLots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summary.lotLedger.filter(({ lot }) => {
      if (lotMissingAjuOnly && lot.ajuNo.trim()) return false;
      if (!q) return true;
      return [
        lot.wmsLot,
        lot.originalLot,
        lot.ajuNo,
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
    const seenWms = new Set<string>();
    const seenOrig = new Set<string>();
    let dupes = 0;
    for (const lot of ntmLotMappings) {
      const w = lot.wmsLot.trim().toUpperCase();
      const o = lot.originalLot.trim().toUpperCase();
      let isDup = false;
      if (w && w !== '-') {
        if (seenWms.has(w)) isDup = true;
        seenWms.add(w);
      }
      if (o && o !== '-') {
        if (seenOrig.has(o)) isDup = true;
        seenOrig.add(o);
      }
      if (isDup) dupes += 1;
    }
    return dupes;
  }, [ntmLotMappings]);

  const tracedPct =
    summary.totalConvertedSourceKg > 0
      ? ((summary.totalTracedToAjuKg / summary.totalConvertedSourceKg) * 100).toFixed(1)
      : '0.0';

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
      const workbook = XLSX.read(buffer, { type: 'array' });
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

      // If workbook also contains Conversion/Mapping sheet, parse & update it simultaneously
      const convSheetName = workbook.SheetNames.find(
        (n) =>
          n.toLowerCase().includes('conv') ||
          n.toLowerCase().includes('rule') ||
          n.toLowerCase().includes('mapping')
      );
      let convCount = 0;
      if (convSheetName && convSheetName !== wasteSheetName) {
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
          r.waste.wmsLotRef ?? '-',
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
            a.wmsLot,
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
        'WMS_Lot',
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
          WMS_Lot: r.waste.wmsLotRef ?? '-',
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
            WMS_Lot: a.wmsLot,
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

    const lotSheetRows = summary.lotLedger.map(({ lot, consumedKg, remainingKg }) => ({
      WMS_Lot: lot.wmsLot,
      Original_Lot: lot.originalLot,
      No_AJU: lot.ajuNo || '-',
      PO_No: lot.poNo ?? '-',
      BL_No: lot.blNo ?? '-',
      GR_Doc_No: lot.matDoc101 ?? '-',
      NTM_Code: lot.ntmCode,
      NTM_Name: lot.ntmName,
      Received_Date: lot.receivedDate,
      Received_Qty: lot.receivedQty,
      Received_UoM: lot.receivedUom,
      Kg_Per_Unit: lot.kgPerUnit,
      Received_Kg: lot.receivedKg,
      Waste_Allocated_Kg: consumedKg,
      Remaining_Kg: remainingKg,
      Status: lot.status,
    }));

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

    const wb = XLSX.utils.book_new();
    const safeSheet = (rows: Record<string, string | number>[]) =>
      XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Info: '-' }]);
    XLSX.utils.book_append_sheet(wb, safeSheet(traceSheetRows), 'NTM_Traceability_AJU');
    XLSX.utils.book_append_sheet(wb, safeSheet(lotSheetRows), 'NTM_WMS_Orig_AJU_Lots');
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

        {/* Upload Centers for WMS Lot + Original Lot, No. AJU Mapping, and NTM Waste */}
        <article className="lg:col-span-7 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <Link2 className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.traceability.ntmUploadTitle}
              </h3>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.traceability.ntmUploadSubtitle}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            {/* Card 1: WMS Lot & Original Lot */}
            <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col justify-between gap-2">
              <div>
                <div className="font-label text-label-lg text-light-on-surface">
                  {t.traceability.ntmBtnUploadLots}
                </div>
                <div className="font-body text-label-sm text-light-on-surface-variant">
                  WMS_Lot · Original_Lot · NTM_Code · Qty/UoM · GR Doc
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={downloadNtmWmsOriginalTemplate}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.traceability.ntmTemplateShort}</span>
                </button>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => lotFileRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.traceability.uploadExcelBtn}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Card 2: Mapping No. AJU */}
            <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col justify-between gap-2">
              <div>
                <div className="font-label text-label-lg text-light-on-surface">
                  {t.traceability.ntmBtnUploadAju}
                </div>
                <div className="font-body text-label-sm text-light-on-surface-variant">
                  Original_Lot / WMS_Lot → No_AJU · PO_No · BL_No
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={downloadNtmAjuLookupTemplate}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.traceability.ntmTemplateShort}</span>
                </button>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => ajuFileRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-secondary text-light-on-primary font-label text-label-sm hover:opacity-90"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.traceability.mapAjuBtn}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Card 3: Upload Waste (KG) */}
            <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col justify-between gap-2">
              <div>
                <div className="font-label text-label-lg text-light-on-surface">
                  {t.traceability.ntmBtnUploadWaste}
                </div>
                <div className="font-body text-label-sm text-light-on-surface-variant">
                  Waste_Doc_No · Work_Order_Issue · FG_Code · Waste_Kg · WMS/Orig Lot
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={downloadNtmWasteConversionTemplate}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.traceability.ntmTemplateShort}</span>
                </button>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => wasteFileRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.traceability.uploadWasteBtn}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Card 4: Conversion Rules & Quick Reset */}
            <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col justify-between gap-2">
              <div>
                <div className="font-label text-label-lg text-light-on-surface">
                  {t.traceability.ntmBtnUploadRules}
                </div>
                <div className="font-body text-label-sm text-light-on-surface-variant">
                  Waste_Code (KG) → Material Asal · UoM · Conversion_Factor
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {!isViewer && (
                  <>
                    {isSupervisorSecondary && (
                      <button
                        type="button"
                        onClick={() => ruleFileRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.traceability.uploadConvBtn}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        resetDefaultNtmLots();
                        if (isSupervisorSecondary) {
                          resetDefaultNtmConversionRules();
                        }
                        loadDefaultNtmWasteRecords();
                        setConfirmClearNtm(false);
                        setFeedback({ ok: true, text: t.traceability.sampleLoaded });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary"
                    >
                      <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>1-Cycle</span>
                    </button>
                    {confirmClearNtm ? (
                      <div className="inline-flex items-center gap-1 rounded-DEFAULT border border-light-error bg-light-error-container/70 px-2 py-1">
                        <span className="font-label text-label-sm text-light-on-error-container">
                          {t.common.confirmClearPrompt}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            clearNtmWasteRecords();
                            clearNtmLots();
                            setConfirmClearNtm(false);
                            setFeedback({ ok: true, text: t.traceability.ntmCleared });
                          }}
                          className="px-2 py-0.5 rounded-DEFAULT bg-light-error text-light-on-primary font-label text-label-sm"
                        >
                          {t.common.confirmClear}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearNtm(false)}
                          className="px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface"
                        >
                          {t.common.cancel}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClearNtm(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm hover:opacity-90"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.traceability.clearData}</span>
                      </button>
                    )}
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
              className={`px-3.5 py-1.5 rounded-DEFAULT font-label text-label-lg transition-colors duration-state-change ${
                subTab === 'rules'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.traceability.ntmTabRules} ({ntmConversionRules.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subTab === 'trace' && (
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
                        </div>
                      </td>

                      <td className="px-3 py-2.5">
                        {row.allocations.length === 0 ? (
                          <span className="font-body text-label-sm text-light-on-surface-variant">
                            {t.traceability.unlinkedDoc}
                            {row.waste.wmsLotRef || row.waste.originalLotRef
                              ? ` (Ref: ${row.waste.wmsLotRef ?? '-'} / ${row.waste.originalLotRef ?? '-'})`
                              : ''}
                          </span>
                        ) : (
                          <div className="flex flex-col gap-1.5">
                            {row.allocations.map((a, idx) => (
                              <div
                                key={`${row.rowKey}-${a.lotId}-${idx}`}
                                className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low px-2.5 py-1.5 font-mono text-label-sm"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-light-primary font-semibold">
                                    WMS: {a.wmsLot} → Orig: {a.originalLot}
                                  </span>
                                  <span className="tabular-nums text-light-on-surface">
                                    {a.allocatedSourceKg.toLocaleString('id-ID')} kg (
                                    {a.allocatedSourceUnits.toLocaleString('id-ID')} {a.sourceUom})
                                  </span>
                                </div>
                                <div className="text-light-on-surface-variant">
                                  AJU:{' '}
                                  <span
                                    className={
                                      a.ajuNo
                                        ? 'text-success font-semibold'
                                        : 'text-light-error font-semibold'
                                    }
                                  >
                                    {a.ajuNo || t.traceability.missingAjuLabel}
                                  </span>
                                  {a.poNo ? ` · PO: ${a.poNo}` : ''}
                                  {a.matDoc101 ? ` · GR: ${a.matDoc101}` : ''}
                                  {a.supplierName ? ` · ${a.supplierName}` : ''}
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

        {/* Tab 2: WMS Lot <-> Original Lot <-> No. AJU Ledger with Inline Mapping */}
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
                    {t.traceability.colWasteAllocated}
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
                      colSpan={7}
                      className="px-3 py-8 text-center text-light-on-surface-variant"
                    >
                      -
                    </td>
                  </tr>
                ) : (
                  filteredLots.map(({ lot, consumedKg, remainingKg }) => {
                    const isEditing = editingLotId === lot.id;
                    return (
                      <tr
                        key={lot.id}
                        className="hover:bg-light-surface-container-low transition-colors duration-state-change align-top"
                      >
                        <td className="px-3 py-2.5 font-mono text-mono-sm">
                          <div className="font-semibold text-light-primary">
                            WMS: {lot.wmsLot}
                          </div>
                          <div className="text-light-on-surface">
                            Orig: {lot.originalLot}
                          </div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            {lot.receivedDate}
                            {lot.matDoc101 ? ` · GR: ${lot.matDoc101}` : ''}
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
                                AJU:{' '}
                                <span
                                  className={
                                    lot.ajuNo
                                      ? 'font-semibold text-success'
                                      : 'font-semibold text-light-error'
                                  }
                                >
                                  {lot.ajuNo || t.traceability.unmappedAjuLabel}
                                </span>
                              </div>
                              {(lot.poNo || lot.blNo) && (
                                <div className="font-mono text-label-sm text-light-on-surface-variant">
                                  {[lot.poNo ? `PO ${lot.poNo}` : '', lot.blNo ? `BL ${lot.blNo}` : '']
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

                        <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums text-light-secondary whitespace-nowrap">
                          {consumedKg.toLocaleString('id-ID')} kg
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                          {remainingKg.toLocaleString('id-ID')} kg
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
      </section>
    </div>
  );
}
