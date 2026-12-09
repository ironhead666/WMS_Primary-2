import * as XLSX from 'xlsx';
import { StockItem, StockTransaction } from '../types/wms';
import {
  C48_BOX_WEIGHT_KG,
  CHAMBER_CAPACITIES,
  CHAMBER_CODES,
  computeAllChamberOccupancy,
  computeSlocBalances,
  exportToCsv,
} from './barcode';

export interface ChamberSummaryReportRow {
  Chamber: string;
  Max_Boxes_C48: number;
  Kg_Per_Box_C48: number;
  Max_Capacity_Kg: number;
  Used_Kg: number;
  Used_Boxes_C48_Eq: number;
  Remaining_Kg: number;
  Remaining_Boxes_C48_Eq: number;
  Occupancy_Pct: number;
  Active_SKU_Count: number;
  Top_Material: string;
  Capacity_Status: string;
}

export interface ChamberItemDetailRow {
  Item_Code: string;
  Item_Name: string;
  Category: string;
  Grade: string;
  Chamber_1_Kg: number;
  Chamber_2_Kg: number;
  Chamber_3_Kg: number;
  Chamber_4_Kg: number;
  Chamber_5_Kg: number;
  Chamber_6_Kg: number;
  Total_Chambers_Kg: number;
  Total_Boxes_C48_Eq: number;
}

export function buildChamberCapacityReport(
  items: StockItem[],
  transactions: StockTransaction[]
): {
  summaryRows: ChamberSummaryReportRow[];
  itemDetailRows: ChamberItemDetailRow[];
  totalUsedKg: number;
  totalMaxKg: number;
  totalUsedBoxes: number;
  totalMaxBoxes: number;
  totalPct: number;
} {
  const occMap = computeAllChamberOccupancy(items, transactions);

  const skuCountByChamber: Record<string, number> = {};
  const topByChamber: Record<string, { name: string; qty: number }> = {};
  const itemDetailRows: ChamberItemDetailRow[] = [];

  for (const ch of CHAMBER_CODES) {
    skuCountByChamber[ch] = 0;
    topByChamber[ch] = { name: '-', qty: 0 };
  }

  for (const item of items) {
    const sloc = computeSlocBalances(transactions, item.code, item.stock);
    if (sloc.chambersTotal > 0) {
      itemDetailRows.push({
        Item_Code: item.code,
        Item_Name: item.name,
        Category: item.category,
        Grade: item.grade,
        Chamber_1_Kg: sloc.chambers.CHAMBER_1,
        Chamber_2_Kg: sloc.chambers.CHAMBER_2,
        Chamber_3_Kg: sloc.chambers.CHAMBER_3,
        Chamber_4_Kg: sloc.chambers.CHAMBER_4,
        Chamber_5_Kg: sloc.chambers.CHAMBER_5,
        Chamber_6_Kg: sloc.chambers.CHAMBER_6,
        Total_Chambers_Kg: sloc.chambersTotal,
        Total_Boxes_C48_Eq: Number((sloc.chambersTotal / C48_BOX_WEIGHT_KG).toFixed(1)),
      });
    }

    for (const ch of CHAMBER_CODES) {
      const q = sloc.chambers[ch];
      if (q > 0) {
        skuCountByChamber[ch] += 1;
        if (q > topByChamber[ch].qty) {
          topByChamber[ch] = { name: item.name, qty: q };
        }
      }
    }
  }

  itemDetailRows.sort((a, b) => b.Total_Chambers_Kg - a.Total_Chambers_Kg);

  let totalMaxBoxes = 0;
  let totalMaxKg = 0;
  let totalUsedKg = 0;
  let totalUsedBoxes = 0;
  let totalRemainingKg = 0;

  const summaryRows: ChamberSummaryReportRow[] = CHAMBER_CODES.map((ch) => {
    const cap = CHAMBER_CAPACITIES[ch];
    const occ = occMap[ch];
    const remainingBoxesEq = Number(Math.max(0, cap.maxBoxes - occ.usedBoxesEq).toFixed(1));
    const top = topByChamber[ch];

    totalMaxBoxes += cap.maxBoxes;
    totalMaxKg += cap.maxKg;
    totalUsedKg += occ.usedKg;
    totalUsedBoxes += occ.usedBoxesEq;
    totalRemainingKg += occ.remainingKg;

    const status =
      occ.occupancyPct >= 90
        ? 'Kritis (>=90%)'
        : occ.occupancyPct >= 75
        ? 'Padat (75-89%)'
        : 'Aman (<75%)';

    return {
      Chamber: cap.label,
      Max_Boxes_C48: cap.maxBoxes,
      Kg_Per_Box_C48: C48_BOX_WEIGHT_KG,
      Max_Capacity_Kg: cap.maxKg,
      Used_Kg: occ.usedKg,
      Used_Boxes_C48_Eq: occ.usedBoxesEq,
      Remaining_Kg: occ.remainingKg,
      Remaining_Boxes_C48_Eq: remainingBoxesEq,
      Occupancy_Pct: occ.occupancyPct,
      Active_SKU_Count: skuCountByChamber[ch],
      Top_Material: top.qty > 0 ? `${top.name} (${top.qty.toLocaleString('id-ID')} kg)` : '-',
      Capacity_Status: status,
    };
  });

  const roundedUsedKg = Number(totalUsedKg.toFixed(2));
  const roundedUsedBoxes = Number(totalUsedBoxes.toFixed(1));
  const roundedRemainingKg = Number(totalRemainingKg.toFixed(2));
  const remainingBoxesTotal = Number(Math.max(0, totalMaxBoxes - roundedUsedBoxes).toFixed(1));
  const totalPct =
    totalMaxKg > 0 ? Number(((roundedUsedKg / totalMaxKg) * 100).toFixed(1)) : 0;

  summaryRows.push({
    Chamber: 'TOTAL (Chamber 1-6)',
    Max_Boxes_C48: totalMaxBoxes,
    Kg_Per_Box_C48: C48_BOX_WEIGHT_KG,
    Max_Capacity_Kg: totalMaxKg,
    Used_Kg: roundedUsedKg,
    Used_Boxes_C48_Eq: roundedUsedBoxes,
    Remaining_Kg: roundedRemainingKg,
    Remaining_Boxes_C48_Eq: remainingBoxesTotal,
    Occupancy_Pct: totalPct,
    Active_SKU_Count: itemDetailRows.length,
    Top_Material: '-',
    Capacity_Status:
      totalPct >= 90
        ? 'Kritis (>=90%)'
        : totalPct >= 75
        ? 'Padat (75-89%)'
        : 'Aman (<75%)',
  });

  return {
    summaryRows,
    itemDetailRows,
    totalUsedKg: roundedUsedKg,
    totalMaxKg,
    totalUsedBoxes: roundedUsedBoxes,
    totalMaxBoxes,
    totalPct,
  };
}

function getDateStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

export function downloadChamberCapacityCsv(
  items: StockItem[],
  transactions: StockTransaction[],
  filename = `ringkasan_kapasitas_chamber_1_6_${getDateStamp()}.csv`
): void {
  const { summaryRows } = buildChamberCapacityReport(items, transactions);
  const headers = [
    'Chamber',
    'Max_Boxes_C48',
    'Kg_Per_Box_C48',
    'Max_Capacity_Kg',
    'Used_Kg',
    'Used_Boxes_C48_Eq',
    'Remaining_Kg',
    'Remaining_Boxes_C48_Eq',
    'Occupancy_Pct',
    'Active_SKU_Count',
    'Top_Material',
    'Capacity_Status',
  ];
  const matrix = summaryRows.map((row) =>
    headers.map((h) => row[h as keyof ChamberSummaryReportRow] ?? '-')
  );
  exportToCsv(filename, headers, matrix);
}

export function downloadChamberCapacityExcel(
  items: StockItem[],
  transactions: StockTransaction[],
  filename = `ringkasan_kapasitas_chamber_1_6_${getDateStamp()}.xlsx`
): void {
  const { summaryRows, itemDetailRows } = buildChamberCapacityReport(items, transactions);
  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Kapasitas_Chamber_1_6');

  const safeDetails =
    itemDetailRows.length > 0
      ? itemDetailRows
      : [{ Info: 'Belum ada stok aktif di Chamber 1-6' }];
  const wsDetail = XLSX.utils.json_to_sheet(safeDetails);
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail_Stok_Chamber');

  XLSX.writeFile(wb, filename);
}
