import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Info,
  QrCode,
  ScanBarcode,
  X,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { ChamberCode, TransactionType } from '../types/wms';
import {
  CHAMBER_CODES,
  computeCropYearBalances,
  computeSlocBalances,
  computeStockStatus,
  formatSlocLabel,
  isRawMaterial21DigitItem,
  parseBarcode,
} from '../utils/barcode';

export function TransaksiStokPage() {
  const {
    currentUser,
    items,
    grades,
    references,
    transactions,
    alertSettings,
    isDuplicateCarton,
    recordTransaction,
    t,
  } = useWms();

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
    isDuplicateCarton(barcodeInput, parsed.cartonNo, lotId.trim() || undefined);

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
      const res = recordTransaction({
        type: 'MOVE_TO_PRODUCTION',
        itemCode: parsed.matchedItem.code,
        qty: parsed.finalQty,
        fromLocation: '8000',
        toLocation: '7100',
        barcode: barcodeInput,
        cartonNo: parsed.cartonNo,
        batchNo: batchNo.trim() || parsed.cropYearLabel || undefined,
        lotId:
          lotId.trim() ||
          (parsed.cartonNo ? `LOT-${parsed.cartonNo}` : undefined),
        gradeCode: parsed.gradeCode,
        cropYear: parsed.cropYearLabel,
        poNo: poNo || undefined,
        ajuNo: ajuNo || undefined,
        note: note || t.transaksi.defaultProdNote,
        allowDuplicateCarton: allowDuplicate,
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
        <div className="flex items-center gap-gutter-xs px-3 py-1.5 rounded-full bg-success-container text-on-success-container border border-success/20">
          <span
            role="status"
            aria-label={t.transaksi.scannerReady}
            className="inline-block w-2 h-2 rounded-full bg-success"
          />
          <span className="font-label text-label-sm">
            {t.transaksi.scannerReady}
          </span>
        </div>
      </div>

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
            <ScanBarcode className="w-[22px] h-[22px] text-light-secondary" aria-hidden="true" />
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
              className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-primary hover:bg-light-surface-container transition-colors duration-state-change"
            >
              21D Raw
            </button>
            <button
              type="button"
              onClick={() => handleSampleClick('141250814S240089')}
              className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-primary hover:bg-light-surface-container transition-colors duration-state-change"
            >
              16D Stem
            </button>
            <button
              type="button"
              onClick={() => handleSampleClick('3N8125081501420250')}
              className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-primary hover:bg-light-surface-container transition-colors duration-state-change"
            >
              18D Slurry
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
              <div className="flex items-center gap-gutter-sm">
                <span
                  role="status"
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
                >
                  {localizedFormatLabel}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  {parsed.valid
                    ? `Grade ${parsed.gradeCode} (${
                        parsed.matchedGrade?.gradeType ?? parsed.matchedItem?.category ?? 'General'
                      })`
                    : t.transaksi.enterValidDigits}
                </span>
              </div>

              {!parsed.valid ? (
                <span
                  role="status"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm tabular-nums"
                >
                  <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {parsed.errorReason === 'crop_year'
                      ? `Crop Year "${parsed.cropYearCode || '-'}" Invalid`
                      : t.transaksi.lengthDigits(parsed.length)}
                  </span>
                </span>
              ) : stockEnough ? (
                <span
                  role="status"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm tabular-nums"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.transaksi.stockEnough(activeStock.toLocaleString('id-ID'))}</span>
                </span>
              ) : (
                <span
                  role="status"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm tabular-nums"
                >
                  <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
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
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-primary/10 text-light-primary font-label text-label-sm">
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
                  <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant">
                    <span className="font-mono text-label-sm text-light-primary">
                      {t.transaksi.slocAvailLabel(
                        formatSlocLabel(isTransferMode || isManualStockIn ? chamberCode : '8000'),
                        (isTransferMode || isManualStockIn
                          ? slocBalances.chambers[chamberCode]
                          : slocBalances.warehouse8000
                        ).toLocaleString('id-ID')
                      )}
                    </span>
                    <span className="font-mono text-label-sm text-light-on-surface-variant">
                      · 8000: {slocBalances.warehouse8000.toLocaleString('id-ID')} kg · 7100:{' '}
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
                className="inline-flex items-center justify-center px-4 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change"
              >
                {t.transaksi.resetForm}
              </button>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-gutter-sm px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-state-change"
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
  );
}
