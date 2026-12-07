import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Info,
  ShieldAlert,
  Undo2,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { PageId } from '../types/wms';
import { formatSlocLabel } from '../utils/barcode';

interface PembatalanTransaksiPageProps {
  onNavigate: (page: PageId) => void;
}

export function PembatalanTransaksiPage({
  onNavigate,
}: PembatalanTransaksiPageProps) {
  const { currentUser, items, transactions, reverseTransaction, canViewPage, t } = useWms();

  const reversibleTxs = useMemo(
    () =>
      transactions.filter(
        (tx) =>
          !tx.reversed &&
          tx.type !== 'ADJUST_ADD' &&
          tx.type !== 'ADJUST_SUB'
      ),
    [transactions]
  );

  const [selectedTxId, setSelectedTxId] = useState<number>(
    reversibleTxs[0]?.id ?? 412
  );
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const reasonInputRef = useRef<HTMLInputElement>(null);

  const activeTx = useMemo(
    () =>
      reversibleTxs.find((tItem) => tItem.id === selectedTxId) ??
      reversibleTxs[0] ??
      null,
    [reversibleTxs, selectedTxId]
  );

  const targetItem = useMemo(
    () => items.find((i) => i.code === activeTx?.itemCode) ?? null,
    [items, activeTx]
  );

  const currentStock = targetItem?.stock ?? 0;
  const reversalDelta = activeTx ? -activeTx.qtyDelta : 0;
  const afterStock = currentStock + reversalDelta;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTx) {
      setFeedback({ ok: false, text: t.pembatalan.errNoTx });
      return;
    }
    if (!reason.trim()) {
      setFeedback({
        ok: false,
        text: t.pembatalan.errNoReason,
      });
      reasonInputRef.current?.focus();
      return;
    }
    const res = reverseTransaction(activeTx.id, reason);
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setReason('');
    }
  };

  return (
    <>
      <div className="flex flex-col gap-gutter-sm">
        {canViewPage('laporan') && (
          <button
            type="button"
            onClick={() => onNavigate('laporan')}
            className="inline-flex items-center gap-gutter-xs text-light-primary hover:underline font-label text-label-lg w-fit"
          >
            <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>{t.pembatalan.backToReport}</span>
          </button>
        )}

        <div className="flex flex-wrap items-end justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-lg text-light-on-surface">
              {t.pembatalan.title}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.pembatalan.subtitle}
            </p>
          </div>
          <span
            role="status"
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm"
          >
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.pembatalan.adminBadge}</span>
          </span>
        </div>
      </div>

      {currentUser?.role !== 'ADMIN' && (
        <div
          role="alert"
          className="rounded-DEFAULT bg-light-error-container text-light-on-error-container border border-light-error/20 px-4 py-3 font-body text-body-md flex items-center gap-gutter-xs"
        >
          <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          <span>{t.pembatalan.operatorAlert}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <article className="lg:col-span-7 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-col gap-gutter-xs">
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.pembatalan.cardTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.pembatalan.cardSubtitle}
            </p>
          </header>

          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-lg text-light-on-surface">
                {t.pembatalan.targetTxLabel}
              </span>
              <select
                value={activeTx?.id ?? ''}
                onChange={(e) => {
                  setSelectedTxId(Number(e.target.value));
                  setFeedback(null);
                }}
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              >
                {reversibleTxs.length === 0 ? (
                  <option value="">{t.pembatalan.noTxAvailable}</option>
                ) : (
                  reversibleTxs.map((tx) => {
                    const qtyStr =
                      tx.type === 'TRANSFER_WAREHOUSE' && tx.transferQty
                        ? `⇄ ${tx.transferQty.toLocaleString('id-ID')}`
                        : tx.qtyDelta > 0
                        ? `+${tx.qtyDelta.toLocaleString('id-ID')}`
                        : tx.qtyDelta.toLocaleString('id-ID');
                    return (
                      <option key={tx.id} value={tx.id}>
                        #{tx.id} — {tx.type} · {tx.itemName} ({qtyStr} kg) · {tx.time.slice(11)}
                      </option>
                    );
                  })
                )}
              </select>
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-lg text-light-on-surface">
                {t.pembatalan.reasonLabel}
              </span>
              <input
                ref={reasonInputRef}
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t.pembatalan.reasonPlaceholder}
                className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.pembatalan.reasonHint}
              </span>
            </label>

            <div className="rounded-DEFAULT bg-warning-container text-on-warning-container border border-warning/20 p-gutter-sm flex items-start gap-gutter-xs">
              <Info className="w-[18px] h-[18px] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="font-body text-body-md">
                {t.pembatalan.infoPrefix}
                <span className="font-mono text-mono-sm">ADJUST_ADD</span> /{' '}
                <span className="font-mono text-mono-sm">ADJUST_SUB</span>
                {t.pembatalan.infoSuffix}
              </p>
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

            <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-end gap-gutter-sm">
              {canViewPage('laporan') && (
                <button
                  type="button"
                  onClick={() => onNavigate('laporan')}
                  className="inline-flex items-center justify-center px-4 py-2.5 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change"
                >
                  {t.common.cancel}
                </button>
              )}
              <button
                type="submit"
                disabled={!activeTx}
                className="inline-flex items-center justify-center gap-gutter-xs px-5 py-2.5 rounded-DEFAULT bg-light-error text-light-on-error font-label text-label-lg hover:opacity-90 disabled:opacity-50 transition-opacity duration-state-change"
              >
                <Undo2 className="w-[18px] h-[18px]" aria-hidden="true" />
                <span>{t.pembatalan.confirmBtn}</span>
              </button>
            </footer>
          </form>
        </article>

        <article className="lg:col-span-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-col gap-gutter-xs">
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.pembatalan.previewTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.pembatalan.previewSubtitle}
            </p>
          </header>

          <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.pembatalan.affectedItem}
            </span>
            <p className="font-title text-title-md text-light-on-surface">
              {activeTx ? `${activeTx.itemName} (${activeTx.itemCode})` : '-'}
            </p>
            <p className="font-mono text-mono-sm text-light-on-surface-variant">
              {t.pembatalan.barcodeLabel}: {activeTx?.barcode ?? '-'}
            </p>
            {(activeTx?.fromLocation || activeTx?.toLocation) && (
              <p className="font-mono text-label-sm text-light-primary">
                {t.pembatalan.transferRouteLabel}:{' '}
                {activeTx.fromLocation && activeTx.toLocation
                  ? `${formatSlocLabel(activeTx.fromLocation)} → ${formatSlocLabel(activeTx.toLocation)}`
                  : formatSlocLabel(activeTx.toLocation || activeTx.fromLocation)}
                {activeTx.type === 'TRANSFER_WAREHOUSE' && activeTx.transferQty
                  ? ` (${activeTx.transferQty.toLocaleString('id-ID')} kg)`
                  : ''}
              </p>
            )}
            {(activeTx?.batchNo || activeTx?.lotId) && (
              <p className="font-mono text-label-sm text-light-primary">
                {[
                  activeTx.batchNo && activeTx.batchNo !== '-'
                    ? `Batch: ${activeTx.batchNo}`
                    : '',
                  activeTx.lotId && activeTx.lotId !== '-'
                    ? `Lot ID: ${activeTx.lotId}`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>

          {activeTx?.type === 'TRANSFER_WAREHOUSE' && (
            <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm font-body text-body-md text-light-on-surface-variant">
              {t.pembatalan.transferReversalNote}
            </div>
          )}

          <div className="grid grid-cols-3 gap-gutter-sm">
            <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.pembatalan.currentStock}
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                {currentStock.toLocaleString('id-ID')} kg
              </span>
            </div>
            <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.pembatalan.reversalDelta}
              </span>
              <span
                className={`font-mono text-mono-sm tabular-nums ${
                  reversalDelta >= 0 ? 'text-success' : 'text-light-error'
                }`}
              >
                {reversalDelta >= 0
                  ? `+${reversalDelta.toLocaleString('id-ID')}`
                  : reversalDelta.toLocaleString('id-ID')}{' '}
                kg
              </span>
            </div>
            <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-primary/40 p-gutter-sm flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-primary">
                {t.pembatalan.newStock}
              </span>
              <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                {afterStock.toLocaleString('id-ID')} kg
              </span>
            </div>
          </div>
        </article>
      </div>
    </>
  );
}
