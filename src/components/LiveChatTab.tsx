import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Send, ShieldCheck, Users, Wifi, WifiOff } from 'lucide-react';
import { useWms } from '../context/WmsContext';
import {
  buildDmRoomId,
  LiveChatConnectionStatus,
  LiveChatMessage,
  OnlineUserSummary,
} from '../hooks/useLiveChat';

interface LiveChatTabProps {
  status: LiveChatConnectionStatus;
  onlineUsers: OnlineUserSummary[];
  messages: LiveChatMessage[];
  unreadByRoom: Record<string, number>;
  selectedTarget: string; // 'ALL' or target username
  onSelectTarget: (target: string) => void;
  onSendMessage: (target: string, text: string) => boolean;
}

function formatTimeShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function LiveChatTab({
  status,
  onlineUsers,
  messages,
  unreadByRoom,
  selectedTarget,
  onSelectTarget,
  onSendMessage,
}: LiveChatTabProps) {
  const { currentUser, t } = useWms();
  const [draft, setDraft] = useState('');
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const me = (currentUser?.username ?? '').toLowerCase();

  const activeRoomId =
    selectedTarget === 'ALL' ? 'ALL' : buildDmRoomId(me, selectedTarget);

  const roomMessages = useMemo(
    () => messages.filter((m) => m.roomId === activeRoomId),
    [messages, activeRoomId]
  );

  const onlineUserSet = useMemo(
    () => new Set(onlineUsers.map((u) => u.username.toLowerCase())),
    [onlineUsers]
  );

  const isTargetAdminOnline = onlineUserSet.has('dwi');
  const otherOnlineUsers = useMemo(
    () => onlineUsers.filter((u) => u.username.toLowerCase() !== me),
    [onlineUsers, me]
  );

  // Also include DM contacts who sent messages even if they went offline
  const dmContactsFromHistory = useMemo(() => {
    const names = new Set<string>();
    for (const m of messages) {
      if (m.roomId === 'ALL') continue;
      if (m.from.toLowerCase() !== me) names.add(m.from.toLowerCase());
      if (m.to.toLowerCase() !== me && m.to !== 'ALL') names.add(m.to.toLowerCase());
    }
    return Array.from(names).filter((u) => u !== 'dwi' && !onlineUserSet.has(u));
  }, [messages, me, onlineUserSet]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomMessages, activeRoomId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const sent = onSendMessage(selectedTarget, draft);
    if (sent) {
      setDraft('');
      inputRef.current?.focus();
    }
  };

  const statusLabel =
    status === 'connected'
      ? t.assistant.chatConnected
      : status === 'reconnecting'
      ? t.assistant.chatReconnecting
      : t.assistant.chatConnecting;

  const isSelectedOnline =
    selectedTarget === 'ALL' || onlineUserSet.has(selectedTarget.toLowerCase());

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-light-surface">
      {/* Online Users & Room Strip */}
      <div className="px-3 py-2 border-b border-light-outline-variant bg-light-surface-container-lowest flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 font-label text-[11px] text-light-on-surface">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                status === 'connected' ? 'bg-success' : 'bg-warning animate-pulse'
              }`}
              aria-hidden="true"
            />
            <span>{t.assistant.onlineNow(onlineUsers.length)}</span>
          </div>
          <span
            className={`inline-flex items-center gap-1 font-mono text-[10px] ${
              status === 'connected' ? 'text-success' : 'text-warning'
            }`}
          >
            {status === 'connected' ? (
              <Wifi className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : (
              <WifiOff className="w-3 h-3 shrink-0" aria-hidden="true" />
            )}
            <span>{statusLabel}</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {/* Public Room: All Online */}
          <button
            type="button"
            onClick={() => onSelectTarget('ALL')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border font-label text-[11px] whitespace-nowrap shrink-0 transition-colors duration-state-change ${
              selectedTarget === 'ALL'
                ? 'border-light-primary bg-light-primary text-light-on-primary'
                : 'border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary/60'
            }`}
          >
            <Users className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{t.assistant.roomAll}</span>
            {(unreadByRoom['ALL'] ?? 0) > 0 && (
              <span className="px-1 rounded-sm bg-warning-container text-on-warning-container font-mono text-[10px] tabular-nums">
                {unreadByRoom['ALL']}
              </span>
            )}
          </button>

          {/* Shortcut for dwi (Global Admin) if current user isn't dwi */}
          {me !== 'dwi' && (
            <button
              type="button"
              onClick={() => onSelectTarget('dwi')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border font-label text-[11px] whitespace-nowrap shrink-0 transition-colors duration-state-change ${
                selectedTarget === 'dwi'
                  ? 'border-light-primary bg-light-primary text-light-on-primary'
                  : 'border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary/60'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isTargetAdminOnline ? 'bg-success' : 'bg-light-outline'
                }`}
                aria-hidden="true"
              />
              <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>dwi</span>
              {(unreadByRoom[buildDmRoomId(me, 'dwi')] ?? 0) > 0 && (
                <span className="px-1 rounded-sm bg-warning-container text-on-warning-container font-mono text-[10px] tabular-nums">
                  {unreadByRoom[buildDmRoomId(me, 'dwi')]}
                </span>
              )}
            </button>
          )}

          {/* Other Online Users */}
          {otherOnlineUsers
            .filter((u) => u.username.toLowerCase() !== 'dwi')
            .map((u) => {
              const roomKey = buildDmRoomId(me, u.username);
              const unread = unreadByRoom[roomKey] ?? 0;
              return (
                <button
                  key={u.username}
                  type="button"
                  onClick={() => onSelectTarget(u.username)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border font-label text-[11px] whitespace-nowrap shrink-0 transition-colors duration-state-change ${
                    selectedTarget === u.username
                      ? 'border-light-primary bg-light-primary text-light-on-primary'
                      : 'border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary/60'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" aria-hidden="true" />
                  <span>{u.username}</span>
                  {unread > 0 && (
                    <span className="px-1 rounded-sm bg-warning-container text-on-warning-container font-mono text-[10px] tabular-nums">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}

          {/* Recent offline DM contacts */}
          {dmContactsFromHistory.map((u) => {
            const roomKey = buildDmRoomId(me, u);
            const unread = unreadByRoom[roomKey] ?? 0;
            return (
              <button
                key={u}
                type="button"
                onClick={() => onSelectTarget(u)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border font-label text-[11px] whitespace-nowrap shrink-0 transition-colors duration-state-change ${
                  selectedTarget === u
                    ? 'border-light-primary bg-light-primary text-light-on-primary'
                    : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant hover:border-light-primary/60'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full bg-light-outline shrink-0"
                  aria-hidden="true"
                />
                <span>{u}</span>
                {unread > 0 && (
                  <span className="px-1 rounded-sm bg-warning-container text-on-warning-container font-mono text-[10px] tabular-nums">
                    {unread}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Room Sub-header */}
      <div className="px-3 py-1.5 bg-light-surface-container-low border-b border-light-outline-variant/60 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 font-label text-light-on-surface truncate">
          {selectedTarget === 'ALL' ? (
            <>
              <Users className="w-3.5 h-3.5 text-light-primary shrink-0" aria-hidden="true" />
              <span className="truncate">{t.assistant.roomAllDesc}</span>
            </>
          ) : (
            <>
              <span className="px-1 py-0.5 rounded-sm bg-light-primary/15 text-light-primary font-mono text-[10px] shrink-0">
                {t.assistant.chatDirectBadge}
              </span>
              <span className="truncate">
                {selectedTarget === 'dwi'
                  ? t.assistant.adminShortcutLabel
                  : t.assistant.dmWith(selectedTarget)}
              </span>
            </>
          )}
        </div>
        {selectedTarget !== 'ALL' && (
          <span
            className={`font-mono text-[10px] whitespace-nowrap shrink-0 ${
              isSelectedOnline ? 'text-success' : 'text-light-on-surface-variant'
            }`}
          >
            {isSelectedOnline ? t.assistant.userOnline : t.assistant.userOffline}
          </span>
        )}
      </div>

      {/* Message List */}
      <div className="flex-1 overflow-y-auto px-3 py-3 flex flex-col gap-2.5">
        {roomMessages.length === 0 ? (
          <div className="rounded-DEFAULT border border-dashed border-light-outline-variant bg-light-surface-container-lowest p-4 text-center flex flex-col gap-1">
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {t.assistant.chatEmptyRoom}
            </p>
            <p className="font-body text-[11px] text-light-on-surface-variant/80">
              {t.assistant.chatOtherUsersHint}
            </p>
          </div>
        ) : (
          roomMessages.map((msg) => {
            const isMine = msg.from.toLowerCase() === me;
            return (
              <div
                key={msg.id}
                className={`flex flex-col gap-0.5 ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 px-0.5 font-mono text-[10px] text-light-on-surface-variant">
                  <span className="font-semibold text-light-on-surface">
                    {isMine ? t.assistant.chatYou : msg.from}
                  </span>
                  {!isMine && (
                    <span>
                      · {msg.fromRole} · {msg.fromWorkspace}
                    </span>
                  )}
                  <span>{formatTimeShort(msg.sentAt)}</span>
                </div>
                <div
                  className={`max-w-[88%] rounded-DEFAULT px-3 py-2 font-body text-body-sm whitespace-pre-wrap break-words ${
                    isMine
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="px-3 py-2.5 bg-light-surface-container-lowest border-t border-light-outline-variant flex items-center gap-2"
      >
        <input
          ref={inputRef}
          type="text"
          value={draft}
          maxLength={1000}
          disabled={status !== 'connected'}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            selectedTarget === 'ALL'
              ? t.assistant.chatPlaceholderAll
              : t.assistant.chatPlaceholderDm(selectedTarget)
          }
          className="flex-1 px-3 py-2 rounded-DEFAULT bg-light-surface border border-light-outline-variant text-light-on-surface font-body text-body-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={status !== 'connected' || !draft.trim()}
          aria-label={t.assistant.send}
          className="inline-flex items-center justify-center px-3 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
