import React, { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FlaskConical,
  PlusSquare,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { ChamberCode, PageId, StorageLocationCode } from '../types/wms';
import {
  C48_BOX_WEIGHT_KG,
  CHAMBER_CAPACITIES,
  CHAMBER_CODES,
  computeAllChamberOccupancy,
  computeCropYearBalances,
  computeSlocBalances,
  formatSlocLabel,
  isDustCategoryItem,
  isRawMaterial21DigitItem,
} from '../utils/barcode';
import {
  CategoryOverrideOption,
  detectSemiProductCategory,
  downloadProductionStockTemplate,
  ParsedProductionUploadRow,
  parseProductionStockWorkbook,
  SAMPLE_PRODUCTION_MES_ROWS,
  SAMPLE_PRODUCTION_SAP_ROWS,
} from '../utils/productionStockParser';
import {
  downloadReclaimTemplate,
  ParsedReclaimUploadRow,
  parseReclaimWorkbook,
  SAMPLE_RECLAIM_UPLOAD_ROWS,
} from '../utils/reclaimParser';

import {
  downloadDustTemplate,
  ParsedDustUploadRow,
  parseDustWorkbook,
  SAMPLE_DUST_ACTUAL_ROWS,
  SAMPLE_DUST_UPLOAD_ROWS,
} from '../utils/dustParser';

interface TambahStokBaruPageProps {
  onNavigate: (page: PageId) => void;
}

type TambahStokMode = 'manual' | 'excel-prod' | 'excel-reclaim' | 'excel-dust';

export function TambahStokBaruPage({ onNavigate }: TambahStokBaruPageProps) {
  const {
    items,
    references,
    transactions,
    interfaceSettings,
    recordStockIn,
    recordTransaction,
    bulkRecordProductionStockIn,
    bulkRecordReclaimStockIn,
    bulkRecordDustStockIn,
    canViewPage,
    t,
  } = useWms();

  const [mode, setMode] = useState<TambahStokMode>('manual');

  // --- Mode 1: Manual Inbound Form ---
  const cropYearEntries = useMemo(
    () =>
      Object.entries(references.crop_year).sort(([a], [b]) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [references.crop_year]
  );

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [itemCode, setItemCode] = useState(items[0]?.code ?? '1000026302');
  const [manualItemQuery, setManualItemQuery] = useState('');
  const [qtyInput, setQtyInput] = useState('');
  const [supplierCode, setSupplierCode] = useState('05');
  const [cropYear, setCropYear] = useState(
    cropYearEntries[cropYearEntries.length - 1]?.[1] ?? ''
  );
  const [docNo, setDocNo] = useState('');
  const [blNo, setBlNo] = useState('');
  const [ajuNo, setAjuNo] = useState('');
  const [location, setLocation] = useState<ChamberCode>('CHAMBER_1');
  const [chamberStartDate, setChamberStartDate] = useState(todayIso);
  const [chamberEndDate, setChamberEndDate] = useState('');
  const [isBlockStock, setIsBlockStock] = useState(false);
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const bzManualFileRef = useRef<HTMLInputElement | null>(null);

  const selectedItem = useMemo(
    () => items.find((i) => i.code === itemCode) ?? items[0],
    [items, itemCode]
  );

  const filteredManualItems = useMemo(() => {
    const q = manualItemQuery.trim().toLowerCase();
    if (!q) return items;
    const list = items.filter(
      (it) =>
        it.code.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q)
    );
    if (selectedItem && !list.some((it) => it.code === selectedItem.code)) {
      return [selectedItem, ...list];
    }
    return list;
  }, [items, manualItemQuery, selectedItem]);

  const isRaw21 = isRawMaterial21DigitItem(selectedItem);

  const supplierEntries = useMemo(
    () => Object.entries(references.supplier),
    [references.supplier]
  );

  const cropYearBalances = useMemo(
    () =>
      selectedItem
        ? computeCropYearBalances(transactions, selectedItem.code, references)
        : [],
    [selectedItem, transactions, references]
  );

  const slocBalances = useMemo(
    () =>
      selectedItem
        ? computeSlocBalances(
            transactions,
            selectedItem.code,
            selectedItem.stock,
            isDustCategoryItem(selectedItem) ? '8100' : '8000'
          )
        : null,
    [selectedItem, transactions]
  );

  const chamberOccupancy = useMemo(
    () => computeAllChamberOccupancy(items, transactions),
    [items, transactions]
  );

  const selectedChamberStat = chamberOccupancy[location];
  const selectedChamberCap = CHAMBER_CAPACITIES[location];

  const before = selectedItem?.stock ?? 0;
  const add = Math.max(0, Number(qtyInput || 0));
  const after = before + (Number.isNaN(add) ? 0 : add);
  const chamberAfterKg = Number((selectedChamberStat.usedKg + (Number.isNaN(add) ? 0 : add)).toFixed(2));
  const chamberAfterBoxesEq = Math.round((chamberAfterKg / C48_BOX_WEIGHT_KG) * 10) / 10;
  const chamberOverCapacity = chamberAfterKg > selectedChamberCap.maxKg;

  const currentCropBefore =
    cropYearBalances.find((b) => b.cropYear === cropYear)?.stock ?? 0;
  const currentCropAfter =
    currentCropBefore + (Number.isNaN(add) ? 0 : add);

  const handleReset = () => {
    setQtyInput('');
    setDocNo('');
    setBlNo('');
    setAjuNo('');
    setLocation('CHAMBER_1');
    setChamberStartDate('');
    setChamberEndDate('');
    setIsBlockStock(false);
    setNote('');
    setFeedback(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedDoc = docNo.trim() || blNo.trim();
    if (!resolvedDoc) {
      setFeedback({ ok: false, text: t.messages.poRequired });
      return;
    }
    if (!ajuNo.trim()) {
      setFeedback({ ok: false, text: t.messages.ajuRequired });
      return;
    }
    const inferredBl =
      blNo.trim() || (resolvedDoc.toUpperCase().startsWith('BL') ? resolvedDoc : undefined);
    const res = recordStockIn({
      itemCode,
      qty: Number(qtyInput),
      supplierCode,
      cropYear: cropYear || undefined,
      docNo: resolvedDoc,
      blNo: inferredBl,
      ajuNo,
      location,
      chamberStartDate: chamberStartDate || undefined,
      chamberEndDate: chamberEndDate || undefined,
      isBlockStock,
      note,
    });
    setFeedback({
      ok: res.ok,
      text: res.ok ? t.tambahStok.successMsg : res.message,
    });
    if (res.ok) {
      setQtyInput('');
      setDocNo('');
      setBlNo('');
      setAjuNo('');
      setIsBlockStock(false);
      setNote('');
    }
  };

  // --- Mode 2: Excel Upload (SAP & MES Output: Primary GR Produksi) ---
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [categoryOverride, setCategoryOverride] =
    useState<CategoryOverrideOption>('AUTO');
  const [sapRowFilter, setSapRowFilter] = useState<'ALL' | 'MAIN_ONLY'>('ALL');
  const [prodDestLoc, setProdDestLoc] = useState<'AUTO_SAP_SLOC' | StorageLocationCode>(
    () =>
      interfaceSettings.sap.defaultAutoSloc
        ? 'AUTO_SAP_SLOC'
        : interfaceSettings.wms.defaultWarehouseSloc
  );
  const [prodChamberStart, setProdChamberStart] = useState(todayIso);
  const [prodChamberEnd, setProdChamberEnd] = useState('');
  const [defaultQtyInput, setDefaultQtyInput] = useState('80');
  const [skipDuplicates, setSkipDuplicates] = useState(
    () => interfaceSettings.sap.skipDuplicateLotOnImport
  );
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedProductionUploadRow[]>([]);
  const [excelFeedback, setExcelFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const existingLotKeys = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      if (tx.reversed || tx.type !== 'STOCK_IN') continue;
      const lot = (tx.lotId || tx.cartonNo || '').trim().toUpperCase();
      if (lot && lot !== '-') {
        set.add(`${tx.itemCode}::${lot}`);
      }
    }
    return set;
  }, [transactions]);

  const registeredItemCodes = useMemo(
    () => new Set(items.map((i) => i.code)),
    [items]
  );

  const previewEvaluation = useMemo(() => {
    const seen = new Set<string>();
    const fallbackQty = Number(defaultQtyInput);
    const validFallbackQty =
      !Number.isNaN(fallbackQty) && fallbackQty > 0 ? fallbackQty : 80;

    let readyCount = 0;
    let dupOrInvalidCount = 0;
    let totalAddKg = 0;

    const evaluated = parsedRows.map((row) => {
      const effectiveCat =
        categoryOverride === 'AUTO'
          ? row.category
          : detectSemiProductCategory(row.itemName, categoryOverride);
      const effectiveQty = row.usedFallbackQty ? validFallbackQty : row.qty;
      const dupKey = `${row.sapCode}::${row.lotId.toUpperCase()}`;

      const filteredOut =
        sapRowFilter === 'MAIN_ONLY' &&
        effectiveCat !== 'CUTRAG PRODUKSI' &&
        effectiveCat !== 'DIET' &&
        effectiveCat !== 'TOAST';

      const isDup =
        skipDuplicates &&
        row.valid &&
        (existingLotKeys.has(dupKey) || seen.has(dupKey));

      if (row.valid && !isDup && !filteredOut) {
        seen.add(dupKey);
        readyCount += 1;
        totalAddKg = Number((totalAddKg + effectiveQty).toFixed(2));
      } else {
        dupOrInvalidCount += 1;
      }

      const isNewItem = !registeredItemCodes.has(row.sapCode);

      return {
        ...row,
        category: effectiveCat,
        qty: effectiveQty,
        isDup,
        filteredOut,
        isNewItem,
        willImport: row.valid && !isDup && !filteredOut,
      };
    });

    return {
      rows: evaluated,
      readyCount,
      dupOrInvalidCount,
      totalAddKg,
    };
  }, [
    parsedRows,
    categoryOverride,
    sapRowFilter,
    defaultQtyInput,
    skipDuplicates,
    existingLotKeys,
    registeredItemCodes,
  ]);

  const handleExcelFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setExcelFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseProductionStockWorkbook(buffer, {
        defaultQty: Number(defaultQtyInput) || 80,
        categoryOverride,
      });
      if (parsed.length === 0) {
        setParsedRows([]);
        setUploadedFileName('');
        setExcelFeedback({ ok: false, text: t.tambahStok.excelEmptyFileError });
        return;
      }
      setParsedRows(parsed);
      setUploadedFileName(file.name);
    } catch {
      setExcelFeedback({ ok: false, text: t.tambahStok.excelParseError });
    }
  };

  const handleLoadMesSample = () => {
    if (!interfaceSettings.mes.enabled) {
      setExcelFeedback({ ok: false, text: t.messages.interfaceMesDisabled });
      return;
    }
    setExcelFeedback(null);
    setParsedRows(SAMPLE_PRODUCTION_MES_ROWS);
    setUploadedFileName('mes_semi_packing_lot_sample.xlsx');
  };

  const handleLoadSapSample = () => {
    if (!interfaceSettings.sap.enabled) {
      setExcelFeedback({ ok: false, text: t.messages.interfaceSapDisabled });
      return;
    }
    setExcelFeedback(null);
    setParsedRows(SAMPLE_PRODUCTION_SAP_ROWS);
    setUploadedFileName('sap_hasil_produksi_sample.xlsx');
  };

  const handleClearExcelPreview = () => {
    setParsedRows([]);
    setUploadedFileName('');
    setExcelFeedback(null);
  };

  const handleCommitExcelStockIn = () => {
    const isChamberDest =
      prodDestLoc !== 'AUTO_SAP_SLOC' && prodDestLoc !== '8000' && prodDestLoc !== '7100' && prodDestLoc !== '8100';
    const importRows = previewEvaluation.rows
      .filter((r) => r.willImport)
      .map((r) => ({
        sapCode: r.sapCode,
        itemName: r.itemName,
        batchNo: r.batchNo,
        lotId: r.lotId,
        qty: r.qty,
        category: r.category,
        sourceSystem: r.sourceSystem,
        workOrder: r.workOrder,
        workDate: r.workDate,
        worker: r.worker,
        operationId: r.operationId,
        plant: r.plant,
        prodProcess: r.prodProcess,
        prodProcessDesc: r.prodProcessDesc,
        machineGroup: r.machineGroup,
        materialGroup: r.materialGroup,
        matGroupDesc: r.matGroupDesc,
        ppgNo: r.ppgNo,
        sapStorageLocation: r.sapStorageLocation,
        orderEndDate: r.orderEndDate,
        postingDate: r.postingDate,
        sapStatus: r.sapStatus,
        trialProduct: r.trialProduct,
        poNo: r.poNo,
        blNo: r.blNo,
        ajuNo: r.ajuNo,
        regDate: r.regDate,
        customsType: r.customsType,
        processStage: 'PRIMARY' as const,
      }));

    const res = bulkRecordProductionStockIn(
      importRows,
      uploadedFileName || 'sap_gr_produksi.xlsx',
      skipDuplicates,
      prodDestLoc,
      isChamberDest ? prodChamberStart || undefined : undefined,
      isChamberDest ? prodChamberEnd || undefined : undefined
    );
    setExcelFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setParsedRows([]);
      setUploadedFileName('');
    }
  };

  // --- Mode 3: Excel Upload Reclaim Tobacco (Template -> 8000) ---
  const reclaimFileInputRef = useRef<HTMLInputElement | null>(null);
  const [reclaimDestLoc, setReclaimDestLoc] = useState<StorageLocationCode>(
    () => interfaceSettings.wms.defaultWarehouseSloc
  );
  const [reclaimDefaultWeight, setReclaimDefaultWeight] = useState('100');
  const [reclaimSkipDup, setReclaimSkipDup] = useState(true);
  const [reclaimFileName, setReclaimFileName] = useState('');
  const [reclaimRows, setReclaimRows] = useState<ParsedReclaimUploadRow[]>([]);
  const [reclaimFeedback, setReclaimFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const existingReclaimBarcodes = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      if (tx.reversed || tx.type !== 'STOCK_IN') continue;
      const b = tx.barcode.trim().toUpperCase();
      if (b && b !== '-') {
        set.add(`${tx.itemCode}::${b}`);
      }
    }
    return set;
  }, [transactions]);

  const reclaimEvaluation = useMemo(() => {
    const seen = new Set<string>();
    const fallbackW = Number(reclaimDefaultWeight);
    const validFallback = !Number.isNaN(fallbackW) && fallbackW > 0 ? fallbackW : 100;

    let readyCount = 0;
    let dupOrInvalidCount = 0;
    let totalAddKg = 0;

    const evaluated = reclaimRows.map((row) => {
      const effectiveWeight = row.usedFallbackWeight ? validFallback : row.weight;
      const dupKey = `${row.reclaimCode}::${row.barcodeId.trim().toUpperCase()}`;
      const isDup =
        reclaimSkipDup &&
        row.valid &&
        (existingReclaimBarcodes.has(dupKey) || seen.has(dupKey));

      if (row.valid && !isDup) {
        seen.add(dupKey);
        readyCount += 1;
        totalAddKg = Number((totalAddKg + effectiveWeight).toFixed(2));
      } else {
        dupOrInvalidCount += 1;
      }

      const isNewItem = !registeredItemCodes.has(row.reclaimCode);

      return {
        ...row,
        weight: effectiveWeight,
        isDup,
        isNewItem,
        willImport: row.valid && !isDup,
      };
    });

    return {
      rows: evaluated,
      readyCount,
      dupOrInvalidCount,
      totalAddKg,
    };
  }, [
    reclaimRows,
    reclaimDefaultWeight,
    reclaimSkipDup,
    existingReclaimBarcodes,
    registeredItemCodes,
  ]);

  const handleReclaimFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setReclaimFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseReclaimWorkbook(buffer, {
        defaultWeight: Number(reclaimDefaultWeight) || 100,
      });
      if (parsed.length === 0) {
        setReclaimRows([]);
        setReclaimFileName('');
        setReclaimFeedback({ ok: false, text: t.tambahStok.excelEmptyFileError });
        return;
      }
      setReclaimRows(parsed);
      setReclaimFileName(file.name);
    } catch {
      setReclaimFeedback({ ok: false, text: t.tambahStok.excelParseError });
    }
  };

  const handleLoadReclaimSample = () => {
    setReclaimFeedback(null);
    setReclaimRows(SAMPLE_RECLAIM_UPLOAD_ROWS);
    setReclaimFileName('reclaim_tobacco_sample_2026_12.xlsx');
  };

  const handleClearReclaimPreview = () => {
    setReclaimRows([]);
    setReclaimFileName('');
    setReclaimFeedback(null);
  };

  const handleCommitReclaimStockIn = () => {
    const importRows = reclaimEvaluation.rows
      .filter((r) => r.willImport)
      .map((r) => ({
        barcodeId: r.barcodeId,
        finishedGoodsCode: r.finishedGoodsCode,
        finishedGoodsName: r.finishedGoodsName,
        weight: r.weight,
        reclaimCode: r.reclaimCode,
        reclaimName: r.reclaimName,
        cutRagCode: r.cutRagCode,
        cutRagName: r.cutRagName,
        type: r.type,
        packingDate: r.packingDate,
        bestBeforeDate: r.bestBeforeDate,
        location: reclaimDestLoc,
        cutWidth: r.cutWidth,
        tjns: r.tjns,
        specialLeaf: r.specialLeaf,
        wipType: r.wipType,
        expiredDate: r.expiredDate,
        createDate: r.createDate,
        masterData: r.masterData,
      }));

    const res = bulkRecordReclaimStockIn(
      importRows,
      reclaimFileName || 'reclaim_upload.xlsx',
      reclaimDestLoc,
      reclaimSkipDup
    );
    setReclaimFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setReclaimRows([]);
      setReclaimFileName('');
    }
  };

  // --- Mode 4: Excel Upload Dust / Scrap & Actual Entry -> Gudang 8100 ---
  const dustFileInputRef = useRef<HTMLInputElement | null>(null);
  const [dustSubMode, setDustSubMode] = useState<'barcode' | 'actual'>('barcode');
  const [dustDestLoc, setDustDestLoc] = useState<StorageLocationCode>(
    () => interfaceSettings.wms.defaultDustSloc
  );
  const [dustDefaultWeight, setDustDefaultWeight] = useState('200');
  const [dustSkipDup, setDustSkipDup] = useState(true);
  const [dustFileName, setDustFileName] = useState('');
  const [dustRows, setDustRows] = useState<ParsedDustUploadRow[]>([]);
  const [dustFeedback, setDustFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const dustItems = useMemo(
    () =>
      items.filter(
        (it) =>
          it.category.toUpperCase() === 'DUST' ||
          it.code === '1000053817' ||
          it.code.toUpperCase().startsWith('MID')
      ),
    [items]
  );
  const [actualItemCode, setActualItemCode] = useState('1000053817');
  const [actualFromDate, setActualFromDate] = useState('');
  const [actualToDate, setActualToDate] = useState('');
  const [actualQty, setActualQty] = useState('');
  const [actualNote, setActualNote] = useState('');

  const dustEvaluation = useMemo(() => {
    const seen = new Set<string>();
    const fallbackW = Number(dustDefaultWeight);
    const validFallback = !Number.isNaN(fallbackW) && fallbackW > 0 ? fallbackW : 200;

    let readyCount = 0;
    let dupOrInvalidCount = 0;
    let totalAddKg = 0;

    const evaluated = dustRows.map((row) => {
      const effectiveWeight = row.usedFallbackWeight ? validFallback : row.weight;
      const dupKey = `${row.materialId}::${row.barcodeId.trim().toUpperCase()}`;
      const isDup =
        dustSkipDup &&
        row.valid &&
        (existingReclaimBarcodes.has(dupKey) || seen.has(dupKey));

      if (row.valid && !isDup) {
        seen.add(dupKey);
        readyCount += 1;
        totalAddKg = Number((totalAddKg + effectiveWeight).toFixed(2));
      } else {
        dupOrInvalidCount += 1;
      }

      const isNewItem = !registeredItemCodes.has(row.materialId);

      return {
        ...row,
        weight: effectiveWeight,
        isDup,
        isNewItem,
        willImport: row.valid && !isDup,
      };
    });

    return {
      rows: evaluated,
      readyCount,
      dupOrInvalidCount,
      totalAddKg,
    };
  }, [
    dustRows,
    dustDefaultWeight,
    dustSkipDup,
    existingReclaimBarcodes,
    registeredItemCodes,
  ]);

  const handleDustFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setDustFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseDustWorkbook(buffer, {
        defaultWeight: Number(dustDefaultWeight) || 200,
      });
      if (parsed.length === 0) {
        setDustRows([]);
        setDustFileName('');
        setDustFeedback({ ok: false, text: t.tambahStok.excelEmptyFileError });
        return;
      }
      setDustRows(parsed);
      setDustFileName(file.name);
      if (parsed.some((r) => r.isActualPeriod)) {
        setDustSubMode('actual');
      }
    } catch {
      setDustFeedback({ ok: false, text: t.tambahStok.excelParseError });
    }
  };

  const handleLoadDustSample = () => {
    setDustFeedback(null);
    setDustSubMode('barcode');
    setDustRows(SAMPLE_DUST_UPLOAD_ROWS);
    setDustFileName('dust_label_print_sample_2026_03.xlsx');
  };

  const handleLoadDustActualSample = () => {
    setDustFeedback(null);
    setDustSubMode('actual');
    setDustRows(SAMPLE_DUST_ACTUAL_ROWS);
    setDustFileName('dust_actual_periode_sample.xlsx');
  };

  const handleClearDustPreview = () => {
    setDustRows([]);
    setDustFileName('');
    setDustFeedback(null);
  };

  const handleCommitDustStockIn = () => {
    const importRows = dustEvaluation.rows
      .filter((r) => r.willImport)
      .map((r) => ({
        barcodeId: r.barcodeId,
        weight: r.weight,
        unit: r.unit,
        materialId: r.materialId,
        materialName: r.materialName,
        materialType: r.materialType,
        packingDate: r.packingDate,
        bestBeforeDate: r.bestBeforeDate,
        location: dustDestLoc,
        isActualPeriod: r.isActualPeriod,
        startDate: r.startDate,
        endDate: r.endDate,
      }));

    const res = bulkRecordDustStockIn(
      importRows,
      dustFileName || 'dust_upload.xlsx',
      dustDestLoc,
      dustSkipDup
    );
    setDustFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setDustRows([]);
      setDustFileName('');
    }
  };

  const handleManualActualDustSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numQty = Number(actualQty);
    if (Number.isNaN(numQty) || numQty <= 0) {
      setDustFeedback({ ok: false, text: t.messages.qtyPositiveRequired });
      return;
    }
    const targetCode = actualItemCode || dustItems[0]?.code || '1000053817';
    const docId = `ACTUAL-DUST-${actualFromDate}_${actualToDate}`;
    const res = recordTransaction({
      type: 'STOCK_IN',
      itemCode: targetCode,
      qty: numQty,
      toLocation: dustDestLoc || '8100',
      barcode: `ACTUAL-${actualFromDate.replace(/-/g, '')}`,
      docRef: docId,
      actualPeriodStart: actualFromDate,
      actualPeriodEnd: actualToDate,
      note:
        actualNote.trim() ||
        `Dust Actual (${actualFromDate} s/d ${actualToDate}) → ${formatSlocLabel(dustDestLoc || '8100')}`,
    });
    setDustFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setActualQty('');
      setActualNote('');
    }
  };

  return (
    <>
      {/* Contextual Back Link + Page Header */}
      <div className="flex flex-col gap-gutter-sm">
        {canViewPage('transaksi') && (
          <button
            type="button"
            onClick={() => onNavigate('transaksi')}
            className="inline-flex items-center gap-gutter-xs text-light-primary hover:underline font-label text-label-lg w-fit"
          >
            <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>{t.tambahStok.backToTx}</span>
          </button>
        )}

        <div className="flex flex-wrap items-end justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-lg text-light-on-surface">
              {t.tambahStok.title}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.tambahStok.subtitle}
            </p>
          </div>
          <span
            role="status"
            className="inline-flex items-center gap-1 px-3 py-1 rounded-DEFAULT bg-success-container text-on-success-container font-label text-label-sm"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.tambahStok.modeBadge}</span>
          </span>
        </div>

        {/* Segmented Mode Switcher: Manual Inbound vs Excel Upload (Cutrag, DIET & TOAST) */}
        <div
          role="tablist"
          aria-label={t.tambahStok.title}
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant w-fit"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'manual'}
            onClick={() => setMode('manual')}
            className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap ${
              mode === 'manual'
                ? 'bg-light-surface-container-lowest text-light-on-surface shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <PlusSquare className="w-4 h-4" aria-hidden="true" />
            <span>{t.tambahStok.tabManual}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'excel-prod'}
            onClick={() => setMode('excel-prod')}
            className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap ${
              mode === 'excel-prod'
                ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
            <span>{t.tambahStok.tabExcelProd}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'excel-reclaim'}
            onClick={() => setMode('excel-reclaim')}
            className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap ${
              mode === 'excel-reclaim'
                ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>{t.tambahStok.tabExcelReclaim}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'excel-dust'}
            onClick={() => setMode('excel-dust')}
            className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap ${
              mode === 'excel-dust'
                ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
            <span>{t.tambahStok.tabExcelDust}</span>
          </button>
        </div>
      </div>

      {mode === 'manual' ? (
        /* Two-Column Layout: Form (7 cols) + Live Balance Impact Preview (5 cols) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
          {/* Left: Tambah Stok Form */}
          <article className="lg:col-span-7 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.tambahStok.formTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.tambahStok.formSubtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadProductionStockTemplate('SAP')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-DEFAULT bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-high whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.tambahStok.sapDownloadTemplate}</span>
                </button>
                <button
                  type="button"
                  onClick={() => bzManualFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary/10 text-light-primary border border-light-primary/30 font-label text-label-sm hover:bg-light-primary/20 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.tambahStok.quickBzBtn}</span>
                </button>
                <input
                  ref={bzManualFileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    try {
                      const buffer = await file.arrayBuffer();
                      const parsed = parseProductionStockWorkbook(buffer, {
                        defaultQty: Number(defaultQtyInput) || 80,
                        categoryOverride,
                      });
                      if (parsed.length === 0) {
                        setFeedback({ ok: false, text: t.tambahStok.excelEmptyFileError });
                        return;
                      }
                      setParsedRows(parsed);
                      setUploadedFileName(file.name);
                      setExcelFeedback({
                        ok: true,
                        text: t.tambahStok.quickBzLoaded(parsed.length, file.name),
                      });
                      setMode('excel-prod');
                    } catch {
                      setFeedback({ ok: false, text: t.tambahStok.excelParseError });
                    }
                  }}
                  className="hidden"
                />
              </div>
            </header>

            <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.tambahStok.itemLabel}
                  </span>
                  <input
                    type="text"
                    value={manualItemQuery}
                    onChange={(e) => setManualItemQuery(e.target.value)}
                    placeholder={t.common.quickSearchItemPlaceholder}
                    aria-label={t.common.quickSearchItemPlaceholder}
                    className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none w-52"
                  />
                </div>
                <select
                  value={itemCode}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    setItemCode(nextCode);
                    const nextItem = items.find((i) => i.code === nextCode);
                    if (!isRawMaterial21DigitItem(nextItem)) {
                      setCropYear('');
                    } else if (!cropYear && cropYearEntries.length > 0) {
                      setCropYear(cropYearEntries[cropYearEntries.length - 1][1]);
                    }
                    setFeedback(null);
                  }}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  {filteredManualItems.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.name} ({item.code}) — {item.category}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.tambahStok.qtyLabel}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    placeholder={t.tambahStok.qtyPlaceholder}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm tabular-nums placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.tambahStok.supplierLabel}
                  </span>
                  <select
                    value={supplierCode}
                    onChange={(e) => setSupplierCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  >
                    {supplierEntries.map(([code, name]) => (
                      <option key={code} value={code}>
                        {code} — {name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {t.tambahStok.cropYearLabel}
                    </span>
                    {isRaw21 && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-DEFAULT bg-light-primary/10 text-light-primary font-label text-label-sm whitespace-nowrap">
                        {t.tambahStok.cropYearRequiredBadge}
                      </span>
                    )}
                  </div>
                  <select
                    value={cropYear}
                    onChange={(e) => setCropYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  >
                    {!isRaw21 && (
                      <option value="">{t.tambahStok.cropYearNoneOption}</option>
                    )}
                    {cropYearEntries.map(([code, label]) => (
                      <option key={code} value={label}>
                        {code} — {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.tambahStok.docNoLabel}
                  </span>
                  <input
                    type="text"
                    value={docNo}
                    onChange={(e) => setDocNo(e.target.value)}
                    placeholder={t.tambahStok.docNoPlaceholder}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.tambahStok.blNoLabel}
                  </span>
                  <input
                    type="text"
                    value={blNo}
                    onChange={(e) => setBlNo(e.target.value)}
                    placeholder={t.tambahStok.blNoPlaceholder}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.tambahStok.ajuNoLabel}
                  </span>
                  <input
                    type="text"
                    required
                    value={ajuNo}
                    onChange={(e) => setAjuNo(e.target.value)}
                    placeholder={t.tambahStok.ajuNoPlaceholder}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.tambahStok.locationLabel}
                  </span>
                  <select
                    value={location}
                    onChange={(e) => setLocation(e.target.value as ChamberCode)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  >
                    {CHAMBER_CODES.map((ch) => {
                      const stat = chamberOccupancy[ch];
                      const cap = CHAMBER_CAPACITIES[ch];
                      return (
                        <option key={ch} value={ch}>
                          {formatSlocLabel(ch)} ({stat.usedKg.toLocaleString('id-ID')} /{' '}
                          {cap.maxKg.toLocaleString('id-ID')} kg · maks.{' '}
                          {cap.maxBoxes.toLocaleString('id-ID')} C48)
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.tambahStok.chamberStartDateLabel}
                  </span>
                  <input
                    type="date"
                    value={chamberStartDate}
                    onChange={(e) => setChamberStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.tambahStok.chamberEndDateLabel}
                  </span>
                  <input
                    type="date"
                    value={chamberEndDate}
                    onChange={(e) => setChamberEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>
              </div>

              <label className="inline-flex items-center gap-gutter-sm px-3 py-2 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant cursor-pointer w-fit">
                <input
                  type="checkbox"
                  checked={isBlockStock}
                  onChange={(e) => setIsBlockStock(e.target.checked)}
                  className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
                />
                <span className="font-label text-label-sm text-light-on-surface">
                  {t.tambahStok.blockStockLabel}
                </span>
              </label>

              {chamberOverCapacity && (
                <div
                  role="alert"
                  className="rounded-DEFAULT bg-light-error-container text-light-on-error-container border border-light-error/25 px-3 py-2 font-body text-body-md flex items-center gap-gutter-xs"
                >
                  <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                  <span>
                    {t.messages.chamberCapacityExceeded(
                      selectedChamberCap.label,
                      selectedChamberStat.usedKg.toLocaleString('id-ID'),
                      selectedChamberCap.maxKg.toLocaleString('id-ID'),
                      selectedChamberCap.maxBoxes.toLocaleString('id-ID'),
                      (Number.isNaN(add) ? 0 : add).toLocaleString('id-ID')
                    )}
                  </span>
                </div>
              )}

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.tambahStok.noteLabel}
                </span>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t.tambahStok.notePlaceholder}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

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

              <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center justify-center px-4 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change"
                >
                  {t.common.reset}
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-gutter-sm px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change"
                >
                  <PlusSquare className="w-[18px] h-[18px]" aria-hidden="true" />
                  <span>{t.tambahStok.submit}</span>
                </button>
              </footer>
            </form>
          </article>

          {/* Right: Live Balance Impact Preview */}
          <article className="lg:col-span-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-col gap-gutter-xs">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.tambahStok.previewTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.tambahStok.previewSubtitle}
              </p>
            </header>

            {selectedItem && (
              <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.selectedItem}
                  </span>
                  <span className="font-mono text-mono-sm text-light-primary">
                    {selectedItem.code}
                  </span>
                </div>
                <p className="font-title text-title-md text-light-on-surface">
                  {selectedItem.name}
                </p>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.tambahStok.categoryGrade(selectedItem.category, selectedItem.grade)}
                </p>
                {cropYearBalances.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-gutter-xs border-t border-light-outline-variant/60">
                    {cropYearBalances.map((cy) => (
                      <span
                        key={cy.cropYear}
                        className="inline-flex items-center px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm tabular-nums"
                      >
                        CY {cy.cropYear}: {cy.stock.toLocaleString('id-ID')} kg
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-3 gap-gutter-sm">
              <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.tambahStok.beforeStock}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                  {before.toLocaleString('id-ID')} kg
                </span>
              </div>
              <div className="rounded-DEFAULT bg-success-container border border-success/20 p-gutter-sm flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-on-success-container">
                  {t.tambahStok.addition}
                </span>
                <span className="font-mono text-mono-sm text-on-success-container tabular-nums">
                  +{(Number.isNaN(add) ? 0 : add).toLocaleString('id-ID')} kg
                </span>
              </div>
              <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-primary/40 p-gutter-sm flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-primary">
                  {t.tambahStok.afterStock}
                </span>
                <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                  {after.toLocaleString('id-ID')} kg
                </span>
              </div>
            </div>

            {cropYear && (
              <div className="rounded-DEFAULT bg-light-primary/5 border border-light-primary/20 px-3 py-2.5 flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-sm text-light-primary">
                  {t.tambahStok.cropYearImpactTitle(cropYear)}
                </span>
                <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                  {currentCropBefore.toLocaleString('id-ID')} kg →{' '}
                  {currentCropAfter.toLocaleString('id-ID')} kg
                </span>
              </div>
            )}

            {slocBalances && (
              <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.slocRouteTitle}
                  </span>
                  <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                    {selectedChamberCap.label}: {chamberAfterBoxesEq.toLocaleString('id-ID')} /{' '}
                    {selectedChamberCap.maxBoxes.toLocaleString('id-ID')} C48
                  </span>
                </div>
                <p className="font-mono text-mono-sm text-light-primary">
                  {t.tambahStok.slocRouteDesc(formatSlocLabel(location))}
                </p>
                <div className="flex flex-col gap-1">
                  <div className="h-2 w-full rounded-sm bg-light-surface-container overflow-hidden">
                    <div
                      className={`h-full transition-all duration-state-change ${
                        chamberOverCapacity
                          ? 'bg-light-error'
                          : chamberAfterKg / selectedChamberCap.maxKg >= 0.85
                          ? 'bg-warning'
                          : 'bg-light-primary'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round((chamberAfterKg / selectedChamberCap.maxKg) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono text-label-sm tabular-nums text-light-on-surface-variant">
                    <span>
                      {selectedChamberStat.usedKg.toLocaleString('id-ID')} →{' '}
                      {chamberAfterKg.toLocaleString('id-ID')} kg
                    </span>
                    <span>
                      Max {selectedChamberCap.maxKg.toLocaleString('id-ID')} kg (
                      {selectedChamberCap.maxBoxes.toLocaleString('id-ID')} C48)
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-light-outline-variant/60">
                  {CHAMBER_CODES.map((ch) => {
                    const cap = CHAMBER_CAPACITIES[ch];
                    const occ = chamberOccupancy[ch];
                    return (
                      <span
                        key={ch}
                        className={`inline-flex items-center px-2 py-0.5 rounded-DEFAULT border font-mono text-label-sm tabular-nums ${
                          ch === location
                            ? 'bg-light-primary/10 border-light-primary/40 text-light-primary'
                            : 'bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface'
                        }`}
                      >
                        {formatSlocLabel(ch)}: {slocBalances.chambers[ch].toLocaleString('id-ID')} kg ·{' '}
                        {occ.occupancyPct}%/{cap.maxBoxes.toLocaleString('id-ID')} C48
                      </span>
                    );
                  })}
                  <span className="inline-flex items-center px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm text-light-on-surface tabular-nums">
                    8000: {slocBalances.warehouse8000.toLocaleString('id-ID')} kg
                  </span>
                </div>
              </div>
            )}

            <div className="pt-gutter-xs border-t border-light-outline-variant flex items-start gap-gutter-xs">
              <ShieldCheck
                className="w-[18px] h-[18px] text-light-primary shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.tambahStok.auditNote}
              </p>
            </div>
          </article>
        </div>
      ) : mode === 'excel-prod' ? (
        /* Mode 2: Excel Upload for Cutrag Produksi, DIET & TOAST */
        <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-lg">
          {/* Header & File Actions */}
          <header className="flex flex-wrap items-start justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs max-w-2xl">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.tambahStok.excelTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.tambahStok.excelSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => downloadProductionStockTemplate('SAP')}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.sapDownloadTemplate}</span>
              </button>

              <button
                type="button"
                disabled={!interfaceSettings.sap.enabled}
                onClick={handleLoadSapSample}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-low text-light-primary border border-light-primary/25 font-label text-label-lg hover:bg-light-primary/10 disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-state-change whitespace-nowrap"
              >
                <FlaskConical className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.sapLoadSample}</span>
              </button>

              <button
                type="button"
                onClick={() => downloadProductionStockTemplate('MES')}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.excelDownloadTemplate}</span>
              </button>

              <button
                type="button"
                disabled={!interfaceSettings.mes.enabled}
                onClick={handleLoadMesSample}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-low text-light-primary border border-light-primary/25 font-label text-label-lg hover:bg-light-primary/10 disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-state-change whitespace-nowrap"
              >
                <FlaskConical className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.excelLoadSample}</span>
              </button>

              <button
                type="button"
                disabled={!interfaceSettings.sap.enabled && !interfaceSettings.mes.enabled}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-state-change whitespace-nowrap"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.excelChooseFile}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleExcelFileUpload}
                className="hidden"
              />
            </div>
          </header>

          {(!interfaceSettings.sap.enabled || !interfaceSettings.mes.enabled) && (
            <div
              role="status"
              className="rounded-DEFAULT border border-warning/30 bg-warning-container text-on-warning-container px-3 py-2 font-body text-body-md flex items-center gap-gutter-xs"
            >
              <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              <span>
                {!interfaceSettings.sap.enabled && !interfaceSettings.mes.enabled
                  ? `${t.messages.interfaceSapDisabled} · ${t.messages.interfaceMesDisabled}`
                  : !interfaceSettings.sap.enabled
                  ? t.messages.interfaceSapDisabled
                  : t.messages.interfaceMesDisabled}
              </span>
            </div>
          )}

          {/* Column Hint + Upload Options Strip */}
          <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-md">
            <p className="font-mono text-mono-sm text-light-on-surface-variant">
              {t.tambahStok.excelDropHint}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-md items-end">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.tambahStok.prodDestLabel}
                </span>
                <select
                  value={prodDestLoc}
                  onChange={(e) =>
                    setProdDestLoc(e.target.value as 'AUTO_SAP_SLOC' | StorageLocationCode)
                  }
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="AUTO_SAP_SLOC">{t.tambahStok.prodDestAutoSap}</option>
                  <option value="8000">{formatSlocLabel('8000')}</option>
                  <option value="7100">{formatSlocLabel('7100')}</option>
                  {CHAMBER_CODES.map((ch) => (
                    <option key={ch} value={ch}>
                      {formatSlocLabel(ch)} ({chamberOccupancy[ch].usedKg.toLocaleString('id-ID')} /{' '}
                      {CHAMBER_CAPACITIES[ch].maxKg.toLocaleString('id-ID')} kg)
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.tambahStok.excelCategoryLabel}
                </span>
                <select
                  value={categoryOverride}
                  onChange={(e) =>
                    setCategoryOverride(e.target.value as CategoryOverrideOption)
                  }
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="AUTO">{t.tambahStok.excelCatAuto}</option>
                  <option value="CUTRAG PRODUKSI">{t.tambahStok.excelCatCutrag}</option>
                  <option value="DIET">{t.tambahStok.excelCatDiet}</option>
                  <option value="TOAST">{t.tambahStok.excelCatToast}</option>
                  <option value="MIX TOB">{t.tambahStok.excelCatMixTob}</option>
                  <option value="CASING FLAVOR">{t.tambahStok.excelCatFlavor}</option>
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.tambahStok.sapFilterLabel}
                </span>
                <select
                  value={sapRowFilter}
                  onChange={(e) => setSapRowFilter(e.target.value as 'ALL' | 'MAIN_ONLY')}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="ALL">{t.tambahStok.sapFilterAll}</option>
                  <option value="MAIN_ONLY">{t.tambahStok.sapFilterCutragOnly}</option>
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.tambahStok.excelDefaultQtyLabel}
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={defaultQtyInput}
                  onChange={(e) => setDefaultQtyInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <label className="flex items-center gap-gutter-sm py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
                />
                <span className="font-body text-body-md text-light-on-surface">
                  {t.tambahStok.excelSkipDuplicateLabel}
                </span>
              </label>
            </div>

            {prodDestLoc !== 'AUTO_SAP_SLOC' &&
              prodDestLoc !== '8000' &&
              prodDestLoc !== '7100' &&
              prodDestLoc !== '8100' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-1">
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-light-on-surface">
                      {t.tambahStok.prodChamberStartLabel}
                    </span>
                    <input
                      type="date"
                      value={prodChamberStart}
                      onChange={(e) => setProdChamberStart(e.target.value)}
                      className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-light-on-surface">
                      {t.tambahStok.prodChamberEndLabel}
                    </span>
                    <input
                      type="date"
                      value={prodChamberEnd}
                      onChange={(e) => setProdChamberEnd(e.target.value)}
                      className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                    />
                  </label>
                </div>
              )}
          </div>

          {excelFeedback && (
            <div
              role="status"
              className={`rounded-DEFAULT border px-3 py-2.5 font-body text-body-md flex items-center gap-gutter-xs ${
                excelFeedback.ok
                  ? 'bg-success-container text-on-success-container border-success/20'
                  : 'bg-light-error-container text-light-on-error-container border-light-error/20'
              }`}
            >
              {excelFeedback.ok ? (
                <CheckCircle2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              )}
              <span>{excelFeedback.text}</span>
            </div>
          )}

          {/* Summary Strip + Preview Table */}
          {parsedRows.length === 0 ? (
            <div className="py-12 px-4 text-center border-t border-light-outline-variant flex flex-col items-center gap-gutter-sm">
              <FileSpreadsheet
                className="w-8 h-8 text-light-on-surface-variant"
                aria-hidden="true"
              />
              <p className="font-body text-body-md text-light-on-surface-variant max-w-xl">
                {t.tambahStok.excelEmptyPreview}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md py-gutter-md border-y border-light-outline-variant">
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricTotal}
                  </span>
                  <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                    {previewEvaluation.rows.length}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricReady}
                  </span>
                  <span className="font-headline text-headline-md text-success tabular-nums">
                    {previewEvaluation.readyCount}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricDupSkipped}
                  </span>
                  <span className="font-headline text-headline-md text-warning tabular-nums">
                    {previewEvaluation.dupOrInvalidCount}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricAddedKg}
                  </span>
                  <span className="font-headline text-headline-md text-light-primary tabular-nums">
                    +{previewEvaluation.totalAddKg.toLocaleString('id-ID')} kg
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 bg-light-surface-container-low z-10">
                    <tr className="border-y border-light-outline-variant">
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColRow}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColCategory}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColSapCode}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColName}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColPpg}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColLotId}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColRefDate}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.tambahStok.excelColQty}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColStatus}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                    {previewEvaluation.rows.map((row, idx) => {
                      const statusText = !row.valid
                        ? `${t.tambahStok.excelStatusInvalid}${
                            row.errorReason ? ` (${row.errorReason})` : ''
                          }`
                        : row.filteredOut
                        ? 'Filtered'
                        : row.isDup
                        ? t.tambahStok.excelStatusDuplicate
                        : row.isNewItem
                        ? t.tambahStok.excelStatusNewItem
                        : t.tambahStok.excelStatusReady;

                      const statusClass = !row.valid
                        ? 'text-light-error'
                        : row.filteredOut
                        ? 'text-light-on-surface-variant'
                        : row.isDup
                        ? 'text-warning'
                        : row.isNewItem
                        ? 'text-light-primary'
                        : 'text-success';

                      return (
                        <tr
                          key={`${row.rowNumber}-${row.sapCode}-${row.batchNo}-${row.lotId}-${idx}`}
                          className={`hover:bg-light-surface-container-low/50 ${
                            !row.willImport ? 'opacity-60' : ''
                          }`}
                        >
                          <td className="px-3 py-2 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 font-label text-label-sm whitespace-nowrap">
                            <div>{row.category}</div>
                            {row.matGroupDesc && (
                              <div className="font-mono text-label-sm text-light-on-surface-variant">
                                {row.matGroupDesc}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                            {row.sapCode || '-'}
                          </td>
                          <td className="px-3 py-2 max-w-xs truncate" title={row.itemName}>
                            {row.itemName || '-'}
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                            <div>{row.ppgNo || row.batchNo || '-'}</div>
                            <div className="text-label-sm text-light-on-surface-variant">
                              {[row.prodProcessDesc, row.sapStorageLocation].filter(Boolean).join(' · ') || '-'}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm text-light-primary tabular-nums whitespace-nowrap">
                            {row.lotId || '-'}
                          </td>
                          <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                            {[row.workOrder, row.workDate].filter(Boolean).join(' · ') || '-'}
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                            {row.qty.toLocaleString('id-ID')} kg
                            {row.usedFallbackQty && (
                              <span className="block text-label-sm text-light-on-surface-variant">
                                {t.tambahStok.excelFallbackQtyTag}
                              </span>
                            )}
                          </td>
                          <td className={`px-3 py-2 font-label text-label-sm whitespace-nowrap ${statusClass}`}>
                            {statusText}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <footer className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  {uploadedFileName}
                </span>

                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <button
                    type="button"
                    onClick={handleClearExcelPreview}
                    className="inline-flex items-center gap-gutter-xs px-4 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>{t.tambahStok.excelClearRows}</span>
                  </button>

                  <button
                    type="button"
                    disabled={previewEvaluation.readyCount === 0}
                    onClick={handleCommitExcelStockIn}
                    className="inline-flex items-center gap-gutter-sm px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-state-change whitespace-nowrap"
                  >
                    <PlusSquare className="w-[18px] h-[18px]" aria-hidden="true" />
                    <span>
                      {t.tambahStok.excelCommitBtn(
                        previewEvaluation.readyCount,
                        previewEvaluation.totalAddKg.toLocaleString('id-ID'),
                        prodDestLoc === 'AUTO_SAP_SLOC'
                          ? 'SAP ST.Loc'
                          : formatSlocLabel(prodDestLoc)
                      )}
                    </span>
                  </button>
                </div>
              </footer>
            </>
          )}
        </section>
      ) : mode === 'excel-reclaim' ? (
        /* Mode 3: Excel Upload Reclaim Tobacco (WIP Template -> 8000) */
        <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-lg">
          <header className="flex flex-wrap items-start justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs max-w-2xl">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.tambahStok.reclaimTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.tambahStok.reclaimSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={downloadReclaimTemplate}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.reclaimDownloadTemplate}</span>
              </button>

              <button
                type="button"
                onClick={handleLoadReclaimSample}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-low text-light-primary border border-light-primary/25 font-label text-label-lg hover:bg-light-primary/10 transition-colors duration-state-change whitespace-nowrap"
              >
                <FlaskConical className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.reclaimLoadSample}</span>
              </button>

              <button
                type="button"
                onClick={() => reclaimFileInputRef.current?.click()}
                className="inline-flex items-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.excelChooseFile}</span>
              </button>
              <input
                ref={reclaimFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleReclaimFileUpload}
                className="hidden"
              />
            </div>
          </header>

          <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-md">
            <p className="font-mono text-mono-sm text-light-on-surface-variant">
              {t.tambahStok.reclaimDropHint}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md items-end">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.tambahStok.reclaimDestLabel}
                </span>
                <select
                  value={reclaimDestLoc}
                  onChange={(e) =>
                    setReclaimDestLoc(e.target.value as StorageLocationCode)
                  }
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="8000">{formatSlocLabel('8000')}</option>
                  {CHAMBER_CODES.map((ch) => (
                    <option key={ch} value={ch}>
                      {formatSlocLabel(ch)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.tambahStok.reclaimDefaultWeightLabel}
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={reclaimDefaultWeight}
                  onChange={(e) => setReclaimDefaultWeight(e.target.value)}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <label className="flex items-center gap-gutter-sm py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reclaimSkipDup}
                  onChange={(e) => setReclaimSkipDup(e.target.checked)}
                  className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
                />
                <span className="font-body text-body-md text-light-on-surface">
                  {t.tambahStok.reclaimSkipDuplicateLabel}
                </span>
              </label>
            </div>
          </div>

          {reclaimFeedback && (
            <div
              role="status"
              className={`rounded-DEFAULT border px-3 py-2.5 font-body text-body-md flex items-center gap-gutter-xs ${
                reclaimFeedback.ok
                  ? 'bg-success-container text-on-success-container border-success/20'
                  : 'bg-light-error-container text-light-on-error-container border-light-error/20'
              }`}
            >
              {reclaimFeedback.ok ? (
                <CheckCircle2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              )}
              <span>{reclaimFeedback.text}</span>
            </div>
          )}

          {reclaimRows.length === 0 ? (
            <div className="py-12 px-4 text-center border-t border-light-outline-variant flex flex-col items-center gap-gutter-sm">
              <RefreshCw
                className="w-8 h-8 text-light-on-surface-variant"
                aria-hidden="true"
              />
              <p className="font-body text-body-md text-light-on-surface-variant max-w-xl">
                {t.tambahStok.reclaimEmptyPreview}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md py-gutter-md border-y border-light-outline-variant">
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricTotal}
                  </span>
                  <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                    {reclaimEvaluation.rows.length}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricReady}
                  </span>
                  <span className="font-headline text-headline-md text-success tabular-nums">
                    {reclaimEvaluation.readyCount}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricDupSkipped}
                  </span>
                  <span className="font-headline text-headline-md text-warning tabular-nums">
                    {reclaimEvaluation.dupOrInvalidCount}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricAddedKg}
                  </span>
                  <span className="font-headline text-headline-md text-light-primary tabular-nums">
                    +{reclaimEvaluation.totalAddKg.toLocaleString('id-ID')} kg
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 bg-light-surface-container-low z-10">
                    <tr className="border-y border-light-outline-variant">
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColRow}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.reclaimColBarcode}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.reclaimColReclaim}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.reclaimColFg}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.reclaimColCutRag}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.reclaimColDates}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.reclaimColMeta}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.tambahStok.reclaimColWeight}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColStatus}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                    {reclaimEvaluation.rows.map((row, idx) => {
                      const statusText = !row.valid
                        ? `${t.tambahStok.excelStatusInvalid}${
                            row.errorReason ? ` (${row.errorReason})` : ''
                          }`
                        : row.isDup
                        ? t.tambahStok.reclaimDupStatus
                        : row.isNewItem
                        ? t.tambahStok.excelStatusNewItem
                        : t.tambahStok.excelStatusReady;

                      const statusClass = !row.valid
                        ? 'text-light-error'
                        : row.isDup
                        ? 'text-warning'
                        : row.isNewItem
                        ? 'text-light-primary'
                        : 'text-success';

                      return (
                        <tr
                          key={`${row.rowNumber}-${row.barcodeId}-${idx}`}
                          className={`hover:bg-light-surface-container-low/50 ${
                            !row.willImport ? 'opacity-60' : ''
                          }`}
                        >
                          <td className="px-3 py-2 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                            {row.barcodeId || '-'}
                          </td>
                          <td className="px-3 py-2 max-w-[220px]">
                            <div className="font-mono text-mono-sm text-light-on-surface">
                              {row.reclaimCode || '-'}
                            </div>
                            <div
                              className="text-label-sm text-light-on-surface-variant truncate"
                              title={row.reclaimName}
                            >
                              {row.reclaimName || '-'}
                            </div>
                          </td>
                          <td className="px-3 py-2 max-w-[200px]">
                            <div className="font-mono text-mono-sm text-light-on-surface">
                              {row.finishedGoodsCode || '-'}
                            </div>
                            <div
                              className="text-label-sm text-light-on-surface-variant truncate"
                              title={row.finishedGoodsName}
                            >
                              {row.finishedGoodsName || '-'}
                            </div>
                          </td>
                          <td className="px-3 py-2 max-w-[200px]">
                            <div className="font-mono text-mono-sm text-light-on-surface">
                              {row.cutRagCode || '-'}
                            </div>
                            <div
                              className="text-label-sm text-light-on-surface-variant truncate"
                              title={row.cutRagName}
                            >
                              {row.cutRagName || '-'}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap">
                            <div>{row.packingDate || '-'}</div>
                            <div>{row.expiredDate || row.bestBeforeDate || '-'}</div>
                          </td>
                          <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap">
                            {row.cutWidth ? `CW ${row.cutWidth}` : '-'} · WIP {row.wipType || '1'} · Leaf {row.specialLeaf || 'N'}
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                            {row.weight.toLocaleString('id-ID')} kg
                          </td>
                          <td className={`px-3 py-2 font-label text-label-sm whitespace-nowrap ${statusClass}`}>
                            {statusText}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <footer className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  {reclaimFileName}
                </span>

                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <button
                    type="button"
                    onClick={handleClearReclaimPreview}
                    className="inline-flex items-center gap-gutter-xs px-4 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>{t.tambahStok.excelClearRows}</span>
                  </button>

                  <button
                    type="button"
                    disabled={reclaimEvaluation.readyCount === 0}
                    onClick={handleCommitReclaimStockIn}
                    className="inline-flex items-center gap-gutter-sm px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-state-change whitespace-nowrap"
                  >
                    <PlusSquare className="w-[18px] h-[18px]" aria-hidden="true" />
                    <span>
                      {t.tambahStok.reclaimCommitBtn(
                        reclaimEvaluation.readyCount,
                        reclaimEvaluation.totalAddKg.toLocaleString('id-ID')
                      )}
                    </span>
                  </button>
                </div>
              </footer>
            </>
          )}
        </section>
      ) : (
        /* Mode 4: Excel Upload Dust / Scrap & Actual Entry -> Gudang 8100 */
        <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-lg">
          <header className="flex flex-wrap items-start justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs max-w-2xl">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.tambahStok.dustTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.tambahStok.dustSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => downloadDustTemplate('barcode')}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.dustDownloadTemplate}</span>
              </button>

              <button
                type="button"
                onClick={() => downloadDustTemplate('actual')}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.dustActualTemplateBtn}</span>
              </button>

              <button
                type="button"
                onClick={handleLoadDustSample}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-low text-light-primary border border-light-primary/25 font-label text-label-lg hover:bg-light-primary/10 transition-colors duration-state-change whitespace-nowrap"
              >
                <FlaskConical className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.dustLoadSample}</span>
              </button>

              <button
                type="button"
                onClick={handleLoadDustActualSample}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-low text-light-primary border border-light-primary/25 font-label text-label-lg hover:bg-light-primary/10 transition-colors duration-state-change whitespace-nowrap"
              >
                <FlaskConical className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.dustActualSampleBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => dustFileInputRef.current?.click()}
                className="inline-flex items-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>{t.tambahStok.excelChooseFile}</span>
              </button>
              <input
                ref={dustFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleDustFileUpload}
                className="hidden"
              />
            </div>
          </header>

          {/* Sub-mode Toggle: Label Box Excel (1ID4) vs Based on Actual (Periode Tanggal) */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant w-fit">
            <button
              type="button"
              onClick={() => setDustSubMode('barcode')}
              className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors whitespace-nowrap ${
                dustSubMode === 'barcode'
                  ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.tambahStok.dustModeBarcodeTab}
            </button>
            <button
              type="button"
              onClick={() => setDustSubMode('actual')}
              className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors whitespace-nowrap ${
                dustSubMode === 'actual'
                  ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.tambahStok.dustModeActualTab}
            </button>
          </div>

          {dustSubMode === 'actual' && (
            <form
              onSubmit={handleManualActualDustSubmit}
              className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-md"
            >
              <div>
                <h4 className="font-headline text-title-md text-light-on-surface">
                  {t.tambahStok.dustActualFormTitle}
                </h4>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.tambahStok.dustActualFormSubtitle}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-sm items-end">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    {t.tambahStok.dustActualFromDate}
                  </span>
                  <input
                    type="date"
                    required
                    value={actualFromDate}
                    onChange={(e) => setActualFromDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    {t.tambahStok.dustActualToDate}
                  </span>
                  <input
                    type="date"
                    required
                    value={actualToDate}
                    onChange={(e) => setActualToDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    {t.tambahStok.itemLabel}
                  </span>
                  <select
                    value={actualItemCode}
                    onChange={(e) => setActualItemCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
                  >
                    {(dustItems.length > 0 ? dustItems : items).map((it) => (
                      <option key={it.code} value={it.code}>
                        {it.name} ({it.code})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    {t.tambahStok.dustActualQtyLabel}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={actualQty}
                    onChange={(e) => setActualQty(e.target.value)}
                    placeholder="150"
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors whitespace-nowrap"
                >
                  <PlusSquare className="w-4 h-4" aria-hidden="true" />
                  <span>{t.tambahStok.dustActualSubmitBtn}</span>
                </button>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface">
                  {t.tambahStok.dustActualNoteLabel}
                </span>
                <input
                  type="text"
                  value={actualNote}
                  onChange={(e) => setActualNote(e.target.value)}
                  placeholder={`Contoh: Dust timbangan aktual tgl 1-10 = 150 kg → 8100`}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
                />
              </label>
            </form>
          )}

          <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-md">
            <p className="font-mono text-mono-sm text-light-on-surface-variant">
              {t.tambahStok.dustDropHint}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md items-end">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.tambahStok.reclaimDestLabel}
                </span>
                <select
                  value={dustDestLoc}
                  onChange={(e) =>
                    setDustDestLoc(e.target.value as StorageLocationCode)
                  }
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="8100">{formatSlocLabel('8100')}</option>
                  <option value="8000">{formatSlocLabel('8000')}</option>
                  {CHAMBER_CODES.map((ch) => (
                    <option key={ch} value={ch}>
                      {formatSlocLabel(ch)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.tambahStok.reclaimDefaultWeightLabel}
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={dustDefaultWeight}
                  onChange={(e) => setDustDefaultWeight(e.target.value)}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <label className="flex items-center gap-gutter-sm py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dustSkipDup}
                  onChange={(e) => setDustSkipDup(e.target.checked)}
                  className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
                />
                <span className="font-body text-body-md text-light-on-surface">
                  {t.tambahStok.reclaimSkipDuplicateLabel}
                </span>
              </label>
            </div>
          </div>

          {dustFeedback && (
            <div
              role="status"
              className={`rounded-DEFAULT border px-3 py-2.5 font-body text-body-md flex items-center gap-gutter-xs ${
                dustFeedback.ok
                  ? 'bg-success-container text-on-success-container border-success/20'
                  : 'bg-light-error-container text-light-on-error-container border-light-error/20'
              }`}
            >
              {dustFeedback.ok ? (
                <CheckCircle2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              )}
              <span>{dustFeedback.text}</span>
            </div>
          )}

          {dustRows.length === 0 ? (
            <div className="py-12 px-4 text-center border-t border-light-outline-variant flex flex-col items-center gap-gutter-sm">
              <FileSpreadsheet
                className="w-8 h-8 text-light-on-surface-variant"
                aria-hidden="true"
              />
              <p className="font-body text-body-md text-light-on-surface-variant max-w-xl">
                {t.tambahStok.dustEmptyPreview}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md py-gutter-md border-y border-light-outline-variant">
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricTotal}
                  </span>
                  <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                    {dustEvaluation.rows.length}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricReady}
                  </span>
                  <span className="font-headline text-headline-md text-success tabular-nums">
                    {dustEvaluation.readyCount}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricDupSkipped}
                  </span>
                  <span className="font-headline text-headline-md text-warning tabular-nums">
                    {dustEvaluation.dupOrInvalidCount}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.tambahStok.excelMetricAddedKg}
                  </span>
                  <span className="font-headline text-headline-md text-light-primary tabular-nums">
                    +{dustEvaluation.totalAddKg.toLocaleString('id-ID')} kg
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 bg-light-surface-container-low z-10">
                    <tr className="border-y border-light-outline-variant">
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColRow}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.dustColBarcode}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.dustColMaterial}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.dustColType}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.dustColDates}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                        {t.tambahStok.dustColWeight}
                      </th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                        {t.tambahStok.excelColStatus}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                    {dustEvaluation.rows.map((row, idx) => {
                      const statusText = !row.valid
                        ? `${t.tambahStok.excelStatusInvalid}${
                            row.errorReason ? ` (${row.errorReason})` : ''
                          }`
                        : row.isDup
                        ? t.tambahStok.dustDupStatus
                        : row.isNewItem
                        ? t.tambahStok.excelStatusNewItem
                        : t.tambahStok.excelStatusReady;

                      const statusClass = !row.valid
                        ? 'text-light-error'
                        : row.isDup
                        ? 'text-warning'
                        : row.isNewItem
                        ? 'text-light-primary'
                        : 'text-success';

                      return (
                        <tr
                          key={`${row.rowNumber}-${row.barcodeId}-${idx}`}
                          className={`hover:bg-light-surface-container-low/50 ${
                            !row.willImport ? 'opacity-60' : ''
                          }`}
                        >
                          <td className="px-3 py-2 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                            {row.barcodeId || '-'}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-mono text-mono-sm text-light-on-surface">
                              {row.materialId || '-'}
                            </div>
                            <div className="text-label-sm text-light-on-surface-variant">
                              {row.materialName || '-'}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap">
                            {row.materialType || 'SCRAP'} · {row.unit || 'kg'}
                          </td>
                          <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap tabular-nums">
                            {row.isActualPeriod ? (
                              <span>
                                {row.startDate || row.packingDate || '-'} →{' '}
                                {row.endDate || '-'}
                              </span>
                            ) : (
                              <>
                                <div>{row.packingDate || '-'}</div>
                                <div>{row.bestBeforeDate || '-'}</div>
                              </>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                            {row.weight.toLocaleString('id-ID')} kg
                          </td>
                          <td className={`px-3 py-2 font-label text-label-sm whitespace-nowrap ${statusClass}`}>
                            {statusText}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <footer className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  {dustFileName}
                </span>

                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <button
                    type="button"
                    onClick={handleClearDustPreview}
                    className="inline-flex items-center gap-gutter-xs px-4 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>{t.tambahStok.excelClearRows}</span>
                  </button>

                  <button
                    type="button"
                    disabled={dustEvaluation.readyCount === 0}
                    onClick={handleCommitDustStockIn}
                    className="inline-flex items-center gap-gutter-sm px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-state-change whitespace-nowrap"
                  >
                    <PlusSquare className="w-[18px] h-[18px]" aria-hidden="true" />
                    <span>
                      {t.tambahStok.dustCommitBtn(
                        dustEvaluation.readyCount,
                        dustEvaluation.totalAddKg.toLocaleString('id-ID'),
                        formatSlocLabel(dustDestLoc)
                      )}
                    </span>
                  </button>
                </div>
              </footer>
            </>
          )}
        </section>
      )}
    </>
  );
}
