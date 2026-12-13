import * as XLSX from 'xlsx';
import { BomNodeType, CutragBomNode, WasteBomEntry } from '../types/wms';

export interface SapBomRow {
  Level: number;
  'Header material': string;
  'Component number': string;
  'Object description': string;
  'Comp. Qty (CUn)': number;
  'Component UoM': string;
}

export interface SapCs12BomRow {
  Level: number;
  'Item Number': string;
  'Component number': string;
  'Object description': string;
  'Comp. Qty (CUn)': number;
  'Component UoM': string;
  'Assembly indicator': string;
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

export const SECONDARY_10000214A0_FG_CODE = '10000214A0';
export const SECONDARY_10000214A0_FG_NAME = 'ESSE LIGHTS INA 20CIG (10000214A0)';

export const SECONDARY_WITH_PRIMARY_10000214A0_ROWS: SapCs12BomRow[] = [
  // Level 1: Secondary Finish Good 10000214A0 (Cut Rag, Filter, Paper, NTM, Maker & Packer Wastes)
  { Level: 1, 'Item Number': '0010', 'Component number': '1000024789', 'Object description': 'CUT-RAG;ESSE B;13;3B;4;GENERAL;AN', 'Comp. Qty (CUn)': 375.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0011', 'Component number': '1000051974', 'Object description': 'CUTRAG;X;12.7;3A(INA);61(INA);GENERAL;AN', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },
  { Level: 1, 'Item Number': '0020', 'Component number': '1000048030', 'Object description': 'CIG. PAPER;WOOD;WOOD VERGE;35;19;6000', 'Comp. Qty (CUn)': 11.67, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0030', 'Component number': '1000052060', 'Object description': 'FILTER;NON FLAVORED;MONO(NORMAL);EU(TF);', 'Comp. Qty (CUn)': 250.0, 'Component UoM': 'KST', 'Assembly indicator': 'Yes' },
  { Level: 1, 'Item Number': '0040', 'Component number': '1000046422', 'Object description': 'TIP PAPER;70;N;Z;0;TF_BMJ;ESSE LIGHT [IN', 'Comp. Qty (CUn)': 3.17, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0050', 'Component number': '1000053817', 'Object description': 'MIDSRC(SW)', 'Comp. Qty (CUn)': -1.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0070', 'Component number': '1000026764', 'Object description': 'IN.LINER;FOIL;SILVER DOVE;ALL PRODUCT SS', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0071', 'Component number': '1000052929', 'Object description': 'IN.LINER;FOIL;SILVER DOVE;ALL PRODUCT SS', 'Comp. Qty (CUn)': 5.68, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0080', 'Component number': '1000047477', 'Object description': 'IN. FRAME;99 SS_RECT;ESSE L(INA_LOCAL);N', 'Comp. Qty (CUn)': 2.62, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0090', 'Component number': '1000028915', 'Object description': 'HARD PACK;INA_100SS(20CIG.);ESSE LIGHTS;', 'Comp. Qty (CUn)': 50.0, 'Component UoM': 'KSH', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0100', 'Component number': '1000024572', 'Object description': 'OPP FILM;FOR PACK;CONTRACTIVE TYPE;121;4', 'Comp. Qty (CUn)': 1.69, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0110', 'Component number': '1000055957', 'Object description': 'TEAR TAPE;FOR SOFT/HARD PACK;PRINTED;2;5', 'Comp. Qty (CUn)': 0.135, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0120', 'Component number': '1000028919', 'Object description': 'HARD CARTON;INA_100SS(20CIG.);ESSE LIGHT', 'Comp. Qty (CUn)': 5.0, 'Component UoM': 'KSH', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0130', 'Component number': '1000024564', 'Object description': 'OPP FILM;FOR CARTON;CONTRACTIVE TYPE;330', 'Comp. Qty (CUn)': 0.457, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0140', 'Component number': '1000056267', 'Object description': 'TEAR TAPE;FOR CARTON;PRINTED;2;12000;38;', 'Comp. Qty (CUn)': 0.102, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0150', 'Component number': '1000028896', 'Object description': 'PE FILM;PE FILM;650;1000;40', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0151', 'Component number': '1000008947', 'Object description': 'PE FILM;PE FILM;650;1000;40', 'Comp. Qty (CUn)': 0.17, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0160', 'Component number': '1000048141', 'Object description': 'BOX;BROWN;530;278;290;N;ESSE LIGHT(INA_L', 'Comp. Qty (CUn)': 100.0, 'Component UoM': 'SH', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0170', 'Component number': '1000008831', 'Object description': 'ADHESIVE TAPE;GENERAL/EXPORT;NEW CI;BROW', 'Comp. Qty (CUn)': 0.261, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0180', 'Component number': '1000041713', 'Object description': 'ADHESIVE;FOR CIG. PAPER(SKM)_INA;EVA;VIS', 'Comp. Qty (CUn)': 2.202, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0190', 'Component number': '1000046817', 'Object description': 'ADHESIVE;FOR TIPPING PAPER(SKM)_INA;EVA;', 'Comp. Qty (CUn)': 3.19, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0200', 'Component number': '1000028999', 'Object description': 'ADHESIVE;HARD PACK_GENERAL;EVA;VIS260-32', 'Comp. Qty (CUn)': 3.432, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0210', 'Component number': '1000045088', 'Object description': 'HOT MELT;SLAT_CORRUGATED BOX;HOT MELT;VI', 'Comp. Qty (CUn)': 0.69, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0220', 'Component number': '1000056458', 'Object description': 'WASTE_CIG. PAPER_MAKER', 'Comp. Qty (CUn)': -0.3, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0230', 'Component number': '1000056449', 'Object description': 'WASTE_TIP. PAPER_MAKER;-;-;-;NOT FIXED', 'Comp. Qty (CUn)': -0.16, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0240', 'Component number': '1000056454', 'Object description': 'WASTE_CIG. AVAL_RECLAIM', 'Comp. Qty (CUn)': -0.5, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0250', 'Component number': '1000056584', 'Object description': 'WASTE_FILTER ROD_MAKER;-;0', 'Comp. Qty (CUn)': -0.5, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0260', 'Component number': '1000056426', 'Object description': 'MIDP2', 'Comp. Qty (CUn)': -0.5, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0270', 'Component number': '1000056453', 'Object description': 'WASTE INNER LINER PACKER;-;-;GENERAL', 'Comp. Qty (CUn)': -0.22, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0280', 'Component number': '1000056452', 'Object description': 'WASTE INNER FRAME PACKER;-;-;0', 'Comp. Qty (CUn)': -0.36, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0290', 'Component number': '1000056580', 'Object description': ';WASTE_BLANK-PACK_PACKER;-;-;-;-;-;0;NOT', 'Comp. Qty (CUn)': -0.5, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0300', 'Component number': '1000056459', 'Object description': 'WASTE_CIGARETTE PACK_PACKER', 'Comp. Qty (CUn)': -3.19, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0310', 'Component number': '1000056582', 'Object description': 'WASTE OPP PLASTIC PACKER;-;NOT FIXED;-', 'Comp. Qty (CUn)': -0.15, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0320', 'Component number': '1000056585', 'Object description': ';WASTE_CARTON_BLANK_PACKER;-;-;-;-;-;0', 'Comp. Qty (CUn)': -0.38, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 1, 'Item Number': '0330', 'Component number': '1000056579', 'Object description': 'WASTE SHIPPNG CASE PACKER;-;-;-;-', 'Comp. Qty (CUn)': -1.56, 'Component UoM': 'KG', 'Assembly indicator': 'No' },

  // Level 1 -> Level 2: Primary Cutrag 1000051974
  { Level: 1, 'Item Number': '', 'Component number': '1000051974', 'Object description': 'CUTRAG;X;12.7;3A(INA);61(INA);GENERAL;AN', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0010', 'Component number': '1000026270', 'Object description': 'EXPANDED STEM;A;NONE;NONE', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0020', 'Component number': '1000052067', 'Object description': 'EXPAND TOB.;ZG;31;PROCESSED;DIET IV;FOR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },
  { Level: 2, 'Item Number': '0030', 'Component number': '1000053834', 'Object description': 'MIXED CASING FLAVOR;X;FLAVORING;61', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },
  { Level: 2, 'Item Number': '0040', 'Component number': '1000053831', 'Object description': 'MIX TOB;X;3A(INA);61;LAMINA+TOAST;FOR MA', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },
  { Level: 2, 'Item Number': '0050', 'Component number': '1000044055', 'Object description': 'LEAF TOB. CARTON BOX;C48;STANDARD;NEW;44', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'SET', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0060', 'Component number': '1000049786', 'Object description': 'PE FILM;OXY-LOW FILM;680;1900;80', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'SH', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0070', 'Component number': '1000053817', 'Object description': 'MIDSRC(SW)', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },

  // Level 1 -> Level 2: Filter 1000052060
  { Level: 1, 'Item Number': '', 'Component number': '1000052060', 'Object description': 'FILTER;NON FLAVORED;MONO(NORMAL);EU(TF);', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0010', 'Component number': '1000020232', 'Object description': 'TOW(TF);6.0/17K;17000;6.0;0;GENERAL', 'Comp. Qty (CUn)': 73.85, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0020', 'Component number': '1000051931', 'Object description': 'FILTER WRAPPING PAPE;NON POROUS;0;19;600', 'Comp. Qty (CUn)': 5.0, 'Component UoM': 'RL', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0030', 'Component number': '1000045238', 'Object description': 'TRIACETIN;TA(TRIACETIN)', 'Comp. Qty (CUn)': 9.883, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0040', 'Component number': '1000049436', 'Object description': 'HOT MELT;GALA TYPE_FILTER;EVA;VISCOSITY', 'Comp. Qty (CUn)': 0.343, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0050', 'Component number': '1000046817', 'Object description': 'ADHESIVE;FOR TIPPING PAPER(SKM)_INA;EVA;', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0051', 'Component number': '1000054949', 'Object description': 'ADHESIVE;FILTER_WATER BASED EVA;EVA;VIS', 'Comp. Qty (CUn)': 0.903, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0060', 'Component number': '1000049430', 'Object description': 'BOX;BROWN;616;357;124;N;NON COATED 120MM', 'Comp. Qty (CUn)': 29.516, 'Component UoM': 'SH', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0070', 'Component number': '1000056456', 'Object description': 'WASTE TOW FILTER PRODUCTION;-;-;-;-;GENE', 'Comp. Qty (CUn)': -0.5, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0080', 'Component number': '1000056457', 'Object description': 'WASTE PLUG WRAP FILTER PRODUCTION;-;-;-;', 'Comp. Qty (CUn)': -0.5, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0090', 'Component number': '1000056455', 'Object description': 'WASTE CAPSULE FILTER PROD;-;-;BLACK;-', 'Comp. Qty (CUn)': -0.5, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0100', 'Component number': '1000056583', 'Object description': 'WASTE_ROD FILTER PROD;-;0', 'Comp. Qty (CUn)': -0.02, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 2, 'Item Number': '0110', 'Component number': '1000056581', 'Object description': 'WASTE_PROD_TRAY;-;-;-;NOT FIXED;-', 'Comp. Qty (CUn)': -0.5, 'Component UoM': 'KG', 'Assembly indicator': 'No' },

  // Level 2 -> Level 3: Expand Tob DIET IV 1000052067
  { Level: 2, 'Item Number': '', 'Component number': '1000052067', 'Object description': 'EXPAND TOB.;ZG;31;PROCESSED;DIET IV;FOR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0010', 'Component number': '1000012651', 'Object description': 'FLAVOR PRODUCED;EXPANDED TOBACCO;EXPANED', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },
  { Level: 3, 'Item Number': '0020', 'Component number': '1000053856', 'Object description': 'EXPAND TOB.;ZG;31;NOT PROCESSED;DIET IV.', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },
  { Level: 3, 'Item Number': '0030', 'Component number': '1000011303', 'Object description': 'FLAVOR&EXTRACT;ETC;LIQUEFIED CARBON DIOX', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0040', 'Component number': '1000058337', 'Object description': 'MIDSCE', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },

  // Level 2 -> Level 3: Mixed Casing Flavor 1000053834
  { Level: 2, 'Item Number': '', 'Component number': '1000053834', 'Object description': 'MIXED CASING FLAVOR;X;FLAVORING;61', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0010', 'Component number': '1000024662', 'Object description': 'FLAVOR&EXTRACT;ETC;FTF 053.290;COMPANY S', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0020', 'Component number': '1000011300', 'Object description': 'FLAVOR&EXTRACT;ETC;PROPYLENE GLYCOL;COMP', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0030', 'Component number': '1000011307', 'Object description': 'FLAVOR&EXTRACT;ETC;GLYCERIN;COMPANY SPEC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0040', 'Component number': '1000011311', 'Object description': 'FLAVOR&EXTRACT;ETC;ETHYL ALCOHOL;COMPANY', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0050', 'Component number': '1000011315', 'Object description': 'FLAVOR&EXTRACT;ETC;L-MENTHOL(SINGAPORE A', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0060', 'Component number': '1000014280', 'Object description': 'FLAVOR&EXTRACT;ETC;WATER;COMPANY SPEC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },

  // Level 2 -> Level 3: Mix Tob Lamina+Toast 1000053831
  { Level: 2, 'Item Number': '', 'Component number': '1000053831', 'Object description': 'MIX TOB;X;3A(INA);61;LAMINA+TOAST;FOR MA', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0010', 'Component number': '1000001249', 'Object description': 'FBRAER', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0020', 'Component number': '1000001245', 'Object description': 'FBRBRAO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0030', 'Component number': '1000001198', 'Object description': 'FINCRO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0040', 'Component number': '1000001202', 'Object description': 'FISBAO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0050', 'Component number': '1000001200', 'Object description': 'FITCAO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0060', 'Component number': '1000001208', 'Object description': 'FTZBDR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0070', 'Component number': '1000001210', 'Object description': 'FTZCGO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0080', 'Component number': '1000021701', 'Object description': 'FZWCRO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0090', 'Component number': '1000001254', 'Object description': 'OTHPRK', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0100', 'Component number': '1000001253', 'Object description': 'OTHPRA', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0110', 'Component number': '1000001159', 'Object description': 'OIDMDV', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0120', 'Component number': '1000013792', 'Object description': 'PAPER TYPE;KT&G;PV4 (PAPER TYPE);139', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 3, 'Item Number': '0130', 'Component number': '1000053835', 'Object description': 'MIXED CASING FLAVOR;X;CASING_LAMINA;61', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },
  { Level: 3, 'Item Number': '0140', 'Component number': '1000053819', 'Object description': 'TOAST;PROCESSED;X;3A(INA);61;FOR MANUFAC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },
  { Level: 3, 'Item Number': '0150', 'Component number': '1000056426', 'Object description': 'MIDP2', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },

  // Level 3 -> Level 4: Flavor Produced Expanded Tobacco 1000012651
  { Level: 3, 'Item Number': '', 'Component number': '1000012651', 'Object description': 'FLAVOR PRODUCED;EXPANDED TOBACCO;EXPANED', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 4, 'Item Number': '0010', 'Component number': '1000011300', 'Object description': 'FLAVOR&EXTRACT;ETC;PROPYLENE GLYCOL;COMP', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 4, 'Item Number': '0020', 'Component number': '1000011307', 'Object description': 'FLAVOR&EXTRACT;ETC;GLYCERIN;COMPANY SPEC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 4, 'Item Number': '0030', 'Component number': '1000014280', 'Object description': 'FLAVOR&EXTRACT;ETC;WATER;COMPANY SPEC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },

  // Level 3 -> Level 4: Expand Tob Not Processed 1000053856
  { Level: 3, 'Item Number': '', 'Component number': '1000053856', 'Object description': 'EXPAND TOB.;ZG;31;NOT PROCESSED;DIET IV.', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 4, 'Item Number': '0010', 'Component number': '1000053984', 'Object description': 'MIX TOB.;DIET IV;ZG;31;FOR EXPANDED;FOR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },

  // Level 3 -> Level 4: Casing Lamina 1000053835
  { Level: 3, 'Item Number': '', 'Component number': '1000053835', 'Object description': 'MIXED CASING FLAVOR;X;CASING_LAMINA;61', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 4, 'Item Number': '0010', 'Component number': '1000011300', 'Object description': 'FLAVOR&EXTRACT;ETC;PROPYLENE GLYCOL;COMP', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 4, 'Item Number': '0020', 'Component number': '1000011307', 'Object description': 'FLAVOR&EXTRACT;ETC;GLYCERIN;COMPANY SPEC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 4, 'Item Number': '0030', 'Component number': '1000011325', 'Object description': 'FLAVOR&EXTRACT;ETC;INVERT SUGAR;COMPANY', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 4, 'Item Number': '0040', 'Component number': '1000014280', 'Object description': 'FLAVOR&EXTRACT;ETC;WATER;COMPANY SPEC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },

  // Level 3 -> Level 4: Toast Processed 1000053819
  { Level: 3, 'Item Number': '', 'Component number': '1000053819', 'Object description': 'TOAST;PROCESSED;X;3A(INA);61;FOR MANUFAC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 4, 'Item Number': '0010', 'Component number': '1000052069', 'Object description': 'TOAST;NOT PROCESSED;EN;G;FOR MANUFACTURI', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },
  { Level: 4, 'Item Number': '0020', 'Component number': '1000053836', 'Object description': 'FLAVOR PRODUCED;X;TOAST CASING(1ST);61', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },
  { Level: 4, 'Item Number': '0030', 'Component number': '1000053839', 'Object description': 'FLAVOR PRODUCED;X;TOAST CASING(2ND);61', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'Yes' },

  // Level 4 -> Level 5: Mix Tob DIET IV Leaf Mix 1000053984
  { Level: 4, 'Item Number': '', 'Component number': '1000053984', 'Object description': 'MIX TOB.;DIET IV;ZG;31;FOR EXPANDED;FOR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0010', 'Component number': '1000001183', 'Object description': 'FPTBAO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0020', 'Component number': '1000001186', 'Object description': 'FPHADR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0030', 'Component number': '1000001191', 'Object description': 'FIMCRO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0040', 'Component number': '1000001192', 'Object description': 'FIMDVR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0050', 'Component number': '1000001195', 'Object description': 'FINBAH', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0060', 'Component number': '1000001196', 'Object description': 'FIMBAR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0070', 'Component number': '1000001197', 'Object description': 'FINMDR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0080', 'Component number': '1000001209', 'Object description': 'FTZBER', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0090', 'Component number': '1000001215', 'Object description': 'FZWADR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0100', 'Component number': '1000001249', 'Object description': 'FBRAER', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0110', 'Component number': '1000001250', 'Object description': 'FBRAVR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0120', 'Component number': '1000021700', 'Object description': 'FZWBRO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0130', 'Component number': '1000021704', 'Object description': 'FZMDDO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0140', 'Component number': '1000021707', 'Object description': 'FITDVR', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0150', 'Component number': '1000043361', 'Object description': 'FBDMRO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0160', 'Component number': '1000043362', 'Object description': 'FBDBAO', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0170', 'Component number': '1000056426', 'Object description': 'MIDP2', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },

  // Level 4 -> Level 5: Toast Not Processed Leaf Mix 1000052069
  { Level: 4, 'Item Number': '', 'Component number': '1000052069', 'Object description': 'TOAST;NOT PROCESSED;EN;G;FOR MANUFACTURI', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0010', 'Component number': '1000001221', 'Object description': 'BMWBRT', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0020', 'Component number': '1000001222', 'Object description': 'BMWCGW', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0030', 'Component number': '1000001224', 'Object description': 'BMWDAW', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0040', 'Component number': '1000001227', 'Object description': 'BIHBAT', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0050', 'Component number': '1000001228', 'Object description': 'BIHCAW', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0060', 'Component number': '1000001236', 'Object description': 'BIVBGT', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0070', 'Component number': '1000001237', 'Object description': 'BIVBRT', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0080', 'Component number': '1000001238', 'Object description': 'BIVCRW', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0090', 'Component number': '1000001239', 'Object description': 'BIVCDW', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0100', 'Component number': '1000013154', 'Object description': 'BMWDDW', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0110', 'Component number': '1000021907', 'Object description': 'BUGBRT', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0120', 'Component number': '1000044607', 'Object description': 'BMZBRT', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0130', 'Component number': '1000056426', 'Object description': 'MIDP2', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },

  // Level 4 -> Level 5: Toast Casing 1st 1000053836
  { Level: 4, 'Item Number': '', 'Component number': '1000053836', 'Object description': 'FLAVOR PRODUCED;X;TOAST CASING(1ST);61', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0010', 'Component number': '1000018420', 'Object description': 'FLAVOR&EXTRACT;ETC;LIQUORICEXT 0371;COMP', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0020', 'Component number': '1000011307', 'Object description': 'FLAVOR&EXTRACT;ETC;GLYCERIN;COMPANY SPEC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0030', 'Component number': '1000011325', 'Object description': 'FLAVOR&EXTRACT;ETC;INVERT SUGAR;COMPANY', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0040', 'Component number': '1000020114', 'Object description': "FLAVOR&EXTRACT;ETC;ST. JOHN'S BREAD EXT.", 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0050', 'Component number': '1000011346', 'Object description': 'FLAVOR&EXTRACT;ETC;COCOA POWDER;COMPANY', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0060', 'Component number': '1000014280', 'Object description': 'FLAVOR&EXTRACT;ETC;WATER;COMPANY SPEC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },

  // Level 4 -> Level 5: Toast Casing 2nd 1000053839
  { Level: 4, 'Item Number': '', 'Component number': '1000053839', 'Object description': 'FLAVOR PRODUCED;X;TOAST CASING(2ND);61', 'Comp. Qty (CUn)': 0.0, 'Component UoM': '', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0010', 'Component number': '1000024120', 'Object description': 'FLAVOR&EXTRACT;ETC;BUTC 1007947;COMPANY', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0020', 'Component number': '1000011300', 'Object description': 'FLAVOR&EXTRACT;ETC;PROPYLENE GLYCOL;COMP', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0030', 'Component number': '1000011305', 'Object description': 'FLAVOR&EXTRACT;ETC;CITRIC ACID;COMPANY S', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0040', 'Component number': '1000011307', 'Object description': 'FLAVOR&EXTRACT;ETC;GLYCERIN;COMPANY SPEC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0050', 'Component number': '1000011325', 'Object description': 'FLAVOR&EXTRACT;ETC;INVERT SUGAR;COMPANY', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
  { Level: 5, 'Item Number': '0060', 'Component number': '1000014280', 'Object description': 'FLAVOR&EXTRACT;ETC;WATER;COMPANY SPEC', 'Comp. Qty (CUn)': 0.0, 'Component UoM': 'KG', 'Assembly indicator': 'No' },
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
  baseKg = CUTRAG_BOM_BASE_KG,
  forceExplicitFg = false
): CutragBomNode[] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];

  const hasItemNumberCol = rawRows.some((row) =>
    Object.keys(row).some((k) => normKey(k) === 'itemnumber')
  );

  // Auto-detect Finished Good code from Level 1 non-header `Header material` / `FG_Code` or known Secondary FG components
  let detectedFgCode = fgCode;
  let detectedFgName = fgName;
  let foundExplicitFg = false;
  if (!forceExplicitFg) {
    for (const row of rawRows) {
      const explicitFg = getField(row, ['fgcode', 'finishedgoodcode', 'finishproductcode']);
      const explicitFgName = getField(row, ['fgname', 'finishedgoodname', 'finishproductname']);
      if (explicitFg) {
        detectedFgCode = explicitFg;
        if (explicitFgName) detectedFgName = explicitFgName;
        foundExplicitFg = true;
        break;
      }
      const lvl = Math.round(parseFlexNum(getField(row, ['level', 'lvl', 'hierlevel', 'tingkat'])) || 0);
      const hdr = getField(row, ['headermaterial', 'header', 'parentmaterial']);
      const qty = parseFlexNum(getField(row, ['compqtycun', 'compqty', 'qtykg', 'bomqtykg', 'bomqty', 'qty']));
      if (lvl === 1 && hdr && qty !== 0) {
        detectedFgCode = hdr;
        foundExplicitFg = true;
        break;
      }
    }
    if (!foundExplicitFg && fgCode === CUTRAG_FG_CODE) {
      const has10000214Components = rawRows.some((row) => {
        const comp = getField(row, ['componentnumber', 'componentcode', 'component']);
        return comp === '1000024789' || comp === '1000051974' || comp === '1000052060';
      });
      if (has10000214Components) {
        detectedFgCode = SECONDARY_10000214A0_FG_CODE;
        detectedFgName = SECONDARY_10000214A0_FG_NAME;
      }
    }
  } else {
    foundExplicitFg = true;
  }

  const resolvedFgName =
    detectedFgName && (detectedFgName !== CUTRAG_FG_NAME || detectedFgCode === CUTRAG_FG_CODE)
      ? detectedFgName
      : detectedFgCode === SECONDARY_10000214A0_FG_CODE
      ? SECONDARY_10000214A0_FG_NAME
      : `BOM HEADER (${detectedFgCode})`;

  interface RawParsedNode {
    idx: number;
    level: number;
    itemNumber?: string;
    assemblyIndicator?: string;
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
    const itemNumber = getField(row, ['itemnumber', 'itemno', 'posnr']);
    const assemblyIndicator = getField(row, ['assemblyindicator', 'assembly']);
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
    const upperDesc = desc.toUpperCase();
    const isWaste =
      qty < 0 ||
      code.startsWith('1000053817') ||
      code.startsWith('1000058337') ||
      code.startsWith('10000564') ||
      code.startsWith('10000565') ||
      upperDesc.includes('WASTE') ||
      upperDesc.startsWith('MID');

    // In CS12 exports with `Item Number`, assembly expansion headers have blank `Item Number` & blank `Header material`.
    // Without `Item Number`, legacy CS12 exports identify expansion headers via `qty === 0 && !explicitHeader`.
    const isGroupHeader = hasItemNumberCol
      ? !explicitHeader && !itemNumber
      : qty === 0 && !explicitHeader;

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
      itemNumber: itemNumber || undefined,
      assemblyIndicator: assemblyIndicator || undefined,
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

    const isPackaging =
      node.uom === 'SET' ||
      node.uom === 'SH' ||
      node.uom === 'RL' ||
      node.uom === 'KSH';
    const isAssemblyFlag =
      (node.assemblyIndicator ?? '').trim().toUpperCase() === 'YES';
    const isSemiProduct =
      !node.isGroupHeader &&
      !node.isWaste &&
      !isPackaging &&
      !isFlavorOrCasingCode(node.code, node.desc) &&
      (isAssemblyFlag ||
        groupHeaderCodes.has(node.code) ||
        isLikelySemiProductDesc(node.desc));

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
      itemNumber: node.itemNumber,
      assemblyIndicator: node.assemblyIndicator,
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

export const SECONDARY_10000214A0_HIERARCHICAL_BOM: CutragBomNode[] = parseSapHierarchicalBom(
  SECONDARY_WITH_PRIMARY_10000214A0_ROWS as unknown as Record<string, unknown>[],
  SECONDARY_10000214A0_FG_CODE,
  SECONDARY_10000214A0_FG_NAME,
  375
);

export function downloadSampleBom10000214A0Excel(): void {
  const hierarchyRows = SECONDARY_10000214A0_HIERARCHICAL_BOM.map((n) => ({
    FG_Code: n.fgCode,
    FG_Name: n.fgName,
    Level: n.level,
    Item_Number: n.itemNumber || '-',
    Parent_Code: n.parentCode,
    Parent_Desc: n.parentDesc,
    Component_Number: n.componentCode,
    Object_Description: n.description,
    Comp_Qty: n.compQtyPer100Kg,
    UoM: n.uom,
    Assembly_Indicator: n.assemblyIndicator || (n.isGroupHeader ? 'Header' : 'No'),
    Node_Type: n.nodeType,
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(SECONDARY_WITH_PRIMARY_10000214A0_ROWS),
    'SAP_CS12_10000214A0'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(hierarchyRows),
    'Hierarchy_10000214A0'
  );
  XLSX.writeFile(wb, 'sample_bom_secondary_primary_10000214A0.xlsx');
}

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
  rawRows: Record<string, unknown>[],
  fgCodeOverride?: string,
  fgNameOverride?: string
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
    const hierarchy = parseSapHierarchicalBom(
      rawRows,
      fgCodeOverride || CUTRAG_FG_CODE,
      fgNameOverride || CUTRAG_FG_NAME,
      CUTRAG_BOM_BASE_KG,
      Boolean(fgCodeOverride)
    );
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
        getField(row, ['finishedgoodcode', 'fgcode', 'cutragcode']) ||
        fgCodeOverride ||
        CUTRAG_FG_CODE;
      const fgName =
        getField(row, ['finishedgoodname', 'fgdesc', 'fgname']) ||
        fgNameOverride ||
        CUTRAG_FG_NAME;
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

export function deriveSecondaryBomFromHierarchy(nodes: CutragBomNode[]): import('../types/wms').SecondaryBomEntry[] {
  if (nodes.length === 0) return [];
  const fgCode = nodes[0].fgCode;
  const fgName = nodes[0].fgName;
  const cutRagNodes = nodes.filter(
    (n) =>
      n.level === 1 &&
      !n.isGroupHeader &&
      (n.description.toUpperCase().includes('CUT-RAG') ||
        n.description.toUpperCase().includes('CUTRAG')) &&
      n.compQtyPer100Kg > 0
  );
  const dustNodes = nodes.filter(
    (n) =>
      !n.isGroupHeader &&
      n.isWaste &&
      (n.componentCode === '1000053817' ||
        n.componentCode === '1000058337' ||
        n.componentCode === '1000056426' ||
        n.description.toUpperCase().startsWith('MID'))
  );
  if (cutRagNodes.length === 0 || dustNodes.length === 0) return [];
  const totalCutRag = cutRagNodes.reduce((s, c) => s + c.compQtyPer100Kg, 0) || 1;
  const out: import('../types/wms').SecondaryBomEntry[] = [];
  let idx = 0;
  for (const cr of cutRagNodes) {
    for (const d of dustNodes) {
      idx += 1;
      out.push({
        id: `sec-hier-${fgCode}-${idx}`,
        fgCode,
        fgName,
        cutRagCode: cr.componentCode,
        cutRagName: cr.description,
        cutRagQtyPerUnitKg: Number(cr.compQtyPer100Kg.toFixed(3)),
        cutRagShareRatio: Number((cr.compQtyPer100Kg / totalCutRag).toFixed(4)),
        wasteCode: d.componentCode,
        wasteName: d.description,
        processName: d.parentDesc || 'Secondary Maker / Packer',
        stdWastePct: Number(((Math.abs(d.compQtyPer100Kg) / totalCutRag) * 100).toFixed(2)),
      });
    }
  }
  return out;
}
