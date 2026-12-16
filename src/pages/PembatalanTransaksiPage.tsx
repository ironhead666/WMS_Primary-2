import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileEdit,
  History,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { PageId, RevisionKind, RevisionRequest, RevisionStatus } from '../types/wms';
import { formatSlocLabel } from '../utils/barcode';
import {
  isSecondaryScopeRevision,
  isSecondaryScopeTransaction,
} from '../utils/fifoTraceability';

interface PembatalanTransaksiPageProps {
  onNavigate: (page: PageId) => void;
  initialTxId?: number | null;
}

type RevisionTab = 'pending-manager' | 'approved-admin' | 'submit' | 'history';

function statusPillClasses(status: RevisionStatus): string {
  switch (status) {
    case 'PENDING_MANAGER':
      return 'bg-warning-container text-on-warning-container border border-warning/25';
    case 'APPROVED_FOR_ADMIN':
      return 'bg-light-primary/15 text-light-primary border border-light-primary/30';
    case 'EXECUTED':
      return 'bg-success-container text-on-success-container border border-success/25';
    case 'REJECTED_BY_MANAGER':
    case 'REJECTED_BY_ADMIN':
      return 'bg-light-error-container text-light-on-error-container border border-light-error/25';
  }
}

export function PembatalanTransaksiPage({
  onNavigate,
  initialTxId = null,
}: PembatalanTransaksiPageProps) {
  const {
    activeWorkspace,
    currentUser,
    items,
    transactions,
    revisionRequests,
    submitRevisionRequest,
    reviewRevisionRequest,
    executeRevisionRequest,
    canViewPage,
    t,
  } = useWms();

  const isSecondaryWorkspace = activeWorkspace === 'SECONDARY';

  const role = currentUser?.role ?? 'OPERATOR';
  const isViewer = role === 'VIEWER';
  const isManager = role === 'MANAGER';
  const isAdmin = role === 'ADMIN';

  const defaultTab: RevisionTab = initialTxId
    ? 'submit'
    : isManager
    ? 'pending-manager'
    : isAdmin
    ? 'approved-admin'
    : 'submit';

  const [activeTab, setActiveTab] = useState<RevisionTab>(defaultTab);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const itemCatMap = useMemo(
    () => new Map(items.map((it) => [it.code, it.category])),
    [items]
  );

  const txMap = useMemo(() => {
    const map = new Map<number, (typeof transactions)[number]>();
    transactions.forEach((tx) => map.set(tx.id, tx));
    return map;
  }, [transactions]);

  const [txSearchQuery, setTxSearchQuery] = useState('');

  const [txSearchQuery, setTxSearchQuery] = useState('');

  const reversibleTxs = useMemo(
    () =>
      transactions.filter((tx) => {
        if (tx.reversed || tx.type === 'ADJUST_ADD' || tx.type === 'ADJUST_SUB') {
          return false;
        }
        if (isSecondaryWorkspace) {
          return isSecondaryScopeTransaction(tx, itemCatMap.get(tx.itemCode));
        }
        return true;
      }),
    [transactions, isSecondaryWorkspace, itemCatMap]
  );

  const filteredReversibleTxs = useMemo(() => {
    const q = txSearchQuery.trim().toLowerCase();
    if (!q) return reversibleTxs;
    return reversibleTxs.filter(
      (tx) =>
        `#${tx.id}`.includes(q) ||
        String(tx.id).includes(q) ||
        tx.itemCode.toLowerCase().includes(q) ||
        tx.itemName.toLowerCase().includes(q) ||
        tx.type.toLowerCase().includes(q) ||
        (tx.barcode || '').toLowerCase().includes(q) ||
        (tx.batchNo || '').toLowerCase().includes(q) ||
        (tx.lotId || '').toLowerCase().includes(q) ||
        (tx.poNo || '').toLowerCase().includes(q) ||
        (tx.ajuNo || '').toLowerCase().includes(q)
    );
  }, [reversibleTxs, txSearchQuery]);

  const filteredReversibleTxs = useMemo(() => {
    const q = txSearchQuery.trim().toLowerCase();
    if (!q) return reversibleTxs;
    return reversibleTxs.filter(
      (tx) =>
        `#${tx.id}`.includes(q) ||
        String(tx.id).includes(q) ||
        tx.itemCode.toLowerCase().includes(q) ||
        tx.itemName.toLowerCase().includes(q) ||
        tx.type.toLowerCase().includes(q) ||
        (tx.barcode || '').toLowerCase().includes(q) ||
        (tx.batchNo || '').toLowerCase().includes(q) ||
        (tx.lotId || '').toLowerCase().includes(q) ||
        (tx.poNo || '').toLowerCase().includes(q) ||
        (tx.ajuNo || '').toLowerCase().includes(q)
    );
  }, [reversibleTxs, txSearchQuery]);

  const [selectedTxId, setSelectedTxId] = useState<number>(
    initialTxId ?? reversibleTxs[0]?.id ?? 0
  );
  const [kind, setKind] = useState<RevisionKind>('QTY_REVISION');
  const [proposedQty, setProposedQty] = useState('');
  const [proposedBatchNo, setProposedBatchNo] = useState('');
  const [proposedLotId, setProposedLotId] = useState('');
  const [proposedDocRef, setProposedDocRef] = useState('');
  const [proposedNote, setProposedNote] = useState('');
  const [reason, setReason] = useState('');
  const reasonInputRef = useRef<HTMLInputElement>(null);

  const [managerNotes, setManagerNotes] = useState<Record<number, string>>({});
  const [adminNotes, setAdminNotes] = useState<Record<number, string>>({});

  useEffect(() => {
    if (initialTxId) {
      setSelectedTxId(initialTxId);
      setActiveTab('submit');
      setFeedback(null);
    }
  }, [initialTxId]);

  useEffect(() => {
    if (
      reversibleTxs.length > 0 &&
      !reversibleTxs.some((txItem) => txItem.id === selectedTxId)
    ) {
      setSelectedTxId(reversibleTxs[0].id);
    }
  }, [reversibleTxs, selectedTxId]);

  const activeTx = useMemo(
    () =>
      reversibleTxs.find((tItem) => tItem.id === selectedTxId) ??
      reversibleTxs[0] ??
      null,
    [reversibleTxs, selectedTxId]
  );

  useEffect(() => {
    if (!activeTx) return;
    const absQty =
      activeTx.type === 'TRANSFER_WAREHOUSE' || activeTx.type === 'GOODS_ISSUE_MES'
        ? Math.abs(activeTx.transferQty ?? activeTx.qtyDelta)
        : Math.abs(activeTx.qtyDelta);
    setProposedQty(String(absQty));
    setProposedBatchNo(activeTx.batchNo ?? '');
    setProposedLotId(activeTx.lotId ?? '');
    setProposedDocRef(activeTx.docRef ?? activeTx.poNo ?? '');
    setProposedNote(activeTx.note ?? '');
  }, [activeTx?.id]);

  const scopedRevisionRequests = useMemo(() => {
    if (!isSecondaryWorkspace) return revisionRequests;
    return revisionRequests.filter((r) =>
      isSecondaryScopeRevision(r, txMap, itemCatMap)
    );
  }, [isSecondaryWorkspace, revisionRequests, txMap, itemCatMap]);

  const pendingManagerReqs = useMemo(
    () => scopedRevisionRequests.filter((r) => r.status === 'PENDING_MANAGER'),
    [scopedRevisionRequests]
  );
  const approvedAdminReqs = useMemo(
    () => scopedRevisionRequests.filter((r) => r.status === 'APPROVED_FOR_ADMIN'),
    [scopedRevisionRequests]
  );
  const executedCount = useMemo(
    () => scopedRevisionRequests.filter((r) => r.status === 'EXECUTED').length,
    [scopedRevisionRequests]
  );

  const targetItem = useMemo(
    () => items.find((i) => i.code === activeTx?.itemCode) ?? null,
    [items, activeTx]
  );

  const currentStock = targetItem?.stock ?? 0;
  const origAbsQty = activeTx
    ? activeTx.type === 'TRANSFER_WAREHOUSE' || activeTx.type === 'GOODS_ISSUE_MES'
      ? Math.abs(activeTx.transferQty ?? activeTx.qtyDelta)
      : Math.abs(activeTx.qtyDelta)
    : 0;

  const simulatedDelta = useMemo(() => {
    if (!activeTx) return 0;
    if (kind === 'VOID_REVERSAL') {
      return -activeTx.qtyDelta;
    }
    if (kind === 'METADATA_REVISION') {
      return 0;
    }
    if (activeTx.type === 'TRANSFER_WAREHOUSE' || activeTx.type === 'GOODS_ISSUE_MES') {
      return 0;
    }
    const parsed = Number(proposedQty);
    if (Number.isNaN(parsed) || parsed <= 0) return 0;
    const diff = Number((parsed - origAbsQty).toFixed(2));
    return activeTx.qtyDelta >= 0 ? diff : -diff;
  }, [activeTx, kind, proposedQty, origAbsQty]);

  const afterStock = Number((currentStock + simulatedDelta).toFixed(2));

  const handleSubmitRevision = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewer) {
      setFeedback({ ok: false, text: t.messages.readOnlyBlocked });
      return;
    }
    if (!activeTx) {
      setFeedback({ ok: false, text: t.pembatalan.errNoTx });
      return;
    }
    if (!reason.trim()) {
      setFeedback({ ok: false, text: t.pembatalan.errNoReason });
      reasonInputRef.current?.focus();
      return;
    }
    const res = submitRevisionRequest({
      txId: activeTx.id,
      kind,
      reason,
      proposedQty: kind === 'QTY_REVISION' ? Number(proposedQty) : undefined,
      proposedBatchNo: kind !== 'VOID_REVERSAL' ? proposedBatchNo : undefined,
      proposedLotId: kind !== 'VOID_REVERSAL' ? proposedLotId : undefined,
      proposedDocRef: kind !== 'VOID_REVERSAL' ? proposedDocRef : undefined,
      proposedNote: kind !== 'VOID_REVERSAL' ? proposedNote : undefined,
    });
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setReason('');
    }
  };

  const handleManagerDecision = (rev: RevisionRequest, approve: boolean) => {
    const note = managerNotes[rev.id] ?? '';
    const res = reviewRevisionRequest(rev.id, approve, note);
    setFeedback({ ok: res.ok, text: res.message });
  };

  const handleAdminExecute = (rev: RevisionRequest, approve: boolean) => {
    const note = adminNotes[rev.id] ?? '';
    const res = executeRevisionRequest(rev.id, approve, note);
    setFeedback({ ok: res.ok, text: res.message });
  };

  return (
    <>
      {/* Header */}
      <div className="flex flex-col gap-gutter-sm">
        {canViewPage('laporan') && (
          <button
            type="button"
            onClick={() => onNavigate('laporan')}
            className="inline-flex items-center gap-gutter-xs text-light-primary hover:underline font-label text-label-lg w-fit"
          >
            <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>
              {isSecondaryWorkspace
                ? t.pembatalan.secBackToSecondary
                : t.pembatalan.backToReport}
            </span>
          </button>
        )}

        <div className="flex flex-wrap items-end justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-lg text-light-on-surface">
              {isSecondaryWorkspace
                ? t.pembatalan.secCenterTitle
                : t.pembatalan.centerTitle}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {isSecondaryWorkspace
                ? t.pembatalan.secCenterSubtitle
                : t.pembatalan.centerSubtitle}
            </p>
          </div>

          <span
            role="status"
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-DEFAULT font-label text-label-sm ${
              isAdmin
                ? 'bg-light-primary text-light-on-primary'
                : isManager
                ? 'bg-warning-container text-on-warning-container'
                : 'bg-light-surface-container-high text-light-on-surface'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isViewer ? t.common.viewer : role}</span>
          </span>
        </div>
      </div>

      {isSecondaryWorkspace && (
        <div
          role="status"
          className="rounded-DEFAULT bg-light-primary/10 border border-light-primary/25 px-4 py-3 font-body text-body-md text-light-on-surface flex items-center gap-gutter-xs"
        >
          <ShieldCheck className="w-[18px] h-[18px] text-light-primary shrink-0" aria-hidden="true" />
          <span>{t.pembatalan.secScopeNotice}</span>
        </div>
      )}

      {/* 3-Step Approval Workflow Banner */}
      <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-xs">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface">
              <FileEdit className="w-4 h-4 text-light-primary" aria-hidden="true" />
              <span>{t.pembatalan.workflowStep1}</span>
            </span>
            <ArrowRight className="w-4 h-4 text-light-outline" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-warning-container/60 border border-warning/25 font-label text-label-sm text-on-warning-container">
              <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
              <span>{t.pembatalan.workflowStep2}</span>
            </span>
            <ArrowRight className="w-4 h-4 text-light-outline" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-success-container/70 border border-success/25 font-label text-label-sm text-on-success-container">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>{t.pembatalan.workflowStep3}</span>
            </span>
          </div>
        </div>
      </section>

      {isViewer && (
        <div
          role="alert"
          className="rounded-DEFAULT bg-light-error-container text-light-on-error-container border border-light-error/20 px-4 py-3 font-body text-body-md flex items-center gap-gutter-xs"
        >
          <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          <span>{t.pembatalan.readOnlyNotice}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col gap-0.5">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.pembatalan.kpiPendingManager}
            </span>
            <span className="font-headline text-headline-lg text-warning tabular-nums">
              {pendingManagerReqs.length}
            </span>
          </div>
          <div className="w-10 h-10 rounded-DEFAULT bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" aria-hidden="true" />
          </div>
        </article>

        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col gap-0.5">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.pembatalan.kpiApprovedAdmin}
            </span>
            <span className="font-headline text-headline-lg text-light-primary tabular-nums">
              {approvedAdminReqs.length}
            </span>
          </div>
          <div className="w-10 h-10 rounded-DEFAULT bg-light-primary/15 text-light-primary flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" aria-hidden="true" />
          </div>
        </article>

        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col gap-0.5">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.pembatalan.kpiExecuted}
            </span>
            <span className="font-headline text-headline-lg text-success tabular-nums">
              {executedCount}
            </span>
          </div>
          <div className="w-10 h-10 rounded-DEFAULT bg-success-container text-on-success-container flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </div>
        </article>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`rounded-DEFAULT border px-4 py-3 font-body text-body-md flex items-center gap-gutter-xs ${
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

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-gutter-xs border-b border-light-outline-variant pb-1">
        <button
          type="button"
          onClick={() => {
            setActiveTab('pending-manager');
            setFeedback(null);
          }}
          className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-DEFAULT font-label text-label-lg whitespace-nowrap transition-colors duration-state-change ${
            activeTab === 'pending-manager'
              ? 'bg-light-primary text-light-on-primary'
              : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
          }`}
        >
          <Clock className="w-4 h-4" aria-hidden="true" />
          <span>{t.pembatalan.tabPendingManager}</span>
          <span className="px-1.5 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest/20 font-mono text-label-sm tabular-nums">
            {pendingManagerReqs.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('approved-admin');
            setFeedback(null);
          }}
          className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-DEFAULT font-label text-label-lg whitespace-nowrap transition-colors duration-state-change ${
            activeTab === 'approved-admin'
              ? 'bg-light-primary text-light-on-primary'
              : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
          }`}
        >
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          <span>{t.pembatalan.tabApprovedAdmin}</span>
          <span className="px-1.5 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest/20 font-mono text-label-sm tabular-nums">
            {approvedAdminReqs.length}
          </span>
        </button>

        {!isViewer && (
          <button
            type="button"
            onClick={() => {
              setActiveTab('submit');
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-DEFAULT font-label text-label-lg whitespace-nowrap transition-colors duration-state-change ${
              activeTab === 'submit'
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
            }`}
          >
            <FileEdit className="w-4 h-4" aria-hidden="true" />
            <span>{t.pembatalan.tabSubmitNew}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setActiveTab('history');
            setFeedback(null);
          }}
          className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-DEFAULT font-label text-label-lg whitespace-nowrap transition-colors duration-state-change ${
            activeTab === 'history'
              ? 'bg-light-primary text-light-on-primary'
              : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
          }`}
        >
          <History className="w-4 h-4" aria-hidden="true" />
          <span>{t.pembatalan.tabAllHistory}</span>
          <span className="px-1.5 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest/20 font-mono text-label-sm tabular-nums">
            {scopedRevisionRequests.length}
          </span>
        </button>
      </div>

      {/* TAB 1: PENDING MANAGER */}
      {activeTab === 'pending-manager' && (
        <section className="flex flex-col gap-gutter-md">
          <div className="rounded-DEFAULT bg-warning-container/40 border border-warning/25 px-4 py-2.5 font-body text-body-md text-light-on-surface">
            {t.pembatalan.managerCheckHint}
          </div>

          {pendingManagerReqs.length === 0 ? (
            <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
              {t.pembatalan.emptyPendingManager}
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-md">
              {pendingManagerReqs.map((rev) => {
                const tx = txMap.get(rev.txId);
                return (
                  <article
                    key={rev.id}
                    className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
                  >
                    <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-gutter-xs">
                          <span className="font-mono text-title-md text-light-primary">
                            {rev.code}
                          </span>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT font-label text-label-sm ${statusPillClasses(
                              rev.status
                            )}`}
                          >
                            {t.pembatalan.statusLabels[rev.status]}
                          </span>
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface">
                            {t.pembatalan.revKinds[rev.kind]}
                          </span>
                        </div>
                        <p className="font-body text-body-md text-light-on-surface">
                          Tx #{rev.txId} ·{' '}
                          {tx ? `${tx.type} · ${tx.itemName} (${tx.itemCode})` : '-'}
                          {tx?.fromLocation || tx?.toLocation
                            ? ` · ${
                                tx.fromLocation && tx.toLocation
                                  ? `${formatSlocLabel(tx.fromLocation)} → ${formatSlocLabel(tx.toLocation)}`
                                  : formatSlocLabel(tx.toLocation || tx.fromLocation)
                              }`
                            : ''}
                        </p>
                      </div>
                      <div className="text-right font-mono text-mono-sm text-light-on-surface-variant">
                        <div>{rev.requestedAt}</div>
                        <div>@{rev.requestedBy}</div>
                      </div>
                    </header>

                    {/* Original vs Proposed Diff */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
                      <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm">
                        <span className="block font-label text-label-sm text-light-on-surface-variant">
                          Qty (kg)
                        </span>
                        <div className="font-mono text-mono-sm mt-1 tabular-nums">
                          <span className="text-light-on-surface-variant">
                            {rev.originalQty.toLocaleString('id-ID')}
                          </span>{' '}
                          →{' '}
                          <span className="text-light-primary font-semibold">
                            {rev.kind === 'VOID_REVERSAL'
                              ? '0 (VOID)'
                              : (rev.proposedQty ?? rev.originalQty).toLocaleString('id-ID')}
                          </span>
                        </div>
                      </div>

                      <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm">
                        <span className="block font-label text-label-sm text-light-on-surface-variant">
                          Batch No / Lot ID
                        </span>
                        <div className="font-mono text-mono-sm mt-1">
                          <span className="text-light-on-surface-variant">
                            {rev.originalBatchNo || '-'} / {rev.originalLotId || '-'}
                          </span>{' '}
                          →{' '}
                          <span className="text-light-primary">
                            {rev.proposedBatchNo || '-'} / {rev.proposedLotId || '-'}
                          </span>
                        </div>
                      </div>

                      <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm">
                        <span className="block font-label text-label-sm text-light-on-surface-variant">
                          Doc Ref
                        </span>
                        <div className="font-mono text-mono-sm mt-1">
                          <span className="text-light-on-surface-variant">
                            {rev.originalDocRef || '-'}
                          </span>{' '}
                          →{' '}
                          <span className="text-light-primary">
                            {rev.proposedDocRef || '-'}
                          </span>
                        </div>
                      </div>

                      <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm">
                        <span className="block font-label text-label-sm text-light-on-surface-variant">
                          {t.pembatalan.colRequester}
                        </span>
                        <p className="font-body text-body-md text-light-on-surface mt-1">
                          {rev.reason}
                        </p>
                      </div>
                    </div>

                    {rev.proposedNote && rev.proposedNote !== rev.originalNote && (
                      <div className="text-body-md font-body text-light-on-surface-variant bg-light-surface-container-low/70 rounded-DEFAULT px-3 py-2 border border-light-outline-variant">
                        Note: {rev.originalNote || '-'} →{' '}
                        <span className="text-light-on-surface">{rev.proposedNote}</span>
                      </div>
                    )}

                    <footer className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                      {isManager ? (
                        <>
                          <input
                            type="text"
                            value={managerNotes[rev.id] ?? ''}
                            onChange={(e) =>
                              setManagerNotes((prev) => ({
                                ...prev,
                                [rev.id]: e.target.value,
                              }))
                            }
                            placeholder={t.pembatalan.managerNotePlaceholder}
                            className="flex-1 min-w-[240px] px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                          />
                          <div className="flex items-center gap-gutter-xs">
                            <button
                              type="button"
                              onClick={() => handleManagerDecision(rev, false)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-light-error-container text-light-on-error-container border border-light-error/30 font-label text-label-lg hover:opacity-90 whitespace-nowrap transition-opacity duration-state-change"
                            >
                              <XCircle className="w-4 h-4" aria-hidden="true" />
                              <span>{t.pembatalan.btnManagerReject}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleManagerDecision(rev, true)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
                            >
                              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                              <span>{t.pembatalan.btnManagerApprove}</span>
                            </button>
                          </div>
                        </>
                      ) : (
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          {t.pembatalan.awaitingManagerTag}
                        </span>
                      )}
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: APPROVED FOR ADMIN */}
      {activeTab === 'approved-admin' && (
        <section className="flex flex-col gap-gutter-md">
          <div className="rounded-DEFAULT bg-light-primary/10 border border-light-primary/25 px-4 py-2.5 font-body text-body-md text-light-on-surface">
            {t.pembatalan.adminExecHint}
          </div>

          {approvedAdminReqs.length === 0 ? (
            <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
              {t.pembatalan.emptyApprovedAdmin}
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-md">
              {approvedAdminReqs.map((rev) => {
                const tx = txMap.get(rev.txId);
                return (
                  <article
                    key={rev.id}
                    className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
                  >
                    <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-gutter-xs">
                          <span className="font-mono text-title-md text-light-primary">
                            {rev.code}
                          </span>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT font-label text-label-sm ${statusPillClasses(
                              rev.status
                            )}`}
                          >
                            {t.pembatalan.statusLabels[rev.status]}
                          </span>
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface">
                            {t.pembatalan.revKinds[rev.kind]}
                          </span>
                        </div>
                        <p className="font-body text-body-md text-light-on-surface">
                          Tx #{rev.txId} ·{' '}
                          {tx ? `${tx.type} · ${tx.itemName} (${tx.itemCode})` : '-'}
                        </p>
                      </div>
                      <div className="text-right font-mono text-mono-sm text-light-on-surface-variant">
                        <div>Req: @{rev.requestedBy} ({rev.requestedAt})</div>
                        <div className="text-success">
                          Mgr OK: @{rev.checkedByManager} ({rev.checkedAt})
                        </div>
                      </div>
                    </header>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
                      <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm">
                        <span className="block font-label text-label-sm text-light-on-surface-variant">
                          {t.pembatalan.colDiff}
                        </span>
                        <div className="font-mono text-mono-sm mt-1 tabular-nums">
                          Qty: {rev.originalQty.toLocaleString('id-ID')} →{' '}
                          <span className="text-light-primary font-semibold">
                            {rev.kind === 'VOID_REVERSAL'
                              ? '0 (VOID)'
                              : (rev.proposedQty ?? rev.originalQty).toLocaleString('id-ID')}
                          </span>{' '}
                          kg
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                          Batch: {rev.originalBatchNo || '-'} → {rev.proposedBatchNo || '-'} · Doc:{' '}
                          {rev.originalDocRef || '-'} → {rev.proposedDocRef || '-'}
                        </div>
                      </div>

                      <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-sm">
                        <span className="block font-label text-label-sm text-light-on-surface-variant">
                          {t.pembatalan.colRequester}
                        </span>
                        <p className="font-body text-body-md text-light-on-surface mt-1">
                          {rev.reason}
                        </p>
                      </div>

                      <div className="rounded-DEFAULT bg-success-container/40 border border-success/25 p-gutter-sm">
                        <span className="block font-label text-label-sm text-on-success-container">
                          {t.pembatalan.colManagerReview}
                        </span>
                        <p className="font-body text-body-md text-light-on-surface mt-1">
                          {rev.managerNote || '-'}
                        </p>
                      </div>
                    </div>

                    <footer className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                      {isAdmin ? (
                        <>
                          <input
                            type="text"
                            value={adminNotes[rev.id] ?? ''}
                            onChange={(e) =>
                              setAdminNotes((prev) => ({
                                ...prev,
                                [rev.id]: e.target.value,
                              }))
                            }
                            placeholder={t.pembatalan.adminNotePlaceholder}
                            className="flex-1 min-w-[240px] px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                          />
                          <div className="flex items-center gap-gutter-xs">
                            <button
                              type="button"
                              onClick={() => handleAdminExecute(rev, false)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-light-error-container text-light-on-error-container border border-light-error/30 font-label text-label-lg hover:opacity-90 whitespace-nowrap transition-opacity duration-state-change"
                            >
                              <XCircle className="w-4 h-4" aria-hidden="true" />
                              <span>{t.pembatalan.btnAdminReject}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdminExecute(rev, true)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
                            >
                              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                              <span>{t.pembatalan.btnAdminExecute}</span>
                            </button>
                          </div>
                        </>
                      ) : (
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          {t.pembatalan.awaitingAdminTag}
                        </span>
                      )}
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: SUBMIT NEW REVISION */}
      {activeTab === 'submit' && !isViewer && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
          <article className="lg:col-span-7 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-col gap-gutter-xs">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.pembatalan.submitTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.pembatalan.submitSubtitle}
              </p>
            </header>

            <form onSubmit={handleSubmitRevision} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.pembatalan.targetTxLabel}
                  </span>
                  <input
                    type="text"
                    value={txSearchQuery}
                    onChange={(e) => setTxSearchQuery(e.target.value)}
                    placeholder={t.pembatalan.searchTxPlaceholder}
                    aria-label={t.pembatalan.searchTxPlaceholder}
                    className="px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none w-64"
                  />
                </div>
                <select
                  value={activeTx?.id ?? ''}
                  onChange={(e) => {
                    setSelectedTxId(Number(e.target.value));
                    setFeedback(null);
                  }}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  {filteredReversibleTxs.length === 0 ? (
                    <option value="">{t.pembatalan.noTxAvailable}</option>
                  ) : (
                    filteredReversibleTxs.map((tx) => {
                      const qtyStr =
                        tx.type === 'TRANSFER_WAREHOUSE' && tx.transferQty
                          ? `⇄ ${tx.transferQty.toLocaleString('id-ID')}`
                          : tx.qtyDelta > 0
                          ? `+${tx.qtyDelta.toLocaleString('id-ID')}`
                          : tx.qtyDelta.toLocaleString('id-ID');
                      return (
                        <option key={tx.id} value={tx.id}>
                          #{tx.id} — {tx.type} · {tx.itemName} ({qtyStr} kg) · {tx.time}
                        </option>
                      );
                    })
                  )}
                </select>
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-lg text-light-on-surface">
                  {t.pembatalan.revKindLabel}
                </span>
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as RevisionKind)}
                  className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="QTY_REVISION">{t.pembatalan.revKinds.QTY_REVISION}</option>
                  <option value="METADATA_REVISION">
                    {t.pembatalan.revKinds.METADATA_REVISION}
                  </option>
                  <option value="VOID_REVERSAL">{t.pembatalan.revKinds.VOID_REVERSAL}</option>
                </select>
              </label>

              {kind === 'QTY_REVISION' && (
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-lg text-light-on-surface">
                    {t.pembatalan.proposedQtyLabel}
                  </span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={proposedQty}
                    onChange={(e) => setProposedQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>
              )}

              {kind !== 'VOID_REVERSAL' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {t.pembatalan.proposedBatchLabel}
                    </span>
                    <input
                      type="text"
                      value={proposedBatchNo}
                      onChange={(e) => setProposedBatchNo(e.target.value)}
                      className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {t.pembatalan.proposedLotLabel}
                    </span>
                    <input
                      type="text"
                      value={proposedLotId}
                      onChange={(e) => setProposedLotId(e.target.value)}
                      className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-gutter-xs sm:col-span-2">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {t.pembatalan.proposedDocRefLabel}
                    </span>
                    <input
                      type="text"
                      value={proposedDocRef}
                      onChange={(e) => setProposedDocRef(e.target.value)}
                      className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-gutter-xs sm:col-span-2">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {t.pembatalan.proposedNoteLabel}
                    </span>
                    <input
                      type="text"
                      value={proposedNote}
                      onChange={(e) => setProposedNote(e.target.value)}
                      className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                    />
                  </label>
                </div>
              )}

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

              <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-end gap-gutter-sm">
                <button
                  type="submit"
                  disabled={!activeTx}
                  className="inline-flex items-center justify-center gap-gutter-xs px-5 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 whitespace-nowrap transition-colors duration-state-change"
                >
                  <Send className="w-[18px] h-[18px]" aria-hidden="true" />
                  <span>{t.pembatalan.submitBtn}</span>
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
                    ? `${formatSlocLabel(activeTx.fromLocation)} → ${formatSlocLabel(
                        activeTx.toLocation
                      )}`
                    : formatSlocLabel(activeTx.toLocation || activeTx.fromLocation)}
                </p>
              )}
            </div>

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
                    simulatedDelta >= 0 ? 'text-success' : 'text-light-error'
                  }`}
                >
                  {simulatedDelta >= 0
                    ? `+${simulatedDelta.toLocaleString('id-ID')}`
                    : simulatedDelta.toLocaleString('id-ID')}{' '}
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
      )}

      {/* TAB 4: ALL REVISION HISTORY */}
      {activeTab === 'history' && (
        <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.pembatalan.colRevCode}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.pembatalan.colTxTarget}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.pembatalan.colKind}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.pembatalan.colDiff}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.pembatalan.colRequester}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.pembatalan.colManagerReview}
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                    {t.pembatalan.colAdminExec}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                {scopedRevisionRequests.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-8 text-center text-light-on-surface-variant"
                    >
                      {t.pembatalan.emptyHistory}
                    </td>
                  </tr>
                ) : (
                  scopedRevisionRequests.map((rev) => {
                    const tx = txMap.get(rev.txId);
                    return (
                      <tr key={rev.id} className="hover:bg-light-surface-container-low/50">
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="font-mono text-mono-sm text-light-primary">
                            {rev.code}
                          </div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {rev.requestedAt}
                          </div>
                          <span
                            className={`mt-1 inline-flex items-center px-2 py-0.5 rounded-DEFAULT font-label text-label-sm ${statusPillClasses(
                              rev.status
                            )}`}
                          >
                            {t.pembatalan.statusLabels[rev.status]}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-mono text-mono-sm">Tx #{rev.txId}</div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            {tx ? `${tx.itemName} (${tx.itemCode})` : '-'}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-label text-label-sm">
                          {t.pembatalan.revKinds[rev.kind]}
                        </td>
                        <td className="px-3 py-3 font-mono text-mono-sm">
                          <div>
                            Qty: {rev.originalQty.toLocaleString('id-ID')} →{' '}
                            {rev.kind === 'VOID_REVERSAL'
                              ? '0'
                              : (rev.proposedQty ?? rev.originalQty).toLocaleString('id-ID')}{' '}
                            kg
                          </div>
                          {(rev.proposedBatchNo || rev.proposedDocRef) && (
                            <div className="text-label-sm text-light-on-surface-variant">
                              {rev.proposedBatchNo || '-'} · {rev.proposedDocRef || '-'}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-mono text-label-sm">@{rev.requestedBy}</div>
                          <div className="text-light-on-surface-variant">{rev.reason}</div>
                        </td>
                        <td className="px-3 py-3">
                          {rev.checkedByManager ? (
                            <>
                              <div className="font-mono text-label-sm">
                                @{rev.checkedByManager} · {rev.checkedAt}
                              </div>
                              <div className="text-light-on-surface-variant">
                                {rev.managerNote || '-'}
                              </div>
                            </>
                          ) : (
                            <span className="text-light-on-surface-variant">-</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {rev.executedByAdmin ? (
                            <>
                              <div className="font-mono text-label-sm">
                                @{rev.executedByAdmin} · {rev.executedAt}
                              </div>
                              <div className="text-light-on-surface-variant">
                                {rev.adminNote || '-'}
                                {rev.resultingTxId ? ` (#${rev.resultingTxId})` : ''}
                              </div>
                            </>
                          ) : (
                            <span className="text-light-on-surface-variant">-</span>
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
      )}
    </>
  );
}
