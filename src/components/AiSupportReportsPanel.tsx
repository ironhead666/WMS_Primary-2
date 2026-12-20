import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Flag, RotateCcw, Search, Send } from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { AiSupportReportReason } from '../types/wms';

export function AiSupportReportsPanel() {
  const {
    aiSupportReports,
    resolveAiSupportReport,
    reopenAiSupportReport,
    t,
  } = useWms();

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED'>('ALL');
  const [search, setSearch] = useState('');
  const [draftReplies, setDraftReplies] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const openCount = useMemo(
    () => aiSupportReports.filter((r) => r.status === 'OPEN').length,
    [aiSupportReports]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return aiSupportReports.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.reportedBy.toLowerCase().includes(q) ||
        r.question.toLowerCase().includes(q) ||
        (r.userNote ?? '').toLowerCase().includes(q) ||
        (r.adminReply ?? '').toLowerCase().includes(q)
      );
    });
  }, [aiSupportReports, statusFilter, search]);

  const reasonLabel = (reason: AiSupportReportReason): string => {
    if (reason === 'AI_UNAVAILABLE') return t.assistant.reasonUnavailable;
    if (reason === 'AI_CANNOT_ANSWER') return t.assistant.reasonCannotAnswer;
    return t.assistant.reasonUserEscalation;
  };

  const handleResolve = (reportId: number, fallbackReply?: string) => {
    const text = (draftReplies[reportId] ?? fallbackReply ?? '').trim();
    const res = resolveAiSupportReport(reportId, text);
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setDraftReplies((prev) => {
        const next = { ...prev };
        delete next[reportId];
        return next;
      });
    }
  };

  const handleReopen = (reportId: number) => {
    const res = reopenAiSupportReport(reportId);
    setFeedback({ ok: res.ok, text: res.message });
  };

  return (
    <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
      <header className="flex flex-wrap items-start justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Flag className="w-5 h-5 text-warning shrink-0" aria-hidden="true" />
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.assistant.inboxTitle}
            </h3>
            {openCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-2 rounded-DEFAULT bg-warning-container text-on-warning-container font-mono text-label-sm tabular-nums">
                {openCount}
              </span>
            )}
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.assistant.inboxSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div
            role="group"
            className="inline-flex items-center rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-0.5"
          >
            {(
              [
                { id: 'ALL', label: t.assistant.inboxFilterAll },
                { id: 'OPEN', label: t.assistant.inboxFilterOpen },
                { id: 'RESOLVED', label: t.assistant.inboxFilterResolved },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1 rounded-sm font-label text-label-sm whitespace-nowrap transition-colors duration-state-change ${
                  statusFilter === opt.id
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-light-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.assistant.inboxSearchPlaceholder}
              className="pl-8 pr-3 py-1.5 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm focus:border-light-primary focus:outline-none w-60 max-w-full"
            />
          </div>
        </div>
      </header>

      {feedback && (
        <div
          role="alert"
          className={`rounded-DEFAULT px-3 py-2 font-body text-body-sm ${
            feedback.ok
              ? 'bg-success-container text-on-success-container'
              : 'bg-light-error-container text-light-on-error-container'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-DEFAULT border border-dashed border-light-outline-variant bg-light-surface p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant">
          {t.assistant.inboxEmpty}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((report) => {
            const isOpen = report.status === 'OPEN';
            const replyValue = draftReplies[report.id] ?? report.adminReply ?? '';
            return (
              <div
                key={report.id}
                className="rounded-DEFAULT border border-light-outline-variant bg-light-surface p-4 flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-label-sm font-semibold text-light-primary">
                      {report.code}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm font-label text-label-sm ${
                        isOpen
                          ? 'bg-warning-container text-on-warning-container'
                          : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      {isOpen ? (
                        <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {isOpen ? t.assistant.statusOpen : t.assistant.statusResolved}
                      </span>
                    </span>
                    <span className="px-2 py-0.5 rounded-sm border border-light-outline-variant bg-light-surface-container-lowest font-mono text-[11px] text-light-on-surface-variant">
                      {reasonLabel(report.reason)}
                    </span>
                    <span className="font-mono text-[11px] text-light-on-surface-variant">
                      {report.appMode} · {report.workspace} · {report.activePage}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-light-on-surface-variant">
                    {report.reportedBy} ({report.reportedRole}) · {report.createdAt}
                  </div>
                </div>

                <div className="rounded-sm bg-light-surface-container-lowest border border-light-outline-variant px-3 py-2">
                  <p className="font-body text-body-md text-light-on-surface whitespace-pre-wrap break-words">
                    {report.question}
                  </p>
                </div>

                {report.userNote && (
                  <div className="text-body-sm font-body text-light-on-surface-variant">
                    <span className="font-label text-label-sm text-light-on-surface">
                      {t.assistant.inboxUserNoteLabel}:{' '}
                    </span>
                    <span className="whitespace-pre-wrap break-words">{report.userNote}</span>
                  </div>
                )}

                {report.aiAnswer && (
                  <div className="rounded-sm bg-light-surface-container-low border border-light-outline-variant/70 px-3 py-2 text-body-sm font-body text-light-on-surface-variant">
                    <div className="font-label text-label-sm text-light-on-surface mb-1">
                      {t.assistant.inboxAiAnswerLabel}
                    </div>
                    <p className="whitespace-pre-wrap break-words">{report.aiAnswer}</p>
                  </div>
                )}

                {isOpen ? (
                  <div className="flex flex-col gap-2 pt-1">
                    <textarea
                      rows={2}
                      maxLength={2000}
                      value={replyValue}
                      onChange={(e) =>
                        setDraftReplies((prev) => ({
                          ...prev,
                          [report.id]: e.target.value,
                        }))
                      }
                      placeholder={t.assistant.inboxReplyPlaceholder}
                      className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleResolve(report.id, report.adminReply)}
                        disabled={!replyValue.trim()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{t.assistant.inboxResolveBtn}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-sm bg-success-container/60 border border-success/25 px-3 py-2 flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5 flex-1 min-w-[200px]">
                      <div className="font-label text-label-sm text-on-success-container">
                        {t.assistant.adminReplyLabel}
                      </div>
                      <p className="font-body text-body-sm text-on-success-container whitespace-pre-wrap break-words">
                        {report.adminReply}
                      </p>
                      {report.resolvedBy && report.resolvedAt && (
                        <span className="font-mono text-[10px] text-on-success-container/80 mt-0.5">
                          {t.assistant.inboxResolvedMeta(report.resolvedBy, report.resolvedAt)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReopen(report.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-on-success-container/30 bg-light-surface-container-lowest/80 text-on-success-container font-label text-label-sm hover:bg-light-surface-container-lowest shrink-0"
                    >
                      <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{t.assistant.inboxReopenBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}
