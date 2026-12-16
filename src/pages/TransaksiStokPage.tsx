import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  Factory,
  FileSpreadsheet,
  Info,
  Lock,
  PackageMinus,
  Plus,
  QrCode,
  RefreshCw,
  ScanBarcode,
  Search,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import {
  ChamberCode,
  DustMetadata,
  DustStockOutCarton,
  PageId,
  ReclaimDispatchCarton,
  ReclaimMetadata,
  SalesDisposeGroup,
  StockOutPurpose,
  StockTransaction,
  StorageLocationCode,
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
  isChamberCode,
  isDustCategoryItem,
  isRawMaterial21DigitItem,
  parseBarcode,
} from '../utils/barcode';
import { extractCartonFromReclaimBarcode } from '../utils/reclaimParser';
import { extractBoxSeqFromDustBarcode } from '../utils/dustParser';
import {
  downloadMesGiTemplate,
  downloadSapGiBzTemplate,
  ParsedMesGiRow,
  parseMesGiWorkbook,
  SAMPLE_MES_GI_ROWS,
} from '../utils/productionStockParser';

interface TransaksiStokPageProps {
  onNavigate?: (page: PageId) => void;
}

type TransaksiPageTab = 'general' | 'reclaim' | 'sales-dispose' | 'mes-gi';
type ReclaimBoxStatusFilter = 'AVAILABLE_8000' | 'MOVED_7100' | 'ALL';
type DustBoxStatusFilter = 'AVAILABLE_8000' | 'EXPORTED' | 'ALL';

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

interface DustBoxRow {
  txId: number;
  barcodeId: string;
  materialId: string;
  materialName: string;
  qty: number;
  unit: string;
  materialType: string;
  packingDate: string;
  bestBeforeDate: string;
  dustMeta?: DustMetadata;
  status: 'AVAILABLE_8000' | 'EXPORTED';
  outTx?: StockTransaction;
}

function classifySalesDisposeGroup(category: string, name: string): SalesDisposeGroup | null {
  const cat = category.toUpperCase();
  const nm = name.toUpperCase();
  if (
    cat.includes('DUST') ||
    cat.includes('SCRAP') ||
    nm.includes('MIDSRC') ||
    nm.includes('MIDSCE') ||
    nm.includes('MIDP2')
  ) {
    return 'DUST';
  }
  if (cat.includes('CUTRAG') || nm.includes('CUTRAG') || nm.includes('CUT RAG')) {
    return 'CUTRAG';
  }
  if (cat.includes('DIET') || nm.includes('DIET')) {
    return 'DIET';
  }
  if (cat.includes('TOAST') || nm.includes('TOAST')) {
    return 'TOAST';
  }
  return null;
}

export function TransaksiStokPage({ onNavigate }: TransaksiStokPageProps) {
  const {
    currentUser,
    items,
    grades,
    references,
    transactions,
    alertSettings,
    interfaceSettings,
    canViewPage,
    isDuplicateCarton,
    recordTransaction,
    toggleBlockStockStatus,
    bulkRecordMesGiFrom7100,
    bulkDispatchReclaimTo7100,
    bulkStockOutDustCartons,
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

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [transType, setTransType] = useState<TransactionType>('MOVE_TO_PRODUCTION');
  const [noScanTransfer, setNoScanTransfer] = useState(false);
  const [manualItemCode, setManualItemCode] = useState(items[0]?.code ?? '1000026302');
  const [manualItemQuery, setManualItemQuery] = useState('');
  const [manualQty, setManualQty] = useState('');
  const [manualCropYear, setManualCropYear] = useState(
    cropYearOptions[cropYearOptions.length - 1]?.[1] ?? ''
  );
  const [poNo, setPoNo] = useState('');
  const [blNo, setBlNo] = useState('');
  const [ajuNo, setAjuNo] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [lotId, setLotId] = useState('');
  const [chamberCode, setChamberCode] = useState<StorageLocationCode>('CHAMBER_1');
  const [transferFromLoc, setTransferFromLoc] = useState<StorageLocationCode>('CHAMBER_1');
  const [transferToLoc, setTransferToLoc] = useState<StorageLocationCode>('8000');
  const [chamberStartDate, setChamberStartDate] = useState('');
  const [chamberEndDate, setChamberEndDate] = useState('');
  const [isBlockStock, setIsBlockStock] = useState(false);
  const [tmDocNo, setTmDocNo] = useState('');
  const [blockReleaseInputs, setBlockReleaseInputs] = useState<
    Record<number, { poOrBl: string; ajuNo: string }>
  >({});
  const [stockOutLoc, setStockOutLoc] = useState<StorageLocationCode>('8000');
  const [outflowPurpose, setOutflowPurpose] = useState<StockOutPurpose>('SALES');
  const [fumigationStartDate, setFumigationStartDate] = useState('');
  const [fumigationEndDate, setFumigationEndDate] = useState('');
  const [stuffingDate, setStuffingDate] = useState('');
  const [docRef, setDocRef] = useState('');
  const [note, setNote] = useState('');
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const parsed = useMemo(
    () => parseBarcode(barcodeInput, references, grades, items),
    [barcodeInput, references, grades, items]
  );

  const isProdMode = transType === 'MOVE_TO_PRODUCTION';
  const isMesGiMode = transType === 'GOODS_ISSUE_MES';
  const isTransferMode = transType === 'TRANSFER_WAREHOUSE';
  const isManualStockIn = transType === 'STOCK_IN';
  const isManualStockOut = transType === 'STOCK_OUT';
  const isAdjustMode = transType === 'ADJUST_ADD' || transType === 'ADJUST_SUB';

  const activeItem =
    isProdMode && !noScanTransfer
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
        ? computeSlocBalances(
            transactions,
            activeItem.code,
            activeItem.stock,
            isDustCategoryItem(activeItem) ? '8100' : '8000'
          )
        : null,
    [activeItem, transactions]
  );

  const chamberOccupancy = useMemo(
    () => computeAllChamberOccupancy(items, transactions),
    [items, transactions]
  );

  const activeBlockedTxs = useMemo(
    () =>
      transactions.filter(
        (tx) => !tx.reversed && tx.isBlockStock && tx.blockStatus === 'BLOCKED'
      ),
    [transactions]
  );

  const activeStock = useMemo(() => {
    if (!activeItem) return 0;
    const availPool = isDustCategoryItem(activeItem)
      ? slocBalances?.warehouse8100 ?? activeItem.stock
      : slocBalances?.warehouse8000 ?? activeItem.stock;
    if (
      parsed.valid &&
      parsed.formatKey === '21' &&
      parsed.cropYearLabel &&
      cropYearBalances.length > 0
    ) {
      const cyStock =
        cropYearBalances.find((b) => b.cropYear === parsed.cropYearLabel)?.stock ?? 0;
      return Math.min(cyStock, availPool);
    }
    return availPool;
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
      : parsed.formatKey === 'dust'
      ? t.transaksi.formatDust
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
    setBlNo('');
    setAjuNo('');
    setBatchNo('');
    setLotId('');
    setChamberStartDate('');
    setChamberEndDate('');
    setFumigationStartDate('');
    setFumigationEndDate('');
    setStuffingDate('');
    setIsBlockStock(false);
    setTmDocNo('');
    setDocRef('');
    setNote('');
    setAllowDuplicate(false);
    setFeedback(null);
  };

  const handleReleaseBlockedTx = (tx: StockTransaction) => {
    const draft = blockReleaseInputs[tx.id];
    const poOrBl = draft?.poOrBl?.trim() || tx.poNo || tx.blNo || '';
    const releaseAju = draft?.ajuNo?.trim() || tx.ajuNo || '';
    const res = toggleBlockStockStatus(tx.id, 'RELEASE', poOrBl, releaseAju);
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setBlockReleaseInputs((prev) => {
        const next = { ...prev };
        delete next[tx.id];
        return next;
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (isProdMode && noScanTransfer) {
      const qtyNum = Number(manualQty);
      const res = recordTransaction({
        type: 'MOVE_TO_PRODUCTION',
        itemCode: manualItemCode,
        qty: qtyNum,
        fromLocation: '8000',
        toLocation: '7100',
        barcode: '-',
        batchNo: batchNo.trim() || undefined,
        lotId: lotId.trim() || undefined,
        cropYear: manualCropYear || undefined,
        poNo: poNo.trim() || undefined,
        blNo: blNo.trim() || undefined,
        ajuNo: ajuNo.trim() || undefined,
        note: note.trim() || 'Transfer 8000 → 7100 (Tanpa Scan)',
      });
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        setManualQty('');
        setPoNo('');
        setBlNo('');
        setAjuNo('');
        setBatchNo('');
        setLotId('');
        setNote('');
      }
      return;
    }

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
        fromLocation:
          parsed.formatKey === 'dust' || isDustCategoryItem(parsed.matchedItem)
            ? '8100'
            : '8000',
        toLocation: '7100',
        barcode: parsed.formatKey === 'reclaim' ? cleanScanBarcode : barcodeInput,
        cartonNo: parsed.cartonNo,
        batchNo: batchNo.trim() || defaultBatch,
        lotId: lotId.trim() || matchingReclaimIn?.lotId || defaultLotId,
        gradeCode: parsed.gradeCode,
        cropYear: parsed.cropYearLabel,
        poNo: poNo || undefined,
        blNo: blNo || undefined,
        ajuNo: ajuNo || undefined,
        note: note || t.transaksi.defaultProdNote,
        allowDuplicateCarton: allowDuplicate,
        reclaimMeta: matchingReclaimIn?.reclaimMeta,
      });
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        setBarcodeInput('');
        setPoNo('');
        setBlNo('');
        setAjuNo('');
        setBatchNo('');
        setLotId('');
        setNote('');
        setAllowDuplicate(false);
        barcodeInputRef.current?.focus();
      }
      return;
    }

    if (isManualStockIn) {
      if (!poNo.trim() && !blNo.trim()) {
        setFeedback({ ok: false, text: t.messages.poRequired });
        return;
      }
      if (!ajuNo.trim()) {
        setFeedback({ ok: false, text: t.messages.ajuRequired });
        return;
      }
    }

    if ((isManualStockIn || isTransferMode) && isBlockStock) {
      if ((!poNo.trim() && !blNo.trim()) || !ajuNo.trim()) {
        setFeedback({ ok: false, text: t.messages.tmPoAjuRequired });
        return;
      }
    }

    if (
      (isManualStockIn || isTransferMode) &&
      chamberStartDate &&
      chamberEndDate &&
      chamberEndDate < chamberStartDate
    ) {
      setFeedback({ ok: false, text: t.messages.invalidDateRange });
      return;
    }

    if (
      isManualStockOut &&
      (outflowPurpose === 'SALES' || outflowPurpose === 'DISPOSE') &&
      !docRef.trim()
    ) {
      setFeedback({ ok: false, text: t.messages.outflowDocRequired });
      return;
    }

    if (
      isManualStockOut &&
      outflowPurpose === 'SALES' &&
      fumigationStartDate &&
      fumigationEndDate &&
      fumigationEndDate < fumigationStartDate
    ) {
      setFeedback({ ok: false, text: t.messages.invalidDateRange });
      return;
    }

    const qtyNum = Number(manualQty);
    const res = recordTransaction({
      type: transType,
      itemCode: manualItemCode,
      qty: qtyNum,
      fromLocation: isTransferMode
        ? transferFromLoc
        : isMesGiMode
        ? '7100'
        : isManualStockOut
        ? stockOutLoc
        : transType === 'ADJUST_SUB'
        ? '8000'
        : undefined,
      toLocation: isManualStockIn
        ? chamberCode
        : isTransferMode
        ? transferToLoc
        : transType === 'ADJUST_ADD'
        ? '8000'
        : undefined,
      barcode: '-',
      batchNo: isManualStockIn || isTransferMode ? undefined : batchNo.trim() || undefined,
      lotId: isManualStockIn || isTransferMode ? undefined : lotId.trim() || undefined,
      cropYear: manualCropYear || undefined,
      poNo: poNo.trim() || undefined,
      blNo: blNo.trim() || undefined,
      ajuNo: ajuNo.trim() || undefined,
      chamberStartDate:
        isManualStockIn || (isTransferMode && isChamberCode(transferToLoc))
          ? chamberStartDate || undefined
          : undefined,
      chamberEndDate:
        isManualStockIn || (isTransferMode && isChamberCode(transferToLoc))
          ? chamberEndDate || undefined
          : undefined,
      isBlockStock: (isManualStockIn || isTransferMode) && isBlockStock,
      requireTmDocs: (isManualStockIn || isTransferMode) && isBlockStock,
      tmDocNo: isBlockStock ? tmDocNo.trim() || undefined : undefined,
      fumigationStartDate:
        isManualStockOut && outflowPurpose === 'SALES'
          ? fumigationStartDate || undefined
          : undefined,
      fumigationEndDate:
        isManualStockOut && outflowPurpose === 'SALES'
          ? fumigationEndDate || undefined
          : undefined,
      stuffingDate:
        isManualStockOut && outflowPurpose === 'SALES'
          ? stuffingDate || undefined
          : undefined,
      outflowPurpose: isManualStockOut ? outflowPurpose : undefined,
      docRef: isManualStockOut ? docRef.trim() || undefined : undefined,
      note,
    });
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setManualQty('');
      setPoNo('');
      setBlNo('');
      setAjuNo('');
      setBatchNo('');
      setLotId('');
      setChamberStartDate('');
      setChamberEndDate('');
      setFumigationStartDate('');
      setFumigationEndDate('');
      setStuffingDate('');
      setIsBlockStock(false);
      setTmDocNo('');
      setDocRef('');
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

  const dustItemCodes = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      const cat = item.category.toUpperCase();
      if (cat === 'DUST' || cat === 'SCRAP') {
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
      const isDustTx =
        dustItemCodes.has(tx.itemCode) ||
        (bKey.startsWith('1ID') && bKey.slice(10, 12) === '45');
      if (isDustTx) continue;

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
      const isDustTx =
        dustItemCodes.has(tx.itemCode) ||
        (bKey.startsWith('1ID') && bKey.slice(10, 12) === '45');
      if (isDustTx) continue;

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
  }, [transactions, reclaimItemCodes, dustItemCodes]);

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

  // --- Tab 3: Stock Out Sales & Dispose (Cut Rag, DIET, Toast, Dust) ---
  const [sdGroup, setSdGroup] = useState<SalesDisposeGroup>('CUTRAG');
  const [sdPurpose, setSdPurpose] = useState<StockOutPurpose>('SALES');
  const [sdSelectedCodeByGroup, setSdSelectedCodeByGroup] = useState<Record<SalesDisposeGroup, string>>({
    CUTRAG: '',
    DIET: '',
    TOAST: '',
    DUST: '',
  });
  const [sdSourceLoc, setSdSourceLoc] = useState<StorageLocationCode>('8000');
  const [sdQty, setSdQty] = useState('');
  const [sdDocRef, setSdDocRef] = useState('');
  const [sdBatchNo, setSdBatchNo] = useState('');
  const [sdNote, setSdNote] = useState('');
  const [sdFumiStart, setSdFumiStart] = useState('');
  const [sdFumiEnd, setSdFumiEnd] = useState('');
  const [sdStuffingDate, setSdStuffingDate] = useState('');
  const [sdFeedback, setSdFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // --- Tab 4: GI Produksi MES (Shop Floor 7100) ---
  const [mesGiRows, setMesGiRows] = useState<ParsedMesGiRow[]>([]);
  const [mesGiFileName, setMesGiFileName] = useState('');
  const [mesGiError, setMesGiError] = useState<string | null>(null);
  const [mesGiManualCode, setMesGiManualCode] = useState(items[0]?.code ?? '');
  const [mesGiItemQuery, setMesGiItemQuery] = useState('');
  const mesGiInitPickRef = useRef(false);
  const [mesGiManualQty, setMesGiManualQty] = useState('');
  const [mesGiManualWo, setMesGiManualWo] = useState('');
  const [mesGiManualBatch, setMesGiManualBatch] = useState('');
  const [mesGiManualDate, setMesGiManualDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [mesGiManualNote, setMesGiManualNote] = useState('');
  const [mesGiFeedback, setMesGiFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const wip7100ItemStats = useMemo(() => {
    const map = new Map<string, number>();
    let total7100 = 0;
    let activeSkuCount = 0;
    items.forEach((it) => {
      const bal = computeSlocBalances(
        transactions,
        it.code,
        it.stock,
        isDustCategoryItem(it) ? '8100' : '8000'
      ).shopFloor7100;
      map.set(it.code, bal);
      if (bal > 0) {
        total7100 += bal;
        activeSkuCount += 1;
      }
    });
    return {
      byCode: map,
      total7100: Number(total7100.toFixed(2)),
      activeSkuCount,
    };
  }, [items, transactions]);

  useEffect(() => {
    if (mesGiInitPickRef.current) return;
    if ((wip7100ItemStats.byCode.get(mesGiManualCode) ?? 0) <= 0) {
      const active7100Item = items.find(
        (it) => (wip7100ItemStats.byCode.get(it.code) ?? 0) > 0
      );
      if (active7100Item) {
        setMesGiManualCode(active7100Item.code);
      }
    }
    mesGiInitPickRef.current = true;
  }, [items, mesGiManualCode, wip7100ItemStats]);

  const filteredManualItems = useMemo(() => {
    const q = manualItemQuery.trim().toLowerCase();
    if (!q) return items;
    const list = items.filter(
      (it) =>
        it.code.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q)
    );
    const curr = items.find((it) => it.code === manualItemCode);
    if (curr && !list.some((it) => it.code === curr.code)) {
      return [curr, ...list];
    }
    return list;
  }, [items, manualItemQuery, manualItemCode]);

  const filteredMesGiItems = useMemo(() => {
    const q = mesGiItemQuery.trim().toLowerCase();
    const list = !q
      ? items
      : items.filter(
          (it) =>
            it.code.toLowerCase().includes(q) ||
            it.name.toLowerCase().includes(q) ||
            it.category.toLowerCase().includes(q)
        );
    const curr = items.find((it) => it.code === mesGiManualCode);
    if (curr && !list.some((it) => it.code === curr.code)) {
      return [curr, ...list];
    }
    return list;
  }, [items, mesGiItemQuery, mesGiManualCode]);

  const validMesGiRows = useMemo(() => mesGiRows.filter((r) => r.valid), [mesGiRows]);
  const validMesGiKg = useMemo(
    () => Number(validMesGiRows.reduce((sum, r) => sum + r.qty, 0).toFixed(2)),
    [validMesGiRows]
  );

  const mesGiHistoryTxs = useMemo(
    () => transactions.filter((tx) => !tx.reversed && tx.type === 'GOODS_ISSUE_MES'),
    [transactions]
  );

  const canUseMesInterface = interfaceSettings.mes.enabled;
  const canUseMesBatchUpload =
    interfaceSettings.mes.enabled && interfaceSettings.mes.allowGiBatchUpload;

  const handleMesGiFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setMesGiError(null);
    setMesGiFeedback(null);
    if (!canUseMesBatchUpload) {
      setMesGiFeedback({ ok: false, text: t.messages.interfaceMesDisabled });
      e.target.value = '';
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsedRows = parseMesGiWorkbook(buf);
      if (parsedRows.length === 0) {
        setMesGiError('File GI MES kosong atau format kolom tidak sesuai.');
        setMesGiRows([]);
      } else {
        setMesGiRows(parsedRows);
        setMesGiFileName(file.name);
      }
    } catch {
      setMesGiError('Gagal membaca file Excel GI MES.');
    } finally {
      e.target.value = '';
    }
  };

  const handleLoadSampleMesGi = () => {
    setMesGiError(null);
    if (!canUseMesBatchUpload) {
      setMesGiFeedback({ ok: false, text: t.messages.interfaceMesDisabled });
      return;
    }
    setMesGiFeedback(null);
    setMesGiRows(SAMPLE_MES_GI_ROWS);
    setMesGiFileName('sample_gi_mes_7100.xlsx');
  };

  const handleCommitMesGiUpload = () => {
    if (!canUseMesBatchUpload) {
      setMesGiFeedback({ ok: false, text: t.messages.interfaceMesDisabled });
      return;
    }
    if (validMesGiRows.length === 0) return;
    const res = bulkRecordMesGiFrom7100(
      validMesGiRows.map((r) => ({
        workOrder: r.workOrder,
        sapCode: r.sapCode,
        itemName: r.itemName,
        qty: r.qty,
        giDate: r.giDate,
        lotId: r.lotId,
        batchNo: r.batchNo,
        note: r.note,
      })),
      mesGiFileName || 'upload_gi_mes.xlsx'
    );
    setMesGiFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setMesGiRows([]);
      setMesGiFileName('');
    }
  };

  const handleManualMesGiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMesGiFeedback(null);
    if (!canUseMesInterface) {
      setMesGiFeedback({ ok: false, text: t.messages.interfaceMesDisabled });
      return;
    }
    const targetCode = mesGiManualCode || items[0]?.code || '';
    const res = recordTransaction({
      type: 'GOODS_ISSUE_MES',
      itemCode: targetCode,
      qty: Number(mesGiManualQty),
      fromLocation: interfaceSettings.mes.defaultGiSloc || '7100',
      barcode: '-',
      lotId: mesGiManualWo.trim() || undefined,
      batchNo: mesGiManualBatch.trim() || undefined,
      note:
        [mesGiManualWo.trim(), mesGiManualDate, mesGiManualNote.trim()]
          .filter(Boolean)
          .join(' · ') || 'GI Produksi MES (7100)',
    });
    setMesGiFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setMesGiManualQty('');
      setMesGiManualWo('');
      setMesGiManualBatch('');
      setMesGiManualNote('');
    }
  };

  // Dust box-level state
  const [dustFromDate, setDustFromDate] = useState('');
  const [dustToDate, setDustToDate] = useState('');
  const [dustMaterialFilter, setDustMaterialFilter] = useState('ALL');
  const [dustStatusFilter, setDustStatusFilter] = useState<DustBoxStatusFilter>('AVAILABLE_8000');
  const [dustQuickScan, setDustQuickScan] = useState('');
  const [selectedDustBarcodes, setSelectedDustBarcodes] = useState<string[]>([]);

  const itemsBySdGroup = useMemo(() => {
    const grouped: Record<SalesDisposeGroup, typeof items> = {
      CUTRAG: [],
      DIET: [],
      TOAST: [],
      DUST: [],
    };
    for (const item of items) {
      const grp = classifySalesDisposeGroup(item.category, item.name);
      if (grp) grouped[grp].push(item);
    }
    return grouped;
  }, [items]);

  const sdGroupStats = useMemo(() => {
    const stats: Record<SalesDisposeGroup, { totalKg: number; skuCount: number }> = {
      CUTRAG: { totalKg: 0, skuCount: itemsBySdGroup.CUTRAG.length },
      DIET: { totalKg: 0, skuCount: itemsBySdGroup.DIET.length },
      TOAST: { totalKg: 0, skuCount: itemsBySdGroup.TOAST.length },
      DUST: { totalKg: 0, skuCount: itemsBySdGroup.DUST.length },
    };
    (['CUTRAG', 'DIET', 'TOAST', 'DUST'] as SalesDisposeGroup[]).forEach((g) => {
      stats[g].totalKg = Number(
        itemsBySdGroup[g].reduce((sum, item) => sum + item.stock, 0).toFixed(2)
      );
    });
    return stats;
  }, [itemsBySdGroup]);

  const activeSdItems = itemsBySdGroup[sdGroup];
  const resolvedSdItemCode = useMemo(() => {
    const picked = sdSelectedCodeByGroup[sdGroup];
    if (picked && activeSdItems.some((i) => i.code === picked)) {
      return picked;
    }
    return activeSdItems[0]?.code ?? '';
  }, [sdSelectedCodeByGroup, sdGroup, activeSdItems]);

  const activeSdItem = useMemo(
    () => activeSdItems.find((i) => i.code === resolvedSdItemCode) ?? null,
    [activeSdItems, resolvedSdItemCode]
  );

  const activeSdSloc = useMemo(
    () =>
      activeSdItem
        ? computeSlocBalances(
            transactions,
            activeSdItem.code,
            activeSdItem.stock,
            isDustCategoryItem(activeSdItem) ? '8100' : '8000'
          )
        : null,
    [activeSdItem, transactions]
  );

  const { dustBoxes, dustSkuOptions } = useMemo(() => {
    const outMap = new Map<string, StockTransaction>();
    for (const tx of transactions) {
      if (tx.reversed) continue;
      if (tx.type !== 'STOCK_OUT' && tx.type !== 'MOVE_TO_PRODUCTION') continue;
      const bKey = tx.barcode.trim().toUpperCase();
      if (!bKey || bKey === '-') continue;
      const isDustTx =
        dustItemCodes.has(tx.itemCode) ||
        (bKey.startsWith('1ID') && bKey.slice(10, 12) === '45');
      if (!isDustTx) continue;
      if (!outMap.has(bKey)) {
        outMap.set(bKey, tx);
      }
    }

    const boxMap = new Map<string, DustBoxRow>();
    const skuMap = new Map<string, string>();
    for (const tx of transactions) {
      if (tx.reversed || tx.type !== 'STOCK_IN') continue;
      const bKey = tx.barcode.trim().toUpperCase();
      if (!bKey || bKey === '-' || !bKey.startsWith('1ID')) continue;
      const isDustTx = dustItemCodes.has(tx.itemCode) || bKey.slice(10, 12) === '45';
      if (!isDustTx) continue;

      skuMap.set(tx.itemCode, tx.itemName);
      if (boxMap.has(bKey)) continue;

      const packDate =
        tx.dustMeta?.packingDate || tx.batchNo || tx.time.slice(0, 10);
      const bbDate = tx.dustMeta?.bestBeforeDate || '-';
      const outTx = outMap.get(bKey);
      boxMap.set(bKey, {
        txId: tx.id,
        barcodeId: bKey,
        materialId: tx.itemCode,
        materialName: tx.itemName,
        qty: Math.abs(tx.qtyDelta),
        unit: tx.dustMeta?.unit || 'kg',
        materialType: tx.dustMeta?.materialType || 'SCRAP',
        packingDate: packDate,
        bestBeforeDate: bbDate,
        dustMeta: tx.dustMeta,
        status: outTx ? 'EXPORTED' : 'AVAILABLE_8000',
        outTx,
      });
    }

    const boxes = Array.from(boxMap.values()).sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'AVAILABLE_8000' ? -1 : 1;
      }
      const pCmp = b.packingDate.localeCompare(a.packingDate);
      return pCmp !== 0 ? pCmp : b.txId - a.txId;
    });

    return {
      dustBoxes: boxes,
      dustSkuOptions: Array.from(skuMap.entries()).map(([code, name]) => ({
        code,
        name,
      })),
    };
  }, [transactions, dustItemCodes]);

  const availableDustBoxes = useMemo(
    () => dustBoxes.filter((b) => b.status === 'AVAILABLE_8000'),
    [dustBoxes]
  );

  const filteredDustBoxes = useMemo(() => {
    return dustBoxes.filter((b) => {
      if (dustStatusFilter !== 'ALL' && b.status !== dustStatusFilter) {
        return false;
      }
      if (dustMaterialFilter !== 'ALL' && b.materialId !== dustMaterialFilter) {
        return false;
      }
      if (dustFromDate && b.packingDate && b.packingDate < dustFromDate) {
        return false;
      }
      if (dustToDate && b.packingDate && b.packingDate > dustToDate) {
        return false;
      }
      return true;
    });
  }, [dustBoxes, dustStatusFilter, dustMaterialFilter, dustFromDate, dustToDate]);

  const filteredAvailableDustBarcodes = useMemo(
    () =>
      filteredDustBoxes
        .filter((b) => b.status === 'AVAILABLE_8000')
        .map((b) => b.barcodeId),
    [filteredDustBoxes]
  );

  const selectedDustSet = useMemo(
    () => new Set(selectedDustBarcodes),
    [selectedDustBarcodes]
  );

  const selectedDustCartons = useMemo(
    () => availableDustBoxes.filter((b) => selectedDustSet.has(b.barcodeId)),
    [availableDustBoxes, selectedDustSet]
  );

  const selectedDustKg = useMemo(
    () =>
      Number(
        selectedDustCartons.reduce((sum, b) => sum + b.qty, 0).toFixed(2)
      ),
    [selectedDustCartons]
  );

  const allFilteredDustSelected =
    filteredAvailableDustBarcodes.length > 0 &&
    filteredAvailableDustBarcodes.every((b) => selectedDustSet.has(b));

  const toggleSelectDustBarcode = (barcodeId: string) => {
    setSdFeedback(null);
    setSelectedDustBarcodes((prev) =>
      prev.includes(barcodeId)
        ? prev.filter((b) => b !== barcodeId)
        : [...prev, barcodeId]
    );
  };

  const handleToggleSelectAllDust = () => {
    setSdFeedback(null);
    if (allFilteredDustSelected) {
      const rem = new Set(filteredAvailableDustBarcodes);
      setSelectedDustBarcodes((prev) => prev.filter((b) => !rem.has(b)));
    } else {
      const merged = new Set([
        ...selectedDustBarcodes,
        ...filteredAvailableDustBarcodes,
      ]);
      setSelectedDustBarcodes(Array.from(merged));
    }
  };

  const handleDustQuickScan = (e: React.FormEvent) => {
    e.preventDefault();
    const q = dustQuickScan.trim().toUpperCase();
    if (!q) return;
    const match = availableDustBoxes.find(
      (b) =>
        b.barcodeId === q ||
        extractBoxSeqFromDustBarcode(b.barcodeId).toUpperCase() === q
    );
    if (!match) {
      setSdFeedback({ ok: false, text: t.transaksi.sdQuickScanNotFound });
      return;
    }
    setSelectedDustBarcodes((prev) =>
      prev.includes(match.barcodeId) ? prev : [...prev, match.barcodeId]
    );
    setDustStatusFilter('AVAILABLE_8000');
    setDustQuickScan('');
    setSdFeedback({
      ok: true,
      text: `${match.barcodeId} (${match.materialName} · ${match.qty} kg)`,
    });
  };

  const handleDispatchDustOut = (
    boxesToOut: DustBoxRow[],
    purposeOverride?: StockOutPurpose
  ) => {
    if (boxesToOut.length === 0) return;
    const targetPurpose = purposeOverride ?? sdPurpose;
    if (!sdDocRef.trim()) {
      setSdFeedback({ ok: false, text: t.messages.outflowDocRequired });
      return;
    }

    const payload: DustStockOutCarton[] = boxesToOut.map((b) => ({
      barcodeId: b.barcodeId,
      materialId: b.materialId,
      materialName: b.materialName,
      qty: b.qty,
      packingDate: b.packingDate,
      dustMeta: b.dustMeta,
    }));

    const res = bulkStockOutDustCartons(payload, targetPurpose, sdDocRef, sdNote);
    setSdFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      const movedSet = new Set(boxesToOut.map((b) => b.barcodeId));
      setSelectedDustBarcodes((prev) => prev.filter((b) => !movedSet.has(b)));
      setSdNote('');
    }
  };

  const handleManualSalesDisposeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSdFeedback(null);
    if (!activeSdItem) {
      setSdFeedback({ ok: false, text: t.messages.itemNotFound });
      return;
    }
    if (!sdDocRef.trim()) {
      setSdFeedback({ ok: false, text: t.messages.outflowDocRequired });
      return;
    }
    const showFumigation =
      sdPurpose === 'SALES' &&
      (sdGroup === 'CUTRAG' || sdGroup === 'DIET' || sdGroup === 'TOAST');
    if (showFumigation && sdFumiStart && sdFumiEnd && sdFumiEnd < sdFumiStart) {
      setSdFeedback({ ok: false, text: t.messages.invalidDateRange });
      return;
    }
    const qtyNum = Number(sdQty);
    const defaultNote = `${
      sdPurpose === 'SALES' ? 'Sales Out' : sdPurpose === 'DISPOSE' ? 'Dispose Out' : 'Outflow'
    } ${activeSdItem.name}${sdDocRef.trim() ? ` (${sdDocRef.trim()})` : ''}`;

    const res = recordTransaction({
      type: 'STOCK_OUT',
      itemCode: activeSdItem.code,
      qty: qtyNum,
      fromLocation: sdSourceLoc,
      barcode: '-',
      batchNo: sdBatchNo.trim() || undefined,
      fumigationStartDate: showFumigation ? sdFumiStart || undefined : undefined,
      fumigationEndDate: showFumigation ? sdFumiEnd || undefined : undefined,
      stuffingDate: showFumigation ? sdStuffingDate || undefined : undefined,
      outflowPurpose: sdPurpose,
      docRef: sdDocRef.trim(),
      note: sdNote.trim() || defaultNote,
    });
    setSdFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setSdQty('');
      setSdBatchNo('');
      setSdFumiStart('');
      setSdFumiEnd('');
      setSdStuffingDate('');
      setSdNote('');
    }
  };

  const salesDisposeHistoryTxs = useMemo(
    () =>
      transactions.filter(
        (tx) => !tx.reversed && tx.type === 'STOCK_OUT'
      ),
    [transactions]
  );

  const handleExportSalesDisposeCsv = () => {
    exportToCsv(
      'stock_out_sales_dispose.csv',
      [
        'ID',
        'Time',
        'Purpose',
        'Doc_Ref',
        'Item_Code',
        'Item_Name',
        'From_SLOC',
        'Qty_Out_Kg',
        'Barcode',
        'Batch_No',
        'Fumigation_Start',
        'Fumigation_End',
        'Stuffing_Date',
        'Operator',
        'Note',
      ],
      salesDisposeHistoryTxs.map((tx) => [
        tx.id,
        tx.time,
        tx.outflowPurpose ?? 'STOCK_OUT',
        tx.docRef ?? '-',
        tx.itemCode,
        tx.itemName,
        tx.fromLocation ? formatSlocLabel(tx.fromLocation) : '8000',
        Math.abs(tx.qtyDelta),
        tx.barcode,
        tx.batchNo ?? '-',
        tx.fumigationStartDate ?? '-',
        tx.fumigationEndDate ?? '-',
        tx.stuffingDate ?? '-',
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
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div
            role="status"
            aria-label={t.transaksi.scannerReady}
            className="inline-flex items-center gap-1.5 font-label text-label-sm text-success whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t.transaksi.scannerReady}</span>
          </div>
          {onNavigate && canViewPage('tambah-stok') && (
            <button
              type="button"
              onClick={() => onNavigate('tambah-stok')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.saldo.addNewStock}</span>
            </button>
          )}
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

        <button
          type="button"
          role="tab"
          aria-selected={pageTab === 'sales-dispose'}
          onClick={() => setPageTab('sales-dispose')}
          className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap shrink-0 ${
            pageTab === 'sales-dispose'
              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          <PackageMinus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t.transaksi.tabSalesDispose}</span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            · {availableDustBoxes.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={pageTab === 'mes-gi'}
          onClick={() => setPageTab('mes-gi')}
          className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap shrink-0 ${
            pageTab === 'mes-gi'
              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          <Factory className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t.transaksi.tabMesGi}</span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            · {wip7100ItemStats.total7100.toLocaleString('id-ID')} kg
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
                  onClick={() => handleSampleClick('040501FBR250001010200')}
                  className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-primary hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap"
                >
                  21D Raw (FBR)
                </button>
                <button
                  type="button"
                  onClick={() => handleSampleClick('141261203S240001')}
                  className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-primary hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap"
                >
                  16D Stem (S24)
                </button>
                <button
                  type="button"
                  onClick={() => handleSampleClick('1ID4261206451000053817025A001')}
                  className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-primary hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap"
                >
                  29D Dust (MIDSRC)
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
                      ref={barcodeInputRef}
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
                        {(activeItem && isDustCategoryItem(activeItem)) ||
                        slocBalances.warehouse8100 > 0
                          ? `8100: ${slocBalances.warehouse8100.toLocaleString('id-ID')} kg · `
                          : ''}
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
                    <option value="GOODS_ISSUE_MES">
                      {t.transaksi.txTypes.GOODS_ISSUE_MES}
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

                {isProdMode && (
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      checked={noScanTransfer}
                      onChange={(e) => {
                        setNoScanTransfer(e.target.checked);
                        setFeedback(null);
                      }}
                      className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
                    />
                    <span>{t.transaksi.noScanTransferToggle}</span>
                  </label>
                )}

                {isAdjustMode && currentUser?.role !== 'ADMIN' && (
                  <div className="rounded-DEFAULT bg-warning-container text-on-warning-container border border-warning/20 px-3 py-2 font-body text-body-md flex items-center gap-gutter-xs">
                    <AlertTriangle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                    <span>{t.transaksi.adjustAdminOnly}</span>
                  </div>
                )}

                {/* Manual Fields (also active when MOVE_TO_PRODUCTION no-scan mode is selected) */}
                {(!isProdMode || noScanTransfer) && (
                  <div className="flex flex-col gap-gutter-md">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                      <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
                        <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                          <span className="font-label text-label-lg text-light-on-surface">
                            {t.transaksi.selectItem}
                          </span>
                          <input
                            type="text"
                            value={manualItemQuery}
                            onChange={(e) => setManualItemQuery(e.target.value)}
                            placeholder={t.common.quickSearchItemPlaceholder}
                            aria-label={t.common.quickSearchItemPlaceholder}
                            className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none w-48"
                          />
                        </div>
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
                          {filteredManualItems.map((item) => (
                            <option key={item.code} value={item.code}>
                              {item.name} ({item.code}) — {t.transaksi.saldoSuffix}:{' '}
                              {item.stock.toLocaleString('id-ID')} kg
                            </option>
                          ))}
                        </select>
                      </div>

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

                    {/* STOCK_IN SLOC Destination & Crop Year */}
                    {isManualStockIn && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                        <label className="flex flex-col gap-gutter-xs">
                          <span className="font-label text-label-lg text-light-on-surface">
                            {t.transaksi.chamberDestLabel}
                          </span>
                          <select
                            value={chamberCode}
                            onChange={(e) =>
                              setChamberCode(e.target.value as StorageLocationCode)
                            }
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
                            <option value="8000">{formatSlocLabel('8000')}</option>
                            <option value="8100">{formatSlocLabel('8100')}</option>
                          </select>
                        </label>

                        <label className="flex flex-col gap-gutter-xs">
                          <span className="font-label text-label-lg text-light-on-surface">
                            {t.transaksi.cropYearLabel}
                          </span>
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
                      </div>
                    )}

                    {/* TRANSFER_WAREHOUSE (Re-Chamber / Mutasi All SLOC 1-6 <-> 8000 / 8100) */}
                    {isTransferMode && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                        <label className="flex flex-col gap-gutter-xs">
                          <span className="font-label text-label-lg text-light-on-surface">
                            {t.transaksi.transferFromLabel}
                          </span>
                          <select
                            value={transferFromLoc}
                            onChange={(e) =>
                              setTransferFromLoc(e.target.value as StorageLocationCode)
                            }
                            className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                          >
                            {CHAMBER_CODES.map((ch) => (
                              <option key={ch} value={ch}>
                                {formatSlocLabel(ch)}
                                {slocBalances
                                  ? ` · ${slocBalances.chambers[ch].toLocaleString('id-ID')} kg`
                                  : ''}
                              </option>
                            ))}
                            <option value="8000">
                              {formatSlocLabel('8000')}
                              {slocBalances
                                ? ` · ${slocBalances.warehouse8000.toLocaleString('id-ID')} kg`
                                : ''}
                            </option>
                            <option value="8100">
                              {formatSlocLabel('8100')}
                              {slocBalances
                                ? ` · ${slocBalances.warehouse8100.toLocaleString('id-ID')} kg`
                                : ''}
                            </option>
                          </select>
                        </label>

                        <label className="flex flex-col gap-gutter-xs">
                          <span className="font-label text-label-lg text-light-on-surface">
                            {t.transaksi.transferToLabel}
                          </span>
                          <select
                            value={transferToLoc}
                            onChange={(e) =>
                              setTransferToLoc(e.target.value as StorageLocationCode)
                            }
                            className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                          >
                            <option value="8000">{formatSlocLabel('8000')}</option>
                            <option value="8100">{formatSlocLabel('8100')}</option>
                            {CHAMBER_CODES.map((ch) => {
                              const occ = chamberOccupancy[ch];
                              const cap = CHAMBER_CAPACITIES[ch];
                              return (
                                <option key={ch} value={ch}>
                                  {formatSlocLabel(ch)} (Total {occ.usedBoxesEq}/
                                  {cap.maxBoxes.toLocaleString('id-ID')} C48)
                                </option>
                              );
                            })}
                          </select>
                        </label>
                      </div>
                    )}

                    {/* Chamber Start & End Date for Incoming or Re-Chamber */}
                    {((isManualStockIn && isChamberCode(chamberCode)) ||
                      (isTransferMode && isChamberCode(transferToLoc))) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-3">
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-label-sm text-light-on-surface">
                            {t.transaksi.chamberStartDateLabel}
                          </span>
                          <input
                            type="date"
                            value={chamberStartDate}
                            onChange={(e) => setChamberStartDate(e.target.value)}
                            className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-label-sm text-light-on-surface">
                            {t.transaksi.chamberEndDateLabel}
                          </span>
                          <input
                            type="date"
                            value={chamberEndDate}
                            onChange={(e) => setChamberEndDate(e.target.value)}
                            className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                          />
                        </label>
                      </div>
                    )}

                    {/* Block Stock (TM) Toggle */}
                    {(isManualStockIn || isTransferMode) && (
                      <div className="rounded-DEFAULT bg-warning-container/40 border border-warning/30 p-3 flex flex-col gap-2">
                        <label className="flex items-center gap-2 font-label text-label-sm text-light-on-surface cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isBlockStock}
                            onChange={(e) => setIsBlockStock(e.target.checked)}
                            className="w-4 h-4 rounded-sm border-warning text-warning focus:ring-warning"
                          />
                          <Lock className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
                          <span>{t.transaksi.tmBlockToggleLabel}</span>
                        </label>
                        {isBlockStock && (
                          <label className="flex flex-col gap-1">
                            <span className="font-label text-label-sm text-light-on-surface">
                              {t.transaksi.tmDocNoLabel}
                            </span>
                            <input
                              type="text"
                              value={tmDocNo}
                              onChange={(e) => setTmDocNo(e.target.value)}
                              placeholder="TM-2612-001"
                              className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                            />
                          </label>
                        )}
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

                    {isManualStockOut && (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                          <label className="flex flex-col gap-gutter-xs">
                            <span className="font-label text-label-lg text-light-on-surface">
                              {t.transaksi.sdSourceLocLabel}
                            </span>
                            <select
                              value={stockOutLoc}
                              onChange={(e) =>
                                setStockOutLoc(e.target.value as StorageLocationCode)
                              }
                              className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                            >
                              <option value="8000">{formatSlocLabel('8000')}</option>
                              <option value="8100">{formatSlocLabel('8100')}</option>
                              {CHAMBER_CODES.map((ch) => (
                                <option key={ch} value={ch}>
                                  {formatSlocLabel(ch)}
                                  {slocBalances
                                    ? ` (${slocBalances.chambers[ch].toLocaleString('id-ID')} kg)`
                                    : ''}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="flex flex-col gap-gutter-xs">
                            <span className="font-label text-label-lg text-light-on-surface">
                              {t.transaksi.outflowPurposeLabel}
                            </span>
                            <select
                              value={outflowPurpose}
                              onChange={(e) =>
                                setOutflowPurpose(e.target.value as StockOutPurpose)
                              }
                              className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                            >
                              <option value="SALES">{t.transaksi.outflowPurposes.SALES}</option>
                              <option value="DISPOSE">{t.transaksi.outflowPurposes.DISPOSE}</option>
                              <option value="SAMPLE_OTHER">
                                {t.transaksi.outflowPurposes.SAMPLE_OTHER}
                              </option>
                            </select>
                          </label>

                          <label className="flex flex-col gap-gutter-xs">
                            <span className="font-label text-label-lg text-light-on-surface">
                              {t.transaksi.outflowDocLabel}
                            </span>
                            <input
                              type="text"
                              value={docRef}
                              onChange={(e) => setDocRef(e.target.value)}
                              placeholder={t.transaksi.outflowDocPlaceholder}
                              className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                            />
                          </label>
                        </div>

                        {outflowPurpose === 'SALES' && (
                          <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col gap-2">
                            <span className="font-label text-label-sm text-light-primary">
                              {t.transaksi.fumigationSectionTitle}
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                              <label className="flex flex-col gap-1">
                                <span className="font-label text-label-sm text-light-on-surface">
                                  {t.transaksi.fumigationStartLabel}
                                </span>
                                <input
                                  type="date"
                                  value={fumigationStartDate}
                                  onChange={(e) => setFumigationStartDate(e.target.value)}
                                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                                />
                              </label>
                              <label className="flex flex-col gap-1">
                                <span className="font-label text-label-sm text-light-on-surface">
                                  {t.transaksi.fumigationEndLabel}
                                </span>
                                <input
                                  type="date"
                                  value={fumigationEndDate}
                                  onChange={(e) => setFumigationEndDate(e.target.value)}
                                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                                />
                              </label>
                              <label className="flex flex-col gap-1">
                                <span className="font-label text-label-sm text-light-on-surface">
                                  {t.transaksi.stuffingDateLabel}
                                </span>
                                <input
                                  type="date"
                                  value={stuffingDate}
                                  onChange={(e) => setStuffingDate(e.target.value)}
                                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                                />
                              </label>
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {slocBalances && (
                      <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-2 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant">
                        <span className="font-mono text-label-sm text-light-primary tabular-nums">
                          {t.transaksi.slocAvailLabel(
                            formatSlocLabel(
                              isManualStockIn
                                ? chamberCode
                                : isTransferMode
                                ? transferFromLoc
                                : isMesGiMode
                                ? '7100'
                                : isManualStockOut
                                ? stockOutLoc
                                : '8000'
                            ),
                            (isManualStockIn
                              ? chamberCode === '8000'
                                ? slocBalances.warehouse8000
                                : chamberCode === '8100'
                                ? slocBalances.warehouse8100
                                : slocBalances.chambers[chamberCode as ChamberCode] ?? 0
                              : isTransferMode
                              ? transferFromLoc === '8000'
                                ? slocBalances.warehouse8000
                                : transferFromLoc === '8100'
                                ? slocBalances.warehouse8100
                                : slocBalances.chambers[transferFromLoc as ChamberCode] ?? 0
                              : isMesGiMode
                              ? slocBalances.shopFloor7100
                              : isManualStockOut
                              ? stockOutLoc === '8000'
                                ? slocBalances.warehouse8000
                                : stockOutLoc === '8100'
                                ? slocBalances.warehouse8100
                                : slocBalances.chambers[stockOutLoc as ChamberCode] ?? 0
                              : slocBalances.warehouse8000
                            ).toLocaleString('id-ID')
                          )}
                        </span>
                        <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                          8000: {slocBalances.warehouse8000.toLocaleString('id-ID')} kg · 8100:{' '}
                          {slocBalances.warehouse8100.toLocaleString('id-ID')} kg · 7100:{' '}
                          {slocBalances.shopFloor7100.toLocaleString('id-ID')} kg
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Barcode Summary Bar */}
                {isProdMode && !noScanTransfer && (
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
                {duplicateDetected && !noScanTransfer && (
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

                {(isManualStockIn || isProdMode || (isTransferMode && isBlockStock)) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-lg text-light-on-surface">
                        {isManualStockIn || isBlockStock
                          ? t.transaksi.poNoRequiredLabel
                          : t.transaksi.poNoLabel}
                      </span>
                      <input
                        type="text"
                        required={(isManualStockIn || isBlockStock) && !blNo.trim()}
                        value={poNo}
                        onChange={(e) => setPoNo(e.target.value)}
                        placeholder={t.transaksi.poNoPlaceholder}
                        className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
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
                        className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-lg text-light-on-surface">
                        {isManualStockIn || isBlockStock
                          ? t.transaksi.ajuNoRequiredLabel
                          : t.transaksi.ajuNoLabel}
                      </span>
                      <input
                        type="text"
                        required={isManualStockIn || isBlockStock}
                        value={ajuNo}
                        onChange={(e) => setAjuNo(e.target.value)}
                        placeholder={t.transaksi.ajuNoPlaceholder}
                        className="w-full px-3 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                {(isProdMode || isMesGiMode || transType === 'STOCK_OUT') && (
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

                <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {t.transaksi.ruleDustTitle}
                    </span>
                    <span className="font-mono text-mono-sm text-light-secondary">
                      {t.transaksi.ruleDustTag}
                    </span>
                  </div>
                  <p className="font-mono text-mono-sm text-light-on-surface-variant">
                    {t.transaksi.ruleDustDesc}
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

          {/* Active Block Stock (TM) Register & Release Panel */}
          <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
                  <h3 className="font-headline text-headline-md text-light-on-surface">
                    {t.transaksi.tmBlockedListTitle}
                  </h3>
                </div>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.transaksi.tmBlockedListSubtitle}
                </p>
              </div>
              <span className="font-mono text-mono-sm text-warning tabular-nums">
                {activeBlockedTxs.length} {t.transaksi.tmBlockBadge}
              </span>
            </header>

            {activeBlockedTxs.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant py-3">
                {t.transaksi.tmNoBlockedStock}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-y border-light-outline-variant bg-light-surface-container-low">
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                        ID / Time
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                        Material & SLOC
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        Qty (kg)
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                        TM / PO / BL / AJU
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-body text-body-md">
                    {activeBlockedTxs.map((tx) => {
                      const draft = blockReleaseInputs[tx.id] ?? {
                        poOrBl: tx.poNo || tx.blNo || '',
                        ajuNo: tx.ajuNo || '',
                      };
                      const locDisplay = tx.toLocation || tx.fromLocation || '-';
                      return (
                        <tr key={tx.id} className="hover:bg-light-surface-container-low/60">
                          <td className="px-3 py-2.5 font-mono text-mono-sm whitespace-nowrap">
                            <div>#{tx.id}</div>
                            <div className="text-label-sm text-light-on-surface-variant">
                              {tx.time}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-light-on-surface">{tx.itemName}</div>
                            <div className="font-mono text-label-sm text-light-on-surface-variant">
                              {tx.itemCode} · {formatSlocLabel(locDisplay)}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap text-warning font-semibold">
                            {Math.abs(tx.transferQty ?? tx.qtyDelta).toLocaleString('id-ID')} kg
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-2 items-center">
                              {tx.tmDocNo && (
                                <span className="font-mono text-label-sm text-light-primary">
                                  {tx.tmDocNo}
                                </span>
                              )}
                              <input
                                type="text"
                                value={draft.poOrBl}
                                onChange={(e) =>
                                  setBlockReleaseInputs((prev) => ({
                                    ...prev,
                                    [tx.id]: { ...draft, poOrBl: e.target.value },
                                  }))
                                }
                                placeholder="No. PO / BL"
                                className="px-2 py-1 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm w-32"
                              />
                              <input
                                type="text"
                                value={draft.ajuNo}
                                onChange={(e) =>
                                  setBlockReleaseInputs((prev) => ({
                                    ...prev,
                                    [tx.id]: { ...draft, ajuNo: e.target.value },
                                  }))
                                }
                                placeholder="No. AJU"
                                className="px-2 py-1 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant font-mono text-label-sm w-36"
                              />
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleReleaseBlockedTx(tx)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors duration-state-change"
                            >
                              <Unlock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>{t.transaksi.tmReleaseBtn}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : pageTab === 'reclaim' ? (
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
      ) : pageTab === 'sales-dispose' ? (
        /* Tab 3: Stock Out: Sales & Dispose (Cut Rag Sales, DIET Sales, Toast Sales, Dust/Scrap) */
        <div className="flex flex-col gap-gutter-lg">
          {/* 4-Card KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
            {(
              [
                ['CUTRAG', t.transaksi.sdKpiCutrag],
                ['DIET', t.transaksi.sdKpiDiet],
                ['TOAST', t.transaksi.sdKpiToast],
                ['DUST', t.transaksi.sdKpiDust],
              ] as [SalesDisposeGroup, string][]
            ).map(([grp, label]) => {
              const stat = sdGroupStats[grp];
              const isSelected = sdGroup === grp;
              return (
                <button
                  key={grp}
                  type="button"
                  onClick={() => {
                    setSdGroup(grp);
                    setSdSourceLoc(grp === 'DUST' ? '8100' : '8000');
                    setSdFeedback(null);
                  }}
                  className={`text-left rounded-md border p-gutter-md shadow-sm transition-colors duration-state-change flex flex-col gap-1 ${
                    isSelected
                      ? 'bg-light-surface-container-lowest border-light-primary ring-1 ring-light-primary/30'
                      : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary/50'
                  }`}
                >
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {label}
                  </span>
                  <span className="font-headline text-headline-lg text-light-primary tabular-nums">
                    {stat.totalKg.toLocaleString('id-ID')} kg
                  </span>
                  <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                    {stat.skuCount} SKU
                    {grp === 'DUST' ? ` · ${availableDustBoxes.length} box 8100` : ''}
                  </span>
                </button>
              );
            })}
          </div>

          <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-start justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs max-w-2xl">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.transaksi.salesDisposeBoardTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.transaksi.salesDisposeBoardSubtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => setSdPurpose('SALES')}
                    className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                      sdPurpose === 'SALES'
                        ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {t.transaksi.sdModeSales}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSdPurpose('DISPOSE')}
                    className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                      sdPurpose === 'DISPOSE'
                        ? 'bg-light-surface-container-lowest text-light-error shadow-sm'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {t.transaksi.sdModeDispose}
                  </button>
                </div>

                {onNavigate && canViewPage('tambah-stok') && sdGroup === 'DUST' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('tambah-stok')}
                    className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-low text-light-primary border border-light-primary/30 font-label text-label-sm hover:bg-light-primary/10 transition-colors duration-state-change whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t.tambahStok.tabExcelDust}</span>
                  </button>
                )}
              </div>
            </header>

            {/* Category Sub-Tabs */}
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant w-fit">
              {(
                [
                  ['CUTRAG', t.transaksi.sdGroupCutrag],
                  ['DIET', t.transaksi.sdGroupDiet],
                  ['TOAST', t.transaksi.sdGroupToast],
                  ['DUST', t.transaksi.sdGroupDust],
                ] as [SalesDisposeGroup, string][]
              ).map(([grp, label]) => (
                <button
                  key={grp}
                  type="button"
                  onClick={() => {
                    setSdGroup(grp);
                    setSdSourceLoc(grp === 'DUST' ? '8100' : '8000');
                    setSdFeedback(null);
                  }}
                  className={`px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap ${
                    sdGroup === grp
                      ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {sdFeedback && (
              <div
                role="status"
                className={`rounded-DEFAULT border px-3 py-2.5 font-body text-body-md flex items-center gap-gutter-xs ${
                  sdFeedback.ok
                    ? 'bg-success-container text-on-success-container border-success/20'
                    : 'bg-light-error-container text-light-on-error-container border-light-error/20'
                }`}
              >
                {sdFeedback.ok ? (
                  <CheckCircle2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                )}
                <span>{sdFeedback.text}</span>
              </div>
            )}

            {/* Dust Box-by-Box Label Print Workbench */}
            {sdGroup === 'DUST' && (
              <div className="flex flex-col gap-gutter-md pt-gutter-sm border-t border-light-outline-variant">
                {/* Basic Condition Filters matching Dust Label Print */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-sm items-end">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.sdFromDate}
                    </span>
                    <input
                      type="date"
                      value={dustFromDate}
                      onChange={(e) => setDustFromDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.sdToDate}
                    </span>
                    <input
                      type="date"
                      value={dustToDate}
                      onChange={(e) => setDustToDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t.transaksi.sdMaterialFilter}
                    </span>
                    <select
                      value={dustMaterialFilter}
                      onChange={(e) => setDustMaterialFilter(e.target.value)}
                      className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
                    >
                      <option value="ALL">{t.transaksi.sdAllMaterials}</option>
                      {dustSkuOptions.map((sku) => (
                        <option key={sku.code} value={sku.code}>
                          {sku.code} — {sku.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="lg:col-span-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant">
                      {(
                        [
                          ['AVAILABLE_8000', t.transaksi.sdFilterAvailable],
                          ['EXPORTED', t.transaksi.sdFilterExported],
                          ['ALL', t.transaksi.sdFilterAll],
                        ] as [DustBoxStatusFilter, string][]
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setDustStatusFilter(k)}
                          className={`px-2.5 py-1 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                            dustStatusFilter === k
                              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                              : 'text-light-on-surface-variant hover:text-light-on-surface'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    {filteredAvailableDustBarcodes.length > 0 && (
                      <label className="inline-flex items-center gap-2 font-label text-label-sm text-light-on-surface cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={allFilteredDustSelected}
                          onChange={handleToggleSelectAllDust}
                          className="w-4 h-4 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
                        />
                        <span>{t.transaksi.sdSelectAllAvailable}</span>
                      </label>
                    )}
                  </div>
                </div>

                {/* Quick Scan 1ID4...45 + Doc Ref / Batch Action */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-sm items-end rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md">
                  <form
                    onSubmit={handleDustQuickScan}
                    className="lg:col-span-5 flex items-end gap-gutter-xs"
                  >
                    <label className="flex-1 flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {t.transaksi.sdQuickScanLabel}
                      </span>
                      <input
                        type="text"
                        value={dustQuickScan}
                        onChange={(e) => setDustQuickScan(e.target.value)}
                        placeholder={t.transaksi.sdQuickScanPlaceholder}
                        className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                      />
                    </label>
                    <button
                      type="submit"
                      className="px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-primary border border-light-primary/40 font-label text-label-sm hover:bg-light-primary/10 whitespace-nowrap"
                    >
                      {t.transaksi.sdQuickScanBtn}
                    </button>
                  </form>

                  <label className="lg:col-span-3 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface">
                      {t.transaksi.outflowDocLabel}
                    </span>
                    <input
                      type="text"
                      value={sdDocRef}
                      onChange={(e) => setSdDocRef(e.target.value)}
                      placeholder={t.transaksi.outflowDocPlaceholder}
                      className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                    />
                  </label>

                  <label className="lg:col-span-2 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface">
                      {t.transaksi.noteLabelOptional}
                    </span>
                    <input
                      type="text"
                      value={sdNote}
                      onChange={(e) => setSdNote(e.target.value)}
                      placeholder={t.transaksi.notePlaceholder}
                      className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                    />
                  </label>

                  <div className="lg:col-span-2 flex justify-end">
                    <button
                      type="button"
                      disabled={selectedDustCartons.length === 0}
                      onClick={() => handleDispatchDustOut(selectedDustCartons)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-DEFAULT font-label text-label-sm whitespace-nowrap tabular-nums disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-state-change ${
                        sdPurpose === 'DISPOSE'
                          ? 'bg-light-error text-light-on-error hover:opacity-90'
                          : 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                      }`}
                    >
                      <PackageMinus className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {t.transaksi.sdDustDispatchBtn(
                          selectedDustCartons.length,
                          selectedDustKg.toLocaleString('id-ID'),
                          sdPurpose === 'DISPOSE'
                            ? t.transaksi.sdSingleDisposeBtn
                            : t.transaksi.sdSingleSalesBtn
                        )}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Dust Label Print Stock Information Table */}
                <div className="overflow-x-auto max-h-96 overflow-y-auto">
                  <table className="w-full border-collapse text-left">
                    <thead className="sticky top-0 bg-light-surface-container-low z-10">
                      <tr className="border-y border-light-outline-variant">
                        <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant w-10">
                          {t.transaksi.reclaimColSelect}
                        </th>
                        <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                          Barcode ID
                        </th>
                        <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                          Weight
                        </th>
                        <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                          Unit
                        </th>
                        <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                          Material ID & Name
                        </th>
                        <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                          Type
                        </th>
                        <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                          Packing / Best Before
                        </th>
                        <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                          {t.transaksi.reclaimColStatus}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                      {filteredDustBoxes.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-4 py-8 text-center text-light-on-surface-variant"
                          >
                            {t.transaksi.sdEmptyHistory}
                          </td>
                        </tr>
                      ) : (
                        filteredDustBoxes.map((box) => {
                          const isAvail = box.status === 'AVAILABLE_8000';
                          const isChecked = isAvail && selectedDustSet.has(box.barcodeId);
                          return (
                            <tr
                              key={box.barcodeId}
                              className={`hover:bg-light-surface-container-low/60 ${
                                isChecked ? 'bg-light-primary/5' : ''
                              }`}
                            >
                              <td className="px-3 py-2 align-top">
                                {isAvail ? (
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => toggleSelectDustBarcode(box.barcodeId)}
                                    aria-label={box.barcodeId}
                                    className="w-4 h-4 mt-0.5 rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
                                  />
                                ) : (
                                  <CheckCircle2
                                    className="w-4 h-4 mt-0.5 text-light-on-surface-variant"
                                    aria-hidden="true"
                                  />
                                )}
                              </td>
                              <td className="px-3 py-2 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                                {box.barcodeId}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                                {box.qty.toLocaleString('id-ID')}
                              </td>
                              <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant">
                                {box.unit}
                              </td>
                              <td className="px-3 py-2">
                                <span className="font-mono text-mono-sm">{box.materialId}</span>
                                <span className="ml-2 font-body text-body-md text-light-on-surface-variant">
                                  {box.materialName}
                                </span>
                              </td>
                              <td className="px-3 py-2 font-mono text-label-sm">
                                {box.materialType}
                              </td>
                              <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                                {box.packingDate || '-'} → {box.bestBeforeDate || '-'}
                              </td>
                              <td className="px-3 py-2 text-right whitespace-nowrap">
                                {isAvail ? (
                                  <div className="inline-flex items-center gap-2">
                                    <span className="font-label text-label-sm text-success">
                                      {t.transaksi.sdStatusConfirmed}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleDispatchDustOut([box], sdPurpose)}
                                      className={`px-2.5 py-1 rounded-DEFAULT font-label text-label-sm whitespace-nowrap ${
                                        sdPurpose === 'DISPOSE'
                                          ? 'bg-light-error text-light-on-error hover:opacity-90'
                                          : 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                                      }`}
                                    >
                                      {sdPurpose === 'DISPOSE'
                                        ? t.transaksi.sdSingleDisposeBtn
                                        : t.transaksi.sdSingleSalesBtn}
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-end">
                                    <span className="font-label text-label-sm text-light-on-surface-variant">
                                      {t.transaksi.sdStatusExported}
                                      {box.outTx?.outflowPurpose ? ` (${box.outTx.outflowPurpose})` : ''}
                                    </span>
                                    {box.outTx && (
                                      <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                                        {box.outTx.docRef || box.outTx.time}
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
              </div>
            )}

            {/* Manual Kg Deduction Form (Primary for Cut Rag Sales, DIET Sales, Toast Sales; fallback for Dust) */}
            <form
              onSubmit={handleManualSalesDisposeSubmit}
              className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-md"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-headline text-title-md text-light-on-surface">
                    {t.transaksi.sdManualFormTitle}
                  </h4>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {sdGroup === 'DUST'
                      ? t.transaksi.sdManualDustHint
                      : t.transaksi.sdManualFormSubtitle}
                  </p>
                </div>
                {activeSdItem && activeSdSloc && (
                  <div className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-primary tabular-nums">
                    {formatSlocLabel(sdSourceLoc)}:{' '}
                    {(sdSourceLoc === '8000'
                      ? activeSdSloc.warehouse8000
                      : sdSourceLoc === '8100'
                      ? activeSdSloc.warehouse8100
                      : activeSdSloc.chambers[sdSourceLoc as ChamberCode] ?? 0
                    ).toLocaleString('id-ID')}{' '}
                    kg · Total: {activeSdItem.stock.toLocaleString('id-ID')} kg
                  </div>
                )}
              </div>

              {activeSdItems.length === 0 ? (
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.transaksi.sdNoItemsInGroup}
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-sm">
                    <label className="lg:col-span-2 flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {t.transaksi.sdSelectSkuLabel}
                      </span>
                      <select
                        value={resolvedSdItemCode}
                        onChange={(e) =>
                          setSdSelectedCodeByGroup((prev) => ({
                            ...prev,
                            [sdGroup]: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
                      >
                        {activeSdItems.map((it) => (
                          <option key={it.code} value={it.code}>
                            {it.name} ({it.code}) — {it.stock.toLocaleString('id-ID')} kg
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {t.transaksi.sdSourceLocLabel}
                      </span>
                      <select
                        value={sdSourceLoc}
                        onChange={(e) =>
                          setSdSourceLoc(e.target.value as StorageLocationCode)
                        }
                        className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
                      >
                        <option value="8000">{formatSlocLabel('8000')}</option>
                        <option value="8100">{formatSlocLabel('8100')}</option>
                        {CHAMBER_CODES.map((ch) => (
                          <option key={ch} value={ch}>
                            {formatSlocLabel(ch)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {t.transaksi.sdQtyLabel}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={sdQty}
                        onChange={(e) => setSdQty(e.target.value)}
                        placeholder={t.transaksi.qtyPlaceholder}
                        className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm tabular-nums placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {t.transaksi.outflowDocLabel}
                      </span>
                      <input
                        type="text"
                        value={sdDocRef}
                        onChange={(e) => setSdDocRef(e.target.value)}
                        placeholder={t.transaksi.outflowDocPlaceholder}
                        className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                      />
                    </label>
                  </div>

                  {sdPurpose === 'SALES' &&
                    (sdGroup === 'CUTRAG' || sdGroup === 'DIET' || sdGroup === 'TOAST') && (
                      <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col gap-2">
                        <span className="font-label text-label-sm text-light-primary">
                          {t.transaksi.fumigationSectionTitle}
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                          <label className="flex flex-col gap-1">
                            <span className="font-label text-label-sm text-light-on-surface">
                              {t.transaksi.fumigationStartLabel}
                            </span>
                            <input
                              type="date"
                              value={sdFumiStart}
                              onChange={(e) => setSdFumiStart(e.target.value)}
                              className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                            />
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="font-label text-label-sm text-light-on-surface">
                              {t.transaksi.fumigationEndLabel}
                            </span>
                            <input
                              type="date"
                              value={sdFumiEnd}
                              onChange={(e) => setSdFumiEnd(e.target.value)}
                              className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                            />
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="font-label text-label-sm text-light-on-surface">
                              {t.transaksi.stuffingDateLabel}
                            </span>
                            <input
                              type="date"
                              value={sdStuffingDate}
                              onChange={(e) => setSdStuffingDate(e.target.value)}
                              className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                            />
                          </label>
                        </div>
                      </div>
                    )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm items-end">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {t.transaksi.batchNoLabel}
                      </span>
                      <input
                        type="text"
                        value={sdBatchNo}
                        onChange={(e) => setSdBatchNo(e.target.value)}
                        placeholder={t.transaksi.batchNoPlaceholder}
                        className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {t.transaksi.noteLabelOptional}
                      </span>
                      <input
                        type="text"
                        value={sdNote}
                        onChange={(e) => setSdNote(e.target.value)}
                        placeholder={t.transaksi.notePlaceholder}
                        className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                      />
                    </label>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-DEFAULT font-label text-label-lg whitespace-nowrap transition-colors duration-state-change ${
                          sdPurpose === 'DISPOSE'
                            ? 'bg-light-error text-light-on-error hover:opacity-90'
                            : 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                        }`}
                      >
                        <PackageMinus className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          {sdPurpose === 'DISPOSE'
                            ? t.transaksi.sdSubmitDisposeBtn
                            : t.transaksi.sdSubmitSalesBtn}
                        </span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </form>
          </section>

          {/* Sales & Dispose Outflow History Card */}
          <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.transaksi.sdHistoryTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.transaksi.sdHistorySubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportSalesDisposeCsv}
                className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t.transaksi.sdExportCsv}</span>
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
                      {t.laporan.colOutflowPurpose}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.colItem}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      Barcode / Batch
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.laporan.colQty}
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
                  {salesDisposeHistoryTxs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-8 text-center text-light-on-surface-variant"
                      >
                        {t.transaksi.sdEmptyHistory}
                      </td>
                    </tr>
                  ) : (
                    salesDisposeHistoryTxs.map((tx) => (
                      <tr key={tx.id} className="hover:bg-light-surface-container-low/60">
                        <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                          {tx.time}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`font-label text-label-sm ${
                              tx.outflowPurpose === 'DISPOSE'
                                ? 'text-light-error'
                                : 'text-light-primary'
                            }`}
                          >
                            {tx.outflowPurpose ?? 'STOCK_OUT'}
                          </span>
                          {tx.docRef && (
                            <span className="block font-mono text-label-sm text-light-on-surface-variant">
                              {tx.docRef}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono text-mono-sm">{tx.itemCode}</div>
                          <div className="font-body text-label-sm text-light-on-surface-variant">
                            {tx.itemName}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-label-sm text-light-on-surface-variant">
                          <div>{tx.barcode}</div>
                          <div>
                            {tx.batchNo ? `Batch ${tx.batchNo}` : '-'}{' '}
                            {tx.fromLocation ? `· ${formatSlocLabel(tx.fromLocation)}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap text-light-error">
                          -{Math.abs(tx.qtyDelta).toLocaleString('id-ID')} kg
                        </td>
                        <td className="px-3 py-2.5 font-label text-label-sm whitespace-nowrap">
                          {tx.operator}
                        </td>
                        <td className="px-3 py-2.5 font-body text-label-sm text-light-on-surface-variant">
                          <div>{tx.note}</div>
                          {(tx.fumigationStartDate || tx.fumigationEndDate || tx.stuffingDate) && (
                            <div className="font-mono text-label-sm text-light-primary tabular-nums mt-0.5">
                              {tx.fumigationStartDate || tx.fumigationEndDate
                                ? `Fumigasi: ${tx.fumigationStartDate || '-'} → ${tx.fumigationEndDate || '-'}`
                                : ''}
                              {tx.stuffingDate ? ` · Stuffing: ${tx.stuffingDate}` : ''}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        /* Tab 4: GI Produksi MES — Pemakaian Shop Floor (7100) */
        <div className="flex flex-col gap-gutter-lg">
          {/* KPI Strip Shop Floor 7100 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.transaksi.mesGiAvailable7100}
              </span>
              <span className="font-headline text-headline-lg text-light-primary tabular-nums">
                {wip7100ItemStats.total7100.toLocaleString('id-ID')} kg
              </span>
              <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                {wip7100ItemStats.activeSkuCount} SKU aktif di Shop Floor (7100)
              </span>
            </article>

            <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Total GI MES Tercatat
              </span>
              <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
                {mesGiHistoryTxs.length} transaksi
              </span>
              <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                {mesGiHistoryTxs
                  .reduce((sum, tx) => sum + Math.abs(tx.transferQty ?? tx.qtyDelta), 0)
                  .toLocaleString('id-ID')}{' '}
                kg terpakai dari 7100
              </span>
            </article>

            <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex flex-col justify-between gap-2">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                List Material & Qty 7100
              </span>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Lihat rincian saldo aktif 7100 per material di menu Saldo Stok.
              </p>
              {onNavigate && canViewPage('saldo') && (
                <button
                  type="button"
                  onClick={() => onNavigate('saldo')}
                  className="inline-flex items-center gap-1 text-light-primary font-label text-label-sm hover:underline w-fit"
                >
                  <span>Buka Warehouse List 7100</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              )}
            </article>
          </div>

          {mesGiFeedback && (
            <div
              role="status"
              className={`rounded-DEFAULT border px-4 py-3 font-body text-body-md flex items-center gap-gutter-xs ${
                mesGiFeedback.ok
                  ? 'bg-success-container text-on-success-container border-success/20'
                  : 'bg-light-error-container text-light-on-error-container border-light-error/20'
              }`}
            >
              {mesGiFeedback.ok ? (
                <CheckCircle2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              )}
              <span>{mesGiFeedback.text}</span>
            </div>
          )}

          {/* Upload Excel GI Produksi dari MES */}
          <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-start justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs max-w-2xl">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.transaksi.mesGiBoardTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.transaksi.mesGiBoardSubtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={downloadMesGiTemplate}
                  className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container-low whitespace-nowrap"
                >
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t.transaksi.mesGiDownloadTemplate}</span>
                </button>
                <button
                  type="button"
                  onClick={downloadSapGiBzTemplate}
                  className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-primary border border-light-primary/30 font-label text-label-sm hover:bg-light-primary/10 whitespace-nowrap"
                >
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t.transaksi.sapGiBzDownloadTemplate}</span>
                </button>
                <button
                  type="button"
                  disabled={!canUseMesBatchUpload}
                  onClick={handleLoadSampleMesGi}
                  className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded-DEFAULT bg-light-surface-container-low text-light-primary border border-light-primary/30 font-label text-label-sm hover:bg-light-primary/10 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t.transaksi.mesGiLoadSample}</span>
                </button>
                <label
                  className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap ${
                    canUseMesBatchUpload ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
                  }`}
                >
                  <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t.transaksi.mesGiUploadBtn}</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    disabled={!canUseMesBatchUpload}
                    onChange={handleMesGiFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </header>

            {!canUseMesBatchUpload && (
              <div
                role="status"
                className="rounded-DEFAULT border border-warning/30 bg-warning-container text-on-warning-container px-3 py-2 font-body text-body-md flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t.messages.interfaceMesDisabled}</span>
              </div>
            )}

            {mesGiError && (
              <div className="rounded-DEFAULT bg-light-error-container text-light-on-error-container border border-light-error/20 px-3 py-2 font-body text-body-md flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{mesGiError}</span>
              </div>
            )}

            {mesGiRows.length > 0 && (
              <div className="flex flex-col gap-gutter-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant">
                  <span className="font-mono text-mono-sm text-light-on-surface">
                    {mesGiFileName} · {validMesGiRows.length}/{mesGiRows.length} baris valid (
                    {validMesGiKg.toLocaleString('id-ID')} kg)
                  </span>
                  <button
                    type="button"
                    disabled={validMesGiRows.length === 0}
                    onClick={handleCommitMesGiUpload}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-45 whitespace-nowrap tabular-nums"
                  >
                    <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {t.transaksi.mesGiCommitBtn(
                        validMesGiRows.length,
                        validMesGiKg.toLocaleString('id-ID')
                      )}
                    </span>
                  </button>
                </div>

                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full border-collapse text-left">
                    <thead className="sticky top-0 bg-light-surface-container-low">
                      <tr className="border-y border-light-outline-variant">
                        <th className="px-3 py-2 font-label text-label-sm">#</th>
                        <th className="px-3 py-2 font-label text-label-sm">
                          {t.transaksi.mesGiColPostingDate}
                        </th>
                        <th className="px-3 py-2 font-label text-label-sm">
                          {t.transaksi.mesGiColOrder}
                        </th>
                        <th className="px-3 py-2 font-label text-label-sm">Raw Material</th>
                        <th className="px-3 py-2 font-label text-label-sm">Batch / Lot</th>
                        <th className="px-3 py-2 font-label text-label-sm text-right">
                          Send Qty (kg)
                        </th>
                        <th className="px-3 py-2 font-label text-label-sm">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant font-body text-body-md">
                      {mesGiRows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td className="px-3 py-2 font-mono text-label-sm">{row.rowNumber}</td>
                          <td className="px-3 py-2 font-mono text-label-sm whitespace-nowrap">
                            {row.giDate}
                          </td>
                          <td className="px-3 py-2 font-mono text-label-sm">{row.workOrder}</td>
                          <td className="px-3 py-2">
                            <div className="font-mono text-mono-sm">{row.sapCode}</div>
                            <div className="text-label-sm text-light-on-surface-variant">
                              {row.itemName}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-label-sm">
                            {row.batchNo || '-'} / {row.lotId || '-'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-mono-sm tabular-nums">
                            {row.qty.toLocaleString('id-ID')} kg
                          </td>
                          <td className="px-3 py-2 font-label text-label-sm">
                            {row.valid ? (
                              <span className="text-success">OK</span>
                            ) : (
                              <span className="text-light-error">{row.errorReason}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Manual GI Produksi MES Form */}
            <form
              onSubmit={handleManualMesGiSubmit}
              className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm"
            >
              <h4 className="font-headline text-title-md text-light-on-surface">
                {t.transaksi.mesGiManualTitle}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-gutter-sm items-end">
                <div className="lg:col-span-2 flex flex-col gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-label text-label-sm text-light-on-surface">
                      {t.transaksi.selectItem}
                    </span>
                    <input
                      type="text"
                      value={mesGiItemQuery}
                      onChange={(e) => setMesGiItemQuery(e.target.value)}
                      placeholder={t.common.quickSearchItemPlaceholder}
                      aria-label={t.common.quickSearchItemPlaceholder}
                      className="px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none w-40"
                    />
                  </div>
                  <select
                    value={mesGiManualCode}
                    onChange={(e) => setMesGiManualCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
                  >
                    {filteredMesGiItems.map((it) => {
                      const avail7100 = wip7100ItemStats.byCode.get(it.code) ?? 0;
                      return (
                        <option key={it.code} value={it.code}>
                          {it.name} ({it.code}) — 7100: {avail7100.toLocaleString('id-ID')} kg
                        </option>
                      );
                    })}
                  </select>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    {t.transaksi.qtyKg}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={mesGiManualQty}
                    onChange={(e) => setMesGiManualQty(e.target.value)}
                    placeholder="150"
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    PO ID / Mat Doc
                  </span>
                  <input
                    type="text"
                    value={mesGiManualWo}
                    onChange={(e) => setMesGiManualWo(e.target.value)}
                    placeholder="M1ID4261209..."
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    {t.transaksi.batchNoLabel}
                  </span>
                  <input
                    type="text"
                    value={mesGiManualBatch}
                    onChange={(e) => setMesGiManualBatch(e.target.value)}
                    placeholder="E260142"
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                  />
                </label>

                <button
                  type="submit"
                  disabled={!canUseMesInterface}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t.transaksi.mesGiManualBtn}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    {t.transaksi.mesGiColPostingDate}
                  </span>
                  <input
                    type="date"
                    value={mesGiManualDate}
                    onChange={(e) => setMesGiManualDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                  />
                </label>
                <label className="sm:col-span-2 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    {t.transaksi.noteLabelOptional}
                  </span>
                  <input
                    type="text"
                    value={mesGiManualNote}
                    onChange={(e) => setMesGiManualNote(e.target.value)}
                    placeholder="Diet Infeed / Lamina Cutting & Drying..."
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>
            </form>
          </section>

          {/* Riwayat GI MES (7100) */}
          <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <h3 className="font-headline text-headline-md text-light-on-surface">
              Riwayat Pemakaian GI MES dari Shop Floor (7100)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-y border-light-outline-variant bg-light-surface-container-low">
                    <th className="px-3 py-2.5 font-label text-label-sm">{t.laporan.colTime}</th>
                    <th className="px-3 py-2.5 font-label text-label-sm">{t.laporan.colItem}</th>
                    <th className="px-3 py-2.5 font-label text-label-sm">Batch / Lot / PO ID</th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-right">
                      {t.laporan.colQty}
                    </th>
                    <th className="px-3 py-2.5 font-label text-label-sm">{t.laporan.colOperator}</th>
                    <th className="px-3 py-2.5 font-label text-label-sm">{t.laporan.colNote}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md">
                  {mesGiHistoryTxs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-light-on-surface-variant">
                        Belum ada transaksi GI MES dari Shop Floor (7100).
                      </td>
                    </tr>
                  ) : (
                    mesGiHistoryTxs.map((tx) => (
                      <tr key={tx.id} className="hover:bg-light-surface-container-low/60">
                        <td className="px-3 py-2 font-mono text-mono-sm whitespace-nowrap">
                          {tx.time}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-mono text-mono-sm">{tx.itemCode}</div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            {tx.itemName}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-label-sm text-light-on-surface-variant">
                          {tx.batchNo || '-'} · {tx.lotId || '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-mono-sm tabular-nums text-light-primary">
                          -{Math.abs(tx.transferQty ?? tx.qtyDelta).toLocaleString('id-ID')} kg
                        </td>
                        <td className="px-3 py-2 font-label text-label-sm">{tx.operator}</td>
                        <td className="px-3 py-2 text-label-sm text-light-on-surface-variant">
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
