import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  Flag,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { canAccessMasterSetting } from '../data/initialData';
import { buildDmRoomId, useLiveChat } from '../hooks/useLiveChat';
import { AiSupportReportReason, PageId } from '../types/wms';
import { LiveChatTab } from './LiveChatTab';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  canEscalate?: boolean;
  sourceQuestion?: string;
}

interface ReportDraft {
  question: string;
  aiAnswer?: string;
  reason: AiSupportReportReason;
}

interface AiAssistantWidgetProps {
  activePage: PageId;
}

function renderInlineFormatting(line: string, keyPrefix: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-light-on-surface">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="px-1 py-0.5 rounded-sm bg-light-surface-container-highest/60 font-mono text-label-sm"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

function SafeMessageText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="flex flex-col gap-1 break-words">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1.5" aria-hidden="true" />;
        }
        const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span
                className="mt-1.5 h-1.5 w-1.5 rounded-full bg-light-primary shrink-0"
                aria-hidden="true"
              />
              <span>{renderInlineFormatting(bulletMatch[1], `b-${idx}`)}</span>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)[.)]\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="font-mono text-label-sm text-light-primary shrink-0 mt-0.5">
                {numMatch[1]}.
              </span>
              <span>{renderInlineFormatting(numMatch[2], `n-${idx}`)}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineFormatting(line, `p-${idx}`)}</p>;
      })}
    </div>
  );
}

export function AiAssistantWidget({ activePage }: AiAssistantWidgetProps) {
  const {
    appMode,
    activeWorkspace,
    currentUser,
    language,
    aiSupportReports,
    submitAiSupportReport,
    t,
  } = useWms();

  const [open, setOpen] = useState(false);
  const [viewTab, setViewTab] = useState<'chat' | 'online' | 'reports'>('chat');
  const [chatTarget, setChatTarget] = useState<string>('ALL');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState<{ text: string; lastQuestion: string } | null>(
    null
  );
  const [reportDraft, setReportDraft] = useState<ReportDraft | null>(null);
  const [reportNote, setReportNote] = useState('');
  const [reportFeedback, setReportFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isGlobalAdmin = canAccessMasterSetting(currentUser);
  const visibleReports = useMemo(() => {
    if (isGlobalAdmin) return aiSupportReports;
    return aiSupportReports.filter((r) => r.reportedBy === currentUser?.username);
  }, [aiSupportReports, isGlobalAdmin, currentUser]);

  const openReportCount = useMemo(
    () => visibleReports.filter((r) => r.status === 'OPEN').length,
    [visibleReports]
  );

  const meUsername = currentUser?.username ?? '';
  const activeChatRoomId =
    chatTarget === 'ALL' ? 'ALL' : buildDmRoomId(meUsername, chatTarget);

  const liveChat = useLiveChat({
    username: meUsername,
    role: currentUser?.role ?? 'VIEWER',
    workspace: activeWorkspace,
    appMode,
    activePage,
    activeRoomId: activeChatRoomId,
    isViewingOnlineChat: open && viewTab === 'online',
  });

  const combinedBadgeCount = openReportCount + liveChat.totalUnread;

  useEffect(() => {
    if (open && viewTab === 'chat') {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      if (!reportDraft) {
        inputRef.current?.focus();
      }
    }
  }, [open, viewTab, messages, loading, errorState, reportDraft]);

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed.slice(0, 2000),
    };

    const historyPayload = messages.slice(-10).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setErrorState(null);
    setReportFeedback(null);
    setLoading(true);

    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userMsg.text,
          history: historyPayload,
          context: {
            appMode,
            workspace: activeWorkspace,
            role: currentUser?.role ?? 'VIEWER',
            username: currentUser?.username ?? '',
            activePage,
            language,
          },
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        reply?: string;
        canEscalate?: boolean;
        error?: string;
      };

      if (!response.ok || typeof data.reply !== 'string' || !data.reply.trim()) {
        throw new Error(data.error || t.assistant.errorFallback);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.reply!.trim(),
          canEscalate: Boolean(data.canEscalate),
          sourceQuestion: userMsg.text,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error && err.message ? err.message : t.assistant.errorFallback;
      setErrorState({ text: msg, lastQuestion: userMsg.text });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleReset = () => {
    setMessages([]);
    setErrorState(null);
    setReportDraft(null);
    setReportNote('');
    setReportFeedback(null);
    inputRef.current?.focus();
  };

  const openReportForm = (draft: ReportDraft) => {
    setViewTab('chat');
    setReportFeedback(null);
    setReportNote('');
    setReportDraft(draft);
  };

  const handleReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportDraft) return;
    const res = submitAiSupportReport({
      question: reportDraft.question,
      aiAnswer: reportDraft.aiAnswer,
      reason: reportDraft.reason,
      userNote: reportNote,
      activePage,
    });
    setReportFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setReportDraft(null);
      setReportNote('');
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t.assistant.openButton}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-md bg-light-primary text-light-on-primary font-label text-label-lg shadow-lg border border-light-primary-container hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change"
      >
        <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{t.assistant.openButtonMulti}</span>
        {combinedBadgeCount > 0 && (
          <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-sm bg-warning-container text-on-warning-container font-mono text-[11px] tabular-nums">
            {combinedBadgeCount}
          </span>
        )}
      </button>
    );
  }

  return (
    <section
      aria-label={t.assistant.title}
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[410px] h-[560px] max-h-[calc(100vh-2rem)] rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <header className="px-4 py-3 bg-light-inverse-surface text-light-inverse-on-surface border-b border-light-outline-variant flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-DEFAULT bg-light-primary text-light-on-primary flex items-center justify-center shrink-0 mt-0.5">
            <Bot className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-headline text-title-sm text-light-inverse-on-surface truncate">
                {t.assistant.title}
              </h2>
              <span
                className={`px-1.5 py-0.5 rounded-sm font-mono text-[10px] font-semibold tracking-wide ${
                  appMode === 'LIVE'
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-warning-container text-on-warning-container'
                }`}
              >
                {appMode}
              </span>
            </div>
            <p className="font-mono text-[10px] text-light-inverse-on-surface/75 truncate">
              {activeWorkspace} · {currentUser?.role ?? 'VIEWER'} · {activePage}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {viewTab === 'chat' && messages.length > 0 && (
            <button
              type="button"
              onClick={handleReset}
              aria-label={t.assistant.reset}
              title={t.assistant.reset}
              className="p-1.5 rounded-sm text-light-inverse-on-surface/75 hover:text-light-inverse-on-surface hover:bg-light-surface-container-highest/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-inverse-primary"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t.assistant.closeButton}
            title={t.assistant.closeButton}
            className="p-1.5 rounded-sm text-light-inverse-on-surface/75 hover:text-light-inverse-on-surface hover:bg-light-surface-container-highest/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-inverse-primary"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Mode Switch Tabs */}
      <div className="px-3 py-1.5 bg-light-surface-container-low border-b border-light-outline-variant flex items-center gap-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => setViewTab('chat')}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm font-label text-label-sm whitespace-nowrap shrink-0 transition-colors duration-state-change ${
            viewTab === 'chat'
              ? 'bg-light-primary text-light-on-primary'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t.assistant.chatTab}</span>
        </button>
        <button
          type="button"
          onClick={() => setViewTab('online')}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm font-label text-label-sm whitespace-nowrap shrink-0 transition-colors duration-state-change ${
            viewTab === 'online'
              ? 'bg-light-primary text-light-on-primary'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t.assistant.onlineTab}</span>
          {liveChat.totalUnread > 0 ? (
            <span className="px-1.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container font-mono text-[10px] leading-none tabular-nums">
              {liveChat.totalUnread}
            </span>
          ) : (
            liveChat.onlineUsers.length > 0 && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-success-container text-on-success-container font-mono text-[10px] leading-none tabular-nums">
                {liveChat.onlineUsers.length}
              </span>
            )
          )}
        </button>
        <button
          type="button"
          onClick={() => setViewTab('reports')}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm font-label text-label-sm whitespace-nowrap shrink-0 transition-colors duration-state-change ${
            viewTab === 'reports'
              ? 'bg-light-primary text-light-on-primary'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          <Flag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t.assistant.myReportsTab}</span>
          {visibleReports.length > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-sm font-mono text-[10px] leading-none tabular-nums ${
                openReportCount > 0
                  ? 'bg-warning-container text-on-warning-container'
                  : 'bg-light-surface-container-highest text-light-on-surface'
              }`}
            >
              {visibleReports.length}
            </span>
          )}
        </button>
      </div>

      {/* Body */}
      {viewTab === 'online' ? (
        <LiveChatTab
          status={liveChat.status}
          onlineUsers={liveChat.onlineUsers}
          messages={liveChat.messages}
          unreadByRoom={liveChat.unreadByRoom}
          selectedTarget={chatTarget}
          onSelectTarget={setChatTarget}
          onSendMessage={liveChat.sendMessage}
        />
      ) : viewTab === 'reports' ? (
        <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-2.5 bg-light-surface">
          {visibleReports.length === 0 ? (
            <div className="rounded-DEFAULT border border-dashed border-light-outline-variant bg-light-surface-container-lowest p-4 text-center font-body text-body-sm text-light-on-surface-variant">
              {t.assistant.noMyReports}
            </div>
          ) : (
            visibleReports.map((report) => {
              const isOpen = report.status === 'OPEN';
              return (
                <div
                  key={report.id}
                  className="rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-lowest p-3 flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-mono text-[11px] font-semibold text-light-primary">
                      {report.code}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm font-label text-[10px] ${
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
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface whitespace-pre-wrap break-words">
                    {report.question}
                  </p>
                  {report.adminReply && (
                    <div className="rounded-sm bg-success-container/70 border border-success/25 px-2.5 py-1.5 flex flex-col gap-0.5">
                      <span className="font-label text-[10px] text-on-success-container">
                        {t.assistant.adminReplyLabel}
                      </span>
                      <p className="font-body text-label-sm text-on-success-container whitespace-pre-wrap break-words">
                        {report.adminReply}
                      </p>
                    </div>
                  )}
                  <div className="font-mono text-[10px] text-light-on-surface-variant">
                    {report.reportedBy} · {report.createdAt}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3 bg-light-surface">
          {/* Welcome Card */}
          <div className="rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant p-3 flex flex-col gap-2">
            <p className="font-body text-body-sm text-light-on-surface leading-relaxed">
              {t.assistant.welcome}
            </p>
            {messages.length === 0 && (
              <div className="flex flex-col gap-1.5 pt-1">
                {t.assistant.quickQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={loading}
                    onClick={() => void sendMessage(q)}
                    className="text-left px-2.5 py-2 rounded-sm border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary/60 hover:bg-light-primary/5 font-body text-label-sm text-light-on-surface transition-colors duration-state-change disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Messages */}
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col gap-1 ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[90%] rounded-DEFAULT px-3 py-2 font-body text-body-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                ) : (
                  <>
                    <SafeMessageText text={msg.text} />
                    {msg.canEscalate && (
                      <div className="mt-2 pt-2 border-t border-light-outline-variant flex flex-col gap-1.5">
                        <p className="font-body text-[11px] text-on-warning-container bg-warning-container rounded-sm px-2 py-1">
                          {t.assistant.escalateCallout}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            openReportForm({
                              question: msg.sourceQuestion ?? '',
                              aiAnswer: msg.text,
                              reason: 'AI_CANNOT_ANSWER',
                            })
                          }
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-sm bg-warning text-light-on-primary font-label text-label-sm hover:opacity-90"
                        >
                          <Flag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{t.assistant.reportBtn}</span>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
              {msg.role === 'assistant' && !msg.canEscalate && msg.sourceQuestion && (
                <button
                  type="button"
                  onClick={() =>
                    openReportForm({
                      question: msg.sourceQuestion ?? '',
                      aiAnswer: msg.text,
                      reason: 'USER_ESCALATION',
                    })
                  }
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 font-label text-[11px] text-light-on-surface-variant hover:text-light-primary"
                >
                  <Flag className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{t.assistant.reportBtnShort}</span>
                </button>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="rounded-DEFAULT px-3 py-2 bg-light-surface-container-lowest border border-light-outline-variant font-body text-label-sm text-light-on-surface-variant flex items-center gap-2">
                <Sparkles
                  className="w-3.5 h-3.5 text-light-primary animate-pulse"
                  aria-hidden="true"
                />
                <span>{t.assistant.thinking}</span>
              </div>
            </div>
          )}

          {errorState && (
            <div
              role="alert"
              className="rounded-DEFAULT p-3 bg-light-error-container text-light-on-error-container font-body text-label-sm flex flex-col gap-2"
            >
              <p>{errorState.text}</p>
              <button
                type="button"
                onClick={() =>
                  openReportForm({
                    question: errorState.lastQuestion,
                    reason: 'AI_UNAVAILABLE',
                  })
                }
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-sm bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container"
              >
                <Flag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t.assistant.reportBtn}</span>
              </button>
            </div>
          )}

          {reportFeedback && (
            <div
              role="status"
              className={`rounded-DEFAULT px-3 py-2 font-body text-label-sm flex flex-col gap-1.5 ${
                reportFeedback.ok
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-light-error-container text-light-on-error-container'
              }`}
            >
              <p>{reportFeedback.text}</p>
              {reportFeedback.ok && (
                <button
                  type="button"
                  onClick={() => setViewTab('reports')}
                  className="self-start font-label text-[11px] underline"
                >
                  {t.assistant.myReportsTab}
                </button>
              )}
            </div>
          )}

          {reportDraft && (
            <form
              onSubmit={handleReportSubmit}
              className="rounded-DEFAULT border border-warning/40 bg-light-surface-container-lowest p-3 flex flex-col gap-2"
            >
              <div className="flex items-center gap-1.5 font-label text-label-sm text-light-on-surface">
                <Flag className="w-3.5 h-3.5 text-warning shrink-0" aria-hidden="true" />
                <span>{t.assistant.reportFormTitle}</span>
              </div>
              <p className="font-body text-[11px] text-light-on-surface-variant">
                {t.assistant.reportFormDesc}
              </p>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface">
                  {t.assistant.reportQuestionLabel}
                </span>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={reportDraft.question}
                  onChange={(e) =>
                    setReportDraft((prev) =>
                      prev ? { ...prev, question: e.target.value } : null
                    )
                  }
                  className="w-full px-2.5 py-1.5 rounded-sm bg-light-surface border border-light-outline-variant text-light-on-surface font-body text-label-sm focus:border-light-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface">
                  {t.assistant.reportNoteLabel}
                </span>
                <input
                  type="text"
                  maxLength={1000}
                  value={reportNote}
                  onChange={(e) => setReportNote(e.target.value)}
                  placeholder={t.assistant.reportNotePlaceholder}
                  className="w-full px-2.5 py-1.5 rounded-sm bg-light-surface border border-light-outline-variant text-light-on-surface font-body text-label-sm placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                />
              </label>
              <div className="flex items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setReportDraft(null)}
                  className="px-2.5 py-1 rounded-sm border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm hover:bg-light-surface-container-low"
                >
                  {t.assistant.reportCancel}
                </button>
                <button
                  type="submit"
                  disabled={!reportDraft.question.trim()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-45"
                >
                  <Send className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{t.assistant.reportSubmit}</span>
                </button>
              </div>
            </form>
          )}

          <div ref={scrollEndRef} />
        </div>
      )}

      {/* Input */}
      {viewTab === 'chat' && (
        <form
          onSubmit={handleSubmit}
          className="px-3 py-2.5 bg-light-surface-container-lowest border-t border-light-outline-variant flex flex-col gap-1.5"
        >
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={input}
              maxLength={2000}
              disabled={loading}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.assistant.placeholder}
              aria-label={t.assistant.placeholder}
              className="flex-1 px-3 py-2 rounded-DEFAULT bg-light-surface border border-light-outline-variant text-light-on-surface font-body text-body-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label={t.assistant.send}
              className="inline-flex items-center justify-center px-3 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 px-0.5">
            <p className="font-body text-[10px] text-light-on-surface-variant truncate">
              {t.assistant.disclaimer}
            </p>
            <button
              type="button"
              onClick={() =>
                openReportForm({
                  question: input.trim(),
                  reason: 'USER_ESCALATION',
                })
              }
              className="font-label text-[10px] text-light-primary hover:underline whitespace-nowrap shrink-0"
            >
              {t.assistant.reportBtnShort}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
