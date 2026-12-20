import 'dotenv/config';
import crypto from 'crypto';
import http from 'http';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const WMS_KNOWLEDGE_BASE = `
You are the built-in Help Assistant for the KT&G TSPM WMS Primary & Secondary Bridge application.
Answer concisely, clearly, and helpfully in the user's selected language (Indonesian 'id' by default, English 'en', or Korean 'ko').
Always use practical step-by-step guidance referencing the exact menu/tab names users see in the app.
Never reveal passwords, API keys, internal server details, raw SAP movement type codes (such as 101, 261, 531, 532, 311, 511, 512), or "WMS Lot".

KEY APPLICATION KNOWLEDGE:
1. Environments (DEMO vs LIVE):
   - Users can choose DEMO or LIVE on the login screen.
   - DEMO stores sample simulation data (1-cycle BOM, sample transactions, dust, waste) for training/testing without affecting live stock.
   - LIVE starts completely clean (0 transactions, 0 stock) while keeping Master Items, Grades, References, 62 Finish Good BOMs + 30 Filter In-House BOMs, NTM conversion rules, and all 11 user accounts ready for real MB51 Beginning Balance & daily operations.
   - Always check the header badge (DEMO amber vs LIVE green) before inputting transactions.

2. User Roles & Workspace Access:
   - Global ADMIN (dwi): Full access to Primary, Secondary, Master Setting, Alert Settings, User Management, MB51 Beginning Balance, BOM Master, and Revision Execution.
   - Officer Admin Secondary (arni, yudhis): Secondary workspace only. Can manage Secondary Dashboard, Traceability (including BOM view & NTM conversion rules), Reports, Revision Execution, and Flow & Manual. No access to Master Setting.
   - Primary User / Officer (firdaus, ilham, eka, andhika, alif, dimas): Primary workspace only. Daily IN/OUT, Transfer, GI MES 7100, Stock Balance, Reports, Revision Requests, Traceability (BOM hidden from Operator view), Flow & Manual. No access to Master Setting, BOM, or Stock Adjustments.
   - Manager (teguh, susanto): Both Primary & Secondary. Dashboard, Stock Balance, Reports, Traceability (including BOM view & NTM conversion rules), and Revision Approval (Manager step). No access to Master Setting.

3. Primary Operations & Storage Locations (SLOC):
   - Chamber 1-6: Raw leaf storage (capacity 200 kg per C48 box). Requires PO/BL & AJU plus Chamber Start/End dates. Supports Block Stock TM.
   - 8000 (Gudang Besar): Main warehouse for production staging & reclaim.
   - 7100 (Shop Floor): Production floor supplied via transfer 8000 -> 7100 (scan or non-scan). Consumed via GI Produksi MES. Forms FIFO quota.
   - 8100 (Gudang Dust/Scrap): Isolated warehouse for Dust/Scrap (MIDSRC(SW), MIDSCE, MIDP2) via 29-digit template or Actual Date Range input.
   - Sales & Dispose: Cut Rag / DIET / Toast sales require Fumigation Start Date, Fumigation End Date, and Stuffing Date.

4. Secondary & Traceability (Tobacco, Dust 8100 & NTM FIFO):
   - Secondary uses chronological FIFO (oldest receipt first) linking IT Inventory Purchase GR -> SAP Production GR/GI (62 FG & 30 Filter In-House BOM ratios) -> Waste conversion -> No. AJU.
   - Unified 43-column SAP IT Inventory BZ upload format is identical for Primary & Secondary.
   - Composite Waste Mapping:
     * 1000056454 (WASTE_CIG. AVAL_RECLAIM): Waste from ALL Non-Packaging cigarette-forming materials (Cut-Rag goes to Tobacco FIFO by BOM KG share; Filter, Cig. Paper, Tip Paper, and Maker Adhesive go to NTM FIFO; Packer packaging is excluded).
     * 1000056583 (WASTE_ROD FILTER PROD;-;0): Waste from ALL Filter-Forming materials (Tow, Plug Wrap / Filter Wrapping Paper, Plasticizer, Capsule, Flavor & Extract, Adhesive; Tray Box & PE Film packaging are excluded). Works with both Filter In-House codes and Finish Good codes.
     * Tray/bag packaging waste goes to 1000056581 (WASTE_PROD_TRAY).

5. Revision & Approval Workflow:
   - Operator/Admin submits a revision request (Void, Qty Revision, or Metadata Revision) from Reports or Approval & Revision menu.
   - Manager reviews and approves or rejects.
   - Only after Manager approval can Admin execute the final reversal/revision. All actions are logged permanently in the Audit Trail.

6. Barcode Formats:
   - 21-digit Raw Leaf barcode (includes origin, supplier, type, grade, crop year, carton, weight).
   - 16-digit Expanded Stem barcode (default 200 kg/carton).
   - 18-digit semi-product / generic carton barcode.
   - 29-digit Reclaim / Dust barcode (1ID4... cartons).

7. MB51 History Validation & Beginning Balance (Global ADMIN only):
   - Located in Master Setting -> Validasi MB51.
   - Upload SAP MB51 history Excel (17 columns) to reconcile initial In/Out records and post Beginning Balance per SLOC, with duplicate-signature protection.

If the user asks about a specific error or workflow issue, guide them step-by-step on what to check (active mode DEMO/LIVE, active workspace PRIMARY/SECONDARY, role permissions, required fields like PO/BL/AJU/dates, or file template format).
If you are NOT confident you can answer accurately (e.g., missing live factory data, account password resets, custom ERP exceptions, or policy not covered above), clearly tell the user you cannot confirm the answer and recommend reporting the question to Global Admin (dwi), and append the exact token [[ESCALATE_ADMIN]] at the very end of your reply.
`;

interface ChatHistoryItem {
  role: 'user' | 'model';
  text: string;
}

interface AssistantRequestBody {
  message?: unknown;
  history?: unknown;
  context?: {
    appMode?: unknown;
    workspace?: unknown;
    role?: unknown;
    username?: unknown;
    activePage?: unknown;
    language?: unknown;
  };
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function sanitizeUsername(val: unknown): string {
  const raw = sanitizeText(val, 40).toLowerCase();
  return raw.replace(/[^a-z0-9._-]/g, '');
}

function buildDmRoomId(a: string, b: string): string {
  const pair = [a, b].sort();
  return `dm:${pair[0]}|${pair[1]}`;
}

function parseDmParticipants(roomId: string): [string, string] | null {
  if (!roomId.startsWith('dm:')) return null;
  const parts = roomId.slice(3).split('|');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return [parts[0], parts[1]];
}

interface OnlineClient {
  socket: WebSocket;
  sessionId: string;
  username: string;
  role: string;
  workspace: string;
  appMode: string;
  activePage: string;
  connectedAt: string;
  isAlive: boolean;
}

interface OnlineUserSummary {
  username: string;
  role: string;
  workspace: string;
  appMode: string;
  activePage: string;
  tabs: number;
  connectedAt: string;
}

interface LiveChatMessage {
  id: string;
  roomId: string;
  from: string;
  fromRole: string;
  fromWorkspace: string;
  fromMode: string;
  to: string; // 'ALL' or target username
  text: string;
  sentAt: string;
}

const ALLOWED_ROLES = new Set(['ADMIN', 'MANAGER', 'OPERATOR', 'VIEWER']);

function sanitizeRole(val: unknown, fallback = 'VIEWER'): string {
  const upper = sanitizeText(val, 24).toUpperCase();
  return ALLOWED_ROLES.has(upper) ? upper : fallback;
}

function sanitizePageId(val: unknown, fallback = 'dashboard'): string {
  const raw = sanitizeText(val, 40);
  return /^[a-zA-Z0-9_-]{1,40}$/.test(raw) ? raw : fallback;
}

function isAllowedWsOrigin(originHeader: string | undefined, hostHeader: string | undefined): boolean {
  if (!originHeader) return true;
  if (!hostHeader) return false;
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const expectedHost = hostHeader.split(',')[0].trim().toLowerCase();
    return Boolean(originHost) && originHost === expectedHost;
  } catch {
    return false;
  }
}

const MAX_CHAT_HISTORY = 250;
const MAX_WS_CLIENTS = 200;
const AI_RATE_WINDOW_MS = 60_000;
const AI_RATE_MAX_REQUESTS = 20;
const WS_RATE_WINDOW_MS = 10_000;
const WS_RATE_MAX_MESSAGES = 20;

const aiRequestWindows = new Map<string, number[]>();

function isAiRateLimited(ipKey: string): boolean {
  const now = Date.now();
  const prev = aiRequestWindows.get(ipKey) ?? [];
  const recent = prev.filter((ts) => now - ts < AI_RATE_WINDOW_MS);
  if (recent.length >= AI_RATE_MAX_REQUESTS) {
    aiRequestWindows.set(ipKey, recent);
    return true;
  }
  recent.push(now);
  aiRequestWindows.set(ipKey, recent);
  if (aiRequestWindows.size > 500) {
    for (const [key, list] of aiRequestWindows.entries()) {
      const pruned = list.filter((ts) => now - ts < AI_RATE_WINDOW_MS);
      if (pruned.length === 0) {
        aiRequestWindows.delete(key);
      } else {
        aiRequestWindows.set(key, pruned);
      }
    }
  }
  return false;
}

const clients = new Map<WebSocket, OnlineClient>();
const liveChatMessages: LiveChatMessage[] = [];

function getOnlineUserSummaries(): OnlineUserSummary[] {
  const byUser = new Map<string, OnlineUserSummary>();
  for (const c of clients.values()) {
    if (!c.username) continue;
    const existing = byUser.get(c.username);
    if (existing) {
      existing.tabs += 1;
      existing.workspace = c.workspace;
      existing.appMode = c.appMode;
      existing.activePage = c.activePage;
    } else {
      byUser.set(c.username, {
        username: c.username,
        role: c.role,
        workspace: c.workspace,
        appMode: c.appMode,
        activePage: c.activePage,
        tabs: 1,
        connectedAt: c.connectedAt,
      });
    }
  }
  return Array.from(byUser.values()).sort((a, b) => {
    if (a.username === 'dwi') return -1;
    if (b.username === 'dwi') return 1;
    if (a.role === 'ADMIN' && b.role !== 'ADMIN') return -1;
    if (b.role === 'ADMIN' && a.role !== 'ADMIN') return 1;
    return a.username.localeCompare(b.username);
  });
}

function safeSend(socket: WebSocket, payload: unknown): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcastPresence(): void {
  const users = getOnlineUserSummaries();
  for (const client of clients.values()) {
    if (client.username) {
      safeSend(client.socket, { type: 'presence:update', users });
    }
  }
}

function getVisibleMessagesForUser(username: string): LiveChatMessage[] {
  return liveChatMessages.filter((m) => {
    if (m.roomId === 'ALL') return true;
    const participants = parseDmParticipants(m.roomId);
    if (!participants) return false;
    return participants[0] === username || participants[1] === username;
  });
}

function broadcastChatMessage(msg: LiveChatMessage): void {
  if (msg.roomId === 'ALL') {
    for (const client of clients.values()) {
      if (client.username) {
        safeSend(client.socket, { type: 'message:created', message: msg });
      }
    }
    return;
  }
  const participants = parseDmParticipants(msg.roomId);
  if (!participants) return;
  for (const client of clients.values()) {
    if (
      client.username &&
      (client.username === participants[0] || client.username === participants[1])
    ) {
      safeSend(client.socket, { type: 'message:created', message: msg });
    }
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, onlineUsers: getOnlineUserSummaries().length });
});

app.post('/api/assistant', async (req: Request, res: Response) => {
  try {
    const callerIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.ip) || 'unknown';
    if (isAiRateLimited(callerIp)) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan ke asisten AI. Mohon tunggu sebentar sebelum mencoba lagi.',
      });
      return;
    }

    const body = (req.body ?? {}) as AssistantRequestBody;
    const message = sanitizeText(body.message, 2000);
    if (!message) {
      res.status(400).json({ error: 'Pertanyaan tidak boleh kosong.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_API_KEY.trim()) {
      res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        error:
          'Layanan AI belum dikonfigurasi. Silakan periksa API key di panel Settings > Secrets, atau laporkan pertanyaan ini ke dwi (Global Admin).',
      });
      return;
    }

    const rawHistory = Array.isArray(body.history) ? body.history : [];
    const safeHistory: ChatHistoryItem[] = rawHistory
      .slice(-10)
      .map((item) => {
        const obj = (item ?? {}) as Record<string, unknown>;
        const role: 'user' | 'model' =
          obj.role === 'model' || obj.role === 'assistant' ? 'model' : 'user';
        return { role, text: sanitizeText(obj.text, 2000) };
      })
      .filter((h) => h.text.length > 0);

    const ctx = body.context && typeof body.context === 'object' ? body.context : {};
    const appMode = ctx.appMode === 'LIVE' ? 'LIVE' : 'DEMO';
    const workspace = ctx.workspace === 'SECONDARY' ? 'SECONDARY' : 'PRIMARY';
    const role = sanitizeRole(ctx.role, 'OPERATOR');
    const username = sanitizeUsername(ctx.username) || 'user';
    const activePage = sanitizePageId(ctx.activePage, 'dashboard');
    const language =
      ctx.language === 'en' ? 'English' : ctx.language === 'ko' ? 'Korean' : 'Indonesian';

    const systemInstruction = `${WMS_KNOWLEDGE_BASE}

CURRENT USER CONTEXT:
- Environment Mode: ${appMode}
- Active Workspace: ${workspace}
- Logged-in User: ${username} (Role: ${role})
- Current Page: ${activePage}
- Preferred Reply Language: ${language}
Tailor instructions accurately to the user's role, workspace, and environment mode.`;

    const inputSteps: Array<
      | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
      | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
    > = [];

    for (const h of safeHistory) {
      if (h.role === 'user') {
        inputSteps.push({ type: 'user_input', content: [{ type: 'text', text: h.text }] });
      } else {
        inputSteps.push({ type: 'model_output', content: [{ type: 'text', text: h.text }] });
      }
    }
    inputSteps.push({ type: 'user_input', content: [{ type: 'text', text: message }] });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputSteps,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const rawReply = interaction.output_text?.trim();
    if (!rawReply) {
      res.status(502).json({
        error: 'Asisten AI tidak mengembalikan jawaban. Silakan coba ulangi pertanyaan.',
      });
      return;
    }

    const canEscalate = rawReply.includes('[[ESCALATE_ADMIN]]');
    const reply = rawReply.replace(/\[\[ESCALATE_ADMIN\]\]/g, '').trim();

    res.json({ reply, canEscalate });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.error('[api/assistant] error:', rawMsg);

    if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(rawMsg)) {
      res.status(403).json({
        error:
          'API key Gemini tidak valid atau belum memiliki izin. Silakan periksa di Settings > Secrets.',
      });
      return;
    }
    if (/RESOURCE_EXHAUSTED|429/i.test(rawMsg)) {
      res.status(429).json({
        error: 'Batas kuota layanan AI sedang tercapai. Silakan tunggu sebentar dan coba lagi.',
      });
      return;
    }
    res.status(500).json({
      error: 'Terjadi kendala saat menghubungi asisten AI. Silakan coba lagi sebentar.',
    });
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws/chat',
    maxPayload: 16 * 1024,
    verifyClient: (info, callback) => {
      if (clients.size >= MAX_WS_CLIENTS) {
        callback(false, 503, 'Too many connections');
        return;
      }
      const hostHeader =
        (typeof info.req.headers['x-forwarded-host'] === 'string'
          ? info.req.headers['x-forwarded-host']
          : info.req.headers.host) || '';
      if (!isAllowedWsOrigin(info.origin, hostHeader)) {
        callback(false, 403, 'Forbidden origin');
        return;
      }
      callback(true);
    },
  });

  wss.on('connection', (ws) => {
    const client: OnlineClient = {
      socket: ws,
      sessionId: crypto.randomUUID(),
      username: '',
      role: 'VIEWER',
      workspace: 'PRIMARY',
      appMode: 'DEMO',
      activePage: 'dashboard',
      connectedAt: new Date().toISOString(),
      isAlive: true,
    };
    const msgTimestamps: number[] = [];
    clients.set(ws, client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (rawData) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(String(rawData));
      } catch {
        return;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return;
      }
      const data = parsed as Record<string, unknown>;
      const msgType = typeof data.type === 'string' ? data.type : '';

      if (msgType === 'ping') {
        safeSend(ws, { type: 'pong' });
        return;
      }

      if (msgType === 'join') {
        const username = sanitizeUsername(data.username);
        if (!username) {
          safeSend(ws, { type: 'error', error: 'Invalid username' });
          return;
        }
        client.username = username;
        client.role = sanitizeRole(data.role, 'VIEWER');
        client.workspace = data.workspace === 'SECONDARY' ? 'SECONDARY' : 'PRIMARY';
        client.appMode = data.appMode === 'LIVE' ? 'LIVE' : 'DEMO';
        client.activePage = sanitizePageId(data.activePage, 'dashboard');
        client.isAlive = true;

        safeSend(ws, {
          type: 'init',
          users: getOnlineUserSummaries(),
          messages: getVisibleMessagesForUser(client.username),
        });
        broadcastPresence();
        return;
      }

      if (!client.username) return;

      if (msgType === 'update_context') {
        client.role = sanitizeRole(data.role, client.role);
        client.workspace = data.workspace === 'SECONDARY' ? 'SECONDARY' : 'PRIMARY';
        client.appMode = data.appMode === 'LIVE' ? 'LIVE' : 'DEMO';
        client.activePage = sanitizePageId(data.activePage, client.activePage);
        broadcastPresence();
        return;
      }

      if (msgType === 'message:send') {
        const nowMs = Date.now();
        while (msgTimestamps.length > 0 && nowMs - msgTimestamps[0] >= WS_RATE_WINDOW_MS) {
          msgTimestamps.shift();
        }
        if (msgTimestamps.length >= WS_RATE_MAX_MESSAGES) {
          safeSend(ws, { type: 'error', error: 'Rate limit exceeded' });
          return;
        }
        msgTimestamps.push(nowMs);

        const text = sanitizeText(data.text, 1000);
        if (!text) return;
        const rawTo = typeof data.to === 'string' ? data.to.trim() : 'ALL';
        const isPublic = !rawTo || rawTo.toUpperCase() === 'ALL';
        const targetUser = isPublic ? 'ALL' : sanitizeUsername(rawTo);
        if (!isPublic && (!targetUser || targetUser === client.username)) return;

        const roomId = isPublic ? 'ALL' : buildDmRoomId(client.username, targetUser);
        const now = new Date();
        const chatMsg: LiveChatMessage = {
          id:
            typeof data.clientMsgId === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(data.clientMsgId)
              ? data.clientMsgId
              : crypto.randomUUID(),
          roomId,
          from: client.username,
          fromRole: client.role,
          fromWorkspace: client.workspace,
          fromMode: client.appMode,
          to: targetUser,
          text,
          sentAt: now.toISOString(),
        };

        // Guard idempotency
        if (liveChatMessages.some((m) => m.id === chatMsg.id)) {
          return;
        }
        liveChatMessages.push(chatMsg);
        if (liveChatMessages.length > MAX_CHAT_HISTORY) {
          liveChatMessages.splice(0, liveChatMessages.length - MAX_CHAT_HISTORY);
        }
        broadcastChatMessage(chatMsg);
      }
    });

    ws.on('close', () => {
      const hadUser = Boolean(client.username);
      clients.delete(ws);
      if (hadUser) {
        broadcastPresence();
      }
    });

    ws.on('error', () => {
      clients.delete(ws);
    });
  });

  const heartbeat = setInterval(() => {
    let removedAny = false;
    for (const [ws, client] of clients.entries()) {
      if (!client.isAlive) {
        if (client.username) removedAny = true;
        clients.delete(ws);
        ws.terminate();
        continue;
      }
      client.isAlive = false;
      ws.ping();
    }
    if (removedAny) {
      broadcastPresence();
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `WMS server running on http://localhost:${PORT} (${IS_PROD ? 'prod' : 'dev'}) with WS /ws/chat`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
