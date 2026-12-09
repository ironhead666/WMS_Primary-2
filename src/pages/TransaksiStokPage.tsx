import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  Info,
  QrCode,
  RefreshCw,
  ScanBarcode,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import {
  ChamberCode,
  PageId,
  ReclaimDispatchCarton,
  ReclaimMetadata,
  StockTransaction,
  TransactionType,
} from '../types/wms';
import {
  CHAMBER_CAPACITIES,
  CHAMBER_CODES,
  computeAllChamberOccupancy,
  computeCropYearBalances,
  computeSlocBalances,
  computeStockStatus,
  exportToCsv,
  formatSlocLabel,
  isRawMaterial21DigitItem,
  parseBarcode,
} from '../utils/barcode';
import { extractCartonFromReclaimBarcode } from '../utils/reclaimParser';

interface TransaksiStokPageProps {
  onNavigate?: (page: PageId) => void;
}

type TransaksiPageTab = 'general' | 'reclaim';
type ReclaimBoxStatusFilter = 'AVAILABLE_8000' | 'MOVED_7100' | 'ALL';

interface ReclaimBoxRow {
  txId: number;
  barcodeId: string;
  reclaimCode: string;
  reclaimName: string;
  qty: number;
  batchNo?: string;
  lotId?: string;
  cartonNo: string;
  stockInTime: string;
  reclaimMeta?: ReclaimMetadata;
  status: 'AVAILABLE_8000' | 'MOVED_7100';
  movedTx?: StockTransaction;
}

export function TransaksiStokPage({ onNavigate }: TransaksiStokPageProps) {
  const {
    currentUser,
    items,
    grades,
    references,
    transactions,
    alertSettings,
    canViewPage,
    isDuplicateCarton,
    recordTransaction,
    bulkDispatchReclaimTo7100,
    t,
  } = useWms();

  const [pageTab, setPageTab] = useState<TransaksiPageTab>('general');

  // --- Tab 1: General Scanner & Mutasi Umum ---
  const cropYearOptions = useMemo(
    () =>
      Object.entries(references.crop_year).sort(([a], [b]) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [references.crop_year]
  );

  const [barcodeInput, setBarcodeInput] = useState('040501J01250004120180');
  const [transType, setTransType] = useState<TransactionType>('MOVE_TO_PRODUCTION');
  const [manualItemCode, setManualItemCode] = useState(items[0]?.code ?? '1000026302');
  const [manualQty, setManualQty] = useState('');
  const [manualCropYear, setManualCropYear] = useState(
    cropYearOptions[cropYearOptions.length - 1]?.[1] ?? ''
  );
  const [poNo, setPoNo] = useState('');
  const [ajuNo, setAjuNo] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [lotId, setLotId] = useState('');
  const [chamberCode, setChamberCode] = useState<ChamberCode>('CHAMBER_1');
  const [note, setNote] = useState('');
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const parsed = useMemo(
    () => parseBarcode(barcodeInput, references, grades, items),
    [barcodeInput, references, grades, items]
  );

  const isProdMode = transType === 'MOVE_TO_PRODUCTION';
  const isTransferMode = transType === 'TRANSFER_WAREHOUSE';
  const isManualStockIn = transType === 'STOCK_IN';
  const isAdjustMode = transType === 'ADJUST_ADD' || transType === 'ADJUST_SUB';

  const activeItem = isProdMode
    ? parsed.matchedItem
    : items.find((i) => i.code === manualItemCode) ?? null;

  const cropYearBalances = useMemo(
    () =>
      activeItem
        ? computeCropYearBalances(transactions, activeItem.code, references)
        : [],
    [activeItem, transactions, references]
  );

  const slocBalances = useMemo(
    () =>
      activeItem
        ? computeSlocBalances(transactions, activeItem.code, activeItem.stock)
        : null,
    [activeItem, transactions]
  );

  const chamberOccupancy = useMemo(
    () => computeAllChamberOccupancy(items, transactions),
    [items, transactions]
  );

  const activeStock = useMemo(() => {
    if (!activeItem) return 0;
    const avail8000 = slocBalances?.warehouse8000 ?? activeItem.stock;
    if (
      parsed.valid &&
      parsed.formatKey === '21' &&
      parsed.cropYearLabel &&
      cropYearBalances.length > 0
    ) {
      const cyStock =
        cropYearBalances.find((b) => b.cropYear === parsed.cropYearLabel)?.stock ?? 0;
      return Math.min(cyStock, avail8000);
    }
    return avail8000;
  }, [activeItem, parsed, cropYearBalances, slocBalances]);

  const stockEnough = parsed.valid && activeItem ? activeStock >= parsed.finalQty : false;

  const duplicateDetected =
    isProdMode &&
    parsed.valid &&
    alertSettings.warnDuplicateCarton &&
    isDuplicateCarton(
      barcodeInput,
      parsed.formatKey === 'reclaim' ? undefined : parsed.cartonNo,
      parsed.formatKey === 'reclaim' ? undefined : lotId.trim() || undefined
    );

  const lowStockWarning = useMemo(() => {
    if (!alertSettings.bannerOnTransaction || !activeItem) return null;
    const status = computeStockStatus(activeItem.stock, activeItem.minThreshold);
    if (status === 'Aman') return null;
    return {
      statusLabel: status === 'Menipis' ? t.common.statusLow : t.common.statusCritical,
      itemName: activeItem.name,
      stock: activeItem.stock,
      minThreshold: activeItem.minThreshold,
    };
  }, [alertSettings.bannerOnTransaction, activeItem, t.common.statusCritical, t.common.statusLow]);

  const localizedFormatLabel =
    parsed.formatKey === '21'
      ? t.transaksi.format21
      : parsed.formatKey === '16'
      ? t.transaksi.format16
      : parsed.formatKey === '18'
      ? t.transaksi.format18
      : parsed.formatKey === 'reclaim'
      ? t.transaksi.formatReclaim
      : t.transaksi.invalidFormat;

  const handleSampleClick = (sample: string) => {
    setBarcodeInput(sample);
    setTransType('MOVE_TO_PRODUCTION');
    setAllowDuplicate(false);
    setFeedback(null);
  };

  const handleReset = () => {
    setManualQty('');
    setPoNo('');
    setAjuNo('');
    setBatchNo('');
    setLotId('');
    setNote('');
    setAllowDuplicate(false);
    setFeedback(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (isProdMode) {
      if (!parsed.valid) {
        setFeedback({
          ok: false,
          text:
            parsed.errorReason === 'crop_year'
              ? t.transaksi.errInvalidCropYear(parsed.cropYearCode || '')
              : t.transaksi.errInvalidBarcodeSubmit,
        });
        return;
      }
      if (!parsed.matchedItem) {
        setFeedback({
          ok: false,
          text: t.transaksi.errUnmappedGrade(parsed.gradeCode),
        });
        return;
      }

      const cleanScanBarcode = barcodeInput.trim().toUpperCase();
      const matchingReclaimIn =
        parsed.formatKey === 'reclaim'
          ? transactions.find(
              (tx) =>
                !tx.reversed &&
                tx.type === 'STOCK_IN' &&
                tx.barcode.trim().toUpperCase() === cleanScanBarcode
            )
          : undefined;

      const defaultLotId =
        parsed.formatKey === 'reclaim'
          ? `RCM-${parsed.cropOrDate.replace(/-/g, '').slice(2, 8)}-${parsed.cartonNo}`
          : parsed.cartonNo
          ? `LOT-${parsed.cartonNo}`
          : undefined;

      const defaultBatch =
        parsed.formatKey === 'reclaim'
          ? parsed.cropOrDate
          : parsed.cropYearLabel || undefined;

      const res = recordTransaction({
        type: 'MOVE_TO_PRODUCTION',
        itemCode: parsed.matchedItem.code,
        qty: parsed.finalQty,
        fromLocation: '8000',
        toLocation: '7100',
        barcode: parsed.formatKey === 'reclaim' ? cleanScanBarcode : barcodeInput,
        cartonNo: parsed.cartonNo,
        batchNo: batchNo.trim() || defaultBatch,
        lotId: lotId.trim() || matchingReclaimIn?.lotId || defaultLotId,
        gradeCode: parsed.gradeCode,
        cropYear: parsed.cropYearLabel,
        poNo: poNo || undefined,
        ajuNo: ajuNo || undefined,
        note: note || t.transaksi.defaultProdNote,
        allowDuplicateCarton: allowDuplicate,
        reclaimMeta: matchingReclaimIn?.reclaimMeta,
      });
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        setPoNo('');
        setAjuNo('');
        setBatchNo('');
        setLotId('');
        setNote('');
        setAllowDuplicate(false);
      }
      return;
    }

    if (isManualStockIn) {
      if (!poNo.trim()) {
        setFeedback({ ok: false, text: t.messages.poRequired });
        return;
      }
      if (!ajuNo.trim()) {
        setFeedback({ ok: false, text: t.messages.ajuRequired });
        return;
      }
    }

    const qtyNum = Number(manualQty);
    const res = recordTransaction({
      type: transType,
      itemCode: manualItemCode,
      qty: qtyNum,
      fromLocation: isTransferMode
        ? chamberCode
        : transType === 'STOCK_OUT' || transType === 'ADJUST_SUB'
        ? '8000'
        : undefined,
      toLocation: isManualStockIn
        ? chamberCode
        : isTransferMode || transType === 'ADJUST_ADD'
        ? '8000'
        : undefined,
      barcode: '-',
      batchNo: isManualStockIn || isTransferMode ? undefined : batchNo.trim() || undefined,
      lotId: isManualStockIn || isTransferMode ? undefined : lotId.trim() || undefined,
      cropYear: manualCropYear || undefined,
      poNo: poNo.trim() || undefined,
      ajuNo: ajuNo.trim() || undefined,
      note,
    });
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setManualQty('');
      setPoNo('');
      setAjuNo('');
      setBatchNo('');
      setLotId('');
      setNote('');
    }
  };

  // --- Tab 2: Kelola Reclaim (8000 -> 7100) ---
  const [reclaimSearch, setReclaimSearch] = useState('');
  const [reclaimCodeFilter, setReclaimCodeFilter] = useState('ALL');
  const [reclaimStatusFilter, setReclaimStatusFilter] =
    useState<ReclaimBoxStatusFilter>('AVAILABLE_8000');
  const [reclaimQuickScan, setReclaimQuickScan] = useState('');
  const [reclaimLineNote, setReclaimLineNote] = useState('');
  const [selectedBarcodes, setSelectedBarcodes] = useState<string[]>([]);
  const [reclaimFeedback, setReclaimFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const reclaimItemCodes = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      if (item.category.toUpperCase() === 'RECLAIM') {
        set.add(item.code);
      }
    });
    return set;
  }, [items]);

  const { reclaimBoxes, reclaimHistoryTxs, activeSkuOptions } = useMemo(() => {
    const movedMap = new Map<string, StockTransaction>();
    const history: StockTransaction[] = [];

    for (const tx of transactions) {
      if (tx.reversed) continue;
      const bKey = tx.barcode.trim().toUpperCase();
      const isReclaimTx =
        reclaimItemCodes.has(tx.itemCode) || (bKey.startsWith('1ID') && bKey !== '-');
      if (!isReclaimTx) continue;

      if (tx.type === 'MOVE_TO_PRODUCTION') {
        history.push(tx);
        if (bKey && bKey !== '-' && !movedMap.has(bKey)) {
          movedMap.set(bKey, tx);
        }
      }
    }

    const boxMap = new Map<string, ReclaimBoxRow>();
    const skuMap = new Map<string, string>();

    for (const tx of transactions) {
      if (tx.reversed || tx.type !== 'STOCK_IN') continue;
      const bKey = tx.barcode.trim().toUpperCase();
      if (!bKey || bKey === '-') continue;
      const isReclaimTx = reclaimItemCodes.has(tx.itemCode) || bKey.startsWith('1ID');
      if (!isReclaimTx) continue;

      skuMap.set(tx.itemCode, tx.itemName);
      if (boxMap.has(bKey)) continue;

      const movedTx = movedMap.get(bKey);
      boxMap.set(bKey, {
        txId: tx.id,
        barcodeId: bKey,
        reclaimCode: tx.itemCode,
        reclaimName: tx.itemName,
        qty: Math.abs(tx.qtyDelta),
        batchNo: tx.batchNo,
        lotId: tx.lotId,
        cartonNo: tx.cartonNo || extractCartonFromReclaimBarcode(bKey),
        stockInTime: tx.time,
        reclaimMeta: tx.reclaimMeta,
        status: movedTx ? 'MOVED_7100' : 'AVAILABLE_8000',
        movedTx,
      });
    }

    const boxes = Array.from(boxMap.values()).sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'AVAILABLE_8000' ? -1 : 1;
      }
      const timeCmp = b.stockInTime.localeCompare(a.stockInTime);
      return timeCmp !== 0 ? timeCmp : b.txId - a.txId;
    });

    const skus = Array.from(skuMap.entries()).map(([code, name]) => ({ code, name }));

    return {
      reclaimBoxes: boxes,
      reclaimHistoryTxs: history,
      activeSkuOptions: skus,
    };
  }, [transactions, reclaimItemCodes]);

  const available8000Boxes = useMemo(
    () => reclaimBoxes.filter((b) => b.status === 'AVAILABLE_8000'),
    [reclaimBoxes]
  );

  const moved7100Boxes = useMemo(
    () => reclaimBoxes.filter((b) => b.status === 'MOVED_7100'),
    [reclaimBoxes]
  );

  const totalKg8000 = useMemo(
    () =>
      Number(
        available8000Boxes.reduce((sum, b) => sum + b.qty, 0).toFixed(2)
      ),
    [available8000Boxes]
  );

  const totalKg7100 = useMemo(
    () =>
      Number(
        reclaimHistoryTxs
          .reduce((sum, tx) => sum + Math.abs(tx.qtyDelta), 0)
          .toFixed(2)
      ),
    [reclaimHistoryTxs]
  );

  const filteredReclaimBoxes = useMemo(() => {
    const q = reclaimSearch.trim().toLowerCase();
    return reclaimBoxes.filter((b) => {
      if (reclaimStatusFilter !== 'ALL' && b.status !== reclaimStatusFilter) {
        return false;
      }
      if (reclaimCodeFilter !== 'ALL' && b.reclaimCode !== reclaimCodeFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        b.barcodeId,
        b.reclaimCode,
        b.reclaimName,
        b.lotId ?? '',
        b.cartonNo,
        b.reclaimMeta?.finishedGoodsCode ?? '',
        b.reclaimMeta?.finishedGoodsName ?? '',
        b.reclaimMeta?.cutRagCode ?? '',
        b.reclaimMeta?.cutRagName ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [reclaimBoxes, reclaimSearch, reclaimCodeFilter, reclaimStatusFilter]);

  const filteredAvailableBarcodes = useMemo(
    () =>
      filteredReclaimBoxes
        .filter((b) => b.status === 'AVAILABLE_8000')
        .map((b) => b.barcodeId),
    [filteredReclaimBoxes]
  );

  const selectedBoxSet = useMemo(() => new Set(selectedBarcodes), [selectedBarcodes]);

  const selectedCartons = useMemo(
    () => available8000Boxes.filter((b) => selectedBoxSet.has(b.barcodeId)),
    [available8000Boxes, selectedBoxSet]
  );

  const selectedTotalKg = useMemo(
    () =>
      Number(
        selectedCartons.reduce((sum, b) => sum + b.qty, 0).toFixed(2)
      ),
    [selectedCartons]
  );

  const allFiltered8000Selected =
    filteredAvailableBarcodes.length > 0 &&
    filteredAvailableBarcodes.every((b) => selectedBoxSet.has(b));

  const toggleSelectBarcode = (barcodeId: string) => {
    setReclaimFeedback(null);
    setSelectedBarcodes((prev) =>
      prev.includes(barcodeId)
        ? prev.filter((b) => b !== barcodeId)
        : [...prev, barcodeId]
    );
  };

  const handleToggleSelectAllFiltered = () => {
    setReclaimFeedback(null);
    if (allFiltered8000Selected) {
      const removeSet = new Set(filteredAvailableBarcodes);
      setSelectedBarcodes((prev) => prev.filter((b) => !removeSet.has(b)));
    } else {
      const merged = new Set([...selectedBarcodes, ...filteredAvailableBarcodes]);
      setSelectedBarcodes(Array.from(merged));
    }
  };

  const handleQuickScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = reclaimQuickScan.trim().toUpperCase();
    if (!q) return;

    const match = available8000Boxes.find(
      (b) =>
        b.barcodeId === q ||
        (b.lotId ?? '').toUpperCase() === q ||
        b.cartonNo.toUpperCase() === q
    );

    if (!match) {
      setReclaimFeedback({ ok: false, text: t.transaksi.reclaimQuickScanNotFound });
      return;
    }

    setSelectedBarcodes((prev) =>
      prev.includes(match.barcodeId) ? prev : [...prev, match.barcodeId]
    );
    setReclaimStatusFilter('AVAILABLE_8000');
    setReclaimQuickScan('');
    setReclaimFeedback({
      ok: true,
      text: `${match.barcodeId} (${match.reclaimCode} · ${match.qty} kg)`,
    });
  };

  const dispatchCartonsTo7100 = (boxesToMove: ReclaimBoxRow[]) => {
    if (boxesToMove.length === 0) return;
    const payload: ReclaimDispatchCarton[] = boxesToMove.map((b) => ({
      barcodeId: b.barcodeId,
      reclaimCode: b.reclaimCode,
      reclaimName: b.reclaimName,
      qty: b.qty,
      batchNo: b.batchNo,
      lotId: b.lotId,
      cartonNo: b.cartonNo,
      reclaimMeta: b.reclaimMeta,
    }));

    const res = bulkDispatchReclaimTo7100(payload, reclaimLineNote);
    setReclaimFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      const movedSet = new Set(boxesToMove.map((b) => b.barcodeId));
      setSelectedBarcodes((prev) => prev.filter((b) => !movedSet.has(b)));
      setReclaimLineNote('');
    }
  };

  const handleExportReclaimCsv = () => {
    exportToCsv(
      'reclaim_8000_to_7100.csv',
      [
        'Time',
        'Barcode_ID',
        'Reclaim_Code',
        'Reclaim_Name',
        'FG_Code',
        'CutRag_Code',
        'Packing_Date',
        'Expired_Date',
        'Qty_Kg',
        'From_SLOC',
        'To_SLOC',
        'Lot_ID',
        'Operator',
        'Note',
      ],
      reclaimHistoryTxs.map((tx) => [
        tx.time,
        tx.barcode,
        tx.itemCode,
        tx.itemName,
        tx.reclaimMeta?.finishedGoodsCode ?? '',
        tx.reclaimMeta?.cutRagCode ?? '',
        tx.reclaimMeta?.packingDate ?? tx.batchNo ?? '',
        tx.reclaimMeta?.expiredDate ?? tx.reclaimMeta?.bestBeforeDate ?? '',
        Math.abs(tx.qtyDelta),
        tx.fromLocation ?? '8000',
        tx.toLocation ?? '7100',
        tx.lotId ?? '',
        tx.operator,
        tx.note,
      ])
    );
  };

  return (
    <>
      {/* Page Title & Quick Scanner Readiness */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-headline-lg text-light-on-surface text-balance">
            {t.transaksi.title}
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            {t.transaksi.subtitle}
          </p>
        </div>
        <div
          role="status"
          aria-label={t.transaksi.scannerReady}
          className="inline-flex items-center gap-1.5 font-label text-label-sm text-success whitespace-nowrap shrink-0"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t.transaksi.scannerReady}</span>
        </div>
      </div>

      {/* Mode Switcher: Scanner & Mutasi Umum vs Kelola Reclaim (8000 -> 7100) */}
      <div
        role="tablist"
        aria-label={t.transaksi.title}
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant w-fit"
      >
        <button
          type="button"
          role="tab"
          aria-selected={pageTab === 'general'}
          onClick={() => setPageTab('general')}
          className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap shrink-0 ${
            pageTab === 'general'
              ? 'bg-light-surface-container-lowest text-light-on-surface shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          <ScanBarcode className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t.transaksi.tabGeneral}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={pageTab === 'reclaim'}
          onClick={() => setPageTab('reclaim')}
          className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap shrink-0 ${
            pageTab === 'reclaim'
              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t.transaksi.tabReclaim}</span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            · {available8000Boxes.length}
          </span>
        </button>
      </div>

      {pageTab === 'general' ? (
        <>
          {/* Low Stock Banner if active */}
          {lowStockWarning && (
            <div
              role="status"
              className="rounded-DEFAULT bg-warning-container text-on-warning-container border border-warning/25 px-4 py-3 flex items-center gap-gutter-sm font-body text-body-md"
            >
              <AlertTriangle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              <span>
                {t.transaksi.lowStockBanner(
                  lowStockWarning.statusLabel,
                  lowStockWarning.itemName,
                  lowStockWarning.stock.toLocaleString('id-ID'),
                  lowStockWarning.minThreshold.toLocaleString('id-ID')
                )}
              </span>
            </div>
          )}

          {/* Hero Barcode Scanner & Live Decode Workbench */}
          <section
            aria-label={t.transaksi.scannerTitle}
            className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <ScanBarcode
                  className="w-[22px] h-[22px] text-light-secondary"
                  aria-hidden="true"
                />
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.transaksi.scannerTitle}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t.transaksi.quickSamples}
                </span>
                <button
                  type="button"
                  onClick={() => handleSampleClick('040501J01250004120180')}
                  className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-primary hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap"
                >
                  21D Raw
                </button>
                <button
                  type="button"
                  onClick={() => handleSampleClick('141250814S240089')}
                  className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-primary hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap"
                >
                  16D Stem
                </button>
                <button
                  type="button"
                  onClick={() => handleSampleClick('3N8125081501420250')}
                  className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-primary hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap"
                >
                  18D Slurry
                </button>
                <button
                  type="button"
                  onClick={() => handleSampleClick('1ID4261206001000055936100A004')}
                  className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-primary hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap"
                >
                  29D Reclaim
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-start">
              {/* Barcode Input */}
              <div className="lg:col-span-5 flex flex-col gap-gutter-sm">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.transaksi.scanLabel}
                  </span>
                  <div className="relative flex items-center">
                    <QrCode
                      aria-hidden="true"
                      className="w-5 h-5 absolute left-3 text-light-secondary"
                    />
                    <input
                      type="text"
                      value={barcodeInput}
                      onChange={(e) => {
                        setBarcodeInput(e.target.value);
                        setAllowDuplicate(false);
                        setFeedback(null);
                      }}
                      placeholder={t.transaksi.scanPlaceholder}
                      autoComplete="off"
                      className="w-full pl-10 pr-10 py-3 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-lg placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none transition-colors duration-state-change"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setBarcodeInput('');
                        setAllowDuplicate(false);
                      }}
                      aria-label={t.transaksi.clearBarcode}
                      className="absolute right-2 inline-flex items-center justify-center w-7 h-7 rounded-sm text-light-on-surface-variant hover:bg-light-surface-container transition-colors duration-state-change"
                    >
                      <X className="w-[18px] h-[18px]" aria-hidden="true" />
                    </button>
                  </div>
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {t.transaksi.scanHint}
                  </span>
                </label>
              </div>

              {/* Live Decoded Metadata Card */}
              <div className="lg:col-span-7 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-xs border-b border-light-outline-variant">
                  <div className="flex items-center gap-2 font-mono text-mono-sm">
                    <span
                      role="status"
                      className="font-semibold text-light-primary whitespace-nowrap"
                    >
                      {localizedFormatLabel}
                    </span>
                    <span className="text-light-outline-variant" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-light-on-surface">
                      {parsed.valid
                        ? `Grade ${parsed.gradeCode} (${
                            parsed.matchedGrade?.gradeType ??
                            parsed.matchedItem?.category ??
                            'General'
                          })`
                        : t.transaksi.enterValidDigits}
                    </span>
                  </div>

                  {!parsed.valid ? (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1 font-label text-label-sm text-light-error tabular-nums whitespace-nowrap"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {parsed.errorReason === 'crop_year'
                          ? `Crop Year "${parsed.cropYearCode || '-'}" Invalid`
                          : t.transaksi.lengthDigits(parsed.length)}
                      </span>
                    </span>
                  ) : stockEnough ? (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1 font-label text-label-sm text-success tabular-nums whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.transaksi.stockEnough(activeStock.toLocaleString('id-ID'))}</span>
                    </span>
                  ) : (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1 font-label text-label-sm text-light-error tabular-nums whitespace-nowrap"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {t.transaksi.stockInsufficient(activeStock.toLocaleString('id-ID'))}
                      </span>
                    </span>
                  )}
                </div>

                {!parsed.valid && parsed.errorReason === 'crop_year' && (
                  <div className="rounded-DEFAULT bg-light-error-container text-light-on-error-container border border-light-error/25 px-3 py-2 font-body text-body-md flex items-center gap-gutter-xs">
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t.transaksi.errInvalidCropYear(parsed.cropYearCode || '')}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md">
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.itemMaterial}
                    </span>
                    <span className="font-label text-label-lg text-light-on-surface">
                      {parsed.valid
                        ? parsed.matchedItem
                          ? `${parsed.matchedItem.name} (${parsed.matchedItem.code})`
                          : `Grade ${parsed.gradeCode}`
                        : '-'}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.originSupplier}
                    </span>
                    <span className="font-body text-body-md text-light-on-surface">
                      {parsed.valid ? `${parsed.originName} / ${parsed.supplierName}` : '-'}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.cropCarton}
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                      {parsed.valid ? `${parsed.cropOrDate} / #${parsed.cartonNo}` : '-'}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.autoQty}
                    </span>
                    <span className="font-mono text-mono-lg text-light-primary tabular-nums">
                      {parsed.valid ? `${parsed.finalQty} kg` : '0 kg'}
                    </span>
                  </div>
                </div>

                {(cropYearBalances.length > 0 || slocBalances) && (
                  <div className="pt-gutter-xs border-t border-light-outline-variant/70 flex flex-wrap items-center gap-gutter-xs">
                    {slocBalances && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-DEFAULT font-mono text-mono-sm tabular-nums border bg-light-surface-container-lowest text-light-primary border-light-primary/30">
                        8000: {slocBalances.warehouse8000.toLocaleString('id-ID')} kg · Chambers:{' '}
                        {slocBalances.chambersTotal.toLocaleString('id-ID')} kg
                      </span>
                    )}
                    {cropYearBalances.length > 0 && (
                      <>
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          {t.transaksi.activeCropBreakdown}
                        </span>
                        {cropYearBalances.map((cy) => {
                          const isActiveCy =
                            parsed.valid &&
                            parsed.formatKey === '21' &&
                            parsed.cropYearLabel === cy.cropYear;
                          return (
                            <span
                              key={cy.cropYear}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-DEFAULT font-mono text-mono-sm tabular-nums border ${
                                isActiveCy
                                  ? 'bg-light-primary text-light-on-primary border-light-primary'
                                  : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant'
                              }`}
                            >
                              <span>CY {cy.cropYear}:</span>
                              <span>{cy.stock.toLocaleString('id-ID')} kg</span>
                            </span>
                          );
                        })}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Lower Split: Transaction Form (7 cols) + Barcode Format Rules (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            {/* Left: Input Transaksi Card */}
            <article className="lg:col-span-7 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
              <header className="flex items-center justify-between gap-gutter-sm">
                <div>
                  <h3 className="font-headline text-headline-md text-light-on-surface">
                    {t.transaksi.inputTxTitle}
                  </h3>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t.transaksi.inputTxSubtitle}
                  </p>
                </div>
              </header>

              <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.transaksi.txTypeLabel}
                  </span>
                  <select
                    value={transType}
                    onChange={(e) => {
                      setTransType(e.target.value as TransactionType);
                      setFeedback(null);
                    }}
                    className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none transition-colors duration-state-change"
                  >
                    <option value="MOVE_TO_PRODUCTION">
                      {t.transaksi.txTypes.MOVE_TO_PRODUCTION}
                    </option>
                    <option value="TRANSFER_WAREHOUSE">
                      {t.transaksi.txTypes.TRANSFER_WAREHOUSE}
                    </option>
                    <option value="STOCK_IN">{t.transaksi.txTypes.STOCK_IN}</option>
                    <option value="STOCK_OUT">{t.transaksi.txTypes.STOCK_OUT}</option>
                    <option value="ADJUST_ADD">{t.transaksi.txTypes.ADJUST_ADD}</option>
                    <option value="ADJUST_SUB">{t.transaksi.txTypes.ADJUST_SUB}</option>
                  </select>
                </label>

                {isAdjustMode && currentUser?.role !== 'ADMIN' && (
                  <div className="rounded-DEFAULT bg-warning-container text-on-warning-container border border-warning/20 px-3 py-2 font-body text-body-md flex items-center gap-gutter-xs">
                    <AlertTriangle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                    <span>{t.transaksi.adjustAdminOnly}</span>
                  </div>
                )}

                {/* Manual Fields */}
                {!isProdMode && (
                  <div className="flex flex-col gap-gutter-md">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                      <label className="sm:col-span-2 flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-lg text-light-on-surface">
                          {t.transaksi.selectItem}
                        </span>
                        <select
                          value={manualItemCode}
                          onChange={(e) => {
                            const nextCode = e.target.value;
                            setManualItemCode(nextCode);
                            const nextItem = items.find((i) => i.code === nextCode);
                            if (!isRawMaterial21DigitItem(nextItem)) {
                              setManualCropYear('');
                            } else if (!manualCropYear && cropYearOptions.length > 0) {
                              setManualCropYear(
                                cropYearOptions[cropYearOptions.length - 1][1]
                              );
                            }
                          }}
                          className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                        >
                          {items.map((item) => (
                            <option key={item.code} value={item.code}>
                              {item.name} ({item.code}) — {t.transaksi.saldoSuffix}:{' '}
                              {item.stock.toLocaleString('id-ID')} kg
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-lg text-light-on-surface">
                          {t.transaksi.qtyKg}
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={manualQty}
                          onChange={(e) => setManualQty(e.target.value)}
                          placeholder={t.transaksi.qtyPlaceholder}
                          className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm tabular-nums placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                        />
                      </label>
                    </div>

                    {/* Chamber 1-5 Selector for STOCK_IN or TRANSFER_WAREHOUSE */}
                    {(isManualStockIn || isTransferMode) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                        <label className="flex flex-col gap-gutter-xs">
                          <span className="font-label text-label-lg text-light-on-surface">
                            {isTransferMode
                              ? t.transaksi.chamberSourceLabel
                              : t.transaksi.chamberDestLabel}
                          </span>
                          <select
                            value={chamberCode}
                            onChange={(e) => setChamberCode(e.target.value as ChamberCode)}
                            className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                          >
                            {CHAMBER_CODES.map((ch) => {
                              const occ = chamberOccupancy[ch];
                              const cap = CHAMBER_CAPACITIES[ch];
                              return (
                                <option key={ch} value={ch}>
                                  {formatSlocLabel(ch)}
                                  {slocBalances
                                    ? ` · SKU: ${slocBalances.chambers[ch].toLocaleString('id-ID')} kg`
                                    : ''}
                                  {` (Total ${occ.usedBoxesEq}/${cap.maxBoxes.toLocaleString('id-ID')} C48)`}
                                </option>
                              );
                            })}
                          </select>
                        </label>

                        <div className="flex flex-col gap-gutter-xs">
                          <span className="font-label text-label-lg text-light-on-surface">
                            {isTransferMode
                              ? t.transaksi.warehouseDestLabel
                              : t.transaksi.cropYearLabel}
                          </span>
                          {isTransferMode ? (
                            <div className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-light-primary font-mono text-mono-sm flex items-center justify-between">
                              <span>{t.transaksi.warehouseDestValue}</span>
                              <span className="tabular-nums">
                                {slocBalances
                                  ? `${slocBalances.warehouse8000.toLocaleString('id-ID')} kg`
                                  : '0 kg'}
                              </span>
                            </div>
                          ) : (
                            <select
                              value={manualCropYear}
                              onChange={(e) => setManualCropYear(e.target.value)}
                              className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                            >
                              {!isRawMaterial21DigitItem(activeItem) && (
                                <option value="">{t.transaksi.cropYearNone}</option>
                              )}
                              {cropYearOptions.map(([code, label]) => (
                                <option key={code} value={label}>
                                  {code} — {label}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    )}

                    {!isManualStockIn && !isTransferMode && (
                      <label className="flex flex-col gap-gutter-xs">
                        <div className="flex items-center justify-between gap-gutter-xs">
                          <span className="font-label text-label-lg text-light-on-surface">
                            {t.transaksi.cropYearLabel}
                          </span>
                          {isRawMaterial21DigitItem(activeItem) && (
                            <span className="font-label text-label-sm text-light-primary">
                              {t.transaksi.cropYearRequiredTag}
                            </span>
                          )}
                        </div>
                        <select
                          value={manualCropYear}
                          onChange={(e) => setManualCropYear(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                        >
                          {!isRawMaterial21DigitItem(activeItem) && (
                            <option value="">{t.transaksi.cropYearNone}</option>
                          )}
                          {cropYearOptions.map(([code, label]) => (
                            <option key={code} value={label}>
                              {code} — {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {slocBalances && (
                      <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-2 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant">
                        <span className="font-mono text-label-sm text-light-primary tabular-nums">
                          {t.transaksi.slocAvailLabel(
                            formatSlocLabel(isTransferMode || isManualStockIn ? chamberCode : '8000'),
                            (isTransferMode || isManualStockIn
                              ? slocBalances.chambers[chamberCode]
                              : slocBalances.warehouse8000
                            ).toLocaleString('id-ID')
                          )}
                        </span>
                        <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                          {(isTransferMode || isManualStockIn) &&
                            `Cap ${chamberOccupancy[chamberCode].usedKg.toLocaleString('id-ID')}/${CHAMBER_CAPACITIES[chamberCode].maxKg.toLocaleString('id-ID')} kg (${CHAMBER_CAPACITIES[chamberCode].maxBoxes.toLocaleString('id-ID')} C48) · `}
                          8000: {slocBalances.warehouse8000.toLocaleString('id-ID')} kg · 7100:{' '}
                          {slocBalances.shopFloor7100.toLocaleString('id-ID')} kg
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Barcode Summary Bar */}
                {isProdMode && (
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant">
                    <div className="flex items-center gap-gutter-xs">
                      <Info className="w-[18px] h-[18px] text-light-primary shrink-0" aria-hidden="true" />
                      <span className="font-body text-body-md text-light-on-surface">
                        {t.transaksi.barcodeModeNote}
                      </span>
                    </div>
                    <span className="font-mono text-mono-sm text-light-primary tabular-nums whitespace-nowrap">
                      {t.transaksi.prodRouteBadge} · {parsed.valid ? `${parsed.finalQty} kg` : '0 kg'}
                    </span>
                  </div>
                )}

                {/* Duplicate Carton Warning */}
                {duplicateDetected && (
                  <div className="rounded-DEFAULT bg-warning-container text-on-warning-container border border-warning/25 px-3 py-2.5 flex flex-col gap-gutter-xs">
                    <div className="flex items-center gap-gutter-xs font-label text-label-lg">
                      <AlertTriangle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                      <span>{t.transaksi.duplicateWarning(parsed.cartonNo)}</span>
                    </div>
                    <label className="flex items-center gap-gutter-xs font-body text-body-md cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowDuplicate}
                        onChange={(e) => setAllowDuplicate(e.target.checked)}
                        className="rounded-sm border-warning text-warning focus:ring-warning"
                      />
                      <span>{t.transaksi.allowDuplicateLabel}</span>
                    </label>
                  </div>
                )}

                {(isManualStockIn || isProdMode) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-lg text-light-on-surface">
                        {isManualStockIn ? t.transaksi.poNoRequiredLabel : t.transaksi.poNoLabel}
                      </span>
                      <input
                        type="text"
                        required={isManualStockIn}
                        value={poNo}
                        onChange={(e) => setPoNo(e.target.value)}
                        placeholder={t.transaksi.poNoPlaceholder}
                        className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-lg text-light-on-surface">
                        {isManualStockIn ? t.transaksi.ajuNoRequiredLabel : t.transaksi.ajuNoLabel}
                      </span>
                      <input
                        type="text"
                        required={isManualStockIn}
                        value={ajuNo}
                        onChange={(e) => setAjuNo(e.target.value)}
                        placeholder={t.transaksi.ajuNoPlaceholder}
                        className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                {(isProdMode || transType === 'STOCK_OUT') && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-lg text-light-on-surface">
                        {t.transaksi.batchNoLabel}
                      </span>
                      <input
                        type="text"
                        value={batchNo}
                        onChange={(e) => setBatchNo(e.target.value)}
                        placeholder={t.transaksi.batchNoPlaceholder}
                        className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-lg text-light-on-surface">
                        {t.transaksi.lotIdLabel}
                      </span>
                      <input
                        type="text"
                        value={lotId}
                        onChange={(e) => setLotId(e.target.value)}
                        placeholder={t.transaksi.lotIdPlaceholder}
                        className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                {/* Catatan */}
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {isAdjustMode
                      ? t.transaksi.noteLabelAdjust
                      : t.transaksi.noteLabelOptional}
                  </span>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={t.transaksi.notePlaceholder}
                    className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>

                {/* Status Feedback */}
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
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
                  >
                    {t.transaksi.resetForm}
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-gutter-sm px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-state-change whitespace-nowrap"
                  >
                    <Check className="w-[18px] h-[18px]" aria-hidden="true" />
                    <span>{t.transaksi.submitTx}</span>
                  </button>
                </footer>
              </form>
            </article>

            {/* Right: Ringkasan Aturan Barcode Card */}
            <article className="lg:col-span-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
              <header className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.transaksi.rulesTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                  {t.transaksi.rulesSubtitle}
                </p>
              </header>

              <div className="flex flex-col gap-gutter-sm">
                <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {t.transaksi.rule21Title}
                    </span>
                    <span className="font-mono text-mono-sm text-light-primary">
                      {t.transaksi.rule21Tag}
                    </span>
                  </div>
                  <p className="font-mono text-mono-sm text-light-on-surface-variant">
                    {t.transaksi.rule21Desc}
                  </p>
                </div>

                <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {t.transaksi.rule16Title}
                    </span>
                    <span className="font-mono text-mono-sm text-light-secondary">
                      {t.transaksi.rule16Tag}
                    </span>
                  </div>
                  <p className="font-mono text-mono-sm text-light-on-surface-variant">
                    {t.transaksi.rule16Desc}
                  </p>
                </div>

                <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {t.transaksi.rule18Title}
                    </span>
                    <span className="font-mono text-mono-sm text-light-primary">
                      {t.transaksi.rule18Tag}
                    </span>
                  </div>
                  <p className="font-mono text-mono-sm text-light-on-surface-variant">
                    {t.transaksi.rule18Desc}
                  </p>
                </div>

                <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {t.transaksi.ruleReclaimTitle}
                    </span>
                    <span className="font-mono text-mono-sm text-light-primary">
                      {t.transaksi.ruleReclaimTag}
                    </span>
                  </div>
                  <p className="font-mono text-mono-sm text-light-on-surface-variant">
                    {t.transaksi.ruleReclaimDesc}
                  </p>
                </div>
              </div>

              <div className="pt-gutter-xs border-t border-light-outline-variant flex items-start gap-gutter-xs">
                <AlertTriangle
                  className="w-[18px] h-[18px] text-warning shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                  {t.transaksi.duplicateRuleFooter}
                </p>
              </div>
            </article>
          </div>
        </>
      ) : (
        /* Tab 2: Kelola Reclaim (8000 -> 7100) */
        <div className="flex flex-col gap-gutter-lg">
          {/* 3-Column KPI Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.transaksi.reclaimKpi8000}
              </span>
              <span className="font-headline text-headline-lg text-light-primary tabular-nums">
                {totalKg8000.toLocaleString('id-ID')} kg
              </span>
              <span className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                {t.transaksi.reclaimKpi8000Desc(available8000Boxes.length)}
              </span>
            </article>

            <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.transaksi.reclaimKpi7100}
              </span>
              <span className="font-headline text-headline-lg text-success tabular-nums">
                {totalKg7100.toLocaleString('id-ID')} kg
              </span>
              <span className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                {t.transaksi.reclaimKpi7100Desc(moved7100Boxes.length)}
              </span>
            </article>

            <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.transaksi.reclaimKpiSku}
              </span>
              <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
                {activeSkuOptions.length} SKU
              </span>
              <span className="font-body text-body-md text-light-on-surface-variant">
                {t.transaksi.reclaimKpiSkuDesc}
              </span>
            </article>
          </div>

          {/* Main Reclaim Dispatch Manager */}
          <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-start justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs max-w-2xl">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.transaksi.reclaimBoardTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                  {t.transaksi.reclaimBoardSubtitle}
                </p>
              </div>
              {onNavigate && canViewPage('tambah-stok') && (
                <button
                  type="button"
                  onClick={() => onNavigate('tambah-stok')}
                  className="inline-flex items-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-surface-container-low text-light-primary border border-light-primary/30 font-label text-label-lg hover:bg-light-primary/10 transition-colors duration-state-change whitespace-nowrap shrink-0"
                >
                  <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t.transaksi.reclaimGoToStockIn}</span>
                </button>
              )}
            </header>

            {/* Quick Barcode ID Scan Picker */}
            <form
              onSubmit={handleQuickScanSubmit}
              className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col sm:flex-row sm:items-end gap-gutter-sm"
            >
              <label className="flex-1 flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.transaksi.reclaimQuickScanLabel}
                </span>
                <div className="relative flex items-center">
                  <QrCode
                    className="w-4 h-4 absolute left-3 text-light-secondary"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={reclaimQuickScan}
                    onChange={(e) => setReclaimQuickScan(e.target.value)}
                    placeholder={t.transaksi.reclaimQuickScanPlaceholder}
                    className="w-full pl-9 pr-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </div>
              </label>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-primary border border-light-primary/40 font-label text-label-lg hover:bg-light-primary/10 transition-colors duration-state-change whitespace-nowrap shrink-0"
              >
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t.transaksi.reclaimQuickScanBtn}</span>
              </button>
            </form>

            {/* Filter & Search Bar */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-sm items-center">
              <div className="lg:col-span-4 relative flex items-center">
                <Search
                  className="w-4 h-4 absolute left-3 text-light-on-surface-variant"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={reclaimSearch}
                  onChange={(e) => setReclaimSearch(e.target.value)}
                  placeholder={t.transaksi.reclaimSearchPlaceholder}
                  className="w-full pl-9 pr-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </div>

              <div className="lg:col-span-3">
                <select
                  value={reclaimCodeFilter}
                  onChange={(e) => setReclaimCodeFilter(e.target.value)}
                  aria-label={t.transaksi.reclaimAllCodes}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="ALL">{t.transaksi.reclaimAllCodes}</option>
                  {activeSkuOptions.map((sku) => (
                    <option key={sku.code} value={sku.code}>
                      {sku.code} — {sku.name.slice(0, 32)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-5 flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant">
                  {(
                    [
                      ['AVAILABLE_8000', t.transaksi.reclaimFilterAvailable],
                      ['MOVED_7100', t.transaksi.reclaimFilterMoved],
                      ['ALL', t.transaksi.reclaimFilterAll],
                    ] as [ReclaimBoxStatusFilter, string][]
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setReclaimStatusFilter(key)}
                      className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                        reclaimStatusFilter === key
                          ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {filteredAvailableBarcodes.length > 0 && (
                  <label className="inline-flex items-center gap-2 font-label text-label-sm text-light-on-surface cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={allFiltered8000Selected}
                      onChange={handleToggleSelectAllFiltered}
                      className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
                    />
                    <span>{t.transaksi.reclaimSelectAll8000}</span>
                  </label>
                )}
              </div>
            </div>

            {/* Dispatch Action Bar */}
            <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
              <label className="flex-1 flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.transaksi.reclaimLineNoteLabel}
                </span>
                <input
                  type="text"
                  value={reclaimLineNote}
                  onChange={(e) => setReclaimLineNote(e.target.value)}
                  placeholder={t.transaksi.reclaimLineNotePlaceholder}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <button
                type="button"
                disabled={selectedCartons.length === 0}
                onClick={() => dispatchCartonsTo7100(selectedCartons)}
                className="inline-flex items-center justify-center gap-gutter-xs px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-state-change whitespace-nowrap shrink-0 tabular-nums"
              >
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {t.transaksi.reclaimDispatchBtn(
                    selectedCartons.length,
                    selectedTotalKg.toLocaleString('id-ID')
                  )}
                </span>
              </button>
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

            {/* Reclaim Box Inventory Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-y border-light-outline-variant bg-light-surface-container-low">
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant w-12">
                      {t.transaksi.reclaimColSelect}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.reclaimColBarcode}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.reclaimColMaterial}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.reclaimColFgCutRag}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.reclaimColSpecs}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.transaksi.reclaimColWeight}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.transaksi.reclaimColStatus}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {filteredReclaimBoxes.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-10 text-center text-light-on-surface-variant"
                      >
                        {t.transaksi.reclaimEmptyBoxes}
                      </td>
                    </tr>
                  ) : (
                    filteredReclaimBoxes.map((box) => {
                      const isAvailable = box.status === 'AVAILABLE_8000';
                      const isChecked = isAvailable && selectedBoxSet.has(box.barcodeId);
                      return (
                        <tr
                          key={box.barcodeId}
                          className={`hover:bg-light-surface-container-low/60 transition-colors ${
                            isChecked ? 'bg-light-primary/5' : ''
                          }`}
                        >
                          <td className="px-3 py-2.5 align-top">
                            {isAvailable ? (
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectBarcode(box.barcodeId)}
                                aria-label={box.barcodeId}
                                className="w-4 h-4 mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
                              />
                            ) : (
                              <CheckCircle2
                                className="w-4 h-4 mt-0.5 text-success"
                                aria-hidden="true"
                              />
                            )}
                          </td>
                          <td className="px-3 py-2.5 align-top">
                            <div className="font-mono text-mono-sm text-light-primary">
                              {box.barcodeId}
                            </div>
                            <div className="font-mono text-label-sm text-light-on-surface-variant">
                              {box.lotId || '-'} · #{box.cartonNo}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 align-top">
                            <div className="font-mono text-mono-sm text-light-on-surface">
                              {box.reclaimCode}
                            </div>
                            <div className="font-body text-label-sm text-light-on-surface-variant max-w-xs truncate">
                              {box.reclaimName}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 align-top">
                            <div className="font-mono text-label-sm text-light-on-surface">
                              {box.reclaimMeta?.finishedGoodsCode || '-'} ·{' '}
                              <span className="text-light-on-surface-variant">
                                {box.reclaimMeta?.finishedGoodsName
                                  ? box.reclaimMeta.finishedGoodsName.slice(0, 26)
                                  : '-'}
                              </span>
                            </div>
                            <div className="font-mono text-label-sm text-light-on-surface-variant">
                              CutRag: {box.reclaimMeta?.cutRagCode || '-'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 align-top font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                            <div>
                              {box.reclaimMeta?.packingDate || box.batchNo || '-'} →{' '}
                              {box.reclaimMeta?.expiredDate ||
                                box.reclaimMeta?.bestBeforeDate ||
                                '-'}
                            </div>
                            <div>
                              W {box.reclaimMeta?.cutWidth || '-'} · WIP{' '}
                              {box.reclaimMeta?.wipType || '1'} · Leaf{' '}
                              {box.reclaimMeta?.specialLeaf || 'N'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 align-top text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                            {box.qty.toLocaleString('id-ID')} kg
                          </td>
                          <td className="px-3 py-2.5 align-top text-right whitespace-nowrap">
                            {isAvailable ? (
                              <div className="inline-flex items-center gap-2">
                                <span className="font-label text-label-sm text-light-primary">
                                  {t.transaksi.reclaimStatus8000}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => dispatchCartonsTo7100([box])}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
                                >
                                  <span>{t.transaksi.reclaimSingleDispatchBtn}</span>
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-col items-end">
                                <span className="font-label text-label-sm text-success">
                                  {t.transaksi.reclaimStatus7100}
                                </span>
                                {box.movedTx && (
                                  <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                                    {box.movedTx.time} · {box.movedTx.operator}
                                  </span>
                                )}
                              </div>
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

          {/* Reclaim 8000 -> 7100 Transfer History Card */}
          <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.transaksi.reclaimHistoryTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.transaksi.reclaimHistorySubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportReclaimCsv}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t.transaksi.reclaimExportCsv}</span>
              </button>
            </header>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-y border-light-outline-variant bg-light-surface-container-low">
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.colTime}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.reclaimColBarcode}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.reclaimColMaterial}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.reclaimColFgCutRag}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.transaksi.reclaimColWeight}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.colOperator}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.colNote}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {reclaimHistoryTxs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-8 text-center text-light-on-surface-variant"
                      >
                        {t.transaksi.reclaimEmptyBoxes}
                      </td>
                    </tr>
                  ) : (
                    reclaimHistoryTxs.map((tx) => (
                      <tr key={tx.id} className="hover:bg-light-surface-container-low/60">
                        <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                          {tx.time}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono text-mono-sm text-light-primary">
                            {tx.barcode}
                          </div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {tx.lotId || '-'} · {tx.fromLocation ?? '8000'} →{' '}
                            {tx.toLocation ?? '7100'}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono text-mono-sm">{tx.itemCode}</div>
                          <div className="font-body text-label-sm text-light-on-surface-variant max-w-xs truncate">
                            {tx.itemName}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-label-sm text-light-on-surface-variant">
                          <div>FG: {tx.reclaimMeta?.finishedGoodsCode || '-'}</div>
                          <div>CutRag: {tx.reclaimMeta?.cutRagCode || '-'}</div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap text-light-primary">
                          {Math.abs(tx.qtyDelta).toLocaleString('id-ID')} kg
                        </td>
                        <td className="px-3 py-2.5 font-label text-label-sm whitespace-nowrap">
                          {tx.operator}
                        </td>
                        <td className="px-3 py-2.5 font-body text-label-sm text-light-on-surface-variant">
                          {tx.note}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
