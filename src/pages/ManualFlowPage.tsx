import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  GitBranch,
  Layers,
  Lock,
  QrCode,
  ShieldCheck,
  Warehouse,
  Workflow,
} from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { canAccessMasterSetting } from '../data/initialData';
import { PageId } from '../types/wms';
import {
  C48_BOX_WEIGHT_KG,
  CHAMBER_CAPACITIES,
  CHAMBER_CODES,
  computeAllChamberOccupancy,
} from '../utils/barcode';
import {
  downloadChamberCapacityCsv,
  downloadChamberCapacityExcel,
} from '../utils/chamberReport';

interface ManualFlowPageProps {
  onNavigate: (page: PageId) => void;
}

type FlowNodeId =
  | 'inbound-manual'
  | 'inbound-sap'
  | 'inbound-mes'
  | 'inbound-dust'
  | 'mb51-init'
  | 'chamber-storage'
  | 'warehouse-8000'
  | 'warehouse-8100'
  | 'prod-7100'
  | 'mes-gi-consume'
  | 'sales-dispose'
  | 'secondary-ntm'
  | 'traceability'
  | 'audit-void';

type ManualTabId = 'sop' | 'barcode' | 'trace_rbac';

const NODE_TARGET_PAGE: Record<FlowNodeId, PageId> = {
  'inbound-manual': 'tambah-stok',
  'inbound-sap': 'tambah-stok',
  'inbound-mes': 'tambah-stok',
  'inbound-dust': 'traceability',
  'mb51-init': 'setting',
  'chamber-storage': 'saldo',
  'warehouse-8000': 'saldo',
  'warehouse-8100': 'saldo',
  'prod-7100': 'transaksi',
  'mes-gi-consume': 'transaksi',
  'sales-dispose': 'transaksi',
  'secondary-ntm': 'traceability',
  traceability: 'traceability',
  'audit-void': 'laporan',
};

interface SvgNodeGeom {
  id: FlowNodeId;
  x: number;
  y: number;
  w: number;
  h: number;
  tone: 'primary' | 'secondary' | 'success' | 'warning';
}

const SVG_NODES: SvgNodeGeom[] = [
  { id: 'inbound-manual', x: 20, y: 18, w: 192, h: 82, tone: 'primary' },
  { id: 'inbound-sap', x: 20, y: 110, w: 192, h: 86, tone: 'secondary' },
  { id: 'inbound-mes', x: 20, y: 206, w: 192, h: 82, tone: 'secondary' },
  { id: 'inbound-dust', x: 20, y: 298, w: 192, h: 82, tone: 'warning' },
  { id: 'mb51-init', x: 20, y: 392, w: 192, h: 84, tone: 'primary' },
  { id: 'chamber-storage', x: 264, y: 20, w: 198, h: 98, tone: 'primary' },
  { id: 'warehouse-8000', x: 264, y: 140, w: 198, h: 102, tone: 'success' },
  { id: 'warehouse-8100', x: 264, y: 264, w: 198, h: 112, tone: 'warning' },
  { id: 'prod-7100', x: 520, y: 24, w: 202, h: 100, tone: 'primary' },
  { id: 'mes-gi-consume', x: 520, y: 148, w: 202, h: 100, tone: 'warning' },
  { id: 'sales-dispose', x: 520, y: 272, w: 202, h: 104, tone: 'secondary' },
  { id: 'secondary-ntm', x: 520, y: 400, w: 202, h: 84, tone: 'secondary' },
  { id: 'traceability', x: 764, y: 40, w: 196, h: 144, tone: 'primary' },
  { id: 'audit-void', x: 764, y: 216, w: 196, h: 144, tone: 'secondary' },
];

const SECONDARY_NAV_PAGES: PageId[] = [
  'dashboard',
  'traceability',
  'laporan',
  'pembatalan',
  'manual',
];

export function ManualFlowPage({ onNavigate }: ManualFlowPageProps) {
  const { currentUser, activeWorkspace, items, transactions, canViewPage, t } = useWms();
  const isSecondaryWorkspace = activeWorkspace === 'SECONDARY';
  const [selectedNode, setSelectedNode] = useState<FlowNodeId>('inbound-manual');
  const [activeTab, setActiveTab] = useState<ManualTabId>('sop');

  const chamberOccupancy = useMemo(
    () =>
      isSecondaryWorkspace
        ? null
        : computeAllChamberOccupancy(items, transactions),
    [isSecondaryWorkspace, items, transactions]
  );

  const capacityTotals = useMemo(() => {
    if (!chamberOccupancy) {
      return {
        totalMaxBoxes: 0,
        totalMaxKg: 0,
        totalUsedKg: 0,
        totalUsedBoxes: 0,
        totalRemainingKg: 0,
        pct: 0,
      };
    }
    let totalMaxBoxes = 0;
    let totalMaxKg = 0;
    let totalUsedKg = 0;
    let totalUsedBoxes = 0;
    for (const ch of CHAMBER_CODES) {
      const cap = CHAMBER_CAPACITIES[ch];
      const occ = chamberOccupancy[ch];
      totalMaxBoxes += cap.maxBoxes;
      totalMaxKg += cap.maxKg;
      totalUsedKg += occ.usedKg;
      totalUsedBoxes += occ.usedBoxesEq;
    }
    return {
      totalMaxBoxes,
      totalMaxKg,
      totalUsedKg: Number(totalUsedKg.toFixed(2)),
      totalUsedBoxes: Math.round(totalUsedBoxes * 10) / 10,
      totalRemainingKg: Number(Math.max(0, totalMaxKg - totalUsedKg).toFixed(2)),
      pct: totalMaxKg > 0 ? Number(((totalUsedKg / totalMaxKg) * 100).toFixed(1)) : 0,
    };
  }, [chamberOccupancy]);

  const activeNodeInfo = t.manual.nodes[selectedNode];
  const targetPage = NODE_TARGET_PAGE[selectedNode];
  const canOpenTarget =
    canViewPage(targetPage) &&
    (targetPage !== 'setting' || canAccessMasterSetting(currentUser)) &&
    (!isSecondaryWorkspace ||
      SECONDARY_NAV_PAGES.includes(targetPage) ||
      (canAccessMasterSetting(currentUser) && targetPage === 'setting'));

  const toneAccentColor = (tone: SvgNodeGeom['tone']) => {
    switch (tone) {
      case 'success':
        return 'var(--color-success)';
      case 'warning':
        return 'var(--color-warning)';
      case 'secondary':
        return 'var(--color-light-secondary)';
      default:
        return 'var(--color-light-primary)';
    }
  };

  return (
    <>
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs max-w-3xl">
          <h2 className="font-headline text-headline-lg text-light-on-surface text-balance">
            {t.manual.title}
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            {t.manual.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-xs shrink-0">
          <div className="bg-white rounded-DEFAULT px-2.5 py-1 border border-light-outline-variant/70 flex items-center justify-center shadow-sm">
            <img
              src="/assets/aistudio/Logo_ktng_TSPM_16badb63.png"
              alt="KT&G TSPM"
              className="h-5 w-auto object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-label-sm text-light-primary whitespace-nowrap shrink-0">
            <Workflow className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t.manual.versionBadge}</span>
          </span>
        </div>
      </div>

      {/* Section 1: Interactive End-to-End SVG Flowchart + Clickable Node Inspector */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <article className="lg:col-span-8 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-gutter-xs">
                <GitBranch className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.manual.flowTitle}
                </h3>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.manual.flowSubtitle}
              </p>
            </div>
            <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
              {t.manual.flowHint}
            </span>
          </header>

          {/* Interactive SVG Flowchart */}
          <div className="w-full overflow-x-auto rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-3">
            <svg
              viewBox="0 0 980 516"
              className="w-full min-w-[820px] h-auto select-none"
              role="img"
              aria-label={t.manual.flowTitle}
            >
              <defs>
                <marker
                  id="wms-flow-arrow"
                  markerWidth="8"
                  markerHeight="8"
                  refX="7"
                  refY="4"
                  orient="auto"
                >
                  <path d="M0,1 L7,4 L0,7 Z" fill="var(--color-light-outline)" />
                </marker>
                <marker
                  id="wms-flow-arrow-primary"
                  markerWidth="8"
                  markerHeight="8"
                  refX="7"
                  refY="4"
                  orient="auto"
                >
                  <path d="M0,1 L7,4 L0,7 Z" fill="var(--color-light-primary)" />
                </marker>
              </defs>

              {/* Connectors */}
              {/* Inbound Manual -> Chamber 1-6 */}
              <path
                d="M212,58 L260,58"
                fill="none"
                stroke="var(--color-light-primary)"
                strokeWidth="2"
                markerEnd="url(#wms-flow-arrow-primary)"
              />
              {/* Inbound SAP -> Chamber 1-6, Warehouse 8000 & Direct GR 7100/7910 */}
              <path
                d="M212,134 L236,134 L236,88 L260,88"
                fill="none"
                stroke="var(--color-light-outline)"
                strokeWidth="1.6"
                markerEnd="url(#wms-flow-arrow)"
              />
              <path
                d="M212,162 L260,168"
                fill="none"
                stroke="var(--color-light-primary)"
                strokeWidth="2"
                markerEnd="url(#wms-flow-arrow-primary)"
              />
              <path
                d="M212,126 L478,126 L478,104 L516,104"
                fill="none"
                stroke="var(--color-light-secondary)"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                markerEnd="url(#wms-flow-arrow)"
              />
              {/* Inbound MES/Reclaim -> Warehouse 8000 */}
              <path
                d="M212,246 L236,246 L236,214 L260,214"
                fill="none"
                stroke="var(--color-light-outline)"
                strokeWidth="1.8"
                markerEnd="url(#wms-flow-arrow)"
              />
              {/* Inbound Dust -> Warehouse 8100 */}
              <path
                d="M212,338 L260,322"
                fill="none"
                stroke="var(--color-warning)"
                strokeWidth="2"
                markerEnd="url(#wms-flow-arrow)"
              />
              {/* Chamber 1-6 <-> Warehouse 8000 (Re-Chamber / Staging) */}
              <path
                d="M363,118 L363,136"
                fill="none"
                stroke="var(--color-light-primary)"
                strokeWidth="2"
                markerEnd="url(#wms-flow-arrow-primary)"
              />
              {/* Warehouse 8000 -> Shop Floor 7100 */}
              <path
                d="M462,174 L490,174 L490,74 L516,74"
                fill="none"
                stroke="var(--color-light-primary)"
                strokeWidth="2.2"
                markerEnd="url(#wms-flow-arrow-primary)"
              />
              {/* Warehouse 8000 -> Sales & Dispose */}
              <path
                d="M462,216 L490,216 L490,308 L516,308"
                fill="none"
                stroke="var(--color-light-outline)"
                strokeWidth="1.8"
                markerEnd="url(#wms-flow-arrow)"
              />
              {/* Warehouse 8100 -> Sales & Dispose */}
              <path
                d="M462,334 L516,334"
                fill="none"
                stroke="var(--color-warning)"
                strokeWidth="2"
                markerEnd="url(#wms-flow-arrow)"
              />
              {/* Shop Floor 7100 -> MES GI (7100) */}
              <path
                d="M621,124 L621,144"
                fill="none"
                stroke="var(--color-warning)"
                strokeWidth="2"
                markerEnd="url(#wms-flow-arrow)"
              />
              {/* Shop Floor 7100 -> FIFO Traceability & Quota */}
              <path
                d="M722,74 L760,88"
                fill="none"
                stroke="var(--color-light-primary)"
                strokeWidth="2"
                markerEnd="url(#wms-flow-arrow-primary)"
              />
              {/* MES GI -> FIFO Traceability & Quota */}
              <path
                d="M722,198 L742,198 L742,136 L760,136"
                fill="none"
                stroke="var(--color-light-outline)"
                strokeWidth="1.8"
                markerEnd="url(#wms-flow-arrow)"
              />
              {/* Sales & Dispose -> Audit & Approval */}
              <path
                d="M722,324 L760,302"
                fill="none"
                stroke="var(--color-light-outline)"
                strokeWidth="1.8"
                markerEnd="url(#wms-flow-arrow)"
              />
              {/* Chamber -> Traceability PO/BL/AJU reference dashed line */}
              <path
                d="M462,36 L498,12 L744,12 L760,64"
                fill="none"
                stroke="var(--color-light-outline)"
                strokeWidth="1.5"
                strokeDasharray="5 4"
                markerEnd="url(#wms-flow-arrow)"
              />
              {/* Warehouse 8100 (Dust Pri & Sec) -> Traceability FIFO */}
              <path
                d="M462,364 L496,364 L496,392 L740,392 L740,162 L760,162"
                fill="none"
                stroke="var(--color-warning)"
                strokeWidth="1.8"
                strokeDasharray="4 3"
                markerEnd="url(#wms-flow-arrow)"
              />
              {/* Secondary NTM -> Traceability & Secondary Reports / AJU Audit */}
              <path
                d="M722,422 L748,422 L748,176 L760,176"
                fill="none"
                stroke="var(--color-light-primary)"
                strokeWidth="1.8"
                markerEnd="url(#wms-flow-arrow-primary)"
              />
              <path
                d="M722,446 L862,446 L862,364"
                fill="none"
                stroke="var(--color-light-secondary)"
                strokeWidth="1.8"
                markerEnd="url(#wms-flow-arrow)"
              />
              {/* MB51 Beginning Balance [ADMIN] -> SLOC Pools & Audit Trail */}
              <path
                d="M212,426 L363,426 L363,380"
                fill="none"
                stroke="var(--color-light-primary)"
                strokeWidth="1.8"
                strokeDasharray="4 3"
                markerEnd="url(#wms-flow-arrow-primary)"
              />
              <path
                d="M212,454 L244,454 L244,230 L260,230"
                fill="none"
                stroke="var(--color-light-outline)"
                strokeWidth="1.4"
                strokeDasharray="4 3"
                markerEnd="url(#wms-flow-arrow)"
              />
              <path
                d="M212,468 L480,468 L480,498 L912,498 L912,364"
                fill="none"
                stroke="var(--color-light-outline)"
                strokeWidth="1.4"
                strokeDasharray="5 4"
                markerEnd="url(#wms-flow-arrow)"
              />

              {/* Edge labels */}
              <text
                x="372"
                y="136"
                fontSize="9"
                fontFamily="var(--font-mono)"
                fill="var(--color-light-on-surface-variant)"
              >
                RE-CHAMBER
              </text>
              <text
                x="466"
                y="64"
                fontSize="9.5"
                fontFamily="var(--font-mono)"
                fill="var(--color-light-primary)"
              >
                SCAN / NON-SCAN
              </text>
              <text
                x="536"
                y="18"
                fontSize="9.5"
                fontFamily="var(--font-mono)"
                fill="var(--color-light-on-surface-variant)"
              >
                FIFO PO/BL/AJU · PPG LINK
              </text>
              <text
                x="532"
                y="388"
                fontSize="9"
                fontFamily="var(--font-mono)"
                fill="var(--color-warning)"
              >
                DUST SEC &amp; PRI 8100 → FIFO
              </text>
              <text
                x="232"
                y="442"
                fontSize="8.8"
                fontFamily="var(--font-mono)"
                fill="var(--color-light-primary)"
              >
                MB51 BEGIN BAL → SLOC
              </text>
              <text
                x="732"
                y="462"
                fontSize="9"
                fontFamily="var(--font-mono)"
                fill="var(--color-light-secondary)"
              >
                IT INV · GR/GI BOM · FIFO → AJU
              </text>

              {/* Interactive Nodes */}
              {SVG_NODES.map((node) => {
                const info = t.manual.nodes[node.id];
                const isSelected = selectedNode === node.id;
                const accent = toneAccentColor(node.tone);
                return (
                  <g
                    key={node.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedNode(node.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedNode(node.id);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    <rect
                      x={node.x}
                      y={node.y}
                      width={node.w}
                      height={node.h}
                      rx="8"
                      fill="var(--color-light-surface-container-lowest)"
                      stroke={isSelected ? accent : 'var(--color-light-outline-variant)'}
                      strokeWidth={isSelected ? 2.5 : 1.25}
                    />
                    <rect
                      x={node.x + 1}
                      y={node.y + 1}
                      width={node.w - 2}
                      height="5"
                      rx="3"
                      fill={accent}
                      opacity={isSelected ? 1 : 0.72}
                    />
                    <text
                      x={node.x + 12}
                      y={node.y + 24}
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="var(--font-mono)"
                      fill={accent}
                    >
                      {info.code}
                    </text>
                    <text
                      x={node.x + 12}
                      y={node.y + 42}
                      fontSize="12"
                      fontWeight="700"
                      fontFamily="var(--font-headline)"
                      fill="var(--color-light-on-surface)"
                    >
                      {info.shortLabel}
                    </text>
                    <text
                      x={node.x + 12}
                      y={node.y + 59}
                      fontSize="10"
                      fontFamily="var(--font-body)"
                      fill="var(--color-light-on-surface-variant)"
                    >
                      {info.targetPageLabel}
                    </text>
                    {node.id === 'inbound-sap' && (
                      <text
                        x={node.x + 12}
                        y={node.y + 76}
                        fontSize="9.2"
                        fontFamily="var(--font-mono)"
                        fill="var(--color-light-secondary)"
                      >
                        43-Col BZ · 29-Col GR · PPG
                      </text>
                    )}
                    {node.id === 'inbound-dust' && (
                      <text
                        x={node.x + 12}
                        y={node.y + 74}
                        fontSize="9.2"
                        fontFamily="var(--font-mono)"
                        fill="var(--color-warning)"
                      >
                        Sec Connect ↔ Pri 8100
                      </text>
                    )}
                    {node.id === 'mb51-init' && (
                      <text
                        x={node.x + 12}
                        y={node.y + 75}
                        fontSize="9.1"
                        fontFamily="var(--font-mono)"
                        fill="var(--color-light-primary)"
                      >
                        17-Col MB51 · SLOC Init [ADMIN]
                      </text>
                    )}
                    {node.id === 'chamber-storage' && (
                      <text
                        x={node.x + 12}
                        y={node.y + 80}
                        fontSize="9.5"
                        fontFamily="var(--font-mono)"
                        fill="var(--color-light-primary)"
                      >
                        6 Ch · Start/End · Block TM
                      </text>
                    )}
                    {node.id === 'warehouse-8000' && (
                      <text
                        x={node.x + 12}
                        y={node.y + 82}
                        fontSize="9.5"
                        fontFamily="var(--font-mono)"
                        fill="var(--color-success)"
                      >
                        SLOC 8000 · Non-Scan Ready
                      </text>
                    )}
                    {node.id === 'warehouse-8100' && (
                      <text
                        x={node.x + 12}
                        y={node.y + 86}
                        fontSize="9.5"
                        fontFamily="var(--font-mono)"
                        fill="var(--color-warning)"
                      >
                        SLOC 8100 · Dust Pri &amp; Sec
                      </text>
                    )}
                    {node.id === 'prod-7100' && (
                      <text
                        x={node.x + 12}
                        y={node.y + 80}
                        fontSize="9.5"
                        fontFamily="var(--font-mono)"
                        fill="var(--color-light-primary)"
                      >
                        21D·16D·18D·29D · List 7100
                      </text>
                    )}
                    {node.id === 'mes-gi-consume' && (
                      <text
                        x={node.x + 12}
                        y={node.y + 80}
                        fontSize="9.5"
                        fontFamily="var(--font-mono)"
                        fill="var(--color-warning)"
                      >
                        GOODS_ISSUE_MES (7100)
                      </text>
                    )}
                    {node.id === 'sales-dispose' && (
                      <text
                        x={node.x + 12}
                        y={node.y + 82}
                        fontSize="9.5"
                        fontFamily="var(--font-mono)"
                        fill="var(--color-light-secondary)"
                      >
                        Fumigation · Stuffing · Dust
                      </text>
                    )}
                    {node.id === 'secondary-ntm' && (
                      <text
                        x={node.x + 12}
                        y={node.y + 75}
                        fontSize="9.1"
                        fontFamily="var(--font-mono)"
                        fill="var(--color-light-secondary)"
                      >
                        FIFO · 62 FG / 30 Filter BOM
                      </text>
                    )}
                    {node.id === 'traceability' && (
                      <>
                        <text
                          x={node.x + 12}
                          y={node.y + 88}
                          fontSize="9.5"
                          fontFamily="var(--font-mono)"
                          fill="var(--color-light-primary)"
                        >
                          Primary ↔ Secondary FG
                        </text>
                        <text
                          x={node.x + 12}
                          y={node.y + 106}
                          fontSize="9.5"
                          fontFamily="var(--font-mono)"
                          fill="var(--color-light-on-surface-variant)"
                        >
                          Kuota FIFO + 2-Lv BOM [ADMIN]
                        </text>
                        <text
                          x={node.x + 12}
                          y={node.y + 124}
                          fontSize="9.2"
                          fontFamily="var(--font-mono)"
                          fill="var(--color-success)"
                        >
                          1-Cycle BOM · PO/BL &amp; AJU
                        </text>
                      </>
                    )}
                    {node.id === 'audit-void' && (
                      <>
                        <text
                          x={node.x + 12}
                          y={node.y + 92}
                          fontSize="9.5"
                          fontFamily="var(--font-mono)"
                          fill="var(--color-light-secondary)"
                        >
                          Pri &amp; Sec Approval · Dash
                        </text>
                        <text
                          x={node.x + 12}
                          y={node.y + 112}
                          fontSize="9.2"
                          fontFamily="var(--font-mono)"
                          fill="var(--color-light-on-surface-variant)"
                        >
                          MB51 · Excel · SAP/MES · Themes
                        </text>
                      </>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Quick node selector strip for keyboard/mobile accessibility */}
          <div className="flex flex-wrap gap-1.5">
            {SVG_NODES.map((n) => {
              const info = t.manual.nodes[n.id];
              const active = selectedNode === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedNode(n.id)}
                  className={`px-2.5 py-1.5 rounded-DEFAULT border font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                    active
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:bg-light-surface-container'
                  }`}
                >
                  {info.code} · {info.shortLabel}
                </button>
              );
            })}
          </div>
        </article>

        {/* Node Inspector (4 cols) */}
        <article className="lg:col-span-4 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-col gap-gutter-xs pb-gutter-sm border-b border-light-outline-variant">
            <span className="font-mono text-label-sm text-light-primary">
              {t.manual.inspectorHeading} · {activeNodeInfo.code}
            </span>
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {activeNodeInfo.title}
            </h3>
          </header>

          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.manual.inspectorPurpose}
            </span>
            <p className="font-body text-body-md text-light-on-surface">
              {activeNodeInfo.summary}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.manual.inspectorRules}
            </span>
            <ul className="flex flex-col gap-1.5">
              {activeNodeInfo.rules.map((rule, idx) => (
                <li
                  key={`${selectedNode}-rule-${idx}`}
                  className="flex items-start gap-2 font-body text-body-md text-light-on-surface"
                >
                  <CheckCircle2
                    className="w-4 h-4 text-success shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col gap-2">
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.manual.inspectorSloc}
              </span>
              <span className="font-mono text-mono-sm text-light-primary">
                {activeNodeInfo.slocImpact}
              </span>
            </div>
            <div className="flex flex-col gap-0.5 pt-2 border-t border-light-outline-variant/60">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {t.manual.inspectorRole}
              </span>
              <span className="font-label text-label-lg text-light-on-surface">
                {activeNodeInfo.roleAccess}
              </span>
            </div>
          </div>

          {canOpenTarget ? (
            <button
              type="button"
              onClick={() => onNavigate(targetPage)}
              className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
            >
              <span>{t.manual.openModule(activeNodeInfo.targetPageLabel)}</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant font-label text-label-sm">
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.manual.moduleLockedNote}</span>
            </div>
          )}
        </article>
      </section>

      {/* Section 2: Kapasitas Chamber 1-6 (Box C48 @ 200 kg) Reference Table (Primary Workspace Only) */}
      {!isSecondaryWorkspace && chamberOccupancy && (
      <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-sm overflow-hidden">
        <header className="px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-gutter-xs">
              <Warehouse className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.manual.capTitle}
              </h3>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.manual.capSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-xs">
            <span className="font-mono text-label-sm text-light-primary px-2.5 py-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant whitespace-nowrap">
              {t.manual.capBoxNote}
            </span>
            <button
              type="button"
              onClick={() => downloadChamberCapacityExcel(items, transactions)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.dashboard.chamberDownloadExcel}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadChamberCapacityCsv(items, transactions)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container transition-colors duration-state-change whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.dashboard.chamberDownloadCsv}</span>
            </button>
          </div>
        </header>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                <th className="px-gutter-lg py-3 font-label text-label-sm text-light-on-surface-variant">
                  {t.manual.capColChamber}
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.manual.capColMaxBox}
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.manual.capColPerBox}
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.manual.capColMaxKg}
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.manual.capColUsed}
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.manual.capColRemaining}
                </th>
                <th className="px-gutter-lg py-3 font-label text-label-sm text-light-on-surface-variant w-56">
                  {t.manual.capColUtil}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
              {CHAMBER_CODES.map((ch) => {
                const cap = CHAMBER_CAPACITIES[ch];
                const occ = chamberOccupancy[ch];
                return (
                  <tr
                    key={ch}
                    className="hover:bg-light-surface-container-low/60 transition-colors duration-state-change"
                  >
                    <td className="px-gutter-lg py-3 font-label text-label-lg text-light-on-surface">
                      {cap.label}
                    </td>
                    <td className="px-gutter-md py-3 text-right font-mono text-mono-sm tabular-nums">
                      {cap.maxBoxes.toLocaleString('id-ID')} box C48
                    </td>
                    <td className="px-gutter-md py-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
                      {C48_BOX_WEIGHT_KG} kg
                    </td>
                    <td className="px-gutter-md py-3 text-right font-mono text-mono-sm tabular-nums font-semibold">
                      {cap.maxKg.toLocaleString('id-ID')} kg
                    </td>
                    <td className="px-gutter-md py-3 text-right font-mono text-mono-sm tabular-nums text-light-primary">
                      {occ.usedKg.toLocaleString('id-ID')} kg ({occ.usedBoxesEq.toLocaleString('id-ID')} C48)
                    </td>
                    <td className="px-gutter-md py-3 text-right font-mono text-mono-sm tabular-nums">
                      {occ.remainingKg.toLocaleString('id-ID')} kg
                    </td>
                    <td className="px-gutter-lg py-3">
                      <div className="flex items-center gap-2">
                        <svg
                          viewBox="0 0 100 8"
                          preserveAspectRatio="none"
                          className="flex-1 h-2 rounded-sm bg-light-surface-container overflow-hidden"
                          aria-hidden="true"
                        >
                          <rect
                            x="0"
                            y="0"
                            width={Math.min(100, occ.occupancyPct)}
                            height="8"
                            rx="2"
                            fill={
                              occ.occupancyPct >= 90
                                ? 'var(--color-light-error)'
                                : occ.occupancyPct >= 75
                                ? 'var(--color-warning)'
                                : 'var(--color-light-primary)'
                            }
                          />
                        </svg>
                        <span className="font-mono text-label-sm tabular-nums w-12 text-right">
                          {occ.occupancyPct}%
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-light-surface-container-low border-t border-light-outline-variant font-label text-label-lg">
                <td className="px-gutter-lg py-3 text-light-on-surface">
                  {t.manual.capTotalLabel}
                </td>
                <td className="px-gutter-md py-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface">
                  {capacityTotals.totalMaxBoxes.toLocaleString('id-ID')} box C48
                </td>
                <td className="px-gutter-md py-3 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
                  {C48_BOX_WEIGHT_KG} kg
                </td>
                <td className="px-gutter-md py-3 text-right font-mono text-mono-sm tabular-nums text-light-primary">
                  {capacityTotals.totalMaxKg.toLocaleString('id-ID')} kg
                </td>
                <td className="px-gutter-md py-3 text-right font-mono text-mono-sm tabular-nums text-light-primary">
                  {capacityTotals.totalUsedKg.toLocaleString('id-ID')} kg (
                  {capacityTotals.totalUsedBoxes.toLocaleString('id-ID')} C48)
                </td>
                <td className="px-gutter-md py-3 text-right font-mono text-mono-sm tabular-nums">
                  {capacityTotals.totalRemainingKg.toLocaleString('id-ID')} kg
                </td>
                <td className="px-gutter-lg py-3 text-right font-mono text-label-sm tabular-nums text-light-primary">
                  {capacityTotals.pct}%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      )}

      {/* Section 3: Segmented Operational Manual & Reference Tabs */}
      <section className="flex flex-col gap-gutter-md">
        <div
          role="tablist"
          aria-label={t.manual.title}
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant w-fit"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sop'}
            onClick={() => setActiveTab('sop')}
            className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap shrink-0 ${
              activeTab === 'sop'
                ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t.manual.tabSop}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'barcode'}
            onClick={() => setActiveTab('barcode')}
            className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap shrink-0 ${
              activeTab === 'barcode'
                ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t.manual.tabBarcode}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'trace_rbac'}
            onClick={() => setActiveTab('trace_rbac')}
            className={`inline-flex items-center gap-gutter-xs px-4 py-2 rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap shrink-0 ${
              activeTab === 'trace_rbac'
                ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t.manual.tabTraceRbac}</span>
          </button>
        </div>

        {activeTab === 'sop' && (
          <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-col gap-0.5">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.manual.sopTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.manual.sopSubtitle}
              </p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              {t.manual.sopSteps.map((step) => (
                <article
                  key={step.stepNo}
                  className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-label-sm text-light-primary">
                      {step.stepNo}
                    </span>
                    <span className="font-mono text-label-sm text-light-on-surface-variant px-2 py-0.5 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant">
                      {step.badge}
                    </span>
                  </div>
                  <h4 className="font-headline text-title-md text-light-on-surface">
                    {step.title}
                  </h4>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {step.summary}
                  </p>
                  <ul className="flex flex-col gap-1 pt-2 border-t border-light-outline-variant/60">
                    {step.bullets.map((b, i) => (
                      <li
                        key={`${step.stepNo}-b-${i}`}
                        className="flex items-start gap-2 font-body text-body-md text-light-on-surface"
                      >
                        <span className="font-mono text-light-primary mt-0.5">•</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'barcode' && (
          <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex flex-col gap-0.5">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t.manual.barcodeTitle}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.manual.barcodeSubtitle}
              </p>
            </header>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <th className="px-gutter-lg py-3 font-label text-label-sm text-light-on-surface-variant">
                      {t.manual.barcodeColFormat}
                    </th>
                    <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant">
                      {t.manual.barcodeColSample}
                    </th>
                    <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant">
                      {t.manual.barcodeColSegments}
                    </th>
                    <th className="px-gutter-lg py-3 font-label text-label-sm text-light-on-surface-variant">
                      {t.manual.barcodeColTarget}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {t.manual.barcodeRows.map((row) => (
                    <tr
                      key={row.format}
                      className="hover:bg-light-surface-container-low/60 transition-colors duration-state-change"
                    >
                      <td className="px-gutter-lg py-3.5 font-label text-label-lg text-light-on-surface whitespace-nowrap">
                        {row.format}
                      </td>
                      <td className="px-gutter-md py-3.5 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                        {row.sample}
                      </td>
                      <td className="px-gutter-md py-3.5 font-mono text-mono-sm text-light-on-surface">
                        {row.segments}
                      </td>
                      <td className="px-gutter-lg py-3.5 font-body text-body-md text-light-on-surface-variant">
                        {row.target}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'trace_rbac' && (
          <div className="flex flex-col gap-gutter-lg">
            {/* Waste -> BOM -> FIFO Lot -> PO / AJU Chain */}
            <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
              <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-gutter-xs">
                    <Layers className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                    <h3 className="font-headline text-headline-md text-light-on-surface">
                      {t.manual.traceTitle}
                    </h3>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t.manual.traceSubtitle}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-warning-container text-on-warning-container border border-warning/25 font-label text-label-sm whitespace-nowrap">
                  <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.manual.bomSecretNote}</span>
                </span>
              </header>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-gutter-md">
                {t.manual.traceChain.map((node, i) => (
                  <div
                    key={node.step}
                    className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-1.5 relative"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-label-sm text-light-primary">
                        {node.step}
                      </span>
                      {i < t.manual.traceChain.length - 1 && (
                        <ArrowRight
                          className="w-4 h-4 text-light-outline hidden md:block"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <h4 className="font-headline text-title-md text-light-on-surface">
                      {node.title}
                    </h4>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      {node.desc}
                    </p>
                  </div>
                ))}
              </div>
            </article>

            {/* Secondary NTM Traceability Chain (Waste KG -> Supervisor UOM Conv -> FIFO Purchase GR / Orig Lot -> No. AJU) */}
            <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
              <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-gutter-xs">
                    <Layers className="w-4 h-4 text-light-secondary shrink-0" aria-hidden="true" />
                    <h3 className="font-headline text-headline-md text-light-on-surface">
                      {t.manual.ntmTraceTitle}
                    </h3>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t.manual.ntmTraceSubtitle}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary/10 text-light-primary border border-light-primary/25 font-label text-label-sm whitespace-nowrap">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.manual.ntmSupRuleNote}</span>
                </span>
              </header>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-gutter-md">
                {t.manual.ntmTraceChain.map((node, i) => (
                  <div
                    key={node.step}
                    className="rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-1.5 relative"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-label-sm text-light-secondary">
                        {node.step}
                      </span>
                      {i < t.manual.ntmTraceChain.length - 1 && (
                        <ArrowRight
                          className="w-4 h-4 text-light-outline hidden md:block"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <h4 className="font-headline text-title-md text-light-on-surface">
                      {node.title}
                    </h4>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      {node.desc}
                    </p>
                  </div>
                ))}
              </div>
            </article>

            {/* RBAC Matrix */}
            <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-sm overflow-hidden">
              <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex flex-col gap-0.5">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t.manual.rbacTitle}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.manual.rbacSubtitle}
                </p>
              </header>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <th className="px-gutter-lg py-3 font-label text-label-sm text-light-on-surface-variant">
                        {t.manual.rbacColFeature}
                      </th>
                      <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                        {t.manual.rbacColAdmin}
                      </th>
                      <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                        {t.manual.rbacColManager}
                      </th>
                      <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                        {t.manual.rbacColOperator}
                      </th>
                      <th className="px-gutter-lg py-3 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                        {t.manual.rbacColViewer}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                    {t.manual.rbacRows.map((row) => (
                      <tr
                        key={row.feature}
                        className="hover:bg-light-surface-container-low/60 transition-colors duration-state-change"
                      >
                        <td className="px-gutter-lg py-3 font-label text-label-lg text-light-on-surface">
                          {row.feature}
                        </td>
                        <td className="px-gutter-md py-3 text-success font-label text-label-sm">
                          {row.admin}
                        </td>
                        <td className="px-gutter-md py-3 text-light-primary font-label text-label-sm">
                          {row.manager}
                        </td>
                        <td className="px-gutter-md py-3 text-light-on-surface-variant">
                          {row.operator}
                        </td>
                        <td className="px-gutter-lg py-3 text-light-on-surface-variant">
                          {row.viewer}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          </div>
        )}
      </section>
    </>
  );
}
