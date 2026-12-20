import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  BookOpen,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FileSpreadsheet,
  FlaskConical,
  GitBranch,
  Link2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SecondaryNtmTraceabilityPanel } from '../components/SecondaryNtmTraceabilityPanel';
import { useWms } from '../context/WmsContext';
import { canViewBom, INITIAL_WASTE_RECORDS } from '../data/initialData';
import { FinishProductBomTarget, ProcessStage, WasteRecord } from '../types/wms';
import { SAP_FINISH_GOOD_BOM_MAP } from '../data/secondarySapBoms';
import {
  computeSlocBalances,
  exportToCsv,
  formatNowTimestamp,
  isDustCategoryItem,
} from '../utils/barcode';
import {
  computeWasteCodeSummaries,
  CUTRAG_BOM_BASE_KG,
  CUTRAG_FG_CODE,
  CUTRAG_HIERARCHICAL_BOM,
  CUTRAG_SAP_BOM_ROWS,
  deriveWasteEntriesFromHierarchy,
  downloadSampleBom10000214A0Excel,
  parseBomWorkbookWithHierarchy,
  SECONDARY_10000214A0_FG_CODE,
  SECONDARY_10000214A0_FG_NAME,
  SECONDARY_10000214A0_HIERARCHICAL_BOM,
} from '../utils/bomParser';
import {
  downloadDustTemplate,
  extractBoxSeqFromDustBarcode,
  parseDustWorkbook,
} from '../utils/dustParser';
import {
  calcDaysAge,
  computeFifoTraceability,
  computeTobaccoMassBalance,
  searchTobaccoAuditChain,
} from '../utils/fifoTraceability';
import {
  downloadUnifiedItInventoryBzWorkbook,
  ItInventoryBzExportInput,
  parseItInventoryBzWorkbook,
} from '../utils/itInventoryBz';
import {
  downloadSecondaryBomTemplate,
  downloadSecondaryGrTemplate,
  parseSecondaryBomWorkbook,
  parseSecondaryGrBzBuffer,
} from '../utils/secondaryBomParser';

function normalizeHeader(h: string): string {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]/g, '');
}

function pickColumnValue(
  row: Record<string, unknown>,
  candidates: string[]
): string {
  const entries = Object.entries(row);
  for (const c of candidates) {
    for (const [k, v] of entries) {
      const norm = normalizeHeader(k);
      if (norm === c) {
        const val = String(v ?? '').trim();
        if (val) return val;
      }
    }
  }
  for (const c of candidates) {
    for (const [k, v] of entries) {
      const norm = normalizeHeader(k);
      if (norm.includes(c)) {
        const val = String(v ?? '').trim();
        if (val) return val;
      }
    }
  }
  return '';
}

function parseExcelDate(val: unknown): string {
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(
      d.getUTCDate()
    )}`;
  }
  const s = String(val ?? '').trim();
  const slashMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const [, m, d, y] = slashMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return s || formatNowTimestamp().slice(0, 10);
}

function parseFlexibleQty(val: unknown): number {
  if (typeof val === 'number') return val;
  let cleaned = String(val ?? '')
    .trim()
    .replace(/\s*(kg|sh|pcs)$/i, '')
    .trim();
  if (!cleaned) return NaN;
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf('.') > cleaned.lastIndexOf(',')) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    }
  } else if (hasComma) {
    if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(',', '.');
    }
  }
  return Number(cleaned);
}

export function TraceabilityFifoPage() {
  const {
    currentUser,
    activeWorkspace,
    items,
    grades,
    references,
    transactions,
    wasteRecords,
    wasteBoms,
    bomHierarchy,
    secondaryBoms,
    secondaryGrRecords,
    finishProductCatalog,
    bomUploadMeta,
    ntmWasteRecords,
    interfaceSettings,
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
    syncSapSecondaryBoms,
    t,
  } = useWms();

  const isAdmin = currentUser?.role === 'ADMIN';
  const showBom = canViewBom(currentUser);
  const isViewer = currentUser?.role === 'VIEWER';

  const [traceMode, setTraceMode] = useState<'tobacco' | 'ntm'>('tobacco');

  useEffect(() => {
    setStageFilter('ALL');
  }, [activeWorkspace]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dustFileInputRef = useRef<HTMLInputElement>(null);
  const bomFileInputRef = useRef<HTMLInputElement>(null);
  const secBomFileInputRef = useRef<HTMLInputElement>(null);
  const secGrFileInputRef = useRef<HTMLInputElement>(null);
  const targetUploadFgRef = useRef<{ fgCode: string; fgName: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [pendingClearTarget, setPendingClearTarget] = useState<
    'secBom' | 'secGr' | 'wasteBom' | 'wasteRecords' | null
  >(null);
  const [search, setSearch] = useState('');
  const [itemFilter, setItemFilter] = useState('');
  const [docFilter, setDocFilter] = useState('');
  const [cropYearFilter, setCropYearFilter] = useState('');
  const [stageFilter, setStageFilter] = useState<'ALL' | ProcessStage>('ALL');
  const [bomWasteFilter, setBomWasteFilter] = useState('');
  const [bomFgFilter, setBomFgFilter] = useState('');
  const [bomViewTab, setBomViewTab] = useState<
    'registry' | 'hierarchy' | 'waste-rules' | 'secondary-bom' | 'secondary-gr'
  >('registry');
  const [regStatusFilter, setRegStatusFilter] = useState<'ALL' | 'UPLOADED' | 'MISSING'>('ALL');
  const [regStageFilter, setRegStageFilter] = useState<'ALL' | ProcessStage>('ALL');
  const [regSearch, setRegSearch] = useState('');
  const [newTargetFgCode, setNewTargetFgCode] = useState('');
  const [newTargetFgName, setNewTargetFgName] = useState('');
  const [newTargetStage, setNewTargetStage] = useState<ProcessStage>('SECONDARY');
  const [newTargetCutRag, setNewTargetCutRag] = useState('');
  const [bomLevelFilter, setBomLevelFilter] = useState('');
  const [bomHierarchySource, setBomHierarchySource] = useState<'active' | 'sample-10000214A0'>('active');
  const [showSample10000214A0, setShowSample10000214A0] = useState(false);
  const [sampleLevelFilter, setSampleLevelFilter] = useState('');
  const [sampleTypeFilter, setSampleTypeFilter] = useState('');
  const [bomSimBatchKg, setBomSimBatchKg] = useState('100');
  const [bomWasteSimKg, setBomWasteSimKg] = useState('100');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [bomFeedback, setBomFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [expandedBomRowIds, setExpandedBomRowIds] = useState<Set<string>>(
    () => new Set()
  );
  const [showFormulas, setShowFormulas] = useState(true);
  const [showChainGuide, setShowChainGuide] = useState(true);
  const [inspectorQuery, setInspectorQuery] = useState<string | null>(null);

  const primaryDust8100Kg = useMemo(() => {
    let total = 0;
    for (const item of items) {
      const bal = computeSlocBalances(
        transactions,
        item.code,
        item.stock,
        isDustCategoryItem(item) ? '8100' : '8000'
      ).warehouse8100;
      if (bal > 0) total += bal;
    }
    return Number(total.toFixed(2));
  }, [items, transactions]);

  const monthStats = useMemo(() => {
    const map = new Map<string, { movedLots: number; wasteRows: number }>();
    for (const tx of transactions) {
      if (tx.type === 'MOVE_TO_PRODUCTION' && !tx.reversed) {
        const m = tx.time.slice(0, 7);
        const cur = map.get(m) ?? { movedLots: 0, wasteRows: 0 };
        cur.movedLots += 1;
        map.set(m, cur);
      }
    }
    for (const w of wasteRecords) {
      const m = w.wasteDate.slice(0, 7);
      if (!m) continue;
      const cur = map.get(m) ?? { movedLots: 0, wasteRows: 0 };
      cur.wasteRows += 1;
      map.set(m, cur);
    }
    for (const sg of secondaryGrRecords) {
      const m = sg.prodDate.slice(0, 7);
      if (!m) continue;
      if (!map.has(m)) {
        map.set(m, { movedLots: 0, wasteRows: 0 });
      }
    }
    return map;
  }, [transactions, wasteRecords, secondaryGrRecords]);

  const availableMonths = useMemo(
    () => Array.from(monthStats.keys()).sort((a, b) => b.localeCompare(a)),
    [monthStats]
  );

  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const wasteMonths = wasteRecords
      .map((w) => w.wasteDate.slice(0, 7))
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));
    if (wasteMonths.length > 0) return wasteMonths[0];
    const prodMonths = transactions
      .filter((tx) => tx.type === 'MOVE_TO_PRODUCTION' && !tx.reversed)
      .map((tx) => tx.time.slice(0, 7))
      .sort((a, b) => b.localeCompare(a));
    return prodMonths[0] ?? '';
  });

  const activeMonth = useMemo(() => {
    if (selectedMonth && availableMonths.includes(selectedMonth)) {
      return selectedMonth;
    }
    const firstWithWaste = availableMonths.find(
      (m) => (monthStats.get(m)?.wasteRows ?? 0) > 0
    );
    return firstWithWaste ?? availableMonths[0] ?? '';
  }, [selectedMonth, availableMonths, monthStats]);

  const toggleBomRow = (id: string) => {
    setExpandedBomRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const fifoResult = useMemo(
    () =>
      computeFifoTraceability(
        transactions,
        wasteRecords,
        references,
        grades,
        items,
        wasteBoms,
        activeMonth,
        bomHierarchy,
        secondaryBoms,
        secondaryGrRecords
      ),
    [
      transactions,
      wasteRecords,
      references,
      grades,
      items,
      wasteBoms,
      activeMonth,
      bomHierarchy,
      secondaryBoms,
      secondaryGrRecords,
    ]
  );

  const massBalance = useMemo(
    () => computeTobaccoMassBalance(transactions, items, fifoResult, activeMonth),
    [transactions, items, fifoResult, activeMonth]
  );

  const tobaccoAuditChain = useMemo(
    () =>
      inspectorQuery
        ? searchTobaccoAuditChain(inspectorQuery, transactions, fifoResult)
        : null,
    [inspectorQuery, transactions, fifoResult]
  );

  const distinctBomWasteCodes = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of wasteBoms) {
      if (bomFgFilter && b.finishedGoodCode !== bomFgFilter) continue;
      if (!map.has(b.wasteCode)) {
        map.set(b.wasteCode, b.wasteName);
      }
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [wasteBoms, bomFgFilter]);

  const filterItemOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of distinctBomWasteCodes) {
      map.set(b.code, b.name);
    }
    for (const w of wasteRecords) {
      if (!map.has(w.itemCode)) {
        map.set(w.itemCode, w.itemName);
      }
    }
    for (const item of items) {
      if (!map.has(item.code)) {
        map.set(item.code, item.name);
      }
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [distinctBomWasteCodes, wasteRecords, items]);

  const filteredBomEntries = useMemo(() => {
    return wasteBoms.filter((b) => {
      if (bomFgFilter && b.finishedGoodCode !== bomFgFilter) return false;
      if (bomWasteFilter && b.wasteCode !== bomWasteFilter) return false;
      return true;
    });
  }, [wasteBoms, bomFgFilter, bomWasteFilter]);

  const activeHierarchy = useMemo(
    () =>
      bomHierarchy.length > 0
        ? bomHierarchy
        : wasteBoms.length > 0
        ? CUTRAG_HIERARCHICAL_BOM
        : [],
    [bomHierarchy, wasteBoms.length]
  );

  const bomFgOptions = useMemo(() => {
    const map = new Map<string, string>();
    finishProductCatalog.forEach((f) => map.set(f.fgCode, f.fgName));
    activeHierarchy.forEach((n) => {
      if (n.fgCode && !map.has(n.fgCode)) map.set(n.fgCode, n.fgName || n.fgCode);
    });
    wasteBoms.forEach((b) => {
      if (b.finishedGoodCode && !map.has(b.finishedGoodCode)) {
        map.set(b.finishedGoodCode, b.finishedGoodName || b.finishedGoodCode);
      }
    });
    secondaryBoms.forEach((sb) => {
      if (sb.fgCode && !map.has(sb.fgCode)) map.set(sb.fgCode, sb.fgName || sb.fgCode);
    });
    return Array.from(map.entries()).map(([fgCode, fgName]) => ({ fgCode, fgName }));
  }, [finishProductCatalog, activeHierarchy, wasteBoms, secondaryBoms]);

  const fgBomRegistryRows = useMemo(() => {
    const catalogMap = new Map<string, FinishProductBomTarget>();
    finishProductCatalog.forEach((c) => catalogMap.set(c.fgCode, c));

    const allCodes = new Set<string>();
    finishProductCatalog.forEach((c) => allCodes.add(c.fgCode));
    activeHierarchy.forEach((n) => n.fgCode && allCodes.add(n.fgCode));
    wasteBoms.forEach((b) => b.finishedGoodCode && allCodes.add(b.finishedGoodCode));
    secondaryBoms.forEach((sb) => sb.fgCode && allCodes.add(sb.fgCode));
    secondaryGrRecords.forEach((sg) => sg.fgCode && allCodes.add(sg.fgCode));
    wasteRecords.forEach((w) => w.finishedGoodCode && allCodes.add(w.finishedGoodCode));
    ntmWasteRecords.forEach((nw) => nw.fgCode && allCodes.add(nw.fgCode));

    return Array.from(allCodes)
      .map((fgCode) => {
        const cat = catalogMap.get(fgCode);
        const hierNodes = activeHierarchy.filter((n) => n.fgCode === fgCode);
        const wasteRules = wasteBoms.filter((b) => b.finishedGoodCode === fgCode);
        const secLinks = secondaryBoms.filter((sb) => sb.fgCode === fgCode);
        const grMatches = secondaryGrRecords.filter((sg) => sg.fgCode === fgCode);
        const isUploaded =
          hierNodes.length > 0 || wasteRules.length > 0 || secLinks.length > 0;
        const meta = bomUploadMeta[fgCode];

        const fgName =
          cat?.fgName ||
          hierNodes[0]?.fgName ||
          wasteRules[0]?.finishedGoodName ||
          secLinks[0]?.fgName ||
          grMatches[0]?.fgName ||
          ntmWasteRecords.find((nw) => nw.fgCode === fgCode)?.fgName ||
          fgCode;

        const inferredStage: ProcessStage =
          cat?.stage ||
          (secLinks.length > 0 ||
          grMatches.length > 0 ||
          hierNodes.some(
            (n) =>
              n.description.toUpperCase().includes('HARD PACK') ||
              n.description.toUpperCase().includes('FILTER')
          )
            ? 'SECONDARY'
            : fgCode.startsWith('100005')
            ? 'PRIMARY'
            : 'SECONDARY');

        const cutRagRef =
          cat?.cutRagCode ||
          secLinks.map((s) => s.cutRagCode).find(Boolean) ||
          hierNodes.find(
            (n) =>
              n.level === 1 &&
              !n.isGroupHeader &&
              (n.description.toUpperCase().includes('CUT-RAG') ||
                n.description.toUpperCase().includes('CUTRAG'))
          )?.componentCode ||
          '';

        const wasteCodesCount = new Set([
          ...wasteRules.map((r) => r.wasteCode),
          ...secLinks.map((s) => s.wasteCode),
        ]).size;

        return {
          fgCode,
          fgName,
          stage: inferredStage,
          cutRagRef,
          uom: cat?.uom || (inferredStage === 'PRIMARY' ? 'KG' : 'BOX'),
          notes: cat?.notes,
          inCatalog: Boolean(cat),
          isUploaded,
          hierCount: hierNodes.length,
          wasteRulesCount: wasteRules.length,
          secLinksCount: secLinks.length,
          wasteCodesCount,
          meta,
        };
      })
      .sort((a, b) => {
        if (a.isUploaded !== b.isUploaded) return a.isUploaded ? 1 : -1;
        return a.fgCode.localeCompare(b.fgCode);
      });
  }, [
    finishProductCatalog,
    activeHierarchy,
    wasteBoms,
    secondaryBoms,
    secondaryGrRecords,
    wasteRecords,
    ntmWasteRecords,
    bomUploadMeta,
  ]);

  const filteredRegistryRows = useMemo(() => {
    const q = regSearch.toLowerCase().trim();
    return fgBomRegistryRows.filter((row) => {
      if (regStatusFilter === 'UPLOADED' && !row.isUploaded) return false;
      if (regStatusFilter === 'MISSING' && row.isUploaded) return false;
      if (regStageFilter !== 'ALL' && row.stage !== regStageFilter) return false;
      if (
        q &&
        !row.fgCode.toLowerCase().includes(q) &&
        !row.fgName.toLowerCase().includes(q) &&
        !row.cutRagRef.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [fgBomRegistryRows, regStatusFilter, regStageFilter, regSearch]);

  const registrySummary = useMemo(() => {
    const total = fgBomRegistryRows.length;
    const uploaded = fgBomRegistryRows.filter((r) => r.isUploaded).length;
    return {
      total,
      uploaded,
      missing: total - uploaded,
    };
  }, [fgBomRegistryRows]);

  const displayedAdminHierarchy = useMemo(() => {
    if (bomHierarchySource === 'sample-10000214A0') {
      return SECONDARY_10000214A0_HIERARCHICAL_BOM;
    }
    if (!bomFgFilter) return activeHierarchy;
    return activeHierarchy.filter((n) => n.fgCode === bomFgFilter);
  }, [bomHierarchySource, activeHierarchy, bomFgFilter]);

  const bomLevels = useMemo(() => {
    const set = new Set<number>();
    for (const n of displayedAdminHierarchy) {
      set.add(n.level);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [displayedAdminHierarchy]);

  const filteredBomHierarchy = useMemo(() => {
    if (!bomLevelFilter) return displayedAdminHierarchy;
    const lvl = Number(bomLevelFilter);
    return displayedAdminHierarchy.filter((n) => n.level === lvl);
  }, [displayedAdminHierarchy, bomLevelFilter]);

  const filteredSecondaryBoms = useMemo(() => {
    if (!bomFgFilter) return secondaryBoms;
    return secondaryBoms.filter((sb) => sb.fgCode === bomFgFilter);
  }, [secondaryBoms, bomFgFilter]);

  const filteredSample10000214A0 = useMemo(() => {
    return SECONDARY_10000214A0_HIERARCHICAL_BOM.filter((n) => {
      if (sampleLevelFilter && n.level !== Number(sampleLevelFilter)) return false;
      if (sampleTypeFilter && n.nodeType !== sampleTypeFilter) return false;
      return true;
    });
  }, [sampleLevelFilter, sampleTypeFilter]);

  const simBatchKgNum = useMemo(() => {
    const n = Number(bomSimBatchKg);
    return Number.isFinite(n) && n > 0 ? n : CUTRAG_BOM_BASE_KG;
  }, [bomSimBatchKg]);

  const simWasteKgNum = useMemo(() => {
    const n = Number(bomWasteSimKg);
    return Number.isFinite(n) && n > 0 ? n : 100;
  }, [bomWasteSimKg]);

  const wasteCodeSummaries = useMemo(
    () =>
      computeWasteCodeSummaries(
        bomFgFilter
          ? activeHierarchy.filter((n) => n.fgCode === bomFgFilter)
          : activeHierarchy,
        filteredBomEntries
      ),
    [activeHierarchy, bomFgFilter, filteredBomEntries]
  );

  const availableDocs = useMemo(() => {
    const set = new Set<string>();
    for (const lot of fifoResult.lotSummaries) {
      lot.poNumbers.forEach((po) => set.add(po));
      lot.ajuNumbers.forEach((aju) => set.add(aju));
    }
    return Array.from(set).sort();
  }, [fifoResult.lotSummaries]);

  const availableCropYears = useMemo(() => {
    const set = new Set<string>();
    for (const lot of fifoResult.lotSummaries) {
      if (lot.cropYear && lot.cropYear !== '-') set.add(lot.cropYear);
    }
    for (const row of fifoResult.traceRows) {
      if (row.waste.cropYearRef && row.waste.cropYearRef !== '-') {
        set.add(row.waste.cropYearRef);
      }
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [fifoResult.lotSummaries, fifoResult.traceRows]);

  const filteredTraceRows = useMemo(() => {
    const q = search.toLowerCase().trim();
    return fifoResult.traceRows.filter((row) => {
      const matchStage =
        stageFilter === 'ALL' || row.processStage === stageFilter;
      const matchItem =
        !itemFilter ||
        row.waste.itemCode === itemFilter ||
        Boolean(
          row.bomBreakdown?.some((b) => b.sourceItemCode === itemFilter)
        );
      const matchDoc =
        !docFilter ||
        row.waste.poRef === docFilter ||
        row.waste.ajuRef === docFilter ||
        row.allocations.some(
          (a) =>
            a.poNumbers.includes(docFilter) || a.ajuNumbers.includes(docFilter)
        );
      const matchCropYear =
        !cropYearFilter ||
        row.waste.cropYearRef === cropYearFilter ||
        row.allocations.some((a) => a.cropYear === cropYearFilter);
      const matchQ =
        !q ||
        row.waste.itemCode.toLowerCase().includes(q) ||
        row.waste.itemName.toLowerCase().includes(q) ||
        row.waste.batchRef.toLowerCase().includes(q) ||
        (row.waste.lotIdRef ?? '').toLowerCase().includes(q) ||
        row.waste.lineOrReason.toLowerCase().includes(q) ||
        (row.waste.poRef ?? '').toLowerCase().includes(q) ||
        (row.waste.ajuRef ?? '').toLowerCase().includes(q) ||
        (row.waste.cropYearRef ?? '').toLowerCase().includes(q) ||
        (row.waste.finishedGoodCode ?? '').toLowerCase().includes(q) ||
        (row.waste.finishedGoodName ?? '').toLowerCase().includes(q) ||
        (row.waste.cutRagCodeRef ?? '').toLowerCase().includes(q) ||
        (row.waste.ppgNoRef ?? '').toLowerCase().includes(q) ||
        Boolean(
          row.secondaryLinks?.some(
            (sl) =>
              sl.fgCode.toLowerCase().includes(q) ||
              sl.fgName.toLowerCase().includes(q) ||
              sl.viaCutRagCode.toLowerCase().includes(q) ||
              (sl.viaPrimaryPpgNo ?? '').toLowerCase().includes(q)
          )
        ) ||
        Boolean(
          row.bomBreakdown?.some(
            (b) =>
              b.sourceItemCode.toLowerCase().includes(q) ||
              b.sourceItemName.toLowerCase().includes(q) ||
              b.processName.toLowerCase().includes(q)
          )
        ) ||
        row.allocations.some(
          (a) =>
            a.itemCode.toLowerCase().includes(q) ||
            a.itemName.toLowerCase().includes(q) ||
            a.batchNo.toLowerCase().includes(q) ||
            a.lotId.toLowerCase().includes(q) ||
            a.barcode.toLowerCase().includes(q) ||
            a.cartonNo.toLowerCase().includes(q) ||
            a.cropYear.toLowerCase().includes(q) ||
            a.originName.toLowerCase().includes(q) ||
            a.supplierName.toLowerCase().includes(q) ||
            a.poNumbers.some((po) => po.toLowerCase().includes(q)) ||
            a.ajuNumbers.some((aju) => aju.toLowerCase().includes(q))
        );
      return matchStage && matchItem && matchDoc && matchCropYear && matchQ;
    });
  }, [
    fifoResult.traceRows,
    stageFilter,
    itemFilter,
    docFilter,
    cropYearFilter,
    search,
  ]);

  const filteredLots = useMemo(() => {
    const q = search.toLowerCase().trim();
    return fifoResult.lotSummaries.filter((lot) => {
      const matchItem = !itemFilter || lot.itemCode === itemFilter;
      const matchDoc =
        !docFilter ||
        lot.poNumbers.includes(docFilter) ||
        lot.ajuNumbers.includes(docFilter);
      const matchCropYear =
        !cropYearFilter || lot.cropYear === cropYearFilter;
      const matchQ =
        !q ||
        lot.itemCode.toLowerCase().includes(q) ||
        lot.itemName.toLowerCase().includes(q) ||
        lot.batchNo.toLowerCase().includes(q) ||
        lot.lotId.toLowerCase().includes(q) ||
        lot.barcode.toLowerCase().includes(q) ||
        lot.cartonNo.toLowerCase().includes(q) ||
        lot.cropYear.toLowerCase().includes(q) ||
        lot.poNumbers.some((po) => po.toLowerCase().includes(q)) ||
        lot.ajuNumbers.some((aju) => aju.toLowerCase().includes(q));
      return matchItem && matchDoc && matchCropYear && matchQ;
    });
  }, [fifoResult.lotSummaries, itemFilter, docFilter, cropYearFilter, search]);

  const resolveItemMatch = (rawItemInput: string) => {
    const clean = rawItemInput.trim().toLowerCase();
    const byCode = items.find((i) => i.code.toLowerCase() === clean);
    if (byCode) return byCode;
    const byName = items.find((i) => i.name.toLowerCase() === clean);
    if (byName) return byName;
    const partial = items.find(
      (i) =>
        clean.includes(i.code.toLowerCase()) ||
        clean.includes(i.name.toLowerCase())
    );
    return partial || null;
  };

  const handleSecondaryDustFile = async (file: File) => {
    setFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsedDust = parseDustWorkbook(buffer);
      const validDust = parsedDust.filter((r) => r.valid);
      if (validDust.length === 0) {
        setFeedback({ ok: false, text: t.traceability.secDustInvalidOrEmpty });
        return;
      }
      const uploadedAt = formatNowTimestamp();
      const linkedWasteRows: WasteRecord[] = validDust.map((row, idx) => {
        const refDate = row.endDate || row.packingDate || uploadedAt.slice(0, 10);
        const boxSeq = row.isActualPeriod
          ? 'ACT'
          : extractBoxSeqFromDustBarcode(row.barcodeId);
        const packCompact = refDate.replace(/-/g, '').slice(2, 8) || '261210';
        const lotIdRef = row.isActualPeriod
          ? `DST-SEC-${packCompact}`
          : `DST-${packCompact}-${boxSeq}`;
        return {
          id: `sec-dust-${Date.now()}-${idx}`,
          wasteDate: refDate,
          itemCode: row.materialId,
          itemName: row.materialName,
          wasteQty: row.weight,
          lineOrReason: `Secondary Dust (${row.materialType}) → Connect Primary SLOC 8100`,
          batchRef: row.barcodeId,
          lotIdRef,
          processStage: 'SECONDARY',
          cutRagCodeRef: CUTRAG_FG_CODE,
          uploadedAt,
          sourceFile: file.name,
        };
      });

      const res = connectSecondaryDustRecords(validDust, linkedWasteRows, file.name);
      const latestMonth = linkedWasteRows
        .map((r) => r.wasteDate.slice(0, 7))
        .filter(Boolean)
        .sort((a, b) => b.localeCompare(a))[0];
      if (res.ok && latestMonth) {
        setSelectedMonth(latestMonth);
      }
      setFeedback({ ok: res.ok, text: res.message });
    } catch {
      setFeedback({ ok: false, text: t.traceability.uploadErrorParse });
    }
  };

  const handleFile = async (file: File) => {
    setFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const uploadedAt = formatNowTimestamp();
      const bz = parseItInventoryBzWorkbook(buffer);
      if (bz.isBzFormat && bz.rows.length > 0) {
        const wasteRows = bz.rows.filter((r) => r.flowKind === 'WASTE_PROD');
        const sourceRows = wasteRows.length > 0 ? wasteRows : bz.rows;
        const bzRecords: WasteRecord[] = [];
        sourceRows.forEach((row, idx) => {
          const rawCode = row.material.trim();
          const rawDesc = row.materialDesc.trim();
          const qtyNum = row.effectiveQty;
          if ((!rawCode && !rawDesc) || !Number.isFinite(qtyNum) || qtyNum <= 0) return;

          const matchedItem =
            resolveItemMatch(rawCode) || (rawDesc ? resolveItemMatch(rawDesc) : null);
          const matchedBom = !matchedItem
            ? wasteBoms.find(
                (b) =>
                  b.wasteCode.toLowerCase() === rawCode.toLowerCase() ||
                  (rawDesc && b.wasteName.toLowerCase() === rawDesc.toLowerCase())
              )
            : null;
          const itemCode = matchedItem
            ? matchedItem.code
            : matchedBom
            ? matchedBom.wasteCode
            : rawCode || rawDesc;
          const itemName = matchedItem
            ? matchedItem.name
            : matchedBom
            ? matchedBom.wasteName
            : rawDesc || rawCode;

          const wasteDate =
            row.postingDate || row.documentDate || row.ifDate || uploadedAt.slice(0, 10);
          const isSec =
            row.toMaterial.startsWith('2') ||
            row.headerText.toUpperCase().includes('SEC') ||
            row.itemText.toUpperCase().includes('SEC');
          const cropYearRef = /^\d{4}$/.test(row.batchNo.trim()) ? row.batchNo.trim() : undefined;

          bzRecords.push({
            id: `${Date.now()}-bz-${idx}`,
            wasteDate,
            itemCode,
            itemName,
            wasteQty: Number(qtyNum.toFixed(3)),
            lineOrReason:
              row.headerText ||
              row.itemText ||
              [row.inOutType, row.customsType, row.location].filter(Boolean).join(' · ') ||
              'SAP Waste BZ',
            batchRef:
              row.matDocument ||
              row.headerText ||
              row.batchNo ||
              `WST-${String(idx + 1).padStart(3, '0')}`,
            lotIdRef: row.toBatch || row.batchNo || undefined,
            cropYearRef,
            poRef: row.purchaseOrder || row.pmOrder || undefined,
            ajuRef: row.regNumber || undefined,
            processStage: isSec ? 'SECONDARY' : 'PRIMARY',
            finishedGoodCode: row.toMaterial.startsWith('2') ? row.toMaterial : undefined,
            cutRagCodeRef: row.toMaterial && !row.toMaterial.startsWith('2') ? row.toMaterial : undefined,
            uploadedAt,
            sourceFile: file.name,
          });
        });

        if (bzRecords.length === 0) {
          setFeedback({ ok: false, text: t.traceability.uploadErrorNoRows });
          return;
        }
        uploadWasteRecords(bzRecords, file.name);
        const uploadedMonths = bzRecords
          .map((r) => r.wasteDate.slice(0, 7))
          .filter(Boolean)
          .sort((a, b) => b.localeCompare(a));
        if (uploadedMonths[0]) {
          setSelectedMonth(uploadedMonths[0]);
        }
        setFeedback({
          ok: true,
          text: t.traceability.uploadSuccess(bzRecords.length, file.name),
        });
        return;
      }

      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setFeedback({ ok: false, text: t.traceability.uploadErrorNoRows });
        return;
      }
      const sheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: '',
      });

      // Auto-detect Secondary Dust Excel when dropped in Secondary workspace
      const firstKeys = rawRows[0] ? Object.keys(rawRows[0]).map(normalizeHeader) : [];
      const looksLikeDustSheet =
        firstKeys.includes('materialid') &&
        (firstKeys.includes('barcodeid') ||
          firstKeys.includes('actualqty') ||
          firstKeys.includes('fromdate'));
      if (looksLikeDustSheet && !firstKeys.includes('wasteqtykg')) {
        await handleSecondaryDustFile(file);
        return;
      }

      const parsedRecords: WasteRecord[] = [];

      rawRows.forEach((row, idx) => {
        const rawCode = pickColumnValue(row, [
          'itemcode',
          'kodeitem',
          'kode',
          'material',
          'item',
          '품목코드',
          '품목',
        ]);
        const rawDesc = pickColumnValue(row, [
          'materialdesc',
          'itemname',
          'namaitem',
          'desc',
          '품목명',
        ]);
        const rawQty = pickColumnValue(row, [
          'wasteqty',
          'qtywaste',
          'beratwaste',
          'qtyinentry',
          'waste',
          'qty',
          'weight',
          'berat',
          '폐기량',
          '수량',
        ]);
        const qtyNum = parseFlexibleQty(rawQty);
        if ((!rawCode && !rawDesc) || Number.isNaN(qtyNum) || qtyNum <= 0) {
          return;
        }

        const matchedItem =
          resolveItemMatch(rawCode) || (rawDesc ? resolveItemMatch(rawDesc) : null);
        const matchedBom = !matchedItem
          ? wasteBoms.find(
              (b) =>
                b.wasteCode.toLowerCase() === rawCode.trim().toLowerCase() ||
                (rawDesc &&
                  b.wasteName.toLowerCase() === rawDesc.trim().toLowerCase())
            )
          : null;
        const itemCode = matchedItem
          ? matchedItem.code
          : matchedBom
          ? matchedBom.wasteCode
          : rawCode.trim() || rawDesc.trim();
        const itemName = matchedItem
          ? matchedItem.name
          : matchedBom
          ? matchedBom.wasteName
          : rawDesc.trim() || rawCode.trim();

        const dateCandidates = [
          'postingdate',
          'documentdate',
          'wastedate',
          'date',
          'tanggal',
          'tgl',
          'waktu',
          '날짜',
        ];
        let rawDateVal: unknown;
        for (const c of dateCandidates) {
          const foundKey = Object.keys(row).find((k) => {
            const norm = normalizeHeader(k);
            return norm === c || norm.includes(c);
          });
          if (foundKey && row[foundKey] !== '' && row[foundKey] !== undefined) {
            rawDateVal = row[foundKey];
            break;
          }
        }
        const wasteDate =
          rawDateVal !== undefined
            ? parseExcelDate(rawDateVal)
            : uploadedAt.slice(0, 10);

        const sapInOut = pickColumnValue(row, ['inouttype', 'movementtype']);
        const sapDocType = pickColumnValue(row, ['type']);
        const lineOrReason =
          pickColumnValue(row, [
            'linereason',
            'line',
            'reason',
            'alasan',
            'keterangan',
            'note',
            '사유',
            '라인',
          ]) ||
          ([sapInOut, sapDocType].filter(Boolean).join(' · ') ||
            'Production Waste');

        const rawBatchNo = pickColumnValue(row, [
          'batchno',
          'sapbatch',
          'nomorbatch',
          'nobatch',
        ]);
        const rawLotId = pickColumnValue(row, [
          'lotid',
          'lotno',
          'idlot',
          'lotidref',
          'lot',
        ]);
        const batchRef =
          pickColumnValue(row, [
            'batchref',
            'matdocument',
            'headertext',
            'blno',
            'ref',
            'doc',
            '참조',
            '배치',
          ]) ||
          rawBatchNo ||
          `WST-${String(idx + 1).padStart(3, '0')}`;

        const poRef = pickColumnValue(row, [
          'pono',
          'nopo',
          'nomorpo',
          'purchaseorder',
          'po',
          '발주',
        ]);
        const ajuRef = pickColumnValue(row, [
          'ajuno',
          'noaju',
          'nomoraju',
          'aju',
          'registrasi',
          'regnumber',
          'regno',
          'noreg',
          'pib',
          '등록',
        ]);
        const cropYearRef =
          pickColumnValue(row, [
            'cropyear',
            'tahunpanen',
            'crop',
            'cy',
            '수확연도',
          ]) || (/^\d{4}$/.test(rawBatchNo) ? rawBatchNo : '');

        const rawStage = pickColumnValue(row, [
          'processstage',
          'stage',
          'proses',
          'tahap',
        ]).toUpperCase();
        const processStage: ProcessStage | undefined =
          rawStage === 'SECONDARY' || rawStage === 'SEC'
            ? 'SECONDARY'
            : rawStage === 'PRIMARY' || rawStage === 'PRI'
            ? 'PRIMARY'
            : undefined;
        const finishedGoodCode = pickColumnValue(row, [
          'fgcode',
          'finishedgoodcode',
          'finishproductcode',
          'fg',
        ]);
        const finishedGoodName = pickColumnValue(row, [
          'fgname',
          'finishedgoodname',
          'finishproductname',
        ]);
        const cutRagCodeRef = pickColumnValue(row, ['cutragcode', 'cutrag']);
        const ppgNoRef = pickColumnValue(row, ['ppgno', 'ppg']);

        parsedRecords.push({
          id: `${Date.now()}-${idx}`,
          wasteDate,
          itemCode,
          itemName,
          wasteQty: qtyNum,
          lineOrReason,
          batchRef,
          lotIdRef: rawLotId || undefined,
          cropYearRef: cropYearRef || undefined,
          poRef: poRef || undefined,
          ajuRef: ajuRef || undefined,
          processStage,
          finishedGoodCode: finishedGoodCode || undefined,
          finishedGoodName: finishedGoodName || undefined,
          cutRagCodeRef: cutRagCodeRef || undefined,
          ppgNoRef: ppgNoRef || undefined,
          uploadedAt,
          sourceFile: file.name,
        });
      });

      if (parsedRecords.length === 0) {
        setFeedback({ ok: false, text: t.traceability.uploadErrorNoRows });
        return;
      }

      uploadWasteRecords(parsedRecords, file.name);
      const uploadedMonths = parsedRecords
        .map((r) => r.wasteDate.slice(0, 7))
        .filter(Boolean)
        .sort((a, b) => b.localeCompare(a));
      if (uploadedMonths[0]) {
        setSelectedMonth(uploadedMonths[0]);
      }
      setFeedback({
        ok: true,
        text: t.traceability.uploadSuccess(parsedRecords.length, file.name),
      });
    } catch {
      setFeedback({ ok: false, text: t.traceability.uploadErrorParse });
    }
  };

  const handleAddFinishProductTarget = () => {
    const res = registerFinishProductTarget({
      fgCode: newTargetFgCode,
      fgName: newTargetFgName,
      stage: newTargetStage,
      cutRagCode: newTargetCutRag.trim() || undefined,
      uom: newTargetStage === 'PRIMARY' ? 'KG' : 'BOX',
    });
    setBomFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setNewTargetFgCode('');
      setNewTargetFgName('');
      setNewTargetCutRag('');
    }
  };

  const handleLoadSample10000214A0 = () => {
    const entries = deriveWasteEntriesFromHierarchy(SECONDARY_10000214A0_HIERARCHICAL_BOM);
    uploadWasteBoms(
      entries,
      'sample_bom_secondary_primary_10000214A0.xlsx',
      SECONDARY_10000214A0_HIERARCHICAL_BOM,
      'merge'
    );
    setBomFgFilter(SECONDARY_10000214A0_FG_CODE);
    setBomHierarchySource('active');
    setBomFeedback({
      ok: true,
      text: t.traceability.bomMergedSuccess(
        [SECONDARY_10000214A0_FG_CODE],
        SECONDARY_10000214A0_HIERARCHICAL_BOM.length,
        'sample_bom_secondary_primary_10000214A0.xlsx'
      ),
    });
  };

  const handleBomFile = async (file: File) => {
    setBomFeedback(null);
    const targetOverride = targetUploadFgRef.current;
    targetUploadFgRef.current = null;
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setBomFeedback({ ok: false, text: t.traceability.bomUploadError });
        return;
      }
      const sheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: '',
      });
      const firstKeys = rawRows[0] ? Object.keys(rawRows[0]).map(normalizeHeader) : [];
      const looksLikeFlatSecondaryBom =
        firstKeys.some((k) => k === 'cutragcode' || k === 'cutrag') &&
        firstKeys.some((k) => k === 'wastecode' || k === 'kodewaste') &&
        !firstKeys.includes('level');

      if (looksLikeFlatSecondaryBom) {
        const secRaw = targetOverride
          ? rawRows.map((r) => ({
              FG_Code: targetOverride.fgCode,
              FG_Name: targetOverride.fgName,
              ...r,
            }))
          : rawRows;
        const secEntries = parseSecondaryBomWorkbook(secRaw);
        if (secEntries.length === 0) {
          setBomFeedback({ ok: false, text: t.traceability.secBomError });
          return;
        }
        uploadSecondaryBoms(secEntries, file.name, 'merge');
        const uploadedFgs = Array.from(new Set(secEntries.map((s) => s.fgCode)));
        if (uploadedFgs.length === 1) {
          setBomFgFilter(uploadedFgs[0]);
        }
        setBomFeedback({
          ok: true,
          text: t.traceability.bomMergedSuccess(
            uploadedFgs,
            secEntries.length,
            file.name
          ),
        });
        return;
      }

      if (!interfaceSettings.sap.enabled || !interfaceSettings.sap.allowBomCs12Import) {
        setBomFeedback({ ok: false, text: t.messages.interfaceBomCs12Disabled });
        return;
      }

      const { entries, hierarchy } = parseBomWorkbookWithHierarchy(
        rawRows,
        targetOverride?.fgCode,
        targetOverride?.fgName
      );
      if (entries.length === 0 && hierarchy.length === 0) {
        setBomFeedback({ ok: false, text: t.traceability.bomUploadError });
        return;
      }
      uploadWasteBoms(
        entries,
        file.name,
        hierarchy.length > 0 ? hierarchy : undefined,
        'merge'
      );
      const uploadedFgs = Array.from(
        new Set([
          ...hierarchy.map((n) => n.fgCode),
          ...entries.map((e) => e.finishedGoodCode),
        ])
      ).filter(Boolean);
      if (uploadedFgs.length === 1) {
        setBomFgFilter(uploadedFgs[0]);
        setBomHierarchySource('active');
      }
      setBomFeedback({
        ok: true,
        text: t.traceability.bomMergedSuccess(
          uploadedFgs.length > 0 ? uploadedFgs : [targetOverride?.fgCode || CUTRAG_FG_CODE],
          hierarchy.length > 0 ? hierarchy.length : entries.length,
          file.name
        ),
      });
    } catch {
      setBomFeedback({ ok: false, text: t.traceability.bomUploadError });
    }
  };

  const handleSecBomFile = async (file: File) => {
    setBomFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setBomFeedback({ ok: false, text: t.traceability.secBomError });
        return;
      }
      const sheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: '',
      });
      const entries = parseSecondaryBomWorkbook(rawRows);
      if (entries.length === 0) {
        setBomFeedback({ ok: false, text: t.traceability.secBomError });
        return;
      }
      uploadSecondaryBoms(entries, file.name, 'merge');
      const distinctFgs = Array.from(new Set(entries.map((b) => b.fgCode)));
      if (distinctFgs.length === 1) {
        setBomFgFilter(distinctFgs[0]);
      }
      setBomViewTab('secondary-bom');
      setBomFeedback({
        ok: true,
        text: t.traceability.secBomSuccess(
          entries.length,
          distinctFgs.length,
          file.name
        ),
      });
    } catch {
      setBomFeedback({ ok: false, text: t.traceability.secBomError });
    }
  };

  const handleSecGrFile = async (file: File) => {
    setBomFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const records = parseSecondaryGrBzBuffer(buffer, file.name);
      if (records.length === 0) {
        setBomFeedback({ ok: false, text: t.traceability.secBomError });
        return;
      }
      uploadSecondaryGrRecords(records, file.name);
      if (isAdmin) {
        setBomViewTab('secondary-gr');
      }
      const latestMonth = records
        .map((r) => r.prodDate.slice(0, 7))
        .filter(Boolean)
        .sort((a, b) => b.localeCompare(a))[0];
      if (latestMonth) {
        setSelectedMonth(latestMonth);
      }
      setBomFeedback({
        ok: true,
        text: t.traceability.secGrSuccess(records.length, file.name),
      });
    } catch {
      setBomFeedback({ ok: false, text: t.traceability.secBomError });
    }
  };

  const handleDownloadBomTemplate = () => {
    const hierarchyRows = activeHierarchy.map((n) => ({
      FG_Code: n.fgCode,
      Level: n.level,
      Parent_Code: n.parentCode,
      Parent_Desc: n.parentDesc,
      Component_Number: n.componentCode,
      Object_Description: n.description,
      Comp_Qty_Per_100Kg: n.compQtyPer100Kg,
      UoM: n.uom,
      Ratio_Per_100Kg_Pct: n.ratioPer100KgPct,
      Share_In_Parent_Pct: n.shareInParentPct,
      Type: n.nodeType,
    }));
    const flatRows = wasteBoms.map((b) => ({
      Finished_Good_Code: b.finishedGoodCode,
      Finished_Good_Name: b.finishedGoodName,
      Waste_Code: b.wasteCode,
      Waste_Name: b.wasteName,
      Level: b.level ?? '-',
      Parent_Code: b.parentCode ?? '-',
      Process_Name: b.processName,
      Source_Item_Code: b.sourceItemCode,
      Source_Item_Name: b.sourceItemName,
      Qty_Per_100Kg: b.bomQty,
      UoM: b.uom ?? 'KG',
      Ratio_Per_100Kg_Pct: b.ratioPer100KgPct ?? b.bomQty,
      Share_Pct: Number((b.shareRatio * 100).toFixed(2)),
    }));
    const wsSap = XLSX.utils.json_to_sheet(CUTRAG_SAP_BOM_ROWS);
    const wsHier = XLSX.utils.json_to_sheet(hierarchyRows);
    const wsFlat = XLSX.utils.json_to_sheet(flatRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsSap, `SAP_BOM_${CUTRAG_FG_CODE}`);
    XLSX.utils.book_append_sheet(wb, wsHier, 'Hierarchy_Per_100Kg');
    XLSX.utils.book_append_sheet(wb, wsFlat, 'Waste_FIFO_Rules');
    XLSX.writeFile(wb, `template_bom_cutrag_${CUTRAG_FG_CODE}.xlsx`);
  };

  const handleDownloadTemplate = () => {
    const bzWasteSampleRows: ItInventoryBzExportInput[] = [
      {
        matDocument: '4958010011',
        docYear: '2026',
        documentDate: '2026-12-06',
        postingDate: '2026-12-06',
        entryDate: '2026-12-06',
        enteredBy: 'SAP_PP',
        headerText: 'Batch Des W1 2026-12 · Cutrag Final Mixing',
        docItem: '1',
        movementType: '531',
        inOutType: 'WASTE_PROD',
        material: '1000053817',
        materialDesc: 'MIDSRC(SW)',
        valClass: '7900',
        plant: '1ID4',
        location: '8100',
        batchNo: 'B-261206-CT',
        debitCredit: 'S',
        unit: 'KG',
        qtyBase: 15,
        qtyInEntry: 15,
        unitOfEntry: 'KG',
        pmOrder: 'P261204',
        itemText: 'Cutrag Final Mixing Waste (PRIMARY)',
        toMaterial: '1000051968',
        toSloc: '8100',
        toBatch: 'LOT-WST-53817',
      },
      {
        matDocument: '4958010012',
        docYear: '2026',
        documentDate: '2026-12-06',
        postingDate: '2026-12-06',
        entryDate: '2026-12-06',
        enteredBy: 'SAP_PP',
        headerText: 'Secondary Maker · ESSE CHANGE DOUBLE 20S',
        docItem: '1',
        movementType: '531',
        inOutType: 'WASTE_PROD',
        material: '1000053817',
        materialDesc: 'MIDSRC(SW)',
        valClass: '7900',
        plant: '1ID4',
        location: '8100',
        batchNo: 'S261205A',
        debitCredit: 'S',
        unit: 'KG',
        qtyBase: 12.4,
        qtyInEntry: 12.4,
        unitOfEntry: 'KG',
        pmOrder: 'P261204',
        itemText: 'Secondary Maker Waste (SECONDARY)',
        toMaterial: '2000081001',
        toSloc: '8100',
        toBatch: 'LOT-SEC-2612-53817',
      },
      {
        matDocument: '4958010013',
        docYear: '2026',
        documentDate: '2026-12-07',
        postingDate: '2026-12-07',
        entryDate: '2026-12-07',
        enteredBy: 'SAP_PP',
        headerText: 'Batch Des W1 2026-12 · DIET Expanded Tobacco',
        docItem: '1',
        movementType: '531',
        inOutType: 'WASTE_PROD',
        material: '1000058337',
        materialDesc: 'MIDSCE',
        valClass: '7900',
        plant: '1ID4',
        location: '8100',
        batchNo: 'B-261207-DT',
        debitCredit: 'S',
        unit: 'KG',
        qtyBase: 7.8,
        qtyInEntry: 7.8,
        unitOfEntry: 'KG',
        itemText: 'DIET Waste (PRIMARY)',
        toMaterial: '1000052067',
        toSloc: '8100',
        toBatch: 'LOT-WST-58337',
      },
      {
        matDocument: '4958010014',
        docYear: '2026',
        documentDate: '2026-12-07',
        postingDate: '2026-12-07',
        entryDate: '2026-12-07',
        enteredBy: 'SAP_PP',
        headerText: 'Batch Des W1 2026-12 · Primary Prep (Lamina/DIET/Toast)',
        docItem: '1',
        movementType: '531',
        inOutType: 'WASTE_PROD',
        material: '1000056426',
        materialDesc: 'MIDP2',
        valClass: '7900',
        plant: '1ID4',
        location: '8100',
        batchNo: 'B-261207-P2',
        debitCredit: 'S',
        unit: 'KG',
        qtyBase: 78.15,
        qtyInEntry: 78.15,
        unitOfEntry: 'KG',
        itemText: 'Primary Prep Dust (PRIMARY)',
        toMaterial: '1000051968',
        toSloc: '8100',
        toBatch: 'LOT-WST-56426',
      },
      {
        matDocument: '4958010015',
        docYear: '2026',
        documentDate: '2026-09-18',
        postingDate: '2026-09-18',
        entryDate: '2026-09-18',
        enteredBy: 'SAP_PP',
        headerText: 'Blending Primary 2 · Reclaimed Tobacco CY 2024',
        docItem: '1',
        customsType: 'BC 2.3',
        regNumber: '006837',
        movementType: '531',
        inOutType: 'WASTE_PROD',
        material: '1000001183',
        materialDesc: 'FPTBAO',
        valClass: '3000',
        plant: '1ID4',
        location: '8100',
        batchNo: '2024',
        debitCredit: 'S',
        unit: 'KG',
        qtyBase: 950,
        qtyInEntry: 950,
        unitOfEntry: 'KG',
        purchaseOrder: '4600035963',
        toSloc: '8100',
        toBatch: 'LOT-000118',
      },
    ];
    const sapRefRows = [
      {
        'Mat.Document': '5003382299',
        'Document date': '7/15/2026',
        'B/L No.': 'BL2606000056',
        Type: 'BC 2.3',
        'Reg.Number': '005427',
        'Movement Type': 'GR_PUR',
        'In/Out Type': 'GR_PUR',
        Material: '1000001157',
        'Material Desc.': 'OGRKAV',
        'Batch No': '2024',
        Vendor: '2302970 KTNG',
        'Qty in entry': '4,200.000 KG',
        'Purchase order': '4600035094',
      },
      {
        'Mat.Document': '5003396223',
        'Document date': '7/24/2026',
        'B/L No.': 'BL2606000104',
        Type: 'BC 2.3',
        'Reg.Number': '005835',
        'Movement Type': 'GR_PUR',
        'In/Out Type': 'GR_PUR',
        Material: '1000001274',
        'Material Desc.': 'DPHMRR',
        'Batch No': '2024',
        Vendor: '2302970 KTNG',
        'Qty in entry': '3,780.000 KG',
        'Purchase order': '4600035463',
      },
      {
        'Mat.Document': '5003453562',
        'Document date': '8/31/2026',
        'B/L No.': 'BL2607000069',
        Type: 'BC 2.3',
        'Reg.Number': '006837',
        'Movement Type': 'GR_PUR',
        'In/Out Type': 'GR_PUR',
        Material: '1000001183',
        'Material Desc.': 'FPTBAO',
        'Batch No': '2024',
        Vendor: '2302970 KTNG',
        'Qty in entry': '4,000.000 KG',
        'Purchase order': '4600035963',
      },
    ];
    downloadUnifiedItInventoryBzWorkbook(
      'template_it_inventory_bz_waste_fifo.xlsx',
      'SAP_IT_Inventory_BZ',
      bzWasteSampleRows,
      [{ name: 'SAP_GR_Reference', rows: sapRefRows }]
    );
  };

  const handleLoadSample = () => {
    const now = formatNowTimestamp();
    const samples: WasteRecord[] = INITIAL_WASTE_RECORDS.map((rec) => ({
      ...rec,
      uploadedAt: now,
    }));
    uploadWasteRecords(samples, 'sap_bom_waste_oct_dec_2026.xlsx');
    setSelectedMonth('2026-12');
    setFeedback({ ok: true, text: t.traceability.sampleLoaded });
  };

  const handleExportTraceCsv = () => {
    const rows: (string | number)[][] = [];
    for (const r of filteredTraceRows) {
      const secFgLabel =
        r.secondaryLinks && r.secondaryLinks.length > 0
          ? r.secondaryLinks.map((s) => `${s.fgCode} (${s.fgName})`).join('; ')
          : r.waste.finishedGoodCode || '-';
      const secViaCutRag =
        r.secondaryLinks && r.secondaryLinks.length > 0
          ? r.secondaryLinks
              .map(
                (s) =>
                  `${s.viaCutRagCode}${s.viaPrimaryPpgNo ? ` / PPG ${s.viaPrimaryPpgNo}` : ''}`
              )
              .join('; ')
          : r.waste.cutRagCodeRef || '-';

      if (r.allocations.length === 0) {
        const baseRow: (string | number)[] = [
          r.waste.wasteDate,
          r.processStage,
          secFgLabel,
          secViaCutRag,
          r.waste.batchRef,
          r.waste.lotIdRef || '-',
          r.waste.itemCode,
          r.waste.itemName,
          r.waste.cropYearRef || '-',
          r.waste.wasteQty,
        ];
        if (isAdmin) {
          baseRow.push('-', '-');
        }
        baseRow.push(
          '-',
          '-',
          '-',
          '-',
          '-',
          r.waste.poRef || '-',
          r.waste.ajuRef || '-',
          0,
          r.unallocatedQty,
          r.status
        );
        rows.push(baseRow);
      } else {
        for (const alloc of r.allocations) {
          const baseRow: (string | number)[] = [
            r.waste.wasteDate,
            r.processStage,
            secFgLabel,
            secViaCutRag,
            r.waste.batchRef,
            r.waste.lotIdRef || '-',
            r.waste.itemCode,
            r.waste.itemName,
            alloc.cropYear !== '-' ? alloc.cropYear : r.waste.cropYearRef || '-',
            r.waste.wasteQty,
          ];
          if (isAdmin) {
            baseRow.push(
              alloc.bomSharePct !== undefined
                ? `${alloc.itemName} (${alloc.itemCode})`
                : '-',
              alloc.bomSharePct !== undefined ? `${alloc.bomSharePct}%` : '-'
            );
          }
          baseRow.push(
            alloc.txTime,
            alloc.batchNo,
            alloc.lotId,
            `#${alloc.cartonNo} (${alloc.barcode})`,
            `${alloc.originName} / ${alloc.supplierName}`,
            alloc.poNumbers.join(', ') || '-',
            alloc.ajuNumbers.join(', ') || '-',
            alloc.allocatedQty,
            r.unallocatedQty,
            r.status
          );
          rows.push(baseRow);
        }
      }
    }
    const headers = [
      'Waste Date',
      'Process Stage',
      'Secondary Finish Product',
      'Via Cut Rag / Primary PPG',
      'Waste Batch Ref',
      'Waste Lot ID',
      'Item Code',
      'Item Name',
      'Crop Year',
      'Total Waste (kg)',
      ...(isAdmin ? ['BOM Source Material', 'BOM Share (%)'] : []),
      'FIFO Lot Time',
      'FIFO Batch No',
      'FIFO Lot ID',
      'Source Carton & Barcode',
      'Origin / Supplier',
      'PO No.',
      'Registration / AJU No.',
      'Allocated from Lot (kg)',
      'Unallocated Waste (kg)',
      'Trace Status',
    ];
    exportToCsv(
      `fifo_waste_traceability_${activeMonth || 'all'}.csv`,
      headers,
      rows
    );
  };

  const handleExportAuditWorkbook = () => {
    const summarySheet = [
      { Metric: 'Active Period', Value_Kg: activeMonth || 'ALL', Unit: 'Month' },
      { Metric: 'Inbound GR (Chamber / 8000)', Value_Kg: massBalance.inboundGrKg, Unit: 'KG' },
      { Metric: 'Supply to Shop Floor (7100)', Value_Kg: massBalance.movedToProdKg, Unit: 'KG' },
      { Metric: 'MES Production GI Consumed', Value_Kg: massBalance.mesGiConsumedKg, Unit: 'KG' },
      { Metric: 'Live Shop Floor WIP (7100)', Value_Kg: massBalance.shopFloorWip7100Kg, Unit: 'KG' },
      { Metric: 'Live Warehouse Storage (Chambers + 8000)', Value_Kg: massBalance.warehouseStorageKg, Unit: 'KG' },
      { Metric: 'Blocked Stock (TM)', Value_Kg: massBalance.blockedStockKg, Unit: 'KG' },
      { Metric: 'Live Dust / Scrap (8100)', Value_Kg: massBalance.dust8100Kg, Unit: 'KG' },
      { Metric: 'Outflow Sales / Dispose', Value_Kg: massBalance.outflowSalesDisposeKg, Unit: 'KG' },
      { Metric: 'Total Production Waste', Value_Kg: fifoResult.totalWaste, Unit: 'KG' },
      { Metric: 'FIFO Traced Waste', Value_Kg: fifoResult.totalTraced, Unit: 'KG' },
      { Metric: 'Untraced / Over-Quota Waste', Value_Kg: fifoResult.totalUnallocated, Unit: 'KG' },
      { Metric: 'Remaining FIFO Lot Quota', Value_Kg: fifoResult.quotaTotals.remainingQuotaKg, Unit: 'KG' },
    ];

    const traceSheet: Record<string, string | number>[] = [];
    for (const r of filteredTraceRows) {
      if (r.allocations.length === 0) {
        traceSheet.push({
          Waste_Date: r.waste.wasteDate,
          Stage: r.processStage,
          Batch_Ref: r.waste.batchRef,
          Item_Code: r.waste.itemCode,
          Item_Name: r.waste.itemName,
          Waste_Kg: r.waste.wasteQty,
          FIFO_Lot_ID: '-',
          Batch_No: '-',
          Crop_Year: r.waste.cropYearRef || '-',
          PO_No: r.waste.poRef || '-',
          AJU_No: r.waste.ajuRef || '-',
          Allocated_Kg: 0,
          Unallocated_Kg: r.unallocatedQty,
          Status: r.status,
        });
      } else {
        for (const a of r.allocations) {
          traceSheet.push({
            Waste_Date: r.waste.wasteDate,
            Stage: r.processStage,
            Batch_Ref: r.waste.batchRef,
            Item_Code: a.itemCode,
            Item_Name: a.itemName,
            Waste_Kg: r.waste.wasteQty,
            FIFO_Lot_ID: a.lotId !== '-' ? a.lotId : `#${a.cartonNo}`,
            Batch_No: a.batchNo,
            Crop_Year: a.cropYear,
            PO_No: a.poNumbers.join(', ') || '-',
            AJU_No: a.ajuNumbers.join(', ') || '-',
            Allocated_Kg: a.allocatedQty,
            Unallocated_Kg: r.unallocatedQty,
            Status: r.status,
          });
        }
      }
    }

    const ledgerSheet = fifoResult.lotSummaries.map((l, idx) => ({
      FIFO_Seq: `FIFO-${String(idx + 1).padStart(2, '0')}`,
      Prod_Time: l.txTime,
      Age_Days: calcDaysAge(l.txTime, massBalance.referenceDate),
      Item_Code: l.itemCode,
      Item_Name: l.itemName,
      Crop_Year: l.cropYear,
      Lot_ID: l.lotId,
      Batch_No: l.batchNo,
      PO_No: l.poNumbers.join(', ') || '-',
      AJU_No: l.ajuNumbers.join(', ') || '-',
      Initial_Kg: l.initialQty,
      Waste_Allocated_Kg: l.allocatedWasteQty,
      Remaining_Kg: l.remainingQty,
      Status: l.status,
    }));

    const quotaSheet = fifoResult.fifoQuotas.map((q) => ({
      Item_Code: q.itemCode,
      Item_Name: q.itemName,
      Lot_Count: q.lotCount,
      Available_Quota_Kg: q.availableQuotaKg,
      Consumed_Waste_Kg: q.consumedWasteKg,
      Remaining_Quota_Kg: q.remainingQuotaKg,
      Over_Quota_Kg: q.overQuotaKg,
      Utilization_Pct: `${q.utilizationPct}%`,
      Status: q.status,
    }));

    const bridgeSheet = fifoResult.secondaryBridges.map((b) => ({
      Prod_Date: b.prodDate,
      Sec_Prod_Order: b.prodOrder,
      FG_Code: b.fgCode,
      FG_Name: b.fgName,
      FG_Qty: `${b.fgQty} ${b.fgUom}`,
      Cut_Rag_Code: b.cutRagCode,
      Cut_Rag_Kg: b.cutRagConsumedKg,
      Primary_PPG: b.primaryPpgNo,
      Primary_Order: b.primaryProdOrder,
      PO_AJU: b.linkedPoAju.join('; ') || '-',
      Status: b.status,
    }));

    const safeSheet = (rows: Record<string, string | number>[]) =>
      XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Info: '-' }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, safeSheet(summarySheet), 'Mass_Balance_Summary');
    XLSX.utils.book_append_sheet(wb, safeSheet(traceSheet), 'Waste_FIFO_Trace');
    XLSX.utils.book_append_sheet(wb, safeSheet(ledgerSheet), 'FIFO_Lot_Ledger');
    XLSX.utils.book_append_sheet(wb, safeSheet(quotaSheet), 'Kuota_Stock_FIFO');
    XLSX.utils.book_append_sheet(wb, safeSheet(bridgeSheet), 'Secondary_FG_PPG_Bridge');
    XLSX.writeFile(wb, `tobacco_audit_pack_${activeMonth || 'all'}.xlsx`);
  };

  const tracedPercent =
    fifoResult.totalWaste > 0
      ? ((fifoResult.totalTraced / fifoResult.totalWaste) * 100).toFixed(1)
      : '0.0';

  const renderPoAjuBadges = (poNumbers: string[], ajuNumbers: string[]) => {
    if (poNumbers.length === 0 && ajuNumbers.length === 0) {
      return (
        <span className="text-light-on-surface-variant font-body text-body-md">
          {t.traceability.unlinkedDoc}
        </span>
      );
    }
    return (
      <div className="flex flex-col gap-0.5 font-mono text-label-sm">
        {poNumbers.map((po) => (
          <button
            key={`po-${po}`}
            type="button"
            onClick={() => setInspectorQuery(po)}
            className="w-fit text-left text-light-primary hover:underline font-semibold"
          >
            {t.traceability.poPrefix}: {po}
          </button>
        ))}
        {ajuNumbers.map((aju) => (
          <button
            key={`aju-${aju}`}
            type="button"
            onClick={() => setInspectorQuery(aju)}
            className="w-fit text-left text-light-on-surface hover:underline"
          >
            {t.traceability.ajuPrefix}: {aju}
          </button>
        ))}
      </div>
    );
  };

  return (
    <>
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            {traceMode === 'ntm' ? t.traceability.ntmPageTitle : t.traceability.title}
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {traceMode === 'ntm'
              ? t.traceability.ntmPageSubtitle
              : t.traceability.subtitle}
          </p>
        </div>

        {traceMode === 'tobacco' && (
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center justify-center gap-gutter-xs px-3.5 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
            >
              <FileSpreadsheet className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>{t.traceability.downloadTemplate}</span>
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center justify-center gap-gutter-xs px-3.5 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
            >
              <FlaskConical className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>{t.traceability.loadSample}</span>
            </button>
            <button
              type="button"
              onClick={handleExportAuditWorkbook}
              disabled={fifoResult.traceRows.length === 0 && fifoResult.lotSummaries.length === 0}
              className="inline-flex items-center justify-center gap-gutter-xs px-3.5 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-primary border border-light-primary/40 font-label text-label-lg hover:bg-light-primary/5 disabled:opacity-50 transition-colors duration-state-change whitespace-nowrap"
            >
              <FileSpreadsheet className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>{t.traceability.exportAuditPackBtn}</span>
            </button>
            <button
              type="button"
              onClick={handleExportTraceCsv}
              disabled={filteredTraceRows.length === 0}
              className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 transition-colors duration-state-change whitespace-nowrap"
            >
              <Download className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>{t.traceability.exportCsv}</span>
            </button>
          </div>
        )}
      </div>

      {/* Live WMS Primary Connection Strip (Shown in SECONDARY Workspace) */}
      {activeWorkspace === 'SECONDARY' && (
        <section
          aria-label={t.traceability.secPrimaryConnTitle}
          className="rounded-md bg-light-surface-container-lowest border border-light-primary/30 p-gutter-md shadow-sm flex flex-col gap-gutter-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-gutter-md">
            <div className="flex items-start gap-2.5 max-w-3xl">
              <Link2 className="w-5 h-5 text-light-primary shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex flex-col gap-0.5">
                <h3 className="font-label text-label-lg text-light-on-surface">
                  {t.traceability.secPrimaryConnTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.traceability.secPrimaryConnSubtitle}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-gutter-sm w-full lg:w-auto">
              <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low px-3 py-2 flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  {t.traceability.secPrimaryDustStockLabel}
                </span>
                <span className="font-mono text-title-md text-light-primary tabular-nums whitespace-nowrap">
                  {primaryDust8100Kg.toLocaleString('id-ID')} kg
                </span>
              </div>
              <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low px-3 py-2 flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  {t.traceability.secPrimaryPpgLabel}
                </span>
                <span className="font-mono text-title-md text-light-on-surface tabular-nums whitespace-nowrap">
                  {fifoResult.primaryGrLots.length} Lot
                </span>
              </div>
              <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low px-3 py-2 flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  {t.traceability.secSecondaryTracedLabel}
                </span>
                <span className="font-mono text-title-md text-success tabular-nums whitespace-nowrap">
                  {fifoResult.secondaryWasteTotalKg.toLocaleString('id-ID')} kg
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Top Mode Switcher: Tobacco Primary<->Secondary vs Secondary NTM (Chronological FIFO <-> Original Lot <-> No. AJU) */}
      <div
        role="tablist"
        aria-label={t.traceability.modeSwitcherLabel}
        className="flex flex-wrap items-center gap-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-1.5 w-fit"
      >
        <button
          type="button"
          role="tab"
          aria-selected={traceMode === 'tobacco'}
          onClick={() => setTraceMode('tobacco')}
          className={`px-4 py-2 rounded-DEFAULT font-label text-label-lg whitespace-nowrap shrink-0 transition-colors duration-state-change ${
            traceMode === 'tobacco'
              ? 'bg-light-primary text-light-on-primary'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          {t.traceability.modeTobacco}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={traceMode === 'ntm'}
          onClick={() => setTraceMode('ntm')}
          className={`px-4 py-2 rounded-DEFAULT font-label text-label-lg transition-colors duration-state-change ${
            traceMode === 'ntm'
              ? 'bg-light-secondary text-light-on-primary'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          {t.traceability.modeNtm}
        </button>
      </div>

      {traceMode === 'ntm' ? (
        <SecondaryNtmTraceabilityPanel />
      ) : (
        <>
      {/* Master BOM Cutrag 1000051968 & Waste FIFO (Admin Only) */}
      {isAdmin && (
      <section
        aria-label={t.traceability.bomTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <GitBranch className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.traceability.bomTitle}
              </h3>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-primary tabular-nums whitespace-nowrap">
                {t.traceability.bomHierarchyBadge(activeHierarchy.length)}
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                {t.traceability.bomActiveCount(
                  wasteBoms.length,
                  distinctBomWasteCodes.length
                )}
              </span>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.traceability.bomSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <input
              ref={bomFileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleBomFile(f);
                e.target.value = '';
              }}
            />
            <input
              ref={secBomFileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleSecBomFile(f);
                e.target.value = '';
              }}
            />
            <input
              ref={secGrFileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleSecGrFile(f);
                e.target.value = '';
              }}
            />

            {bomViewTab === 'secondary-bom' ? (
              <>
                <button
                  type="button"
                  onClick={downloadSecondaryBomTemplate}
                  className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap transition-colors duration-state-change"
                >
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                  <span>{t.traceability.secBomDownloadTemplate}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetDefaultSecondaryBoms();
                    setBomFeedback({ ok: true, text: t.traceability.bomResetSuccess });
                  }}
                  className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap transition-colors duration-state-change"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>{t.traceability.secBomResetDefault}</span>
                </button>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = syncSapSecondaryBoms();
                      setBomFeedback({ ok: res.ok, text: res.message });
                    }}
                    className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-primary border border-light-primary/40 font-label text-label-sm hover:bg-light-primary/10 whitespace-nowrap transition-colors duration-state-change"
                  >
                    <GitBranch className="w-4 h-4" aria-hidden="true" />
                    <span>{t.traceability.sapSyncMasterBomBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => secBomFileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-gutter-xs px-3.5 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>{t.traceability.secBomUploadBtn}</span>
                </button>
                {secondaryBoms.length > 0 && (
                  pendingClearTarget === 'secBom' ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          clearSecondaryBoms();
                          setPendingClearTarget(null);
                          setBomFeedback({ ok: true, text: t.traceability.bomClearedMsg });
                        }}
                        className="px-2.5 py-1.5 rounded-DEFAULT bg-light-error text-light-on-error font-label text-label-sm whitespace-nowrap"
                      >
                        {t.common.confirmClear}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingClearTarget(null)}
                        className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm whitespace-nowrap"
                      >
                        {t.common.cancel}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPendingClearTarget('secBom')}
                      className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm hover:opacity-90 whitespace-nowrap transition-opacity duration-state-change"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.traceability.secBomClearBtn}</span>
                    </button>
                  )
                )}
              </>
            ) : bomViewTab === 'secondary-gr' ? (
              <>
                <button
                  type="button"
                  onClick={downloadSecondaryGrTemplate}
                  className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap transition-colors duration-state-change"
                >
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                  <span>{t.traceability.secGrDownloadTemplate}</span>
                </button>
                <button
                  type="button"
                  onClick={() => secGrFileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-gutter-xs px-3.5 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>{t.traceability.secGrUploadBtn}</span>
                </button>
                {secondaryGrRecords.length > 0 && (
                  pendingClearTarget === 'secGr' ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          clearSecondaryGrRecords();
                          setPendingClearTarget(null);
                          setBomFeedback({ ok: true, text: t.traceability.bomClearedMsg });
                        }}
                        className="px-2.5 py-1.5 rounded-DEFAULT bg-light-error text-light-on-error font-label text-label-sm whitespace-nowrap"
                      >
                        {t.common.confirmClear}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingClearTarget(null)}
                        className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm whitespace-nowrap"
                      >
                        {t.common.cancel}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPendingClearTarget('secGr')}
                      className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm hover:opacity-90 whitespace-nowrap transition-opacity duration-state-change"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.traceability.clearData}</span>
                    </button>
                  )
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleDownloadBomTemplate}
                  className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap transition-colors duration-state-change"
                >
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                  <span>{t.traceability.bomDownloadTemplate}</span>
                </button>
                <button
                  type="button"
                  onClick={downloadSampleBom10000214A0Excel}
                  className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap transition-colors duration-state-change"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>{t.traceability.sampleBom10000214A0BtnDownload}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetDefaultWasteBoms();
                    setBomFeedback({ ok: true, text: t.traceability.bomResetSuccess });
                  }}
                  className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap transition-colors duration-state-change"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>{t.traceability.bomLoadDefault}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    targetUploadFgRef.current = null;
                    bomFileInputRef.current?.click();
                  }}
                  className="inline-flex items-center justify-center gap-gutter-xs px-3.5 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>{t.traceability.bomRegUploadMultiBtn}</span>
                </button>
                {(wasteBoms.length > 0 || activeHierarchy.length > 0) && (
                  pendingClearTarget === 'wasteBom' ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          clearWasteBoms();
                          setPendingClearTarget(null);
                          setBomFeedback({ ok: true, text: t.traceability.bomClearedMsg });
                        }}
                        className="px-2.5 py-1.5 rounded-DEFAULT bg-light-error text-light-on-error font-label text-label-sm whitespace-nowrap"
                      >
                        {t.common.confirmClear}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingClearTarget(null)}
                        className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm whitespace-nowrap"
                      >
                        {t.common.cancel}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPendingClearTarget('wasteBom')}
                      className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm hover:opacity-90 whitespace-nowrap transition-opacity duration-state-change"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.traceability.bomClearBtn}</span>
                    </button>
                  )
                )}
              </>
            )}
          </div>
        </div>

        {bomFeedback && (
          <div
            role="status"
            className={`rounded-DEFAULT border px-3 py-2.5 font-body text-body-md flex items-center gap-gutter-xs ${
              bomFeedback.ok
                ? 'bg-success-container text-on-success-container border-success/20'
                : 'bg-light-error-container text-light-on-error-container border-light-error/20'
            }`}
          >
            {bomFeedback.ok ? (
              <CheckCircle2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            )}
            <span>{bomFeedback.text}</span>
          </div>
        )}

        {/* BOM View Switcher & Filters */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="inline-flex flex-wrap rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-1 gap-1">
            <button
              type="button"
              onClick={() => setBomViewTab('registry')}
              className={`px-3 py-1.5 rounded-DEFAULT font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                bomViewTab === 'registry'
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.traceability.bomTabRegistry} ({registrySummary.uploaded}/{registrySummary.total})
            </button>
            <button
              type="button"
              onClick={() => setBomViewTab('hierarchy')}
              className={`px-3 py-1.5 rounded-DEFAULT font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                bomViewTab === 'hierarchy'
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.traceability.bomTabHierarchy}
            </button>
            <button
              type="button"
              onClick={() => setBomViewTab('waste-rules')}
              className={`px-3 py-1.5 rounded-DEFAULT font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                bomViewTab === 'waste-rules'
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.traceability.bomTabWasteRules}
            </button>
            <button
              type="button"
              onClick={() => setBomViewTab('secondary-bom')}
              className={`px-3 py-1.5 rounded-DEFAULT font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                bomViewTab === 'secondary-bom'
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.traceability.bomTabSecondary} ({secondaryBoms.length})
            </button>
            <button
              type="button"
              onClick={() => setBomViewTab('secondary-gr')}
              className={`px-3 py-1.5 rounded-DEFAULT font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                bomViewTab === 'secondary-gr'
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.traceability.bomTabSecondaryGr} ({secondaryGrRecords.length})
            </button>
          </div>

          {bomViewTab === 'hierarchy' ? (
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <select
                value={bomFgFilter}
                onChange={(e) => {
                  setBomFgFilter(e.target.value);
                  setBomHierarchySource('active');
                  setBomLevelFilter('');
                }}
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              >
                <option value="">{t.traceability.bomAllFinishProducts}</option>
                {bomFgOptions.map((opt) => (
                  <option key={opt.fgCode} value={opt.fgCode}>
                    {opt.fgCode} · {opt.fgName}
                  </option>
                ))}
              </select>

              <select
                value={bomHierarchySource}
                onChange={(e) => {
                  const next = e.target.value as 'active' | 'sample-10000214A0';
                  setBomHierarchySource(next);
                  setBomLevelFilter('');
                }}
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              >
                <option value="active">{t.traceability.sampleBom10000214A0SourceActive}</option>
                <option value="sample-10000214A0">{t.traceability.sampleBom10000214A0SourceSample}</option>
              </select>

              <select
                value={bomLevelFilter}
                onChange={(e) => setBomLevelFilter(e.target.value)}
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              >
                <option value="">{t.traceability.bomAllLevels}</option>
                {bomLevels.map((lvl) => (
                  <option key={lvl} value={String(lvl)}>
                    {t.traceability.bomLevelOption(lvl)}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-gutter-xs font-label text-label-sm text-light-on-surface-variant">
                <span>{t.traceability.bomBaseQtyLabel}</span>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={bomSimBatchKg}
                  onChange={(e) => setBomSimBatchKg(e.target.value)}
                  className="w-24 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm text-right tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>
            </div>
          ) : bomViewTab === 'waste-rules' ? (
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <select
                value={bomFgFilter}
                onChange={(e) => setBomFgFilter(e.target.value)}
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              >
                <option value="">{t.traceability.bomAllFinishProducts}</option>
                {bomFgOptions.map((opt) => (
                  <option key={opt.fgCode} value={opt.fgCode}>
                    {opt.fgCode} · {opt.fgName}
                  </option>
                ))}
              </select>

              <select
                value={bomWasteFilter}
                onChange={(e) => setBomWasteFilter(e.target.value)}
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              >
                <option value="">{t.traceability.bomAllWasteCodes}</option>
                {distinctBomWasteCodes.map((w) => (
                  <option key={w.code} value={w.code}>
                    {w.code} · {w.name}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-gutter-xs font-label text-label-sm text-light-on-surface-variant">
                <span>{t.traceability.bomWasteSimLabel}</span>
                <input
                  type="number"
                  min={0.1}
                  step="any"
                  value={bomWasteSimKg}
                  onChange={(e) => setBomWasteSimKg(e.target.value)}
                  className="w-24 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm text-right tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>
            </div>
          ) : bomViewTab === 'secondary-bom' ? (
            <select
              value={bomFgFilter}
              onChange={(e) => setBomFgFilter(e.target.value)}
              className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            >
              <option value="">{t.traceability.bomAllFinishProducts}</option>
              {bomFgOptions.map((opt) => (
                <option key={opt.fgCode} value={opt.fgCode}>
                  {opt.fgCode} · {opt.fgName}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        {/* Finish Product BOM Coverage Registry (Uploaded vs Not Uploaded Yet) */}
        {bomViewTab === 'registry' && (
          <div className="flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2.5">
              <div className="font-label text-label-lg text-light-on-surface">
                {t.traceability.bomRegistryTitle}
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.traceability.bomRegistrySubtitle}
              </p>
              <p className="font-mono text-label-sm text-light-primary">
                {t.traceability.bomRegMergeNotice}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/70 px-4 py-3 flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.bomRegTotalKpi}
                </span>
                <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                  {registrySummary.total}
                </span>
              </div>
              <div className="rounded-DEFAULT border border-success/30 bg-success-container/40 px-4 py-3 flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-on-success-container">
                  {t.traceability.bomRegUploadedKpi}
                </span>
                <span className="font-headline text-headline-md text-on-success-container tabular-nums">
                  {registrySummary.uploaded}
                </span>
              </div>
              <div className="rounded-DEFAULT border border-warning/40 bg-warning-container/40 px-4 py-3 flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-on-warning-container">
                  {t.traceability.bomRegMissingKpi}
                </span>
                <span className="font-headline text-headline-md text-on-warning-container tabular-nums">
                  {registrySummary.missing}
                </span>
              </div>
            </div>

            {/* Inline Add New Finish Product Target */}
            <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low/50 p-3 flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface">
                {t.traceability.bomRegAddTitle}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-gutter-xs items-center">
                <input
                  type="text"
                  value={newTargetFgCode}
                  onChange={(e) => setNewTargetFgCode(e.target.value)}
                  placeholder={t.traceability.bomRegFgCodePlaceholder}
                  className="sm:col-span-2 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                />
                <input
                  type="text"
                  value={newTargetFgName}
                  onChange={(e) => setNewTargetFgName(e.target.value)}
                  placeholder={t.traceability.bomRegFgNamePlaceholder}
                  className="sm:col-span-4 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                />
                <select
                  value={newTargetStage}
                  onChange={(e) => setNewTargetStage(e.target.value as ProcessStage)}
                  className="sm:col-span-2 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
                >
                  <option value="SECONDARY">{t.common.workspaceSecondaryShort}</option>
                  <option value="PRIMARY">{t.common.workspacePrimaryShort}</option>
                </select>
                <input
                  type="text"
                  value={newTargetCutRag}
                  onChange={(e) => setNewTargetCutRag(e.target.value)}
                  placeholder={t.traceability.bomRegCutRagPlaceholder}
                  className="sm:col-span-2 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddFinishProductTarget}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.traceability.bomRegAddBtn}</span>
                </button>
              </div>
            </div>

            {/* Registry Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <div className="inline-flex rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-0.5 gap-0.5">
                  {(
                    [
                      { id: 'ALL', label: `${t.traceability.bomRegFilterAll} (${registrySummary.total})` },
                      { id: 'MISSING', label: `${t.traceability.bomRegFilterMissing} (${registrySummary.missing})` },
                      { id: 'UPLOADED', label: `${t.traceability.bomRegFilterUploaded} (${registrySummary.uploaded})` },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setRegStatusFilter(st.id)}
                      className={`px-2.5 py-1 rounded-sm font-label text-label-sm whitespace-nowrap transition-colors duration-state-change ${
                        regStatusFilter === st.id
                          ? 'bg-light-primary text-light-on-primary'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <select
                  value={regStageFilter}
                  onChange={(e) => setRegStageFilter(e.target.value as 'ALL' | ProcessStage)}
                  className="px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm focus:border-light-primary focus:outline-none"
                >
                  <option value="ALL">{t.common.allTypes}</option>
                  <option value="PRIMARY">{t.common.workspacePrimaryShort}</option>
                  <option value="SECONDARY">{t.common.workspaceSecondaryShort}</option>
                </select>
              </div>

              <input
                type="search"
                value={regSearch}
                onChange={(e) => setRegSearch(e.target.value)}
                placeholder={t.traceability.bomRegSearchPlaceholder}
                className="w-full sm:w-72 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:outline-none"
              />
            </div>

            {/* Finish Product BOM Status Table */}
            <div className="max-h-96 overflow-auto border border-light-outline-variant rounded-DEFAULT">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant z-10">
                  <tr>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomRegColFg}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomRegColStage}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomRegColStatus}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomRegColDetails}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.traceability.bomRegColActions}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {filteredRegistryRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-light-on-surface-variant">
                        {t.setting.emptyRegistered}
                      </td>
                    </tr>
                  ) : (
                    filteredRegistryRows.map((row) => (
                      <tr
                        key={row.fgCode}
                        className={`transition-colors duration-state-change ${
                          row.isUploaded
                            ? 'hover:bg-light-surface-container-low'
                            : 'bg-warning-container/10 hover:bg-warning-container/20'
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <div className="font-mono text-mono-sm font-semibold text-light-primary">
                            {row.fgCode}
                          </div>
                          <div className="font-label text-label-lg text-light-on-surface">
                            {row.fgName}
                          </div>
                          {row.notes && (
                            <div className="font-body text-label-sm text-light-on-surface-variant">
                              {row.notes}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-DEFAULT font-mono text-label-sm border ${
                              row.stage === 'SECONDARY'
                                ? 'bg-light-secondary/10 border-light-secondary/30 text-light-secondary'
                                : 'bg-light-primary/10 border-light-primary/30 text-light-primary'
                            }`}
                          >
                            {row.stage}
                          </span>
                          {row.cutRagRef && (
                            <div className="font-mono text-label-sm text-light-on-surface-variant mt-1">
                              Cut Rag: {row.cutRagRef}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {row.isUploaded ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT bg-success-container text-on-success-container font-label text-label-sm">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>{t.traceability.bomRegStatusUploaded}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT bg-warning-container text-on-warning-container font-label text-label-sm">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>{t.traceability.bomRegStatusMissing}</span>
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {row.isUploaded ? (
                            <div className="flex flex-col gap-0.5">
                              <div className="font-mono text-label-sm text-light-on-surface tabular-nums">
                                {row.hierCount > 0 ? `${row.hierCount} node CS12` : ''}
                                {row.hierCount > 0 && row.wasteRulesCount > 0 ? ' · ' : ''}
                                {row.wasteRulesCount > 0 ? `${row.wasteRulesCount} rule FIFO` : ''}
                                {row.secLinksCount > 0 ? ` · ${row.secLinksCount} link Sec` : ''}
                              </div>
                              {row.meta && (
                                <div className="font-mono text-label-sm text-light-on-surface-variant">
                                  {row.meta.sourceFile} ({row.meta.uploadedAt})
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="font-body text-label-sm text-light-on-surface-variant">
                              -
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                targetUploadFgRef.current = {
                                  fgCode: row.fgCode,
                                  fgName: row.fgName,
                                };
                                bomFileInputRef.current?.click();
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap"
                            >
                              <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                {row.isUploaded
                                  ? t.traceability.bomRegBtnUpdate
                                  : t.traceability.bomRegBtnUpload}
                              </span>
                            </button>

                            {row.fgCode === SECONDARY_10000214A0_FG_CODE && !row.isUploaded && (
                              <button
                                type="button"
                                onClick={handleLoadSample10000214A0}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT border border-light-primary/40 bg-light-primary/10 text-light-primary font-label text-label-sm hover:bg-light-primary/20 whitespace-nowrap"
                              >
                                <FlaskConical className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>{t.traceability.bomRegBtnLoadSample}</span>
                              </button>
                            )}

                            {row.isUploaded && (
                              <button
                                type="button"
                                onClick={() => {
                                  setBomFgFilter(row.fgCode);
                                  setBomHierarchySource('active');
                                  setBomLevelFilter('');
                                  if (row.hierCount > 0) {
                                    setBomViewTab('hierarchy');
                                  } else if (row.secLinksCount > 0) {
                                    setBomViewTab('secondary-bom');
                                  } else {
                                    setBomViewTab('waste-rules');
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>{t.traceability.bomRegBtnView}</span>
                              </button>
                            )}

                            {row.isUploaded && (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = deleteBomForFg(row.fgCode);
                                  setBomFeedback({ ok: res.ok, text: res.message });
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm hover:opacity-90 whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>{t.traceability.bomRegBtnDeleteBom}</span>
                              </button>
                            )}

                            {!row.isUploaded && row.inCatalog && (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = removeFinishProductTarget(row.fgCode);
                                  setBomFeedback({ ok: res.ok, text: res.message });
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap"
                              >
                                <Trash2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>{t.traceability.bomRegBtnRemoveSku}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Hierarchical Cutrag BOM Table (Per 100 Kg) */}
        {bomViewTab === 'hierarchy' && filteredBomHierarchy.length > 0 && (
          <div className="max-h-96 overflow-auto border border-light-outline-variant rounded-DEFAULT">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant z-10">
                <tr>
                  <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.bomColLevel}
                  </th>
                  <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.bomColHeaderMaterial}
                  </th>
                  <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                    Component Number &amp; Description
                  </th>
                  <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.bomColQtyPer100}
                  </th>
                  <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                    {t.traceability.bomColUom}
                  </th>
                  <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.bomColRatio100}
                  </th>
                  <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.bomColShareParent}
                  </th>
                  <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                    {t.traceability.bomColSimQty(simBatchKgNum)}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {filteredBomHierarchy.map((node) => {
                  const baseRef =
                    bomHierarchySource === 'sample-10000214A0' ||
                    node.fgCode === SECONDARY_10000214A0_FG_CODE
                      ? 375
                      : CUTRAG_BOM_BASE_KG;
                  const simQty = (node.compQtyPer100Kg * simBatchKgNum) / baseRef;
                  const indentClass =
                    node.level <= 1
                      ? 'pl-0'
                      : node.level === 2
                      ? 'pl-4'
                      : node.level === 3
                      ? 'pl-8'
                      : node.level === 4
                      ? 'pl-12'
                      : 'pl-16';
                  return (
                    <tr
                      key={node.id}
                      className={`transition-colors duration-state-change ${
                        node.isGroupHeader
                          ? 'bg-light-surface-container-low/80 font-medium'
                          : node.isWaste
                          ? 'bg-light-error-container/25 hover:bg-light-error-container/40'
                          : 'hover:bg-light-surface-container-low'
                      }`}
                    >
                      <td className="px-3 py-2 whitespace-nowrap font-mono text-mono-sm tabular-nums">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-DEFAULT border text-label-sm ${
                            node.isWaste
                              ? 'bg-light-error-container text-light-on-error-container border-light-error/30'
                              : node.isGroupHeader
                              ? 'bg-light-primary/10 text-light-primary border-light-primary/30'
                              : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant'
                          }`}
                        >
                          L{node.level}
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
                        {node.isGroupHeader ? '-' : node.parentCode}
                      </td>
                      <td className="px-3 py-2">
                        <div className={`flex flex-col ${indentClass}`}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {node.itemNumber && (
                              <span className="font-mono text-label-sm text-light-on-surface-variant">
                                [{node.itemNumber}]
                              </span>
                            )}
                            <span
                              className={`font-mono text-mono-sm ${
                                node.isWaste ? 'text-light-error font-semibold' : 'text-light-primary'
                              }`}
                            >
                              {node.componentCode}
                            </span>
                            <span
                              className={`font-label text-label-lg ${
                                node.isWaste ? 'text-light-error' : 'text-light-on-surface'
                              }`}
                            >
                              {node.description}
                            </span>
                            {node.isGroupHeader && (
                              <span className="font-mono text-label-sm text-light-on-surface-variant">
                                [SUB-ASSEMBLY]
                              </span>
                            )}
                          </div>
                          {node.level > 1 && (
                            <span className="font-mono text-label-sm text-light-on-surface-variant">
                              {t.traceability.bomColParent}: {node.parentCode}
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className={`px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap ${
                          node.isWaste ? 'text-light-error font-semibold' : ''
                        }`}
                      >
                        {node.isGroupHeader
                          ? `(${node.compQtyPer100Kg.toFixed(3)})`
                          : node.compQtyPer100Kg.toFixed(3)}
                      </td>
                      <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap">
                        {node.uom}
                      </td>
                      <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap text-light-primary">
                        {node.uom === 'KG' ? `${node.ratioPer100KgPct.toFixed(3)}%` : '-'}
                      </td>
                      <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap text-light-on-surface-variant">
                        {node.uom === 'KG' && node.shareInParentPct !== 0
                          ? `${node.shareInParentPct.toFixed(2)}%`
                          : '-'}
                      </td>
                      <td
                        className={`px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap ${
                          node.isWaste ? 'text-light-error' : ''
                        }`}
                      >
                        {simQty.toFixed(3)} {node.uom !== '-' ? node.uom : 'KG'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Derived Waste FIFO Rules & Raw-Material Ratio Breakdown */}
        {bomViewTab === 'waste-rules' && (
          <div className="flex flex-col gap-gutter-md">
            <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low px-3 py-2 font-body text-body-md text-light-on-surface-variant">
              {t.traceability.bomRawOnlyNotice}
            </div>

            {wasteCodeSummaries.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
                {wasteCodeSummaries.map((ws) => (
                  <button
                    key={ws.wasteCode}
                    type="button"
                    onClick={() =>
                      setBomWasteFilter((prev) =>
                        prev === ws.wasteCode ? '' : ws.wasteCode
                      )
                    }
                    className={`text-left rounded-DEFAULT border p-3 flex flex-col gap-1.5 transition-colors duration-state-change ${
                      bomWasteFilter === ws.wasteCode
                        ? 'border-light-primary bg-light-primary/5'
                        : 'border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-lg text-light-primary">
                        {ws.wasteName}
                      </span>
                      <span className="font-mono text-label-sm text-light-error font-semibold tabular-nums">
                        -{ws.totalStdWastePer100Kg.toFixed(3)} kg/100kg
                      </span>
                    </div>
                    <div className="font-mono text-label-sm text-light-on-surface-variant">
                      {ws.wasteCode} · {ws.rawMaterialCount} Raw Material ({ws.totalRawMaterialBaseKg.toFixed(2)} kg) · Rate {ws.overallWasteRatePct.toFixed(3)}%
                    </div>
                    <div className="flex flex-col gap-0.5 pt-1 border-t border-light-outline-variant/60 font-mono text-label-sm text-light-on-surface-variant">
                      {ws.branches.map((br) => (
                        <div key={`${ws.wasteCode}-${br.headerCode}`} className="flex items-center justify-between gap-2">
                          <span className="truncate">
                            Header {br.headerCode} ({br.rawMaterialCount} RM · {br.rawMaterialBaseKg.toFixed(1)} kg)
                          </span>
                          <span className="tabular-nums whitespace-nowrap text-light-on-surface">
                            -{br.wasteQtyPer100Kg.toFixed(3)} kg ({br.branchWeightPct.toFixed(1)}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {filteredBomEntries.length > 0 && (
              <div className="max-h-80 overflow-auto border border-light-outline-variant rounded-DEFAULT">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant z-10">
                    <tr>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.traceability.bomColWaste}
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.traceability.bomColProcess}
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.traceability.bomColSource}
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.traceability.bomColQty}
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.traceability.bomColShare}
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.traceability.bomColAllocatedWaste(simWasteKgNum)}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                    {filteredBomEntries.map((entry) => (
                      <tr
                        key={entry.id}
                        className="hover:bg-light-surface-container-low transition-colors duration-state-change"
                      >
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="font-label text-label-lg text-light-primary">
                            {entry.wasteName}
                          </span>{' '}
                          <span className="font-mono text-label-sm text-light-on-surface-variant">
                            ({entry.wasteCode})
                          </span>
                        </td>
                        <td className="px-3 py-2 text-light-on-surface-variant">
                          <div>{entry.processName}</div>
                          {entry.level && (
                            <div className="font-mono text-label-sm">
                              L{entry.level}
                              {entry.parentCode ? ` · Header ${entry.parentCode}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="font-label text-label-lg">
                            {entry.sourceItemName}
                          </span>{' '}
                          <span className="font-mono text-label-sm text-light-on-surface-variant">
                            ({entry.sourceItemCode})
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right">
                          {entry.bomQty.toFixed(3)} {entry.uom ?? 'KG'}
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right text-light-primary">
                          {(entry.shareRatio * 100).toFixed(2)}%
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right font-semibold text-light-on-surface">
                          {(simWasteKgNum * entry.shareRatio).toFixed(2)} kg
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Secondary Finish Product BOM Table (Cut Rag + Shared Dust Codes) */}
        {bomViewTab === 'secondary-bom' && (
          <div className="flex flex-col gap-gutter-sm">
            <div className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low px-3 py-2 font-body text-body-md text-light-on-surface-variant">
              {t.traceability.secBomTitle}
            </div>
            <div className="max-h-80 overflow-auto border border-light-outline-variant rounded-DEFAULT">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant z-10">
                  <tr>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColFg}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColCutRag}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.traceability.secColQty}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColWaste}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.traceability.secColShare}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {filteredSecondaryBoms.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-light-on-surface-variant">
                        -
                      </td>
                    </tr>
                  ) : (
                    filteredSecondaryBoms.map((sb) => {
                      const fgMaster = SAP_FINISH_GOOD_BOM_MAP[sb.fgCode];
                      return (
                        <tr key={sb.id} className="hover:bg-light-surface-container-low">
                          <td className="px-3 py-2">
                            <div className="font-label text-label-lg text-light-on-surface">
                              {sb.fgName}
                            </div>
                            <div className="font-mono text-label-sm text-light-primary">
                              {sb.fgCode} · {sb.processName}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-body text-body-md text-light-on-surface">
                              {sb.cutRagName}
                            </div>
                            <div className="font-mono text-label-sm text-light-on-surface-variant">
                              Cut Rag: {sb.cutRagCode}
                              {fgMaster?.resolvedInhouseFilterCode
                                ? ` · Filter In-house: ${fgMaster.resolvedInhouseFilterCode}`
                                : fgMaster?.primaryFilterCode
                                ? ` · Filter: ${fgMaster.primaryFilterCode}`
                                : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                            {sb.cutRagQtyPerUnitKg.toFixed(2)} kg
                          </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="font-label text-label-lg text-light-error">
                            {sb.wasteName}
                          </span>{' '}
                          <span className="font-mono text-label-sm text-light-on-surface-variant">
                            ({sb.wasteCode})
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                          {(sb.cutRagShareRatio * 100).toFixed(1)}% · Std {sb.stdWastePct.toFixed(2)}%
                        </td>
                      </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Secondary GR Output & Primary SAP GR Link Table */}
        {bomViewTab === 'secondary-gr' && (
          <div className="flex flex-col gap-gutter-md">
            <div className="max-h-72 overflow-auto border border-light-outline-variant rounded-DEFAULT">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant z-10">
                  <tr>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColOrder}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColFg}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColCutRag}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      Cut Rag (kg)
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColPrimaryPpg}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {secondaryGrRecords.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-light-on-surface-variant">
                        {t.traceability.bridgeEmpty}
                      </td>
                    </tr>
                  ) : (
                    secondaryGrRecords.map((sr) => (
                      <tr key={sr.id} className="hover:bg-light-surface-container-low">
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                          <div>{sr.prodDate}</div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            Order {sr.prodOrder} · Batch {sr.batchNo}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-label text-label-lg">{sr.fgName}</div>
                          <div className="font-mono text-label-sm text-light-primary tabular-nums">
                            {sr.fgCode} · {sr.fgQty.toLocaleString('id-ID')} {sr.fgUom}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div>{sr.cutRagName}</div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {sr.cutRagCode}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right">
                          {sr.cutRagConsumedKg.toLocaleString('id-ID')} kg
                        </td>
                        <td className="px-3 py-2 font-mono text-label-sm text-light-primary whitespace-nowrap">
                          {sr.primaryPpgNo ? `PPG ${sr.primaryPpgNo}` : 'Auto FIFO'}
                          {sr.primaryProdOrder ? ` · Ord ${sr.primaryProdOrder}` : ''}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {fifoResult.primaryGrLots.length > 0 && (
              <div className="max-h-56 overflow-auto border border-light-outline-variant rounded-DEFAULT">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant z-10">
                    <tr>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                        Primary SAP GR Date &amp; PPG
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                        Cut Rag / Semi-Product
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        GR Qty (kg)
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        Consumed Secondary (kg)
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        Sisa (kg)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                    {fifoResult.primaryGrLots.map((pl) => (
                      <tr key={pl.txId} className="hover:bg-light-surface-container-low">
                        <td className="px-3 py-2 font-mono text-mono-sm whitespace-nowrap">
                          <div>{pl.prodDate} · PPG {pl.ppgNo}</div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            Ord {pl.prodOrder} · SLOC {pl.sapStorageLocation}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-label text-label-lg">{pl.itemName}</div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {pl.itemCode}
                            {pl.linkedFgCodes.length > 0 ? ` → FG ${pl.linkedFgCodes.join(', ')}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right">
                          {pl.grQtyKg.toLocaleString('id-ID')}
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right text-light-primary">
                          {pl.consumedBySecondaryKg.toLocaleString('id-ID')}
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right">
                          {pl.remainingKg.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>
      )}

      {/* Excel Upload Workbench */}
      <section
        aria-label={t.traceability.uploadTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {activeWorkspace === 'SECONDARY'
                ? t.traceability.secUploadChoiceTitle
                : t.traceability.uploadTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {activeWorkspace === 'SECONDARY'
                ? t.traceability.secUploadChoiceDesc
                : t.traceability.uploadSubtitle}
            </p>
          </div>
          {!isViewer && wasteRecords.length > 0 && (
            pendingClearTarget === 'wasteRecords' ? (
              <div className="inline-flex items-center gap-1.5">
                <span className="font-label text-label-sm text-light-error">
                  {t.common.confirmClearPrompt}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    clearWasteRecords();
                    setPendingClearTarget(null);
                    setFeedback({ ok: true, text: t.traceability.clearedMsg });
                  }}
                  className="px-3 py-1.5 rounded-DEFAULT bg-light-error text-light-on-error font-label text-label-sm whitespace-nowrap"
                >
                  {t.common.confirmClear}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingClearTarget(null)}
                  className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm whitespace-nowrap"
                >
                  {t.common.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setPendingClearTarget('wasteRecords')}
                className="inline-flex items-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm hover:opacity-90 whitespace-nowrap transition-opacity duration-state-change"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.traceability.clearData}</span>
              </button>
            )
          )}
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void handleFile(dropped);
          }}
          className={`rounded-DEFAULT border-2 border-dashed p-gutter-lg flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md transition-colors duration-state-change ${
            isDragging
              ? 'border-light-primary bg-light-surface-container-low'
              : 'border-light-outline-variant bg-light-surface-container-low/50'
          }`}
        >
          <div className="flex items-center gap-gutter-md">
            <div className="w-11 h-11 rounded-DEFAULT bg-light-primary/10 text-light-primary flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <p className="font-label text-label-lg text-light-on-surface">
                {t.traceability.dropzoneText}
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.traceability.dropzoneHint}
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = '';
            }}
          />
          <input
            ref={dustFileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleSecondaryDustFile(f);
              e.target.value = '';
            }}
          />
          <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
            {!isViewer && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container whitespace-nowrap shrink-0 transition-colors duration-state-change"
              >
                <FileSpreadsheet className="w-[18px] h-[18px]" aria-hidden="true" />
                <span>
                  {activeWorkspace === 'SECONDARY'
                    ? t.traceability.secUploadWasteBtn
                    : t.traceability.selectFileBtn}
                </span>
              </button>
            )}
            {!isViewer && (
              <button
                type="button"
                onClick={() => dustFileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-secondary text-light-on-primary font-label text-label-lg hover:opacity-90 whitespace-nowrap shrink-0 transition-opacity duration-state-change"
              >
                <Link2 className="w-[18px] h-[18px]" aria-hidden="true" />
                <span>{t.traceability.secUploadDustBtn}</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => downloadDustTemplate('actual')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-light-primary" aria-hidden="true" />
            <span>{t.traceability.secDustTplActualBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => downloadDustTemplate('barcode')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-light-primary" aria-hidden="true" />
            <span>{t.traceability.secDustTplBarcodeBtn}</span>
          </button>
        </div>

        {feedback && (
          <div
            role="status"
            className={`rounded-DEFAULT border px-3 py-2.5 font-body text-body-md flex items-center gap-gutter-xs ${
              feedback.ok
                ? 'bg-success-container text-on-success-container border-success/20'
                : 'bg-light-error-container text-light-on-error-container border-light-error/20'
            }`}
          >
            {feedback.ok ? (
              <CheckCircle2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </section>

      {/* Monthly Period Selector Bar */}
      <section
        aria-label={t.traceability.monthLabel}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant px-gutter-lg py-gutter-md shadow-sm flex flex-wrap items-center justify-between gap-gutter-md"
      >
        <div className="flex items-center gap-gutter-sm">
          <Calendar className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
          <label
            htmlFor="traceability-month-select"
            className="font-label text-label-lg text-light-on-surface"
          >
            {t.traceability.monthLabel}
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <select
            id="traceability-month-select"
            value={activeMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3.5 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
          >
            {availableMonths.map((m) => {
              const stat = monthStats.get(m) ?? { movedLots: 0, wasteRows: 0 };
              return (
                <option key={m} value={m}>
                  {t.traceability.monthLotsBadge(m, stat.movedLots, stat.wasteRows)}
                </option>
              );
            })}
          </select>
        </div>
      </section>

      {/* Calculation Formulas & Logic Explanation (Admin Only - confidential BOM ratios) */}
      {isAdmin && (
        <section
          aria-label={t.traceability.formulaTitle}
          className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <div className="flex flex-wrap items-start justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center gap-gutter-xs">
                <Calculator className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.traceability.formulaTitle}
                </h3>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.traceability.formulaSubtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowFormulas((prev) => !prev)}
              className="inline-flex items-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low/80 whitespace-nowrap transition-colors duration-state-change"
            >
              {showFormulas ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {showFormulas ? t.traceability.formulaHide : t.traceability.formulaShow}
              </span>
            </button>
          </div>

          {showFormulas && (
            <div className="flex flex-col gap-gutter-md">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-md">
                <article className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                  <h4 className="font-label text-label-lg text-light-on-surface">
                    {t.traceability.formulaStep1Title}
                  </h4>
                  <div className="rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant px-2.5 py-1.5 font-mono text-mono-sm text-light-primary break-words">
                    {t.traceability.formulaStep1Eq}
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t.traceability.formulaStep1Desc}
                  </p>
                </article>

                <article className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                  <h4 className="font-label text-label-lg text-light-on-surface">
                    {t.traceability.formulaStep2Title}
                  </h4>
                  <div className="rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant px-2.5 py-1.5 font-mono text-mono-sm text-light-primary flex flex-col gap-1 break-words">
                    <span>{t.traceability.formulaStep2Eq1}</span>
                    <span>{t.traceability.formulaStep2Eq2}</span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t.traceability.formulaStep2Desc}
                  </p>
                </article>

                <article className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                  <h4 className="font-label text-label-lg text-light-on-surface">
                    {t.traceability.formulaStep3Title}
                  </h4>
                  <div className="rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant px-2.5 py-1.5 font-mono text-mono-sm text-light-primary break-words">
                    {t.traceability.formulaStep3Eq}
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t.traceability.formulaStep3Desc}
                  </p>
                </article>
              </div>

              <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2.5 flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-primary">
                  {t.traceability.formulaExampleTitle}
                </span>
                <p className="font-body text-body-md text-light-on-surface tabular-nums">
                  {t.traceability.formulaExampleBody}
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Tobacco Mass-Balance & Customs Reconciliation Strip */}
      <section
        aria-label={t.traceability.massBalanceTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.traceability.massBalanceTitle}
            </h3>
          </div>
          <div className="flex items-center gap-3 font-mono text-label-sm tabular-nums">
            <span className="text-light-on-surface-variant">
              {t.traceability.kpiTracedFifo}:{' '}
              <strong className="text-success">{massBalance.wasteTracedPct}%</strong>
            </span>
            {massBalance.blockedStockKg > 0 && (
              <span className="text-warning font-semibold">
                {t.traceability.mbBlockedStock}: {massBalance.blockedStockKg.toLocaleString('id-ID')} kg
              </span>
            )}
          </div>
        </div>

        <div className="h-2 w-full rounded-full bg-light-surface-container-high overflow-hidden flex">
          <div
            className="h-full bg-success transition-all duration-300"
            style={{ width: `${Math.min(100, massBalance.wasteTracedPct)}%` }}
          />
          <div
            className="h-full bg-warning transition-all duration-300"
            style={{
              width: `${Math.max(0, 100 - Math.min(100, massBalance.wasteTracedPct))}%`,
            }}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-gutter-sm">
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.traceability.mbInboundGr}
            </span>
            <span className="font-mono text-title-md font-semibold text-light-on-surface tabular-nums">
              {massBalance.inboundGrKg.toLocaleString('id-ID')} kg
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.traceability.mbWarehouseBal}
            </span>
            <span className="font-mono text-title-md font-semibold text-light-on-surface tabular-nums">
              {massBalance.warehouseStorageKg.toLocaleString('id-ID')} kg
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.traceability.mbMovedProd}
            </span>
            <span className="font-mono text-title-md font-semibold text-light-primary tabular-nums">
              {massBalance.movedToProdKg.toLocaleString('id-ID')} kg
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.traceability.mbMesGi}
            </span>
            <span className="font-mono text-title-md font-semibold text-light-primary tabular-nums">
              {massBalance.mesGiConsumedKg.toLocaleString('id-ID')} kg
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.traceability.mbShopFloorWip}
            </span>
            <span className="font-mono text-title-md font-semibold text-light-on-surface tabular-nums">
              {massBalance.shopFloorWip7100Kg.toLocaleString('id-ID')} kg
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.traceability.mbDust8100}
            </span>
            <span className="font-mono text-title-md font-semibold text-light-on-surface tabular-nums">
              {massBalance.dust8100Kg.toLocaleString('id-ID')} kg
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.traceability.mbBlockedStock}
            </span>
            <span
              className={`font-mono text-title-md font-semibold tabular-nums ${
                massBalance.blockedStockKg > 0 ? 'text-warning' : 'text-light-on-surface'
              }`}
            >
              {massBalance.blockedStockKg.toLocaleString('id-ID')} kg
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.traceability.mbFifoQuotaRemain}
            </span>
            <span className="font-mono text-title-md font-semibold text-success tabular-nums">
              {massBalance.remainingFifoQuotaKg.toLocaleString('id-ID')} kg
            </span>
          </div>
        </div>
      </section>

      {/* 3 Equal KPI Summary Cards */}
      <section
        aria-label="FIFO Traceability Summary"
        className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch"
      >
        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.traceability.kpiTotalWaste}
          </span>
          <p className="font-display text-display-lg text-light-on-surface tabular-nums">
            {fifoResult.totalWaste.toLocaleString('id-ID')} kg
          </p>
          <div className="flex flex-col gap-0.5">
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.traceability.kpiTotalWasteDesc(fifoResult.traceRows.length)}
            </p>
            <p className="font-mono text-label-sm text-light-primary tabular-nums">
              {t.traceability.kpiStageBreakdown(
                fifoResult.primaryWasteTotalKg.toLocaleString('id-ID'),
                fifoResult.secondaryWasteTotalKg.toLocaleString('id-ID')
              )}
            </p>
          </div>
        </article>

        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.traceability.kpiTracedFifo}
          </span>
          <p className="font-display text-display-lg text-success tabular-nums">
            {fifoResult.totalTraced.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.traceability.kpiTracedFifoDesc(
              tracedPercent,
              fifoResult.impactedCartonsCount
            )}
          </p>
        </article>

        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            {t.traceability.kpiUnallocated}
          </span>
          <p
            className={`font-display text-display-lg tabular-nums ${
              fifoResult.totalUnallocated > 0 ? 'text-warning' : 'text-light-on-surface'
            }`}
          >
            {fifoResult.totalUnallocated.toLocaleString('id-ID')} kg
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.traceability.kpiUnallocatedDesc}
          </p>
        </article>
      </section>

      {/* Kuota Stock FIFO untuk Waste Traceability */}
      {(() => {
        const overQuotaCount = fifoResult.fifoQuotas.filter(
          (q) => q.status === 'OVER_QUOTA'
        ).length;
        const handleExportFifoQuotaCsv = () => {
          const headers = [
            'Item_Code',
            'Item_Name',
            'Lot_Count',
            'Available_Quota_Kg',
            'Consumed_Waste_Kg',
            'Remaining_Quota_Kg',
            'Over_Quota_Kg',
            'Utilization_Pct',
            'Status',
          ];
          const rows = fifoResult.fifoQuotas.map((q) => [
            q.itemCode,
            q.itemName,
            q.lotCount,
            q.availableQuotaKg,
            q.consumedWasteKg,
            q.remainingQuotaKg,
            q.overQuotaKg,
            q.utilizationPct,
            q.status,
          ]);
          exportToCsv(
            `kuota_stock_fifo_${activeMonth || 'all'}.csv`,
            headers,
            rows
          );
        };

        return (
          <section
            aria-label={t.traceability.quotaTitle}
            className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
          >
            <div className="flex flex-wrap items-start justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <h3 className="font-headline text-headline-md text-light-on-surface">
                    {t.traceability.quotaTitle}
                  </h3>
                  {overQuotaCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-DEFAULT bg-error/10 border border-error/25 font-label text-label-sm text-error whitespace-nowrap">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.traceability.quotaOverAlert(overQuotaCount)}</span>
                    </span>
                  )}
                </div>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.traceability.quotaSubtitle}
                </p>
              </div>

              <button
                type="button"
                onClick={handleExportFifoQuotaCsv}
                disabled={fifoResult.fifoQuotas.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container disabled:opacity-50 whitespace-nowrap transition-colors duration-state-change"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>CSV</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
              <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.quotaTotalAvail}
                </span>
                <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                  {fifoResult.quotaTotals.availableQuotaKg.toLocaleString('id-ID')} kg
                </span>
              </div>
              <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.quotaTotalUsed}
                </span>
                <span className="font-headline text-headline-md text-light-primary tabular-nums">
                  {fifoResult.quotaTotals.consumedWasteKg.toLocaleString('id-ID')} kg
                  <span className="ml-2 font-mono text-label-sm text-light-on-surface-variant">
                    ({fifoResult.quotaTotals.utilizationPct.toFixed(1)}%)
                  </span>
                </span>
              </div>
              <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.quotaTotalRemain}
                </span>
                <span
                  className={`font-headline text-headline-md tabular-nums ${
                    fifoResult.quotaTotals.overQuotaKg > 0
                      ? 'text-error'
                      : 'text-success'
                  }`}
                >
                  {fifoResult.quotaTotals.remainingQuotaKg.toLocaleString('id-ID')} kg
                </span>
              </div>
            </div>

            {fifoResult.fifoQuotas.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.traceability.quotaColItem}
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.traceability.quotaColInflow}
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.traceability.quotaColConsumed}
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.traceability.quotaColRemain}
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.traceability.quotaColUtil}
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                        {t.traceability.quotaColStatus}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                    {fifoResult.fifoQuotas.map((q) => {
                      const statusBadgeClass =
                        q.status === 'OVER_QUOTA'
                          ? 'bg-error/10 border-error/25 text-error'
                          : q.status === 'NEAR_LIMIT'
                          ? 'bg-warning/10 border-warning/25 text-warning'
                          : 'bg-success/10 border-success/25 text-success';
                      const statusLabel =
                        q.status === 'OVER_QUOTA'
                          ? t.traceability.quotaStatusOver
                          : q.status === 'NEAR_LIMIT'
                          ? t.traceability.quotaStatusNear
                          : t.traceability.quotaStatusWithin;
                      return (
                        <tr key={q.itemCode} className="hover:bg-light-surface-container-low">
                          <td className="px-3 py-2">
                            <div className="font-medium text-light-on-surface">
                              {q.itemName}
                            </div>
                            <div className="font-mono text-label-sm text-light-on-surface-variant">
                              {q.itemCode} · {q.lotCount} lot
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right">
                            {q.availableQuotaKg.toLocaleString('id-ID')}
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right text-light-primary">
                            {q.consumedWasteKg.toLocaleString('id-ID')}
                          </td>
                          <td
                            className={`px-3 py-2 font-mono text-mono-sm tabular-nums text-right ${
                              q.overQuotaKg > 0 ? 'text-error' : 'text-success'
                            }`}
                          >
                            {q.remainingQuotaKg.toLocaleString('id-ID')}
                            {q.overQuotaKg > 0 && (
                              <div className="text-label-sm text-error">
                                (+{q.overQuotaKg.toLocaleString('id-ID')} over)
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right">
                            {q.utilizationPct.toFixed(1)}%
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-DEFAULT border font-label text-label-sm ${statusBadgeClass}`}
                            >
                              {statusLabel}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })()}

      {/* Connected Primary ↔ Secondary Production & Shared Dust Bridge */}
      <section
        aria-label={t.traceability.bridgeTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-gutter-xs">
              <GitBranch className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.traceability.bridgeTitle}
              </h3>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.traceability.bridgeSubtitle}
            </p>
          </div>

          {!isViewer && (
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                onClick={downloadSecondaryGrTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
              >
                <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                <span>{t.traceability.secGrDownloadTemplate}</span>
              </button>
              {!isAdmin && (
                <>
                  <input
                    ref={secGrFileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleSecGrFile(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => secGrFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
                  >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>{t.traceability.secGrUploadBtn}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.secColOrder}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.secColFg}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.secColCutRag}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.secColPrimaryPpg}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.secColWaste}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.secColRawDocs}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.secColStatus}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
              {fifoResult.secondaryBridges.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-light-on-surface-variant">
                    {t.traceability.bridgeEmpty}
                  </td>
                </tr>
              ) : (
                fifoResult.secondaryBridges.map((br) => {
                  const statusClass =
                    br.status === 'CONNECTED'
                      ? 'bg-success-container text-on-success-container'
                      : br.status === 'PARTIAL_LINK'
                      ? 'bg-warning-container text-on-warning-container'
                      : 'bg-light-error-container text-light-on-error-container';
                  const statusText =
                    br.status === 'CONNECTED'
                      ? t.traceability.secStatusConnected
                      : br.status === 'PARTIAL_LINK'
                      ? t.traceability.secStatusPartial
                      : t.traceability.secStatusUnlinked;
                  return (
                    <tr key={br.id} className="hover:bg-light-surface-container-low align-top">
                      <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        <div>{br.prodDate}</div>
                        <div className="text-label-sm text-light-on-surface-variant">
                          Ord {br.prodOrder} · {br.batchNo}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-label text-label-lg text-light-on-surface">
                          {br.fgName}
                        </div>
                        <div className="font-mono text-label-sm text-light-primary tabular-nums">
                          {br.fgCode} · {br.fgQty.toLocaleString('id-ID')} {br.fgUom}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-body text-body-md text-light-on-surface">
                          {br.cutRagName}
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                          {br.cutRagCode} · {br.cutRagConsumedKg.toLocaleString('id-ID')} kg
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm whitespace-nowrap">
                        <div className="text-light-primary">PPG {br.primaryPpgNo}</div>
                        <div className="text-label-sm text-light-on-surface-variant">
                          Ord {br.primaryProdOrder} · {br.primaryGrDate}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-label-sm text-light-on-surface-variant">
                        {br.sharedWasteCodes.length > 0 ? br.sharedWasteCodes.join(' · ') : '-'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-label-sm text-light-on-surface-variant">
                        {br.linkedPoAju.length > 0 ? br.linkedPoAju.join(' · ') : '-'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-DEFAULT font-label text-label-sm ${statusClass}`}
                        >
                          {statusText}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Hierarchical Sample BOM Reference: Secondary 10000214A0 <-> Primary L1-L5 (ADMIN / MANAGER only) */}
      {showBom && (
      <section
        aria-label={t.traceability.sampleBom10000214A0Title}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <GitBranch className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.traceability.sampleBom10000214A0Title}
              </h3>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap">
                {SECONDARY_10000214A0_HIERARCHICAL_BOM.length} nodes · L1–L5
              </span>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.traceability.sampleBom10000214A0Subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-xs">
            <button
              type="button"
              onClick={downloadSampleBom10000214A0Excel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{t.traceability.sampleBom10000214A0BtnDownload}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSample10000214A0((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary whitespace-nowrap transition-colors duration-state-change"
            >
              {showSample10000214A0 ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {showSample10000214A0
                  ? t.traceability.sampleBom10000214A0Hide
                  : t.traceability.sampleBom10000214A0Show}
              </span>
            </button>
          </div>
        </div>

        {showSample10000214A0 && (
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <select
                value={sampleLevelFilter}
                onChange={(e) => setSampleLevelFilter(e.target.value)}
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
              >
                <option value="">{t.traceability.bomAllLevels}</option>
                {[1, 2, 3, 4, 5].map((lvl) => (
                  <option key={lvl} value={String(lvl)}>
                    {t.traceability.bomLevelOption(lvl)}
                  </option>
                ))}
              </select>

              <select
                value={sampleTypeFilter}
                onChange={(e) => setSampleTypeFilter(e.target.value)}
                className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
              >
                <option value="">{t.traceability.sampleBom10000214A0AllTypes}</option>
                <option value="HEADER">HEADER (Sub-Assembly)</option>
                <option value="SEMI_PRODUCT">SEMI_PRODUCT</option>
                <option value="RAW_MATERIAL">RAW_MATERIAL</option>
                <option value="PACKAGING">PACKAGING / NTM</option>
                <option value="WASTE">WASTE</option>
              </select>
            </div>

            <div className="max-h-96 overflow-auto border border-light-outline-variant rounded-DEFAULT">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 bg-light-surface-container-low border-b border-light-outline-variant z-10">
                  <tr>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomColLevel}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      Item No.
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomColParent}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      Component &amp; Description
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      Comp. Qty
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.bomColUom}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      Type
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {filteredSample10000214A0.map((node) => {
                    const indentClass =
                      node.level <= 1
                        ? 'pl-0'
                        : node.level === 2
                        ? 'pl-4'
                        : node.level === 3
                        ? 'pl-8'
                        : node.level === 4
                        ? 'pl-12'
                        : 'pl-16';
                    return (
                      <tr
                        key={`ref-10000214-${node.id}`}
                        className={
                          node.isGroupHeader
                            ? 'bg-light-surface-container-low/80 font-medium'
                            : node.isWaste
                            ? 'bg-light-error-container/25 hover:bg-light-error-container/40'
                            : 'hover:bg-light-surface-container-low'
                        }
                      >
                        <td className="px-3 py-2 font-mono text-mono-sm whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-DEFAULT border text-label-sm ${
                              node.isWaste
                                ? 'bg-light-error-container text-light-on-error-container border-light-error/30'
                                : node.isGroupHeader
                                ? 'bg-light-primary/10 text-light-primary border-light-primary/30'
                                : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant'
                            }`}
                          >
                            L{node.level}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                          {node.itemNumber || '-'}
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                          {node.parentCode}
                        </td>
                        <td className="px-3 py-2">
                          <div className={`flex flex-wrap items-center gap-1.5 ${indentClass}`}>
                            <span
                              className={`font-mono text-mono-sm ${
                                node.isWaste ? 'text-light-error font-semibold' : 'text-light-primary'
                              }`}
                            >
                              {node.componentCode}
                            </span>
                            <span
                              className={`font-label text-label-lg ${
                                node.isWaste ? 'text-light-error' : 'text-light-on-surface'
                              }`}
                            >
                              {node.description}
                            </span>
                          </div>
                        </td>
                        <td
                          className={`px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap ${
                            node.isWaste ? 'text-light-error font-semibold' : ''
                          }`}
                        >
                          {node.compQtyPer100Kg.toFixed(3)}
                        </td>
                        <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap">
                          {node.uom}
                        </td>
                        <td className="px-3 py-2 font-mono text-label-sm whitespace-nowrap">
                          {node.nodeType}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
      )}

      {/* Traceability Chain Table */}
      <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-end justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.traceability.chainTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowChainGuide((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {showChainGuide
                    ? t.traceability.chainGuideBtnHide
                    : t.traceability.chainGuideBtnShow}
                </span>
                {showChainGuide ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {isAdmin ? t.traceability.chainSubtitle : t.traceability.bomAdminOnlyNotice}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <div className="inline-flex rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low p-1 gap-1">
              <button
                type="button"
                onClick={() => setStageFilter('ALL')}
                className={`px-2.5 py-1 rounded-DEFAULT font-label text-label-sm transition-colors duration-state-change ${
                  stageFilter === 'ALL'
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.traceability.stageFilterAll}
              </button>
              <button
                type="button"
                onClick={() => setStageFilter('PRIMARY')}
                className={`px-2.5 py-1 rounded-DEFAULT font-label text-label-sm transition-colors duration-state-change ${
                  stageFilter === 'PRIMARY'
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.traceability.stagePrimaryTag}
              </button>
              <button
                type="button"
                onClick={() => setStageFilter('SECONDARY')}
                className={`px-2.5 py-1 rounded-DEFAULT font-label text-label-sm transition-colors duration-state-change ${
                  stageFilter === 'SECONDARY'
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.traceability.stageSecondaryTag}
              </button>
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.traceability.searchPlaceholder}
              className="w-64 px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
            <select
              value={itemFilter}
              onChange={(e) => setItemFilter(e.target.value)}
              className="px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            >
              <option value="">{t.traceability.allItems}</option>
              {filterItemOptions.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name} ({item.code})
                </option>
              ))}
            </select>
            <select
              value={docFilter}
              onChange={(e) => setDocFilter(e.target.value)}
              className="px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            >
              <option value="">{t.traceability.allPoAju}</option>
              {availableDocs.map((doc) => (
                <option key={doc} value={doc}>
                  {doc}
                </option>
              ))}
            </select>
            <select
              value={cropYearFilter}
              onChange={(e) => setCropYearFilter(e.target.value)}
              className="px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            >
              <option value="">{t.traceability.allCropYears}</option>
              {availableCropYears.map((cy) => (
                <option key={cy} value={cy}>
                  {t.traceability.cropPrefix} {cy}
                </option>
              ))}
            </select>
          </div>
        </div>

        {showChainGuide && (
          <aside
            aria-label={t.traceability.chainGuideTitle}
            className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-md"
          >
            <div className="flex items-center gap-gutter-xs">
              <BookOpen className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
              <h4 className="font-label text-label-lg text-light-on-surface">
                {t.traceability.chainGuideTitle}
              </h4>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-sm">
              {[
                {
                  title: t.traceability.chainGuideStep1Title,
                  source: t.traceability.chainGuideStep1Source,
                  desc: t.traceability.chainGuideStep1Desc,
                },
                {
                  title: t.traceability.chainGuideStep2Title,
                  source: t.traceability.chainGuideStep2Source,
                  desc: t.traceability.chainGuideStep2Desc,
                },
                {
                  title: t.traceability.chainGuideStep3Title,
                  source: t.traceability.chainGuideStep3Source,
                  desc: t.traceability.chainGuideStep3Desc,
                },
                {
                  title: t.traceability.chainGuideStep4Title,
                  source: t.traceability.chainGuideStep4Source,
                  desc: t.traceability.chainGuideStep4Desc,
                },
              ].map((step) => (
                <div
                  key={step.title}
                  className="rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant p-gutter-sm flex flex-col gap-1"
                >
                  <span className="font-label text-label-lg text-light-on-surface">
                    {step.title}
                  </span>
                  <span className="font-mono text-label-sm text-light-primary">
                    {step.source}
                  </span>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>

            <div className="pt-gutter-xs border-t border-light-outline-variant flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface">
                {t.traceability.chainGlossaryTitle}
              </span>
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-gutter-md gap-y-2">
                {t.traceability.chainGlossaryItems.map((item) => (
                  <div key={item.term} className="flex flex-col">
                    <dt className="font-mono text-mono-sm text-light-primary">
                      {item.term}
                    </dt>
                    <dd className="font-body text-body-md text-light-on-surface-variant">
                      {item.def}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </aside>
        )}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.colWasteDate}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.colWasteItem}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.traceability.colWasteQty}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.colFifoLots}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.colPoAju}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.colOriginSupplier}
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
                    colSpan={7}
                    className="px-3 py-8 text-center text-light-on-surface-variant"
                  >
                    {t.traceability.emptyTrace}
                  </td>
                </tr>
              ) : (
                filteredTraceRows.map((row) => {
                  const rowPos = Array.from(
                    new Set(
                      row.allocations.flatMap((a) => a.poNumbers).filter(Boolean)
                    )
                  );
                  const rowAjus = Array.from(
                    new Set(
                      row.allocations.flatMap((a) => a.ajuNumbers).filter(Boolean)
                    )
                  );
                  if (rowPos.length === 0 && row.waste.poRef) {
                    rowPos.push(row.waste.poRef);
                  }
                  if (rowAjus.length === 0 && row.waste.ajuRef) {
                    rowAjus.push(row.waste.ajuRef);
                  }

                  return (
                    <tr
                      key={row.waste.id}
                      className="hover:bg-light-surface-container-low transition-colors duration-state-change align-top"
                    >
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-mono text-mono-sm tabular-nums">
                          {row.waste.wasteDate}
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant">
                          Batch: {row.waste.batchRef}
                        </div>
                        {row.waste.lotIdRef && (
                          <div className="font-mono text-label-sm text-light-primary">
                            Lot: {row.waste.lotIdRef}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-label text-label-lg text-light-on-surface">
                            {row.waste.itemName}
                          </span>
                          <span className="font-mono text-label-sm text-light-primary">
                            · {row.processStage === 'SECONDARY'
                              ? t.traceability.stageSecondaryTag
                              : t.traceability.stagePrimaryTag}
                            {row.waste.cropYearRef
                              ? ` · ${t.traceability.cropPrefix} ${row.waste.cropYearRef}`
                              : ''}
                          </span>
                          {isAdmin && row.bomExploded && row.bomBreakdown && (
                            <button
                              type="button"
                              onClick={() => toggleBomRow(row.waste.id)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-DEFAULT bg-light-primary/10 text-light-primary font-label text-label-sm hover:bg-light-primary/20 whitespace-nowrap transition-colors duration-state-change"
                            >
                              <GitBranch className="w-3 h-3" aria-hidden="true" />
                              <span>
                                {t.traceability.bomExplodedBadge(
                                  row.bomBreakdown.length
                                )}
                              </span>
                              {expandedBomRowIds.has(row.waste.id) ? (
                                <ChevronUp className="w-3 h-3" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-3 h-3" aria-hidden="true" />
                              )}
                              <span>
                                {expandedBomRowIds.has(row.waste.id)
                                  ? t.traceability.bomHideDetail
                                  : t.traceability.bomShowDetail}
                              </span>
                            </button>
                          )}
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant">
                          {row.waste.itemCode} · {row.waste.lineOrReason}
                        </div>
                        {row.secondaryLinks && row.secondaryLinks.length > 0 && (
                          <div className="mt-1 font-mono text-label-sm text-light-primary">
                            {row.secondaryLinks
                              .map(
                                (sl) =>
                                  `FG ${sl.fgCode} (${sl.fgName}) → Cut Rag ${sl.viaCutRagCode}${
                                    sl.viaPrimaryPpgNo ? ` · PPG ${sl.viaPrimaryPpgNo}` : ''
                                  }`
                              )
                              .join(' | ')}
                          </div>
                        )}
                        {isAdmin &&
                          row.bomExploded &&
                          row.bomBreakdown &&
                          expandedBomRowIds.has(row.waste.id) && (
                            <div className="mt-2 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-2 flex flex-col gap-1 max-h-48 overflow-auto">
                              {row.bomBreakdown.map((b) => (
                                <div
                                  key={`${row.waste.id}-bom-${b.sourceItemCode}`}
                                  className="flex items-center justify-between gap-2 text-label-sm font-mono"
                                >
                                  <span className="text-light-on-surface truncate">
                                    {b.sourceItemName} ({b.sourceItemCode}) ·{' '}
                                    {b.movedQtyInMonth !== undefined
                                      ? `${t.traceability.movedQtyLabel(
                                          b.movedQtyInMonth.toLocaleString('id-ID')
                                        )} · `
                                      : ''}
                                    {b.sharePct}%
                                  </span>
                                  <span
                                    className={`tabular-nums whitespace-nowrap ${
                                      b.tracedQty >= b.targetWasteQty
                                        ? 'text-success'
                                        : b.tracedQty > 0
                                        ? 'text-warning'
                                        : 'text-light-on-surface-variant'
                                    }`}
                                  >
                                    {b.tracedQty.toLocaleString('id-ID')} /{' '}
                                    {b.targetWasteQty.toLocaleString('id-ID')} kg
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                        {row.waste.wasteQty.toLocaleString('id-ID')} kg
                      </td>
                      <td className="px-3 py-2.5">
                        {row.allocations.length === 0 ? (
                          <span className="text-light-on-surface-variant">-</span>
                        ) : (
                          <div className="divide-y divide-light-outline-variant/60">
                            {row.allocations.map((alloc) => {
                              const primaryLotLabel =
                                alloc.lotId && alloc.lotId !== '-'
                                  ? alloc.lotId
                                  : `#${alloc.cartonNo}`;
                              return (
                                <div
                                  key={`${row.waste.id}-${alloc.txId}-${alloc.itemCode}`}
                                  className="py-1 first:pt-0 last:pb-0 font-mono text-label-sm"
                                >
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setInspectorQuery(
                                            alloc.lotId && alloc.lotId !== '-'
                                              ? alloc.lotId
                                              : alloc.batchNo || alloc.itemCode
                                          )
                                        }
                                        className="font-semibold text-light-primary hover:underline text-left"
                                      >
                                        {primaryLotLabel}
                                      </button>
                                      {isAdmin && alloc.bomSharePct !== undefined && (
                                        <span className="text-light-on-surface font-medium">
                                          · {alloc.itemName} ({alloc.bomSharePct}%)
                                          {alloc.bomParentFallbackCode
                                            ? ` · BOM ${alloc.bomParentFallbackCode}`
                                            : ''}
                                        </span>
                                      )}
                                    </div>
                                    <span className="tabular-nums font-semibold text-light-on-surface whitespace-nowrap shrink-0">
                                      {alloc.allocatedQty.toLocaleString('id-ID')} /{' '}
                                      {alloc.lotInitialQty.toLocaleString('id-ID')} kg
                                    </span>
                                  </div>
                                  <div className="text-light-on-surface-variant">
                                    {[
                                      alloc.batchNo && alloc.batchNo !== '-'
                                        ? `Batch ${alloc.batchNo}`
                                        : '',
                                      alloc.cropYear && alloc.cropYear !== '-'
                                        ? `${t.traceability.cropPrefix} ${alloc.cropYear}`
                                        : '',
                                      alloc.barcode,
                                      alloc.txTime,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {row.unallocatedQty > 0 && (
                          <div className="mt-1 font-label text-label-sm text-warning">
                            {t.traceability.unallocatedLabel(
                              row.unallocatedQty.toLocaleString('id-ID')
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {renderPoAjuBadges(rowPos, rowAjus)}
                      </td>
                      <td className="px-3 py-2.5">
                        {row.allocations.length === 0 ? (
                          <span className="text-light-on-surface-variant">-</span>
                        ) : (
                          <div className="flex flex-col gap-1">
                            {row.allocations.map((alloc) => (
                              <div
                                key={`orig-${row.waste.id}-${alloc.txId}-${alloc.itemCode}`}
                                className="font-body text-body-md text-light-on-surface"
                              >
                                {isAdmin && alloc.bomSharePct !== undefined
                                  ? `${alloc.itemName}: `
                                  : ''}
                                {alloc.originName} / {alloc.supplierName} (Grade{' '}
                                {alloc.gradeCode}
                                {alloc.cropYear && alloc.cropYear !== '-'
                                  ? ` · ${t.traceability.cropPrefix} ${alloc.cropYear}`
                                  : ''}
                                )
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
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* FIFO Production Lot Consumption Ledger */}
      <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <div>
          <h3 className="font-headline text-headline-md text-light-on-surface">
            {t.traceability.ledgerTitle}
          </h3>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.traceability.ledgerSubtitle}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.colLotOrder}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.colProdTime}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.colWasteItem}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.colCartonBarcode}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.traceability.colPoAju}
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
              {filteredLots.map((lot, idx) => {
                const ageDays = calcDaysAge(lot.txTime, massBalance.referenceDate);
                const usedPct =
                  lot.initialQty > 0
                    ? Math.min(100, Math.round((lot.allocatedWasteQty / lot.initialQty) * 100))
                    : 0;
                return (
                  <tr
                    key={lot.txId}
                    className="hover:bg-light-surface-container-low transition-colors duration-state-change align-top"
                  >
                    <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      <div>FIFO-{String(idx + 1).padStart(2, '0')} (#{lot.txId})</div>
                      <div className="text-label-sm text-light-on-surface-variant">
                        {t.traceability.lotAgeDays(ageDays)}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {lot.txTime}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-body text-body-md text-light-on-surface">
                        {lot.itemName} ({lot.itemCode})
                        {lot.cropYear && lot.cropYear !== '-'
                          ? ` · ${t.traceability.cropPrefix} ${lot.cropYear}`
                          : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-mono-sm text-light-on-surface-variant">
                      <button
                        type="button"
                        onClick={() =>
                          setInspectorQuery(
                            lot.lotId !== '-' ? lot.lotId : lot.batchNo || lot.itemCode
                          )
                        }
                        className="text-light-primary hover:underline font-semibold text-left"
                      >
                        {lot.lotId !== '-' ? lot.lotId : `#${lot.cartonNo}`}
                        {lot.batchNo !== '-' ? ` · Batch ${lot.batchNo}` : ''}
                      </button>
                      <div className="text-label-sm">
                        #{lot.cartonNo} · {lot.barcode}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {renderPoAjuBadges(lot.poNumbers, lot.ajuNumbers)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right">
                      {lot.initialQty.toLocaleString('id-ID')} kg
                    </td>
                    <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right text-light-secondary">
                      {lot.allocatedWasteQty.toLocaleString('id-ID')} kg
                    </td>
                    <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                      <div className="font-semibold text-light-on-surface">
                        {lot.remainingQty.toLocaleString('id-ID')} kg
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
                      {lot.status === 'CLEAN' ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-success-container text-on-success-container font-label text-label-sm">
                          {t.traceability.lotClean}
                        </span>
                      ) : lot.status === 'PARTIAL_WASTE' ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-warning-container text-on-warning-container font-label text-label-sm">
                          {t.traceability.lotPartial}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm">
                          {t.traceability.lotConsumed}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
        </>
      )}

      {/* 360 Audit Chain Inspector Modal */}
      {inspectorQuery && tobaccoAuditChain && (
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
                <p className="font-mono text-label-sm text-light-primary flex items-center gap-1">
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{tobaccoAuditChain.query}</span>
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
              <div>
                <h4 className="font-label text-label-lg text-light-on-surface mb-1.5">
                  {t.traceability.inspectorSectionInbound} ({tobaccoAuditChain.inboundReceipts.length})
                </h4>
                {tobaccoAuditChain.inboundReceipts.length === 0 ? (
                  <p className="font-body text-label-sm text-light-on-surface-variant">
                    {t.traceability.inspectorNoRecords}
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant rounded-DEFAULT border border-light-outline-variant">
                    {tobaccoAuditChain.inboundReceipts.map((tx) => (
                      <div
                        key={tx.id}
                        className="p-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-label-sm"
                      >
                        <div>
                          <div className="font-semibold text-light-on-surface">
                            {tx.itemName} ({tx.itemCode})
                          </div>
                          <div className="text-light-on-surface-variant">
                            {[
                              tx.time.slice(0, 10),
                              tx.toLocation,
                              tx.poNo ? `PO ${tx.poNo}` : '',
                              tx.ajuNo ? `AJU ${tx.ajuNo}` : '',
                              tx.blNo ? `BL ${tx.blNo}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                        <div className="tabular-nums font-semibold text-success">
                          +{Math.abs(tx.transferQty ?? tx.qtyDelta).toLocaleString('id-ID')} kg
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-label text-label-lg text-light-on-surface mb-1.5">
                  {t.traceability.inspectorSectionFifo} ({tobaccoAuditChain.productionLots.length})
                </h4>
                {tobaccoAuditChain.productionLots.length === 0 ? (
                  <p className="font-body text-label-sm text-light-on-surface-variant">
                    {t.traceability.inspectorNoRecords}
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant rounded-DEFAULT border border-light-outline-variant">
                    {tobaccoAuditChain.productionLots.map((l) => (
                      <div
                        key={l.txId}
                        className="p-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-label-sm"
                      >
                        <div>
                          <div className="font-semibold text-light-primary">
                            {l.lotId !== '-' ? l.lotId : `#${l.cartonNo}`} · {l.itemName}
                          </div>
                          <div className="text-light-on-surface-variant">
                            {[
                              l.txTime,
                              l.batchNo !== '-' ? `Batch ${l.batchNo}` : '',
                              l.cropYear !== '-' ? `CY ${l.cropYear}` : '',
                              l.ajuNumbers.length > 0 ? `AJU ${l.ajuNumbers.join(', ')}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="font-semibold text-light-on-surface">
                            Initial {l.initialQty.toLocaleString('id-ID')} kg
                          </div>
                          <div className="text-light-on-surface-variant">
                            Waste {l.allocatedWasteQty.toLocaleString('id-ID')} kg · Rem{' '}
                            {l.remainingQty.toLocaleString('id-ID')} kg
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-label text-label-lg text-light-on-surface mb-1.5">
                  {t.traceability.inspectorSectionWaste} ({tobaccoAuditChain.wasteRows.length})
                </h4>
                {tobaccoAuditChain.wasteRows.length === 0 ? (
                  <p className="font-body text-label-sm text-light-on-surface-variant">
                    {t.traceability.inspectorNoRecords}
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant rounded-DEFAULT border border-light-outline-variant">
                    {tobaccoAuditChain.wasteRows.map((w) => (
                      <div
                        key={w.waste.id}
                        className="p-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-label-sm"
                      >
                        <div>
                          <div className="font-semibold text-light-error">
                            {w.waste.wasteDate} · {w.waste.itemName}
                          </div>
                          <div className="text-light-on-surface-variant">
                            {w.waste.batchRef} · {w.waste.lineOrReason}
                          </div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="font-semibold text-light-on-surface">
                            {w.waste.wasteQty.toLocaleString('id-ID')} kg
                          </div>
                          <div className="text-success">
                            Traced {w.tracedQty.toLocaleString('id-ID')} kg ({w.status})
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
    </>
  );
}
