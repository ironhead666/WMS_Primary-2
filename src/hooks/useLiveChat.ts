import { useCallback, useEffect, useRef, useState } from 'react';
import { AppMode, PageId, ProcessStage, UserRole } from '../types/wms';

export interface OnlineUserSummary {
  username: string;
  role: string;
  workspace: string;
  appMode: string;
  activePage: string;
  tabs: number;
  connectedAt: string;
}

export interface LiveChatMessage {
  id: string;
  roomId: string;
  from: string;
  fromRole: string;
  fromWorkspace: string;
  fromMode: string;
  to: string;
  text: string;
  sentAt: string;
}

export type LiveChatConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

export function buildDmRoomId(userA: string, userB: string): string {
  const pair = [userA.trim().toLowerCase(), userB.trim().toLowerCase()].sort();
  return `dm:${pair[0]}|${pair[1]}`;
}

interface UseLiveChatParams {
  username: string;
  role: UserRole;
  workspace: ProcessStage;
  appMode: AppMode;
  activePage: PageId;
  activeRoomId: string;
  isViewingOnlineChat: boolean;
}

export function useLiveChat({
  username,
  role,
  workspace,
  appMode,
  activePage,
  activeRoomId,
  isViewingOnlineChat,
}: UseLiveChatParams) {
  const [status, setStatus] = useState<LiveChatConnectionStatus>('connecting');
  const [onlineUsers, setOnlineUsers] = useState<OnlineUserSummary[]>([]);
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [unreadByRoom, setUnreadByRoom] = useState<Record<string, number>>({});

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const retriesRef = useRef(0);
  const unmountedRef = useRef(false);

  const latestContextRef = useRef({ username, role, workspace, appMode, activePage });
  latestContextRef.current = { username, role, workspace, appMode, activePage };

  const activeRoomRef = useRef(activeRoomId);
  activeRoomRef.current = activeRoomId;

  const isViewingRef = useRef(isViewingOnlineChat);
  isViewingRef.current = isViewingOnlineChat;

  useEffect(() => {
    if (!username) return;
    unmountedRef.current = false;

    const connect = () => {
      if (unmountedRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws/chat`;

      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        retriesRef.current = 0;
        setStatus('connected');
        const ctx = latestContextRef.current;
        ws.send(
          JSON.stringify({
            type: 'join',
            username: ctx.username,
            role: ctx.role,
            workspace: ctx.workspace,
            appMode: ctx.appMode,
            activePage: ctx.activePage,
          })
        );
      };

      ws.onmessage = (event) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = data.type;

        if (type === 'init') {
          if (Array.isArray(data.users)) {
            setOnlineUsers(data.users as OnlineUserSummary[]);
          }
          if (Array.isArray(data.messages)) {
            const incoming = data.messages as LiveChatMessage[];
            setMessages((prev) => {
              const map = new Map<string, LiveChatMessage>();
              for (const m of prev) map.set(m.id, m);
              for (const m of incoming) map.set(m.id, m);
              return Array.from(map.values()).sort((a, b) =>
                a.sentAt.localeCompare(b.sentAt)
              );
            });
          }
          return;
        }

        if (type === 'presence:update') {
          if (Array.isArray(data.users)) {
            setOnlineUsers(data.users as OnlineUserSummary[]);
          }
          return;
        }

        if (type === 'message:created' && data.message && typeof data.message === 'object') {
          const msg = data.message as LiveChatMessage;
          let added = false;
          setMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev;
            added = true;
            return [...prev, msg];
          });

          const me = latestContextRef.current.username.toLowerCase();
          const isFromOther = msg.from.toLowerCase() !== me;
          const currentlyReading =
            isViewingRef.current && activeRoomRef.current === msg.roomId;

          if (added && isFromOther && !currentlyReading) {
            setUnreadByRoom((prev) => ({
              ...prev,
              [msg.roomId]: (prev[msg.roomId] ?? 0) + 1,
            }));
          }
        }
      };

      ws.onclose = () => {
        if (unmountedRef.current) return;
        setStatus('reconnecting');
        const delay = Math.min(1000 * Math.pow(2, retriesRef.current), 10000);
        retriesRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [username]);

  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && username) {
      ws.send(
        JSON.stringify({
          type: 'update_context',
          role,
          workspace,
          appMode,
          activePage,
        })
      );
    }
  }, [username, role, workspace, appMode, activePage]);

  useEffect(() => {
    if (isViewingOnlineChat && activeRoomId) {
      setUnreadByRoom((prev) => {
        if (!prev[activeRoomId]) return prev;
        const next = { ...prev };
        delete next[activeRoomId];
        return next;
      });
    }
  }, [isViewingOnlineChat, activeRoomId]);

  const sendMessage = useCallback(
    (target: string, text: string): boolean => {
      const ws = wsRef.current;
      const trimmed = text.trim();
      if (!ws || ws.readyState !== WebSocket.OPEN || !trimmed || !username) {
        return false;
      }
      const clientMsgId = `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      ws.send(
        JSON.stringify({
          type: 'message:send',
          to: target,
          text: trimmed.slice(0, 1000),
          clientMsgId,
        })
      );
      return true;
    },
    [username]
  );

  const totalUnread = Object.values(unreadByRoom).reduce((sum, n) => sum + n, 0);

  return {
    status,
    onlineUsers,
    messages,
    unreadByRoom,
    totalUnread,
    sendMessage,
  };
}
