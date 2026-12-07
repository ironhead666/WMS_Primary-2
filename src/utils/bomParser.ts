import { BomNodeType, CutragBomNode, WasteBomEntry } from '../types/wms';

export interface SapBomRow {
  Level: number;
  'Header material': string;
  'Component number': string;
  'Object description': string;
  'Comp. Qty (CUn)': number;
  'Component UoM': string;
}

export interface WasteHeaderBranchSummary {
  headerCode: string;
  headerDesc: string;
  wasteQtyPer100Kg: number;
  rawMaterialBaseKg: number;
  wasteRatePct: number;
  branchWeightPct: number;
  rawMaterialCount: number;
}

export interface WasteCodeBomSummary {
  wasteCode: string;
  wasteName: string;
  totalStdWastePer100Kg: number;
  totalRawMaterialBaseKg: number;
  overallWasteRatePct: number;
  rawMaterialCount: number;
  branches: WasteHeaderBranchSummary[];
}

export const CUTRAG_FG_CODE = '1000051968';
export const CUTRAG_FG_NAME = 'CUTRAG BLEND PRIMARY (1000051968)';
export const CUTRAG_BOM_BASE_KG = 100;

export const CUTRAG_SAP_BOM_ROWS: SapBomRow[] = [
  // Level 1 direct components & by-product (Header material = 1000051968, basis 100 kg Cutrag)
  { Level: 1, 'Header material': '1000051968', 'Component number': '1000026270', 'Object description': 'EXPANDED STEM;A;NONE;NONE', 'Comp. Qty (CUn)': 4.0, 'Component UoM': 'KG' },
  { Level: 1, 'Header material': '1000051968', 'Component number': '1000052067', 'Object description': 'EXPAND TOB.;ZG;31;PROCESSED;DIET IV;FOR', 'Comp. Qty (CUn)': 16.2, 'Component UoM': 'KG' },
  { Level: 1, 'Header material': '1000051968', 'Component number': '1000053850', 'Object description': 'MIXED CASING FLAVOR;X;FLAVORING;53', 'Comp. Qty (CUn)': 1.0, 'Component UoM': 'KG' },
  { Level: 1, 'Header material': '1000051968', 'Component number': '1000053846', 'Object description': 'MIX TOB;X;50(INA);53;LAMINA+TOAST;FOR MA', 'Comp. Qty (CUn)': 79.8, 'Component UoM': 'KG' },
  { Level: 1, 'Header material': '1000051968', 'Component number': '1000044055', 'Object description': 'LEAF TOB. CARTON BOX;C48;STANDARD;NEW;44', 'Comp. Qty (CUn)': 2.0, 'Component UoM': 'SET' },
  { Level: 1, 'Header material': '1000051968', 'Component number': '1000049786', 'Object description': 'PE FILM;OXY-LOW FILM;680;1900;80', 'Comp. Qty (CUn)': 1.25, 'Component UoM': 'SH' },
  { Level: 1, 'Header material': '1000051968', 'Component number': '1000053817', 'Object description': 'MIDSRC(SW)', 'Comp. Qty (CUn)': -0.1, 'Component UoM': 'KG' },

  // Explosion Level 1 -> Level 2: Header material 1000052067 (DIET Processed)
  { Level: 1, 'Header material': '', 'Component number': '1000052067', 'Object description': 'EXPAND TOB.;ZG;31;PROCESSED;DIET IV;FOR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '' },
  { Level: 2, 'Header material': '1000052067', 'Component number': '1000012651', 'Object description': 'FLAVOR PRODUCED;EXPANDED TOBACCO;EXPANDED', 'Comp. Qty (CUn)': 1.296, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000052067', 'Component number': '1000053856', 'Object description': 'EXPAND TOB.;ZG;31;NOT PROCESSED;DIET IV.', 'Comp. Qty (CUn)': 16.2, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000052067', 'Component number': '1000011303', 'Object description': 'FLAVOR&EXTRACT;ETC;LIQUEFIED CARBON DIOX', 'Comp. Qty (CUn)': 5.265, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000052067', 'Component number': '1000058337', 'Object description': 'MIDSCE', 'Comp. Qty (CUn)': -0.052, 'Component UoM': 'KG' },

  // Explosion Level 1 -> Level 2: Header material 1000053850 (Mixed Casing Flavor)
  { Level: 1, 'Header material': '', 'Component number': '1000053850', 'Object description': 'MIXED CASING FLAVOR;X;FLAVORING;53', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '' },
  { Level: 2, 'Header material': '1000053850', 'Component number': '1000011300', 'Object description': 'FLAVOR&EXTRACT;ETC;PROPYLENE GLYCOL;COMP', 'Comp. Qty (CUn)': 0.3, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053850', 'Component number': '1000011307', 'Object description': 'FLAVOR&EXTRACT;ETC;GLYCERIN;COMPANY SPEC', 'Comp. Qty (CUn)': 0.03, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053850', 'Component number': '1000024660', 'Object description': 'FLAVOR&EXTRACT;ETC;SWTFX 053.276;COMPANY', 'Comp. Qty (CUn)': 0.01, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053850', 'Component number': '1000014280', 'Object description': 'FLAVOR&EXTRACT;ETC;WATER;COMPANY SPEC', 'Comp. Qty (CUn)': 0.66, 'Component UoM': 'KG' },

  // Explosion Level 1 -> Level 2: Header material 1000053846 (Mix Tob Lamina + Toast)
  { Level: 1, 'Header material': '', 'Component number': '1000053846', 'Object description': 'MIX TOB;X;50(INA);53;LAMINA+TOAST;FOR MA', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000048889', 'Object description': 'FBRBAR', 'Comp. Qty (CUn)': 10.0, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000001245', 'Object description': 'FBRBRAO', 'Comp. Qty (CUn)': 4.0, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000001247', 'Object description': 'FBRCRAO', 'Comp. Qty (CUn)': 6.0, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000001198', 'Object description': 'FINCRO', 'Comp. Qty (CUn)': 4.0, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000001200', 'Object description': 'FITCAO', 'Comp. Qty (CUn)': 4.0, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000001208', 'Object description': 'FTZBDR', 'Comp. Qty (CUn)': 4.0, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000001158', 'Object description': 'OTRIZC', 'Comp. Qty (CUn)': 4.2, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000001148', 'Object description': 'OTRSMA', 'Comp. Qty (CUn)': 2.8, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000001154', 'Object description': 'OBGKRC', 'Comp. Qty (CUn)': 2.8, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000013792', 'Object description': 'PAPER TYPE;KT&G;PV4 (PAPER TYPE);139', 'Comp. Qty (CUn)': 18.0, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000053848', 'Object description': 'MIXED CASING FLAVOR;X;CASING_LAMINA;53', 'Comp. Qty (CUn)': 5.98, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000053812', 'Object description': 'TOAST;PROCESSED;X;50(INA);53;FOR MANUFAC', 'Comp. Qty (CUn)': 20.0, 'Component UoM': 'KG' },
  { Level: 2, 'Header material': '1000053846', 'Component number': '1000056426', 'Object description': 'MIDP2', 'Comp. Qty (CUn)': -0.25, 'Component UoM': 'KG' },

  // Explosion Level 3 -> Level 4: Header material 1000053984 (DIET IV Leaf Mix)
  { Level: 3, 'Header material': '', 'Component number': '1000053984', 'Object description': 'MIX TOB.;DIET IV;ZG;31;FOR EXPANDED;FOR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000001183', 'Object description': 'FPTBAO', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000001186', 'Object description': 'FPHADR', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000001191', 'Object description': 'FIMCRO', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000001192', 'Object description': 'FIMDVR', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000001195', 'Object description': 'FINBAH', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000001196', 'Object description': 'FIMBAR', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000001197', 'Object description': 'FINMDR', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000001209', 'Object description': 'FTZBER', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000001215', 'Object description': 'FZWADR', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000001249', 'Object description': 'FBRAER', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000001250', 'Object description': 'FBRAVR', 'Comp. Qty (CUn)': 1.62, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000021700', 'Object description': 'FZWBRO', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000021704', 'Object description': 'FZMDDO', 'Comp. Qty (CUn)': 0.81, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000021707', 'Object description': 'FITDVR', 'Comp. Qty (CUn)': 1.62, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000043361', 'Object description': 'FBDMRO', 'Comp. Qty (CUn)': 1.62, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000043362', 'Object description': 'FBDBAO', 'Comp. Qty (CUn)': 1.62, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000053984', 'Component number': '1000056426', 'Object description': 'MIDP2', 'Comp. Qty (CUn)': -0.121, 'Component UoM': 'KG' },

  // Explosion Level 3 -> Level 4: Header material 1000052069 (Toast Leaf Mix)
  { Level: 3, 'Header material': '', 'Component number': '1000052069', 'Object description': 'TOAST;NOT PROCESSED;EN;G;FOR MANUFACTURI', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000001221', 'Object description': 'BMWBRT', 'Comp. Qty (CUn)': 2.8, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000001222', 'Object description': 'BMWCGW', 'Comp. Qty (CUn)': 0.8, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000001224', 'Object description': 'BMWDAW', 'Comp. Qty (CUn)': 2.0, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000001227', 'Object description': 'BIHBAT', 'Comp. Qty (CUn)': 2.8, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000001228', 'Object description': 'BIHCAW', 'Comp. Qty (CUn)': 2.8, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000001236', 'Object description': 'BIVBGT', 'Comp. Qty (CUn)': 0.8, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000001237', 'Object description': 'BIVBRT', 'Comp. Qty (CUn)': 1.2, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000001238', 'Object description': 'BIVCRW', 'Comp. Qty (CUn)': 2.0, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000001239', 'Object description': 'BIVCDW', 'Comp. Qty (CUn)': 1.2, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000013154', 'Object description': 'BMWDDW', 'Comp. Qty (CUn)': 0.8, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000021907', 'Object description': 'BUGBRT', 'Comp. Qty (CUn)': 2.0, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000044607', 'Object description': 'BMZBRT', 'Comp. Qty (CUn)': 0.8, 'Component UoM': 'KG' },
  { Level: 4, 'Header material': '1000052069', 'Component number': '1000056426', 'Object description': 'MIDP2', 'Comp. Qty (CUn)': -0.15, 'Component UoM': 'KG' },
];

function normKey(key: string): string {
  return key.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getField(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const found = entries.find(([k]) => normKey(k) === cand);
    if (
      found &&
      found[1] !== undefined &&
      found[1] !== null &&
      String(found[1]).trim() !== ''
    ) {
      return String(found[1]).trim();
    }
  }
  return '';
}

function parseFlexNum(raw: string): number {
  if (!raw) return 0;
  let cleaned = raw.replace(/\s+/g, '');
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf('.') > cleaned.lastIndexOf(',')) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    }
  } else if (hasComma) {
    cleaned = cleaned.replace(',', '.');
  }
  const n = Number(cleaned);
  return Number.isNaN(n) ? 0 : n;
}

function normalizeShareRatios(entries: WasteBomEntry[]): WasteBomEntry[] {
  const groupTotals = new Map<string, number>();
  for (const entry of entries) {
    groupTotals.set(
      entry.wasteCode,
      (groupTotals.get(entry.wasteCode) ?? 0) + (entry.shareRatio > 0 ? entry.shareRatio : entry.bomQty)
    );
  }
  return entries.map((entry) => {
    const total = groupTotals.get(entry.wasteCode) ?? 0;
    const rawRatio =
      entry.shareRatio > 0
        ? total > 0
          ? entry.shareRatio / total
          : entry.shareRatio
        : total > 0
        ? entry.bomQty / total
        : 0;
    return {
      ...entry,
      shareRatio: Number(rawRatio.toFixed(6)),
    };
  });
}

function isFlavorOrCasingCode(code: string, desc: string): boolean {
  const d = desc.toUpperCase();
  return (
    d.includes('FLAVOR') ||
    d.includes('CASING') ||
    d.includes('EXTRACT') ||
    d.includes('PROPYLENE') ||
    d.includes('GLYCERIN') ||
    d.includes('LIQUEFIED CARBON') ||
    d.includes(';WATER;') ||
    code === '1000053850' ||
    code === '1000053848' ||
    code === '1000012651' ||
    code === '1000011303'
  );
}

function isLikelySemiProductDesc(desc: string): boolean {
  const d = desc.toUpperCase();
  return (
    d.includes('MIX TOB') ||
    d.includes('EXPAND TOB') ||
    d.includes('TOAST;PROCESSED') ||
    d.includes('TOAST;NOT PROCESSED') ||
    d.includes('SEMI')
  );
}

/**
 * Parses SAP CS12 multi-level BOM format (`Level`, `Header material`, `Component number`, `Object description`, `Comp. Qty (CUn)`, `Component UoM`)
 * into an ordered hierarchical tree normalized per 100 kg Cutrag.
 */
export function parseSapHierarchicalBom(
  rawRows: Record<string, unknown>[],
  fgCode = CUTRAG_FG_CODE,
  fgName = CUTRAG_FG_NAME,
  baseKg = CUTRAG_BOM_BASE_KG
): CutragBomNode[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];

  // Auto-detect Finished Good code from Level 1 non-header `Header material` if provided
  let detectedFgCode = fgCode;
  for (const row of rawRows) {
    const lvl = Math.round(parseFlexNum(getField(row, ['level', 'lvl', 'hierlevel', 'tingkat'])) || 0);
    const hdr = getField(row, ['headermaterial', 'header', 'parentmaterial']);
    const qty = parseFlexNum(getField(row, ['compqtycun', 'compqty', 'qtykg', 'bomqtykg', 'bomqty', 'qty']));
    if (lvl === 1 && hdr && qty !== 0) {
      detectedFgCode = hdr;
      break;
    }
  }
  const resolvedFgName =
    detectedFgCode === CUTRAG_FG_CODE
      ? fgName
      : `CUTRAG BLEND (${detectedFgCode})`;

  interface RawParsedNode {
    idx: number;
    level: number;
    code: string;
    desc: string;
    qty: number;
    uom: string;
    parentCode: string;
    parentDesc: string;
    isGroupHeader: boolean;
    isWaste: boolean;
  }

  const levelSummaryQty = new Map<string, number>();
  const descByCode = new Map<string, string>([[detectedFgCode, resolvedFgName]]);
  const activeHeaderByLevel = new Map<number, { code: string; desc: string }>();
  const staged: RawParsedNode[] = [];

  rawRows.forEach((row, idx) => {
    const levelRaw = getField(row, ['level', 'lvl', 'hierlevel', 'tingkat']);
    const explicitHeader = getField(row, [
      'headermaterial',
      'header',
      'parentmaterial',
      'parentcode',
    ]);
    const code = getField(row, [
      'componentnumber',
      'componentcode',
      'component',
      'material',
      'itemcode',
    ]);
    const desc = getField(row, [
      'objectdescription',
      'componentdesc',
      'materialdesc',
      'description',
      'desc',
      'itemname',
    ]);
    const qtyRaw = getField(row, [
      'compqtycun',
      'compqty',
      'qtykg',
      'bomqtykg',
      'bomqty',
      'qty',
    ]);
    const uom = getField(row, ['componentuom', 'uom', 'unit', 'satuan']).toUpperCase() || '';

    const level = Math.max(1, Math.round(parseFlexNum(levelRaw) || 1));
    if (!code && !desc) return;
    if (!levelRaw && !getField(row, ['componentnumber', 'compqtycun'])) {
      return;
    }

    if (code && desc && !descByCode.has(code)) {
      descByCode.set(code, desc);
    }

    const qty = parseFlexNum(qtyRaw);
    const isWaste =
      qty < 0 ||
      code.startsWith('1000053817') ||
      code.startsWith('1000058337') ||
      code.startsWith('1000056426') ||
      desc.toUpperCase().startsWith('MID');
    const isGroupHeader = qty === 0;

    if (qty > 0 && (uom === 'KG' || !uom)) {
      levelSummaryQty.set(code, qty);
    }

    // Clear stack levels >= current level
    for (const k of Array.from(activeHeaderByLevel.keys())) {
      if (k >= level) {
        activeHeaderByLevel.delete(k);
      }
    }

    // Resolve parent from explicit `Header material` column first, or fall back to level stack
    let parentCode = detectedFgCode;
    let parentDesc = resolvedFgName;
    if (!isGroupHeader && explicitHeader) {
      parentCode = explicitHeader;
      parentDesc = descByCode.get(explicitHeader) ?? explicitHeader;
    } else {
      const ancestorLevels = Array.from(activeHeaderByLevel.keys())
        .filter((l) => l < level)
        .sort((a, b) => b - a);
      if (ancestorLevels.length > 0) {
        const p = activeHeaderByLevel.get(ancestorLevels[0])!;
        parentCode = p.code;
        parentDesc = p.desc;
      }
    }

    if (isGroupHeader) {
      activeHeaderByLevel.set(level, { code, desc: desc || code });
    }

    staged.push({
      idx,
      level,
      code,
      desc: desc || code,
      qty,
      uom: uom || (isGroupHeader ? '-' : 'KG'),
      parentCode,
      parentDesc,
      isGroupHeader,
      isWaste,
    });
  });

  if (staged.length === 0) return [];

  // Calculate positive KG sum per parentCode to resolve parent weights for headers like 1000053984 / 1000052069
  const childKgSumByParent = new Map<string, number>();
  for (const node of staged) {
    if (!node.isGroupHeader && node.qty > 0 && node.uom === 'KG') {
      childKgSumByParent.set(
        node.parentCode,
        Number(((childKgSumByParent.get(node.parentCode) ?? 0) + node.qty).toFixed(4))
      );
    }
  }

  // Group headers set so semi-products at any level are classified accurately
  const groupHeaderCodes = new Set(
    staged.filter((n) => n.isGroupHeader).map((n) => n.code)
  );

  return staged.map((node) => {
    const parentBase =
      node.parentCode === detectedFgCode
        ? baseKg
        : levelSummaryQty.get(node.parentCode) ??
          childKgSumByParent.get(node.parentCode) ??
          baseKg;

    const effectiveHeaderQty = node.isGroupHeader
      ? levelSummaryQty.get(node.code) ?? childKgSumByParent.get(node.code) ?? 0
      : node.qty;

    const isPackaging = node.uom === 'SET' || node.uom === 'SH';
    const isSemiProduct =
      !node.isGroupHeader &&
      !node.isWaste &&
      !isPackaging &&
      !isFlavorOrCasingCode(node.code, node.desc) &&
      (groupHeaderCodes.has(node.code) || isLikelySemiProductDesc(node.desc));

    const nodeType: BomNodeType = node.isGroupHeader
      ? 'HEADER'
      : node.isWaste
      ? 'WASTE'
      : isPackaging
      ? 'PACKAGING'
      : isSemiProduct
      ? 'SEMI_PRODUCT'
      : 'RAW_MATERIAL';

    const ratioPer100KgPct =
      node.uom === 'KG' && baseKg > 0
        ? Number(((effectiveHeaderQty / baseKg) * 100).toFixed(3))
        : 0;

    const shareInParentPct =
      node.uom === 'KG' && parentBase > 0
        ? Number(((effectiveHeaderQty / parentBase) * 100).toFixed(2))
        : 0;

    return {
      id: `sap-node-${node.idx}-${node.level}-${node.code}`,
      fgCode: detectedFgCode,
      fgName: resolvedFgName,
      level: node.level,
      componentCode: node.code,
      description: node.desc,
      compQtyPer100Kg: node.isGroupHeader ? effectiveHeaderQty : node.qty,
      uom: node.uom,
      ratioPer100KgPct,
      shareInParentPct,
      parentCode: node.parentCode,
      parentDesc: descByCode.get(node.parentCode) ?? node.parentDesc,
      isGroupHeader: node.isGroupHeader,
      isWaste: node.isWaste,
      nodeType,
    };
  });
}

export const CUTRAG_HIERARCHICAL_BOM: CutragBomNode[] = parseSapHierarchicalBom(
  CUTRAG_SAP_BOM_ROWS as unknown as Record<string, unknown>[]
);

/**
 * Helper to recursively explode a Header material down to ONLY Raw Materials
 * (skipping semi-products, flavors/casings, CO2/water, and packaging).
 */
function buildRawMaterialCollector(nodes: CutragBomNode[]) {
  const headerCodes = new Set(
    nodes.filter((n) => n.isGroupHeader).map((n) => n.componentCode)
  );
  const childrenByParent = new Map<string, CutragBomNode[]>();
  const rawKgSumByHeader = new Map<string, number>();

  for (const n of nodes) {
    if (n.isGroupHeader) continue;
    if (!childrenByParent.has(n.parentCode)) {
      childrenByParent.set(n.parentCode, []);
    }
    childrenByParent.get(n.parentCode)!.push(n);
  }

  for (const hdrCode of headerCodes) {
    const rawChildren = (childrenByParent.get(hdrCode) ?? []).filter(
      (c) =>
        !c.isWaste &&
        c.compQtyPer100Kg > 0 &&
        c.uom === 'KG' &&
        !isFlavorOrCasingCode(c.componentCode, c.description) &&
        c.nodeType !== 'SEMI_PRODUCT'
    );
    const sum = rawChildren.reduce((s, c) => s + c.compQtyPer100Kg, 0);
    rawKgSumByHeader.set(hdrCode, Number(sum.toFixed(4)));
  }

  // Known SAP Cutrag semi-product bridges + dynamic fallback by level/qty match
  const findSemiBridge = (item: CutragBomNode): string | undefined => {
    if (headerCodes.has(item.componentCode)) return item.componentCode;
    if (item.componentCode === '1000053812') return '1000052069';
    if (item.componentCode === '1000053856') return '1000053984';
    if (item.nodeType === 'SEMI_PRODUCT') {
      // Match a deeper-level group header whose raw material sum equals this semi-product's KG
      const candidate = nodes.find(
        (h) =>
          h.isGroupHeader &&
          h.level > item.level &&
          Math.abs((rawKgSumByHeader.get(h.componentCode) ?? 0) - item.compQtyPer100Kg) <= 0.05
      );
      if (candidate) return candidate.componentCode;
    }
    return undefined;
  };

  const collectRawMaterials = (
    parentCode: string,
    includeSubHeaders = true,
    visited = new Set<string>()
  ): CutragBomNode[] => {
    if (visited.has(parentCode)) return [];
    visited.add(parentCode);
    const list = childrenByParent.get(parentCode) ?? [];
    const out: CutragBomNode[] = [];

    for (const item of list) {
      if (item.isWaste || item.compQtyPer100Kg <= 0 || item.uom !== 'KG') continue;
      if (isFlavorOrCasingCode(item.componentCode, item.description)) continue;

      const bridgeTarget = findSemiBridge(item);
      if (bridgeTarget) {
        if (includeSubHeaders) {
          out.push(...collectRawMaterials(bridgeTarget, true, visited));
        }
        // Semi-product itself is NEVER pushed into raw material denominator
        continue;
      }

      if (item.nodeType === 'SEMI_PRODUCT') {
        // Unexploded semi-product guard: exclude semi-product from raw-material ratio
        continue;
      }

      out.push(item);
    }
    return out;
  };

  return { childrenByParent, collectRawMaterials };
}

/**
 * Converts a parsed SAP CS12 hierarchical BOM (per 100 kg Cutrag) into WasteBomEntry rules
 * for every waste/by-product component (MIDSRC(SW), MIDSCE, MIDP2),
 * using ONLY underlying Raw Materials (excluding Semi-Products, Flavor/Casing, and Packaging).
 */
export function deriveWasteEntriesFromHierarchy(
  nodes: CutragBomNode[]
): WasteBomEntry[] {
  if (nodes.length === 0) return [];

  const fgCode = nodes[0]?.fgCode || CUTRAG_FG_CODE;
  const { collectRawMaterials } = buildRawMaterialCollector(nodes);

  const aggregated = new Map<
    string,
    {
      fgCode: string;
      fgName: string;
      wasteCode: string;
      wasteName: string;
      processName: string;
      sourceItemCode: string;
      sourceItemName: string;
      bomQty: number;
      weightedShare: number;
      level: number;
      parentCode: string;
    }
  >();

  const wasteNodes = nodes.filter((n) => n.isWaste && n.compQtyPer100Kg < 0);
  const totalAbsWasteByCode = new Map<string, number>();
  for (const w of wasteNodes) {
    totalAbsWasteByCode.set(
      w.componentCode,
      (totalAbsWasteByCode.get(w.componentCode) ?? 0) + Math.abs(w.compQtyPer100Kg)
    );
  }

  for (const w of wasteNodes) {
    const totalAbsForCode =
      totalAbsWasteByCode.get(w.componentCode) || Math.abs(w.compQtyPer100Kg);
    const branchWeight = Math.abs(w.compQtyPer100Kg) / totalAbsForCode;

    // For top FG or intermediate semi-product headers like 1000052067, explode down to raw leaves.
    // For headers that contain a semi-product WITH its own waste line (e.g. 1000053846 has 1000053812 TOAST),
    // only take direct raw materials under that header so TOAST isn't double-counted against Lamina's MIDP2.
    const rawLeaves =
      w.parentCode === fgCode
        ? collectRawMaterials(fgCode, true)
        : w.parentCode === '1000053846'
        ? collectRawMaterials('1000053846', false)
        : collectRawMaterials(w.parentCode, true);

    const leafSum = rawLeaves.reduce((s, l) => s + l.compQtyPer100Kg, 0);
    if (leafSum <= 0) continue;

    for (const leaf of rawLeaves) {
      const share = branchWeight * (leaf.compQtyPer100Kg / leafSum);
      const key = `${w.componentCode}::${leaf.componentCode}`;
      const existing = aggregated.get(key);
      if (existing) {
        existing.weightedShare += share;
      } else {
        aggregated.set(key, {
          fgCode: w.fgCode,
          fgName: w.fgName,
          wasteCode: w.componentCode,
          wasteName: w.description,
          processName:
            w.parentCode === fgCode
              ? `Cutrag Final Mixing (${fgCode})`
              : `${w.parentDesc} (${w.parentCode})`,
          sourceItemCode: leaf.componentCode,
          sourceItemName: leaf.description,
          bomQty: leaf.compQtyPer100Kg,
          weightedShare: share,
          level: leaf.level,
          parentCode: w.parentCode,
        });
      }
    }
  }

  const entries: WasteBomEntry[] = Array.from(aggregated.values()).map((item, idx) => ({
    id: `bom-sap-${idx}-${item.wasteCode}-${item.sourceItemCode}`,
    finishedGoodCode: item.fgCode,
    finishedGoodName: item.fgName,
    wasteCode: item.wasteCode,
    wasteName: item.wasteName,
    processName: item.processName,
    sourceItemCode: item.sourceItemCode,
    sourceItemName: item.sourceItemName,
    bomQty: Number(item.bomQty.toFixed(3)),
    shareRatio: Number(item.weightedShare.toFixed(6)),
    level: item.level,
    parentCode: item.parentCode,
    uom: 'KG',
    bomBaseKg: CUTRAG_BOM_BASE_KG,
    ratioPer100KgPct: Number(item.bomQty.toFixed(3)),
  }));

  return normalizeShareRatios(entries);
}

/**
 * Summarizes the 3 waste codes from the BOM hierarchy:
 * exact Header material source, Std Waste per 100 kg Cutrag, Raw Material base KG, and Waste Rate %.
 */
export function computeWasteCodeSummaries(
  nodes: CutragBomNode[],
  entries: WasteBomEntry[]
): WasteCodeBomSummary[] {
  if (nodes.length === 0) return [];
  const fgCode = nodes[0]?.fgCode || CUTRAG_FG_CODE;
  const { collectRawMaterials } = buildRawMaterialCollector(nodes);
  const wasteNodes = nodes.filter((n) => n.isWaste && n.compQtyPer100Kg < 0);

  const grouped = new Map<string, CutragBomNode[]>();
  for (const w of wasteNodes) {
    if (!grouped.has(w.componentCode)) grouped.set(w.componentCode, []);
    grouped.get(w.componentCode)!.push(w);
  }

  const summaries: WasteCodeBomSummary[] = [];
  for (const [wasteCode, wNodes] of grouped.entries()) {
    const totalAbsWaste = wNodes.reduce((s, w) => s + Math.abs(w.compQtyPer100Kg), 0);
    const branches: WasteHeaderBranchSummary[] = [];
    const distinctRawCodes = new Set<string>();
    let totalRawBase = 0;

    for (const w of wNodes) {
      const rawLeaves =
        w.parentCode === fgCode
          ? collectRawMaterials(fgCode, true)
          : w.parentCode === '1000053846'
          ? collectRawMaterials('1000053846', false)
          : collectRawMaterials(w.parentCode, true);

      const rawSum = rawLeaves.reduce((s, l) => s + l.compQtyPer100Kg, 0);
      rawLeaves.forEach((l) => distinctRawCodes.add(l.componentCode));
      totalRawBase += rawSum;

      const absWaste = Math.abs(w.compQtyPer100Kg);
      branches.push({
        headerCode: w.parentCode,
        headerDesc: w.parentDesc,
        wasteQtyPer100Kg: Number(absWaste.toFixed(3)),
        rawMaterialBaseKg: Number(rawSum.toFixed(3)),
        wasteRatePct: rawSum > 0 ? Number(((absWaste / rawSum) * 100).toFixed(3)) : 0,
        branchWeightPct:
          totalAbsWaste > 0 ? Number(((absWaste / totalAbsWaste) * 100).toFixed(2)) : 100,
        rawMaterialCount: rawLeaves.length,
      });
    }

    // For top-level FG or non-overlapping branches, totalRawBase is exact sum of raw materials involved
    const effectiveRawBase =
      wNodes.length === 1
        ? totalRawBase
        : entries
            .filter((e) => e.wasteCode === wasteCode)
            .reduce((s, e) => s + e.bomQty, 0);

    summaries.push({
      wasteCode,
      wasteName: wNodes[0].description,
      totalStdWastePer100Kg: Number(totalAbsWaste.toFixed(3)),
      totalRawMaterialBaseKg: Number(effectiveRawBase.toFixed(3)),
      overallWasteRatePct:
        effectiveRawBase > 0
          ? Number(((totalAbsWaste / effectiveRawBase) * 100).toFixed(3))
          : 0,
      rawMaterialCount: distinctRawCodes.size || entries.filter((e) => e.wasteCode === wasteCode).length,
      branches,
    });
  }

  return summaries;
}

export function parseBomWorkbookWithHierarchy(
  rawRows: Record<string, unknown>[]
): {
  entries: WasteBomEntry[];
  hierarchy: CutragBomNode[];
} {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return { entries: [], hierarchy: [] };
  }

  // Check if SAP CS12 hierarchical format (`Level`, `Header material`, `Component number`, `Comp. Qty (CUn)`)
  const firstRow = rawRows[0];
  const keys = Object.keys(firstRow).map(normKey);
  const looksLikeSapCs12 =
    (keys.includes('level') || keys.includes('headermaterial')) &&
    (keys.includes('componentnumber') || keys.includes('componentcode')) &&
    (keys.includes('compqtycun') || keys.includes('compqty') || keys.includes('qtykg'));

  if (looksLikeSapCs12) {
    const hierarchy = parseSapHierarchicalBom(rawRows);
    const derived = deriveWasteEntriesFromHierarchy(hierarchy);
    if (derived.length > 0 || hierarchy.length > 0) {
      return { entries: derived, hierarchy };
    }
  }

  // Fallback: flat Waste_Code -> Source_Item_Code format
  const flatEntries: WasteBomEntry[] = [];
  rawRows.forEach((row, idx) => {
    const wasteCode = getField(row, ['wastecode', 'kodewaste', 'parentwastecode']);
    const wasteName = getField(row, ['wastename', 'namawaste']);
    const sourceCode = getField(row, [
      'sourceitemcode',
      'sourcecode',
      'kodesource',
      'componentcode',
      'componentnumber',
    ]);
    const sourceName = getField(row, [
      'sourceitemname',
      'sourcename',
      'namasource',
      'componentdesc',
      'objectdescription',
    ]);
    const isWasteFlag = getField(row, ['iswaste']).toUpperCase();

    if (wasteCode && sourceCode && isWasteFlag !== 'Y') {
      const fgCode =
        getField(row, ['finishedgoodcode', 'fgcode', 'cutragcode']) || CUTRAG_FG_CODE;
      const fgName =
        getField(row, ['finishedgoodname', 'fgdesc', 'fgname']) || CUTRAG_FG_NAME;
      const processName =
        getField(row, ['processname', 'process', 'proses']) || 'Primary Blending';
      const qtyRaw = getField(row, [
        'qtyper100kg',
        'bomqtykg',
        'bomqty',
        'qtykg',
        'qty',
      ]);
      const shareRaw = getField(row, ['sharepct', 'share', 'shareratio']);
      const levelRaw = getField(row, ['level', 'lvl']);
      const parentCode = getField(row, ['parentcode', 'headermaterial']);
      const uom = getField(row, ['uom', 'componentuom']) || 'KG';
      const bomQty = parseFlexNum(qtyRaw);
      const shareNum = parseFlexNum(shareRaw.replace('%', ''));
      const shareRatio =
        shareNum > 0 ? (shareNum > 1 ? shareNum / 100 : shareNum) : 0;

      flatEntries.push({
        id: `bom-flat-${idx}-${wasteCode}-${sourceCode}`,
        finishedGoodCode: fgCode,
        finishedGoodName: fgName,
        wasteCode,
        wasteName: wasteName || wasteCode,
        processName,
        sourceItemCode: sourceCode,
        sourceItemName: sourceName || sourceCode,
        bomQty: bomQty > 0 ? bomQty : shareRatio > 0 ? shareRatio * 100 : 1,
        shareRatio,
        level: levelRaw ? Math.round(parseFlexNum(levelRaw)) : undefined,
        parentCode: parentCode || undefined,
        uom,
        bomBaseKg: CUTRAG_BOM_BASE_KG,
        ratioPer100KgPct: bomQty > 0 ? Number(bomQty.toFixed(3)) : undefined,
      });
    }
  });

  if (flatEntries.length > 0) {
    return { entries: normalizeShareRatios(flatEntries), hierarchy: [] };
  }

  return { entries: [], hierarchy: [] };
}

export function parseBomWorkbook(rawRows: Record<string, unknown>[]): WasteBomEntry[] {
  return parseBomWorkbookWithHierarchy(rawRows).entries;
}
