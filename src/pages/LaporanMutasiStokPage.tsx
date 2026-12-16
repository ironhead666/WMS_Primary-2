import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  Factory,
  FileEdit,
  FileSpreadsheet,
  GitBranch,
  Layers,
  Lock,
  PackageCheck,
  PackageMinus,
  PackagePlus,
  ShieldAlert,
  ShieldCheck,
  Undo2,
  Warehouse,
} from 'lucide-react';
import { TransactionTypeBadge } from '../components/StatusBadge';
import { useWms } from '../context/WmsContext';
import { PageId } from '../types/wms';
import {
  computeCropYearBalances,
  computeSlocBalances,
  computeStockStatus,
  exportToCsv,
  formatSlocLabel,
  isDustCategoryItem,
  resolveTxCropYear,
} from '../utils/barcode';
import {
  buildChamberCapacityReport,
  downloadChamberCapacityCsv,
  downloadChamberCapacityExcel,
} from '../utils/chamberReport';
import {
  computeFifoTraceability,
  isSecondaryDustTransaction,
  isSecondaryScopeRevision,
} from '../utils/fifoTraceability';
import { buildNtmAuditSummarySheet, computeNtmTraceability } from '../utils/ntmTraceability';

interface LaporanMutasiStokPageProps {
  onNavigate: (page: PageId) => void;
  onRequestRevision?: (txId: number) => void;
}

type SheetDef = {
  name: string;
  rows: Record<string, string | number>[];
};

function downloadWorkbook(filename: string, sheets: SheetDef[]): void {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const safeRows =
      s.rows.length > 0 ? s.rows : [{ Info: 'No records for selected period' }];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

function toCsvFromObjects(
  filename: string,
  headers: string[],
  rows: Record<string, string | number>[]
): void {
  const matrix = rows.map((r) => headers.map((h) => r[h] ?? '-'));
  exportToCsv(filename, headers, matrix);
}

export function LaporanMutasiStokPage({
  onNavigate,
  onRequestRevision,
}: LaporanMutasiStokPageProps) {
  const {
    activeWorkspace,
    currentUser,
    items,
    grades,
    transactions,
    auditLogs,
    revisionRequests,
    references,
    wasteRecords,
    wasteBoms,
    bomHierarchy,
    secondaryBoms,
    secondaryGrRecords,
    ntmLotMappings,
    ntmConversionRules,
    ntmWasteRecords,
    ntmBomRatios,
    ntmProdGrRecords,
    ntmProdGiRecords,
    canViewPage,
    t,
  } = useWms();

  const isSecondaryWorkspace = activeWorkspace === 'SECONDARY';
  const isAdmin = currentUser?.role === 'ADMIN';
  const isViewer = currentUser?.role === 'VIEWER';
  const canTrace = canViewPage('traceability');

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      const m = tx.time.slice(0, 7);
      if (m) set.add(m);
    }
    for (const w of wasteRecords) {
      const m = w.wasteDate.slice(0, 7);
      if (m) set.add(m);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [transactions, wasteRecords]);

  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const wasteMonths = wasteRecords
      .map((w) => w.wasteDate.slice(0, 7))
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));
    if (wasteMonths[0]) return wasteMonths[0];
    return availableMonths[0] ?? '2026-12';
  });

  const activeMonth = useMemo(() => {
    if (selectedMonth && availableMonths.includes(selectedMonth)) {
      return selectedMonth;
    }
    return availableMonths[0] ?? '2026-12';
  }, [selectedMonth, availableMonths]);

  const [filterType, setFilterType] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [filterQuery, setFilterQuery] = useState('');
  const [auditQuery, setAuditQuery] = useState('');
  const [secPreviewTab, setSecPreviewTab] = useState<
    'dust' | 'dust-sync' | 'bridge' | 'ntm' | 'ntm-gi' | 'ntm-lots'
  >('dust');

  const filteredTransactions = useMemo(() => {
    const q = filterQuery.toLowerCase().trim();
    return transactions.filter((tx) => {
      const matchType = !filterType || tx.type === filterType;
      const txDate = tx.time.slice(0, 10);
      const matchFrom = !filterFrom || txDate >= filterFrom;
      const matchTo = !filterTo || txDate <= filterTo;
      const cy = resolveTxCropYear(tx, references);
      const matchQuery =
        !q ||
        tx.itemName.toLowerCase().includes(q) ||
        tx.itemCode.toLowerCase().includes(q) ||
        tx.barcode.toLowerCase().includes(q) ||
        (tx.batchNo ?? '').toLowerCase().includes(q) ||
        (tx.lotId ?? '').toLowerCase().includes(q) ||
        (tx.cartonNo ?? '').toLowerCase().includes(q) ||
        (tx.gradeCode ?? '').toLowerCase().includes(q) ||
        cy.toLowerCase().includes(q) ||
        (tx.poNo ?? '').toLowerCase().includes(q) ||
        (tx.blNo ?? '').toLowerCase().includes(q) ||
        (tx.ajuNo ?? '').toLowerCase().includes(q) ||
        (tx.tmDocNo ?? '').toLowerCase().includes(q) ||
        (tx.docRef ?? '').toLowerCase().includes(q) ||
        (tx.fromLocation ?? '').toLowerCase().includes(q) ||
        (tx.toLocation ?? '').toLowerCase().includes(q) ||
        formatSlocLabel(tx.fromLocation).toLowerCase().includes(q) ||
        formatSlocLabel(tx.toLocation).toLowerCase().includes(q) ||
        tx.operator.toLowerCase().includes(q) ||
        tx.note.toLowerCase().includes(q);
      return matchType && matchFrom && matchTo && matchQuery;
    });
  }, [transactions, references, filterType, filterFrom, filterTo, filterQuery]);

  const saldoReportRows = useMemo(() => {
    return items.map((item) => {
      const cyList = computeCropYearBalances(transactions, item.code, references);
      const cySummary =
        cyList.length > 0
          ? cyList
              .map((c) => `CY ${c.cropYear}: ${c.stock.toLocaleString('id-ID')} kg`)
              .join(' | ')
          : '-';
      return {
        Item_Code: item.code,
        Item_Name: item.name,
        Category: item.category,
        Grade: item.grade,
        Current_Stock_Kg: item.stock,
        Min_Threshold_Kg: item.minThreshold,
        Status: computeStockStatus(item.stock, item.minThreshold),
        Crop_Year_Breakdown: cySummary,
      };
    });
  }, [items, transactions, references]);

  const totalStockKg = useMemo(
    () => items.reduce((s, i) => s + i.stock, 0),
    [items]
  );

  const mutasiReportRows = useMemo(() => {
    return filteredTransactions.map((tx) => ({
      ID: tx.id,
      Timestamp: tx.time,
      Type: tx.type,
      Item_Code: tx.itemCode,
      Item_Name: tx.itemName,
      SLOC_From: tx.fromLocation ? formatSlocLabel(tx.fromLocation) : '-',
      SLOC_To: tx.toLocation ? formatSlocLabel(tx.toLocation) : '-',
      Transfer_Qty_Kg: tx.transferQty ?? 0,
      Qty_Delta_Kg: tx.qtyDelta,
      Opening_Bal_Kg: tx.beforeStock,
      Closing_Bal_Kg: tx.afterStock,
      Barcode: tx.barcode,
      Batch_No: tx.batchNo ?? '-',
      Lot_ID: tx.lotId ?? '-',
      Grade: tx.gradeCode ?? '-',
      Crop_Year: resolveTxCropYear(tx, references) || '-',
      PO_No: tx.poNo ?? '-',
      BL_No: tx.blNo ?? '-',
      AJU_Reg_No: tx.ajuNo ?? '-',
      Chamber_Start: tx.chamberStartDate ?? '-',
      Chamber_End: tx.chamberEndDate ?? '-',
      Block_Status: tx.blockStatus ?? '-',
      TM_Doc_No: tx.tmDocNo ?? '-',
      Outflow_Purpose: tx.outflowPurpose ?? '-',
      Doc_Ref: tx.docRef ?? '-',
      Fumigation_Start: tx.fumigationStartDate ?? '-',
      Fumigation_End: tx.fumigationEndDate ?? '-',
      Stuffing_Date: tx.stuffingDate ?? '-',
      Operator: tx.operator,
      Notes: tx.reversed ? `${tx.note} [${t.laporan.reversedTag}]` : tx.note,
    }));
  }, [filteredTransactions, references, t.laporan.reversedTag]);

  const inboundMonthTxs = useMemo(
    () =>
      transactions.filter(
        (tx) =>
          tx.type === 'STOCK_IN' &&
          !tx.reversed &&
          tx.time.slice(0, 7) === activeMonth
      ),
    [transactions, activeMonth]
  );

  const inboundReportRows = useMemo(() => {
    return inboundMonthTxs.map((tx) => ({
      ID: tx.id,
      Timestamp: tx.time,
      To_Location: tx.toLocation ? formatSlocLabel(tx.toLocation) : 'Chamber 1',
      Chamber_Start: tx.chamberStartDate ?? '-',
      Chamber_End: tx.chamberEndDate ?? '-',
      Block_Status: tx.blockStatus ?? '-',
      Item_Code: tx.itemCode,
      Item_Name: tx.itemName,
      Batch_No: tx.batchNo ?? '-',
      Lot_ID: tx.lotId ?? '-',
      Grade: tx.gradeCode ?? '-',
      Crop_Year: resolveTxCropYear(tx, references) || '-',
      Qty_In_Kg: tx.qtyDelta,
      PO_No: tx.poNo ?? '-',
      BL_No: tx.blNo ?? '-',
      AJU_Reg_No: tx.ajuNo ?? '-',
      Operator: tx.operator,
      Notes: tx.note,
    }));
  }, [inboundMonthTxs, references]);

  const totalInboundKg = useMemo(
    () => inboundMonthTxs.reduce((s, tx) => s + tx.qtyDelta, 0),
    [inboundMonthTxs]
  );

  const prodMonthTxs = useMemo(
    () =>
      transactions.filter(
        (tx) =>
          tx.type === 'MOVE_TO_PRODUCTION' &&
          !tx.reversed &&
          tx.time.slice(0, 7) === activeMonth
      ),
    [transactions, activeMonth]
  );

  const prodReportRows = useMemo(() => {
    return prodMonthTxs.map((tx) => ({
      ID: tx.id,
      Timestamp: tx.time,
      From_Location: tx.fromLocation ? formatSlocLabel(tx.fromLocation) : 'Gudang Besar (8000)',
      To_Location: tx.toLocation ? formatSlocLabel(tx.toLocation) : 'Shop Floor (7100)',
      Item_Code: tx.itemCode,
      Item_Name: tx.itemName,
      Batch_No: tx.batchNo ?? '-',
      Lot_ID: tx.lotId ?? '-',
      Carton_No: tx.cartonNo ?? '-',
      Barcode: tx.barcode,
      Grade: tx.gradeCode ?? '-',
      Crop_Year: resolveTxCropYear(tx, references) || '-',
      Qty_Moved_Kg: Math.abs(tx.qtyDelta),
      PO_No: tx.poNo ?? '-',
      AJU_Reg_No: tx.ajuNo ?? '-',
      Operator: tx.operator,
      Notes: tx.note,
    }));
  }, [prodMonthTxs, references]);

  const totalProdKg = useMemo(
    () => prodMonthTxs.reduce((s, tx) => s + Math.abs(tx.qtyDelta), 0),
    [prodMonthTxs]
  );

  const salesDisposeMonthTxs = useMemo(
    () =>
      transactions.filter(
        (tx) =>
          tx.type === 'STOCK_OUT' &&
          !tx.reversed &&
          tx.time.slice(0, 7) === activeMonth
      ),
    [transactions, activeMonth]
  );

  const salesDisposeReportRows = useMemo(() => {
    return salesDisposeMonthTxs.map((tx) => ({
      ID: tx.id,
      Timestamp: tx.time,
      Purpose: tx.outflowPurpose ?? 'SALES',
      Doc_Ref: tx.docRef ?? '-',
      From_SLOC: tx.fromLocation ? formatSlocLabel(tx.fromLocation) : 'Gudang Besar (8000)',
      Item_Code: tx.itemCode,
      Item_Name: tx.itemName,
      Qty_Out_Kg: Math.abs(tx.qtyDelta),
      Fumigation_Start: tx.fumigationStartDate ?? '-',
      Fumigation_End: tx.fumigationEndDate ?? '-',
      Stuffing_Date: tx.stuffingDate ?? '-',
      Barcode: tx.barcode,
      Batch_No: tx.batchNo ?? '-',
      Operator: tx.operator,
      Notes: tx.note,
    }));
  }, [salesDisposeMonthTxs]);

  const totalSalesDisposeKg = useMemo(
    () => salesDisposeMonthTxs.reduce((s, tx) => s + Math.abs(tx.qtyDelta), 0),
    [salesDisposeMonthTxs]
  );

  const wip7100ReportRows = useMemo(() => {
    const rows: Record<string, string | number>[] = [];
    for (const item of items) {
      const bal = computeSlocBalances(
        transactions,
        item.code,
        item.stock,
        isDustCategoryItem(item) ? '8100' : '8000'
      );
      const movedIn7100 = transactions
        .filter(
          (tx) =>
            !tx.reversed &&
            tx.itemCode === item.code &&
            tx.type === 'MOVE_TO_PRODUCTION'
        )
        .reduce((s, tx) => s + (tx.transferQty ?? Math.abs(tx.qtyDelta)), 0);
      const giMesConsumed = transactions
        .filter(
          (tx) =>
            !tx.reversed &&
            tx.itemCode === item.code &&
            tx.type === 'GOODS_ISSUE_MES'
        )
        .reduce((s, tx) => s + (tx.transferQty ?? Math.abs(tx.qtyDelta)), 0);
      if (movedIn7100 > 0 || giMesConsumed > 0 || bal.shopFloor7100 > 0) {
        rows.push({
          Item_Code: item.code,
          Item_Name: item.name,
          Category: item.category,
          Masuk_7100_Kg: Number(movedIn7100.toFixed(2)),
          GI_MES_Consumed_Kg: Number(giMesConsumed.toFixed(2)),
          Sisa_Qty_7100_Kg: Number(bal.shopFloor7100.toFixed(2)),
        });
      }
    }
    return rows;
  }, [items, transactions]);

  const totalWip7100Kg = useMemo(
    () =>
      wip7100ReportRows.reduce(
        (s, r) => s + Number(r.Sisa_Qty_7100_Kg || 0),
        0
      ),
    [wip7100ReportRows]
  );

  const blockStockReportRows = useMemo(() => {
    return transactions
      .filter((tx) => !tx.reversed && (tx.isBlockStock || tx.blockStatus))
      .map((tx) => ({
        ID: tx.id,
        Timestamp: tx.time,
        Block_Status: tx.blockStatus ?? 'BLOCKED',
        TM_Doc_No: tx.tmDocNo ?? '-',
        Item_Code: tx.itemCode,
        Item_Name: tx.itemName,
        Location: tx.toLocation
          ? formatSlocLabel(tx.toLocation)
          : tx.fromLocation
          ? formatSlocLabel(tx.fromLocation)
          : '-',
        Qty_Kg:
          tx.type === 'TRANSFER_WAREHOUSE'
            ? tx.transferQty ?? 0
            : Math.abs(tx.qtyDelta),
        PO_No: tx.poNo ?? '-',
        BL_No: tx.blNo ?? '-',
        AJU_Reg_No: tx.ajuNo ?? '-',
        Chamber_Start: tx.chamberStartDate ?? '-',
        Chamber_End: tx.chamberEndDate ?? '-',
        Operator: tx.operator,
        Notes: tx.note,
      }));
  }, [transactions]);

  const totalBlockStockKg = useMemo(
    () =>
      blockStockReportRows
        .filter((r) => r.Block_Status === 'BLOCKED')
        .reduce((s, r) => s + Number(r.Qty_Kg || 0), 0),
    [blockStockReportRows]
  );

  const fifoResult = useMemo(
    () =>
      computeFifoTraceability(
        transactions,
        wasteRecords,
        references,
        grades,
        items,
        wasteBoms,
        activeMonth,
        bomHierarchy,
        secondaryBoms,
        secondaryGrRecords
      ),
    [
      transactions,
      wasteRecords,
      references,
      grades,
      items,
      wasteBoms,
      activeMonth,
      bomHierarchy,
      secondaryBoms,
      secondaryGrRecords,
    ]
  );

  const fifoQuotaReportRows = useMemo(() => {
    return fifoResult.fifoQuotas.map((q) => ({
      Item_Code: q.itemCode,
      Item_Name: q.itemName,
      Lot_Count: q.lotCount,
      Available_Quota_Kg: q.availableQuotaKg,
      Consumed_Waste_Kg: q.consumedWasteKg,
      Remaining_Quota_Kg: q.remainingQuotaKg,
      Over_Quota_Kg: q.overQuotaKg,
      Utilization_Pct: q.utilizationPct,
      Quota_Status: q.status,
    }));
  }, [fifoResult.fifoQuotas]);

  const traceReportRows = useMemo(() => {
    const rows: Record<string, string | number>[] = [];
    for (const r of fifoResult.traceRows) {
      if (r.allocations.length === 0) {
        const row: Record<string, string | number> = {
          Month: activeMonth,
          Waste_Date: r.waste.wasteDate,
          Waste_Batch_Ref: r.waste.batchRef,
          Waste_Lot_ID: r.waste.lotIdRef || '-',
          Waste_Code: r.waste.itemCode,
          Waste_Name: r.waste.itemName,
          Total_Waste_Kg: r.waste.wasteQty,
        };
        if (isAdmin) {
          row.BOM_Source_Material = '-';
          row.BOM_Share_Pct = '-';
        }
        row.FIFO_Lot_Time = '-';
        row.FIFO_Batch_No = '-';
        row.FIFO_Lot_ID = '-';
        row.Carton_Barcode = '-';
        row.Crop_Year = r.waste.cropYearRef || '-';
        row.Origin_Supplier = '-';
        row.PO_No = r.waste.poRef || '-';
        row.AJU_Reg_No = r.waste.ajuRef || '-';
        row.Allocated_Kg = 0;
        row.Unallocated_Kg = r.unallocatedQty;
        row.Status = r.status;
        rows.push(row);
      } else {
        for (const alloc of r.allocations) {
          const row: Record<string, string | number> = {
            Month: activeMonth,
            Waste_Date: r.waste.wasteDate,
            Waste_Batch_Ref: r.waste.batchRef,
            Waste_Lot_ID: r.waste.lotIdRef || '-',
            Waste_Code: r.waste.itemCode,
            Waste_Name: r.waste.itemName,
            Total_Waste_Kg: r.waste.wasteQty,
          };
          if (isAdmin) {
            row.BOM_Source_Material =
              alloc.bomSharePct !== undefined
                ? `${alloc.itemName} (${alloc.itemCode})`
                : '-';
            row.BOM_Share_Pct =
              alloc.bomSharePct !== undefined ? `${alloc.bomSharePct}%` : '-';
          }
          row.FIFO_Lot_Time = alloc.txTime;
          row.FIFO_Batch_No = alloc.batchNo;
          row.FIFO_Lot_ID = alloc.lotId;
          row.Carton_Barcode = `#${alloc.cartonNo} (${alloc.barcode})`;
          row.Crop_Year =
            alloc.cropYear !== '-' ? alloc.cropYear : r.waste.cropYearRef || '-';
          row.Origin_Supplier = `${alloc.originName} / ${alloc.supplierName}`;
          row.PO_No = alloc.poNumbers.join(', ') || '-';
          row.AJU_Reg_No = alloc.ajuNumbers.join(', ') || '-';
          row.Allocated_Kg = alloc.allocatedQty;
          row.Unallocated_Kg = r.unallocatedQty;
          row.Status = r.status;
          rows.push(row);
        }
      }
    }
    return rows;
  }, [fifoResult.traceRows, activeMonth, isAdmin]);

  const fifoLotRows = useMemo(() => {
    return fifoResult.lotSummaries.map((lot, idx) => ({
      FIFO_Seq: `FIFO-${String(idx + 1).padStart(2, '0')}`,
      Lot_Tx_ID: lot.txId,
      Prod_Time: lot.txTime,
      Item_Code: lot.itemCode,
      Item_Name: lot.itemName,
      Batch_No: lot.batchNo,
      Lot_ID: lot.lotId,
      Carton_No: lot.cartonNo,
      Barcode: lot.barcode,
      Crop_Year: lot.cropYear,
      PO_No: lot.poNumbers.join(', ') || '-',
      AJU_Reg_No: lot.ajuNumbers.join(', ') || '-',
      Moved_Qty_Kg: lot.initialQty,
      Allocated_Waste_Kg: lot.allocatedWasteQty,
      Remaining_Clean_Kg: lot.remainingQty,
      Status: lot.status,
    }));
  }, [fifoResult.lotSummaries]);

  const ntmSummary = useMemo(
    () =>
      computeNtmTraceability(
        ntmLotMappings,
        ntmConversionRules,
        ntmWasteRecords,
        ntmProdGrRecords,
        ntmProdGiRecords,
        ntmBomRatios,
        bomHierarchy
      ),
    [
      ntmLotMappings,
      ntmConversionRules,
      ntmWasteRecords,
      ntmProdGrRecords,
      ntmProdGiRecords,
      ntmBomRatios,
      bomHierarchy,
    ]
  );

  const primary8100DustBalanceKg = useMemo(() => {
    let total = 0;
    for (const item of items) {
      const bal = computeSlocBalances(
        transactions,
        item.code,
        item.stock,
        isDustCategoryItem(item) ? '8100' : '8000'
      );
      if (isDustCategoryItem(item) || bal.warehouse8100 > 0) {
        total += bal.warehouse8100;
      }
    }
    return Number(total.toFixed(2));
  }, [items, transactions]);

  const secondaryDustUploadRows = useMemo(() => {
    const itemMap = new Map(items.map((i) => [i.code, i]));
    return transactions
      .filter((tx) => {
        if (tx.reversed) return false;
        if (isSecondaryDustTransaction(tx)) return true;
        if (isSecondaryWorkspace) return false;
        const item = itemMap.get(tx.itemCode);
        return Boolean(
          tx.toLocation === '8100' ||
            tx.fromLocation === '8100' ||
            (item && isDustCategoryItem(item))
        );
      })
      .map((tx) => {
        const isSec = isSecondaryDustTransaction(tx);
        return {
          ID: tx.id,
          Timestamp: tx.time,
          Origin_Stage: isSec ? 'SECONDARY' : 'PRIMARY',
          Tx_Type: tx.type,
          Item_Code: tx.itemCode,
          Item_Name: tx.itemName,
          SLOC_From: tx.fromLocation ? formatSlocLabel(tx.fromLocation) : '-',
          SLOC_To: tx.toLocation ? formatSlocLabel(tx.toLocation) : '8100',
          Qty_Kg:
            tx.type === 'TRANSFER_WAREHOUSE'
              ? tx.transferQty ?? 0
              : tx.qtyDelta,
          Closing_Bal_Kg: tx.afterStock,
          Barcode: tx.barcode,
          Lot_ID: tx.lotId ?? '-',
          Doc_Ref: tx.docRef ?? '-',
          Operator: tx.operator,
          Notes: tx.note,
        };
      });
  }, [items, transactions, isSecondaryWorkspace]);

  const secondaryDustUploadKg = useMemo(
    () =>
      Number(
        secondaryDustUploadRows
          .reduce((s, r) => s + Math.abs(Number(r.Qty_Kg || 0)), 0)
          .toFixed(2)
      ),
    [secondaryDustUploadRows]
  );

  const secondaryDustTraceSummary = useMemo(() => {
    let totalDustKg = 0;
    let tracedKg = 0;
    let untracedKg = 0;
    const rows: Record<string, string | number>[] = [];

    for (const r of fifoResult.traceRows) {
      if (r.processStage !== 'SECONDARY') continue;
      totalDustKg += r.waste.wasteQty;
      tracedKg += r.tracedQty;
      untracedKg += r.unallocatedQty;

      const primaryLink = r.secondaryLinks?.[0];
      const secFg = primaryLink
        ? `${primaryLink.fgName} (${primaryLink.fgCode})`
        : r.waste.finishedGoodName || r.waste.finishedGoodCode || '-';
      const cutRagRef = primaryLink
        ? `${primaryLink.viaCutRagName} (${primaryLink.viaCutRagCode})`
        : r.waste.cutRagCodeRef || '-';
      const ppgOrderRef =
        [
          primaryLink?.viaPrimaryPpgNo
            ? `PPG ${primaryLink.viaPrimaryPpgNo}`
            : r.waste.ppgNoRef
            ? `PPG ${r.waste.ppgNoRef}`
            : '',
          primaryLink?.viaPrimaryProdOrder
            ? `Ord ${primaryLink.viaPrimaryProdOrder}`
            : '',
        ]
          .filter(Boolean)
          .join(' · ') || '-';

      if (r.allocations.length === 0) {
        rows.push({
          Month: activeMonth,
          Waste_Date: r.waste.wasteDate,
          Waste_Code: r.waste.itemCode,
          Waste_Name: r.waste.itemName,
          Waste_Batch_Ref: r.waste.batchRef,
          Total_Waste_Kg: r.waste.wasteQty,
          Secondary_FG: secFg,
          From_Cut_Rag: cutRagRef,
          Primary_PPG_Order: ppgOrderRef,
          Tobacco_Material_Code: '-',
          Tobacco_Material_Name: '-',
          BOM_Share_Pct: '-',
          FIFO_Lot_ID: '-',
          Batch_No: '-',
          Crop_Year: r.waste.cropYearRef || '-',
          PO_No: r.waste.poRef || '-',
          AJU_Reg_No: r.waste.ajuRef || '-',
          Allocated_Kg: 0,
          Unallocated_Kg: r.unallocatedQty,
          Status: r.status,
        });
      } else {
        for (const alloc of r.allocations) {
          rows.push({
            Month: activeMonth,
            Waste_Date: r.waste.wasteDate,
            Waste_Code: r.waste.itemCode,
            Waste_Name: r.waste.itemName,
            Waste_Batch_Ref: r.waste.batchRef,
            Total_Waste_Kg: r.waste.wasteQty,
            Secondary_FG: secFg,
            From_Cut_Rag: cutRagRef,
            Primary_PPG_Order: ppgOrderRef,
            Tobacco_Material_Code: alloc.itemCode,
            Tobacco_Material_Name: alloc.itemName,
            BOM_Share_Pct:
              alloc.bomSharePct !== undefined ? `${alloc.bomSharePct}%` : '-',
            FIFO_Lot_ID: alloc.lotId,
            Batch_No: alloc.batchNo,
            Crop_Year:
              alloc.cropYear !== '-' ? alloc.cropYear : r.waste.cropYearRef || '-',
            PO_No: alloc.poNumbers.join(', ') || '-',
            AJU_Reg_No: alloc.ajuNumbers.join(', ') || '-',
            Allocated_Kg: alloc.allocatedQty,
            Unallocated_Kg: r.unallocatedQty,
            Status: r.status,
          });
        }
      }
    }

    return {
      rows,
      totalDustKg: Number(totalDustKg.toFixed(2)),
      tracedKg: Number(tracedKg.toFixed(2)),
      untracedKg: Number(untracedKg.toFixed(2)),
    };
  }, [fifoResult.traceRows, activeMonth]);

  const secondaryDustTraceRows = secondaryDustTraceSummary.rows;

  const secondaryBridgeReportRows = useMemo(
    () =>
      fifoResult.secondaryBridges.map((b) => ({
        Prod_Date: b.prodDate,
        Secondary_Order: b.prodOrder,
        Batch_No: b.batchNo,
        FG_Code: b.fgCode,
        FG_Name: b.fgName,
        FG_Qty: b.fgQty,
        FG_Uom: b.fgUom,
        CutRag_Code: b.cutRagCode,
        CutRag_Name: b.cutRagName,
        CutRag_Consumed_Kg: b.cutRagConsumedKg,
        Primary_PPG_No: b.primaryPpgNo,
        Primary_Prod_Order: b.primaryProdOrder,
        Primary_GR_Date: b.primaryGrDate,
        Tobacco_Materials_Count: b.tobaccoMaterials.length,
        Tobacco_Materials_List:
          b.tobaccoMaterials
            .map((tm) => `${tm.itemName} (${tm.itemCode} · ${tm.ratioPct}%)`)
            .join('; ') || '-',
        Shared_Waste_Codes: b.sharedWasteCodes.join(', ') || '-',
        Linked_PO_AJU: b.linkedPoAju.join(', ') || '-',
        Bridge_Status: b.status,
      })),
    [fifoResult.secondaryBridges]
  );

  const secondaryCutRagTobaccoRows = useMemo(() => {
    const rows: Record<string, string | number>[] = [];
    for (const b of fifoResult.secondaryBridges) {
      if (b.tobaccoMaterials.length === 0) {
        rows.push({
          Secondary_Order: b.prodOrder,
          Prod_Date: b.prodDate,
          FG_Code: b.fgCode,
          FG_Name: b.fgName,
          CutRag_Code: b.cutRagCode,
          CutRag_Name: b.cutRagName,
          Primary_PPG_No: b.primaryPpgNo,
          Primary_Prod_Order: b.primaryProdOrder,
          Tobacco_Code: '-',
          Tobacco_Name: '-',
          BOM_Share_Pct: 0,
          FIFO_Lot_IDs: '-',
          Batch_Nos: '-',
          Crop_Years: '-',
          PO_Numbers: '-',
          AJU_Reg_Numbers: '-',
        });
      } else {
        for (const tm of b.tobaccoMaterials) {
          rows.push({
            Secondary_Order: b.prodOrder,
            Prod_Date: b.prodDate,
            FG_Code: b.fgCode,
            FG_Name: b.fgName,
            CutRag_Code: b.cutRagCode,
            CutRag_Name: b.cutRagName,
            Primary_PPG_No: b.primaryPpgNo,
            Primary_Prod_Order: b.primaryProdOrder,
            Tobacco_Code: tm.itemCode,
            Tobacco_Name: tm.itemName,
            BOM_Share_Pct: tm.ratioPct,
            FIFO_Lot_IDs: tm.lotIds.join(', ') || '-',
            Batch_Nos: tm.batchNos.join(', ') || '-',
            Crop_Years: tm.cropYears.join(', ') || '-',
            PO_Numbers: tm.poNumbers.join(', ') || '-',
            AJU_Reg_Numbers: tm.ajuNumbers.join(', ') || '-',
          });
        }
      }
    }
    return rows;
  }, [fifoResult.secondaryBridges]);

  const secondaryBridgeFgQtyTotal = useMemo(
    () =>
      Number(
        fifoResult.secondaryBridges
          .reduce((s, b) => s + b.fgQty, 0)
          .toFixed(2)
      ),
    [fifoResult.secondaryBridges]
  );

  const ntmAuditReportRows = useMemo(
    () =>
      ntmSummary.traceRows.map((r) => ({
        Waste_Date: r.waste.wasteDate,
        Waste_Doc_No: r.waste.matDoc531 ?? '-',
        Work_Order_Issue_Doc: r.waste.matDoc261 ?? '-',
        Work_Order: r.waste.prodOrder || '-',
        FG_Code: r.waste.fgCode,
        FG_Name: r.waste.fgName,
        Waste_Code: r.waste.wasteCode,
        Waste_Name: r.waste.wasteName,
        Waste_KG: r.waste.wasteKg,
        Underlying_NTM_Code: r.resolvedNtmCode,
        Underlying_NTM_Name: r.resolvedNtmName,
        Conversion_Factor: r.conversionFactor,
        Native_UOM: r.sourceUom,
        Converted_KG: r.convertedSourceKg,
        Converted_Units: r.convertedSourceUnits,
        WMS_Original_Lots:
          r.allocations.map((a) => `${a.wmsLot} / ${a.originalLot}`).join(', ') || '-',
        AJU_Links:
          r.allocations.map((a) => a.ajuNo || 'MISSING_AJU').join(', ') || '-',
        PO_Links: r.allocations.map((a) => a.poNo || '-').join(', ') || '-',
        Traced_KG: r.tracedSourceKg,
        Untraced_KG: r.unallocatedSourceKg,
        Status: r.status,
      })),
    [ntmSummary.traceRows]
  );

  const ntmGiFifoReportRows = useMemo(
    () =>
      ntmSummary.giTraceRows.map((g) => ({
        Posting_Date: g.postingDate,
        Prod_Order: g.prodOrder,
        SAP_GR_Doc: g.sapGrDoc ?? '-',
        SAP_GI_Doc: g.sapGiDoc ?? '-',
        FG_Code: g.fgCode,
        FG_Name: g.fgName,
        FG_Output: g.fgQty > 0 ? `${g.fgQty} ${g.fgUom}` : '-',
        Usage_Source: g.sourceType,
        NTM_Code: g.ntmCode,
        NTM_Name: g.ntmName,
        BOM_Std_Kg: g.bomStdKg,
        Actual_GI_Kg: g.actualGiKg,
        Effective_FIFO_Kg: g.effectiveConsumedKg,
        Variance_Kg: g.varianceKg,
        WMS_Original_Lots:
          g.allocations.map((a) => `${a.wmsLot} / ${a.originalLot}`).join(', ') || '-',
        AJU_Links: g.allocations.map((a) => a.ajuNo || 'MISSING_AJU').join(', ') || '-',
        Status: g.status,
      })),
    [ntmSummary.giTraceRows]
  );

  const ntmLotLedgerReportRows = useMemo(
    () =>
      ntmSummary.lotLedger.map(({ lot, giConsumedKg, wasteAttributedKg, remainingKg }) => ({
        WMS_Lot: lot.wmsLot,
        Original_Lot: lot.originalLot,
        Jenis_Dokumen: lot.customsDocType ?? '-',
        No_AJU: lot.ajuNo || '-',
        No_Pendaftaran: lot.regNo ?? '-',
        PO_No: lot.poNo ?? '-',
        No_Bukti_Penerimaan: lot.matDoc101 ?? '-',
        NTM_Code: lot.ntmCode,
        NTM_Name: lot.ntmName,
        Native_UOM: lot.receivedUom,
        Received_Kg: lot.receivedKg,
        GI_Prod_Consumed_Kg: giConsumedKg,
        Waste_Linked_Kg: wasteAttributedKg,
        Remaining_FIFO_Kg: remainingKg,
        Status: lot.status,
      })),
    [ntmSummary.lotLedger]
  );

  const ntmRulesReportRows = useMemo(
    () =>
      ntmConversionRules.map((rule) => ({
        Waste_Code: rule.wasteCode,
        Waste_Name: rule.wasteName,
        Underlying_NTM_Code: rule.ntmCode,
        Underlying_NTM_Name: rule.ntmName,
        Process: rule.processName,
        Native_UOM: rule.sourceUom,
        Kg_Per_Unit: rule.kgPerSourceUnit,
        Conversion_Factor: rule.wasteToSourceFactor,
      })),
    [ntmConversionRules]
  );

  const txMap = useMemo(
    () => new Map(transactions.map((tx) => [tx.id, tx])),
    [transactions]
  );

  const itemCatMap = useMemo(
    () => new Map(items.map((i) => [i.code, i.category])),
    [items]
  );

  const pendingRevisionsCount = useMemo(
    () =>
      revisionRequests.filter(
        (r) => r.status === 'PENDING_MANAGER' || r.status === 'APPROVED_FOR_ADMIN'
      ).length,
    [revisionRequests]
  );

  const secondaryPendingRevisionsCount = useMemo(
    () =>
      revisionRequests.filter(
        (r) =>
          (r.status === 'PENDING_MANAGER' || r.status === 'APPROVED_FOR_ADMIN') &&
          isSecondaryScopeRevision(r, txMap, itemCatMap)
      ).length,
    [revisionRequests, txMap, itemCatMap]
  );

  const activePendingRevisionsCount = isSecondaryWorkspace
    ? secondaryPendingRevisionsCount
    : pendingRevisionsCount;

  const auditUntracedTotalKg = useMemo(
    () => Number((fifoResult.totalUnallocated + ntmSummary.totalUntracedKg).toFixed(2)),
    [fifoResult.totalUnallocated, ntmSummary.totalUntracedKg]
  );

  const activeAuditUntracedTotalKg = useMemo(
    () =>
      isSecondaryWorkspace
        ? Number((secondaryDustTraceSummary.untracedKg + ntmSummary.totalUntracedKg).toFixed(2))
        : auditUntracedTotalKg,
    [isSecondaryWorkspace, secondaryDustTraceSummary.untracedKg, ntmSummary.totalUntracedKg, auditUntracedTotalKg]
  );

  const activeBlockStockKg = isSecondaryWorkspace ? 0 : totalBlockStockKg;

  const scopedAuditLogs = useMemo(() => {
    if (!isSecondaryWorkspace) return auditLogs;
    return auditLogs.filter((log) =>
      /secondary|ntm|dust|8100|sec|bridge|waste|revisi|revision/i.test(
        `${log.action} ${log.target} ${log.detail}`
      )
    );
  }, [auditLogs, isSecondaryWorkspace]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    if (!q) return scopedAuditLogs;
    return scopedAuditLogs.filter((log) =>
      [log.user, log.action, log.target, log.detail, log.time]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [scopedAuditLogs, auditQuery]);

  const auditReportRows = useMemo(
    () =>
      filteredAuditLogs.map((log) => ({
        ID: log.id,
        Timestamp: log.time,
        User: log.user,
        Action: log.action,
        Target: log.target,
        Detail: log.detail,
      })),
    [filteredAuditLogs]
  );

  const chamberReport = useMemo(
    () => buildChamberCapacityReport(items, transactions),
    [items, transactions]
  );

  const handleReset = () => {
    setFilterType('');
    setFilterFrom('');
    setFilterTo('');
    setFilterQuery('');
  };

  const handlePresetAllDates = () => {
    setFilterFrom('');
    setFilterTo('');
  };

  const handlePresetThisMonth = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
    setFilterFrom(`${y}-${m}-01`);
    setFilterTo(`${y}-${m}-${String(lastDay).padStart(2, '0')}`);
  };

  const handlePresetLast30Days = () => {
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - 30);
    setFilterFrom(start.toISOString().slice(0, 10));
    setFilterTo(end.toISOString().slice(0, 10));
  };

  const handleExportTxCsv = () => {
    const headers = [
      'ID',
      'Timestamp',
      'Type',
      'Item_Code',
      'Item_Name',
      'SLOC_From',
      'SLOC_To',
      'Transfer_Qty_Kg',
      'Qty_Delta_Kg',
      'Opening_Bal_Kg',
      'Closing_Bal_Kg',
      'Barcode',
      'Batch_No',
      'Lot_ID',
      'Grade',
      'Crop_Year',
      'PO_No',
      'BL_No',
      'AJU_Reg_No',
      'Chamber_Start',
      'Chamber_End',
      'Block_Status',
      'TM_Doc_No',
      'Outflow_Purpose',
      'Doc_Ref',
      'Fumigation_Start',
      'Fumigation_End',
      'Stuffing_Date',
      'Operator',
      'Notes',
    ];
    toCsvFromObjects('laporan_mutasi_stok_wms.csv', headers, mutasiReportRows);
  };

  const handleExportAuditCsv = () => {
    toCsvFromObjects(
      isSecondaryWorkspace ? 'audit_trail_secondary.csv' : 'audit_trail_wms.csv',
      ['ID', 'Timestamp', 'User', 'Action', 'Target', 'Detail'],
      auditReportRows
    );
  };

  const handleDownloadSecondaryWorkbook = () => {
    const sheets: SheetDef[] = [
      { name: 'NTM_Mass_Balance', rows: buildNtmAuditSummarySheet(ntmSummary) },
      { name: `Secondary_Dust_Trace_${activeMonth}`, rows: secondaryDustTraceRows },
      { name: 'Secondary_Dust_8100', rows: secondaryDustUploadRows },
      { name: 'CutRag_Tobacco_Composition', rows: secondaryCutRagTobaccoRows },
      { name: 'Secondary_FG_PPG_Bridge', rows: secondaryBridgeReportRows },
      { name: 'Secondary_NTM_Trace', rows: ntmAuditReportRows },
      { name: 'Secondary_NTM_Pemakaian_GI', rows: ntmGiFifoReportRows },
      { name: 'Secondary_NTM_Lots', rows: ntmLotLedgerReportRows },
      { name: 'NTM_Conversion_Rules', rows: ntmRulesReportRows },
      { name: 'Audit_Trail_Secondary', rows: auditReportRows },
    ];
    downloadWorkbook(`wms_secondary_laporan_${activeMonth}.xlsx`, sheets);
  };

  const handleDownloadFullWorkbook = () => {
    if (!isAdmin) return;
    const sheets: SheetDef[] = [
      { name: 'Saldo_Stok_CropYear', rows: saldoReportRows },
      {
        name: 'Kapasitas_Chamber_1_6',
        rows: chamberReport.summaryRows as unknown as Record<string, string | number>[],
      },
      { name: 'Warehouse_List_7100', rows: wip7100ReportRows },
      { name: 'Block_Stock_TM', rows: blockStockReportRows },
      { name: 'Mutasi_Stok', rows: mutasiReportRows },
      { name: `Inbound_${activeMonth}`, rows: inboundReportRows },
      { name: `Move_Prod_${activeMonth}`, rows: prodReportRows },
      { name: `Sales_Dispose_${activeMonth}`, rows: salesDisposeReportRows },
    ];
    if (canTrace) {
      sheets.push({ name: 'Secondary_Dust_8100', rows: secondaryDustUploadRows });
      sheets.push({ name: 'Secondary_FG_PPG_Bridge', rows: secondaryBridgeReportRows });
      sheets.push({ name: `Waste_FIFO_${activeMonth}`, rows: traceReportRows });
      sheets.push({ name: `FIFO_Lots_${activeMonth}`, rows: fifoLotRows });
      sheets.push({
        name: `Kuota_Stock_FIFO_${activeMonth}`,
        rows: fifoQuotaReportRows,
      });
      sheets.push({ name: 'NTM_Mass_Balance', rows: buildNtmAuditSummarySheet(ntmSummary) });
      sheets.push({ name: 'Secondary_NTM_Trace', rows: ntmAuditReportRows });
      sheets.push({ name: 'Secondary_NTM_Pemakaian_GI', rows: ntmGiFifoReportRows });
      sheets.push({ name: 'Secondary_NTM_Lots', rows: ntmLotLedgerReportRows });
      sheets.push({ name: 'NTM_Conversion_Rules', rows: ntmRulesReportRows });
    }
    sheets.push({ name: 'Audit_Trail', rows: auditReportRows });
    if (isAdmin && wasteBoms.length > 0) {
      sheets.push({
        name: 'Master_BOM_Waste',
        rows: wasteBoms.map((b) => ({
          FG_Code: b.finishedGoodCode,
          Waste_Code: b.wasteCode,
          Waste_Name: b.wasteName,
          Level: b.level ?? '-',
          Parent_Code: b.parentCode ?? '-',
          Process: b.processName,
          Source_Code: b.sourceItemCode,
          Source_Name: b.sourceItemName,
          Qty_Per_100Kg: b.bomQty,
          UoM: b.uom ?? 'KG',
          Ratio_Per_100Kg_Pct: b.ratioPer100KgPct ?? b.bomQty,
          Share_Pct: Number((b.shareRatio * 100).toFixed(2)),
        })),
      });
    }
    if (isAdmin && bomHierarchy.length > 0) {
      sheets.push({
        name: 'BOM_Hierarchy_100Kg',
        rows: bomHierarchy.map((n) => ({
          FG_Code: n.fgCode,
          Level: n.level,
          Parent_Code: n.parentCode,
          Component_Number: n.componentCode,
          Object_Description: n.description,
          Qty_Per_100Kg: n.compQtyPer100Kg,
          UoM: n.uom,
          Ratio_Per_100Kg_Pct: n.ratioPer100KgPct,
          Ratio_In_Parent_Pct: n.shareInParentPct,
          Node_Type: n.nodeType,
        })),
      });
    }
    downloadWorkbook(`wms_laporan_lengkap_${activeMonth}.xlsx`, sheets);
  };

  const secondaryReportsHubSection = (
    <section
      aria-label={t.laporan.secHubTitle}
      className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h3 className="font-headline text-headline-md text-light-on-surface">
            {t.laporan.secHubTitle}
          </h3>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t.laporan.secHubSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <Calendar className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
          <label
            htmlFor="sec-report-hub-month"
            className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap"
          >
            {t.laporan.hubMonthLabel}
          </label>
          <select
            id="sec-report-hub-month"
            value={activeMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 border border-light-outline-variant rounded-DEFAULT overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-light-outline-variant">
        {/* Card 1: Secondary Dust -> Primary 8100 */}
        <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-gutter-xs min-w-0">
                <Warehouse className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
                <h4 className="font-label text-label-lg text-light-on-surface truncate">
                  {t.laporan.repSecDustTitle}
                </h4>
              </div>
              <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                {t.laporan.rowsKgBadge(
                  isSecondaryWorkspace ? secondaryDustTraceRows.length : secondaryDustUploadRows.length,
                  (isSecondaryWorkspace
                    ? secondaryDustTraceSummary.totalDustKg
                    : primary8100DustBalanceKg
                  ).toLocaleString('id-ID')
                )}
              </span>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.laporan.repSecDustDesc}
            </p>
          </div>
          <div className="flex items-center gap-gutter-xs pt-1">
            <button
              type="button"
              onClick={() =>
                downloadWorkbook(`secondary_dust_8100_${activeMonth}.xlsx`, [
                  { name: `Secondary_Dust_Trace_${activeMonth}`, rows: secondaryDustTraceRows },
                  { name: 'Secondary_Dust_8100', rows: secondaryDustUploadRows },
                ])
              }
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.laporan.btnExcel}</span>
            </button>
            {!isViewer && (
              <button
                type="button"
                onClick={() =>
                  toCsvFromObjects(
                    `secondary_dust_trace_${activeMonth}.csv`,
                    Object.keys(
                      secondaryDustTraceRows[0] ?? {
                        Month: '',
                        Waste_Date: '',
                        Waste_Code: '',
                        Waste_Name: '',
                        Secondary_FG: '',
                        From_Cut_Rag: '',
                        Primary_PPG_Order: '',
                        Tobacco_Material_Code: '',
                        Tobacco_Material_Name: '',
                        BOM_Share_Pct: '',
                        FIFO_Lot_ID: '',
                        PO_No: '',
                        AJU_Reg_No: '',
                        Allocated_Kg: '',
                        Status: '',
                      }
                    ),
                    secondaryDustTraceRows
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnCsv}</span>
              </button>
            )}
          </div>
        </article>

        {/* Card 2: Secondary Tobacco Bridge (FG <-> Cut Rag PPG <-> Tobacco Material <-> PO/AJU) */}
        <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-gutter-xs min-w-0">
                <GitBranch className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                <h4 className="font-label text-label-lg text-light-on-surface truncate">
                  {t.laporan.repSecBridgeTitle}
                </h4>
              </div>
              <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                {t.laporan.rowsKgBadge(
                  secondaryBridgeReportRows.length,
                  secondaryBridgeFgQtyTotal.toLocaleString('id-ID')
                )}
              </span>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.laporan.repSecBridgeDesc}
            </p>
          </div>
          <div className="flex items-center gap-gutter-xs pt-1">
            <button
              type="button"
              onClick={() =>
                downloadWorkbook(`secondary_fg_ppg_bridge_${activeMonth}.xlsx`, [
                  { name: 'CutRag_Tobacco_Composition', rows: secondaryCutRagTobaccoRows },
                  { name: 'Secondary_FG_PPG_Bridge', rows: secondaryBridgeReportRows },
                ])
              }
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.laporan.btnExcel}</span>
            </button>
            {!isViewer && (
              <button
                type="button"
                onClick={() =>
                  toCsvFromObjects(
                    `cutrag_tobacco_composition_${activeMonth}.csv`,
                    Object.keys(
                      secondaryCutRagTobaccoRows[0] ?? {
                        Secondary_Order: '',
                        Prod_Date: '',
                        FG_Code: '',
                        FG_Name: '',
                        CutRag_Code: '',
                        Primary_PPG_No: '',
                        Tobacco_Code: '',
                        Tobacco_Name: '',
                        BOM_Share_Pct: '',
                        FIFO_Lot_IDs: '',
                        PO_Numbers: '',
                        AJU_Reg_Numbers: '',
                      }
                    ),
                    secondaryCutRagTobaccoRows
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnCsv}</span>
              </button>
            )}
          </div>
        </article>

        {/* Card 3: Secondary NTM & Bonded Zone AJU Audit */}
        <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-gutter-xs min-w-0">
                <ShieldCheck className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                <h4 className="font-label text-label-lg text-light-on-surface truncate">
                  {t.laporan.repSecNtmTitle}
                </h4>
              </div>
              <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                {t.laporan.rowsKgBadge(
                  ntmAuditReportRows.length,
                  ntmSummary.totalWasteKg.toLocaleString('id-ID')
                )}
              </span>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.laporan.repSecNtmDesc}
            </p>
          </div>
          <div className="flex items-center gap-gutter-xs pt-1">
            <button
              type="button"
              onClick={() =>
                downloadWorkbook(`secondary_ntm_aju_audit_${activeMonth}.xlsx`, [
                  { name: 'Secondary_NTM_Trace', rows: ntmAuditReportRows },
                  { name: 'Secondary_NTM_Pemakaian_GI', rows: ntmGiFifoReportRows },
                  { name: 'Secondary_NTM_Lots', rows: ntmLotLedgerReportRows },
                  { name: 'NTM_Conversion_Rules', rows: ntmRulesReportRows },
                ])
              }
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.laporan.btnExcel}</span>
            </button>
            {!isViewer && (
              <button
                type="button"
                onClick={() =>
                  toCsvFromObjects(
                    `secondary_ntm_aju_audit_${activeMonth}.csv`,
                    Object.keys(
                      ntmAuditReportRows[0] ?? {
                        Waste_Date: '',
                        Waste_Doc_No: '',
                        Work_Order_Issue_Doc: '',
                        FG_Code: '',
                        Waste_Code: '',
                        Waste_KG: '',
                        Underlying_NTM_Code: '',
                        Converted_KG: '',
                        AJU_Links: '',
                        Status: '',
                      }
                    ),
                    ntmAuditReportRows
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnCsv}</span>
              </button>
            )}
          </div>
        </article>
      </div>
    </section>
  );

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            {isSecondaryWorkspace ? t.laporan.secondaryTitle : t.laporan.title}
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {isSecondaryWorkspace ? t.laporan.secondarySubtitle : t.laporan.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          {canViewPage('pembatalan') && !isViewer && (
            <button
              type="button"
              onClick={() => onNavigate('pembatalan')}
              className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low whitespace-nowrap transition-colors duration-state-change"
            >
              <Undo2 className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>{t.common.navPembatalan}</span>
            </button>
          )}
          {isSecondaryWorkspace ? (
            <button
              type="button"
              onClick={handleDownloadSecondaryWorkbook}
              className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
            >
              <FileSpreadsheet className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>{t.laporan.downloadSecondaryXlsx}</span>
            </button>
          ) : isAdmin ? (
            <button
              type="button"
              onClick={handleDownloadFullWorkbook}
              className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
            >
              <FileSpreadsheet className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>{t.laporan.downloadAllXlsx}</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.laporan.fullWorkbookAdminOnly}</span>
            </span>
          )}
        </div>
      </div>

      {isViewer && (
        <div
          role="status"
          className="rounded-DEFAULT bg-light-primary/10 border border-light-primary/25 px-4 py-3 font-body text-body-md text-light-on-surface flex items-center gap-gutter-xs"
        >
          <Eye className="w-[18px] h-[18px] text-light-primary shrink-0" aria-hidden="true" />
          <span>{t.laporan.readOnlyBanner}</span>
        </div>
      )}

      {/* Pre-Audit Compliance & Health Strip */}
      <section
        aria-label={t.laporan.auditHealthTitle}
        className={`rounded-md border px-gutter-lg py-3 flex flex-wrap items-center justify-between gap-2 ${
          ntmSummary.missingAjuCount === 0 &&
          activeAuditUntracedTotalKg <= 0.01 &&
          activePendingRevisionsCount === 0 &&
          activeBlockStockKg <= 0.01
            ? 'bg-success-container/35 border-success/30 text-light-on-surface'
            : 'bg-warning-container/35 border-warning/40 text-light-on-surface'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 font-body text-body-md">
          {ntmSummary.missingAjuCount === 0 &&
          activeAuditUntracedTotalKg <= 0.01 &&
          activePendingRevisionsCount === 0 &&
          activeBlockStockKg <= 0.01 ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
              <span className="font-label text-label-lg">{t.laporan.auditHealthTitle}:</span>
              <span>{t.laporan.auditHealthPass}</span>
            </>
          ) : (
            <>
              <ShieldAlert className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
              <span className="font-label text-label-lg">{t.laporan.auditHealthTitle}:</span>
              <span className="text-light-on-surface-variant">{t.laporan.auditHealthReview}</span>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-label-sm tabular-nums">
                {ntmSummary.missingAjuCount > 0 && (
                  <span className="px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant">
                    {t.laporan.auditHealthMissingAju(ntmSummary.missingAjuCount)}
                  </span>
                )}
                {activeAuditUntracedTotalKg > 0.01 && (
                  <span className="px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant">
                    {t.laporan.auditHealthUntraced(activeAuditUntracedTotalKg.toLocaleString('id-ID'))}
                  </span>
                )}
                {activePendingRevisionsCount > 0 && (
                  <span className="px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant">
                    {t.laporan.auditHealthPendingRev(activePendingRevisionsCount)}
                  </span>
                )}
                {!isSecondaryWorkspace && activeBlockStockKg > 0.01 && (
                  <span className="px-2 py-0.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant">
                    {t.laporan.auditHealthBlocked(activeBlockStockKg.toLocaleString('id-ID'))}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {(isSecondaryWorkspace || canTrace) && secondaryReportsHubSection}

      {isSecondaryWorkspace && (
        <section
          aria-label={t.laporan.secPreviewTitle}
          className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.laporan.secPreviewTitle}
            </h3>
            <div
              role="tablist"
              aria-label={t.laporan.secPreviewTitle}
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant"
            >
              <button
                type="button"
                role="tab"
                aria-selected={secPreviewTab === 'dust'}
                onClick={() => setSecPreviewTab('dust')}
                className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                  secPreviewTab === 'dust'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.laporan.secPreviewTabDust}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={secPreviewTab === 'dust-sync'}
                onClick={() => setSecPreviewTab('dust-sync')}
                className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                  secPreviewTab === 'dust-sync'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.laporan.secPreviewTabDustSync}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={secPreviewTab === 'bridge'}
                onClick={() => setSecPreviewTab('bridge')}
                className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                  secPreviewTab === 'bridge'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.laporan.secPreviewTabBridge}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={secPreviewTab === 'ntm'}
                onClick={() => setSecPreviewTab('ntm')}
                className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                  secPreviewTab === 'ntm'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.laporan.secPreviewTabNtm}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={secPreviewTab === 'ntm-gi'}
                onClick={() => setSecPreviewTab('ntm-gi')}
                className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                  secPreviewTab === 'ntm-gi'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.laporan.secPreviewTabNtmGi}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={secPreviewTab === 'ntm-lots'}
                onClick={() => setSecPreviewTab('ntm-lots')}
                className={`px-3 py-1.5 rounded-sm font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                  secPreviewTab === 'ntm-lots'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {t.laporan.secPreviewTabNtmLots}
              </button>
            </div>
          </div>

          {secPreviewTab === 'dust' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.secColDustWaste}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.secColSecFg}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.secColFromCutRag}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.secColFromTobacco}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.secColTobaccoLotDoc}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.laporan.colQty}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {secondaryDustTraceRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-light-on-surface-variant">
                        -
                      </td>
                    </tr>
                  ) : (
                    secondaryDustTraceRows.map((row, idx) => (
                      <tr
                        key={`${row.Waste_Date}-${row.Waste_Code}-${row.Tobacco_Material_Code}-${row.FIFO_Lot_ID}-${idx}`}
                        className="hover:bg-light-surface-container-low/60 align-top"
                      >
                        <td className="px-3 py-2">
                          <div className="font-label text-label-lg text-light-on-surface">
                            {row.Waste_Name}
                          </div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {row.Waste_Date} · {row.Waste_Code} · {row.Waste_Batch_Ref}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-light-on-surface">
                          {row.Secondary_FG}
                        </td>
                        <td className="px-3 py-2">
                          <div>{row.From_Cut_Rag}</div>
                          <div className="font-mono text-label-sm text-light-primary">
                            {row.Primary_PPG_Order}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-label text-label-lg">{row.Tobacco_Material_Name}</div>
                          <div className="font-mono text-label-sm text-light-primary">
                            {row.Tobacco_Material_Code} · Share {row.BOM_Share_Pct}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm">
                          <div>
                            {row.FIFO_Lot_ID} · {row.Batch_No} · CY {row.Crop_Year}
                          </div>
                          <div className="text-label-sm text-success">
                            PO: {row.PO_No} · AJU: {row.AJU_Reg_No}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                          <div className="font-semibold text-light-on-surface">
                            {Number(row.Allocated_Kg).toLocaleString('id-ID')} kg
                          </div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            {row.Status}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {secPreviewTab === 'dust-sync' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.colTime}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      Stage
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.colItem}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.laporan.colQty}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.laporan.colAfter}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.colNote}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {secondaryDustUploadRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-light-on-surface-variant">
                        -
                      </td>
                    </tr>
                  ) : (
                    secondaryDustUploadRows.map((row, idx) => (
                      <tr key={`${row.ID}-${idx}`} className="hover:bg-light-surface-container-low/60 align-top">
                        <td className="px-3 py-2 font-mono text-mono-sm whitespace-nowrap">
                          {row.Timestamp}
                        </td>
                        <td className="px-3 py-2 font-mono text-label-sm">
                          <span className="px-2 py-0.5 rounded-DEFAULT border bg-light-primary/10 text-light-primary border-light-primary/25 whitespace-nowrap">
                            SECONDARY → 8100
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          {row.Item_Name} ({row.Item_Code})
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right">
                          {Number(row.Qty_Kg) > 0
                            ? `+${Number(row.Qty_Kg).toLocaleString('id-ID')}`
                            : Number(row.Qty_Kg).toLocaleString('id-ID')}
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right">
                          {Number(row.Closing_Bal_Kg).toLocaleString('id-ID')}
                        </td>
                        <td className="px-3 py-2 text-light-on-surface-variant">
                          <div>{row.Notes}</div>
                          {!isViewer && canViewPage('pembatalan') && onRequestRevision && (
                            <button
                              type="button"
                              onClick={() => onRequestRevision(row.ID)}
                              className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low text-light-primary font-label text-label-sm hover:border-light-primary whitespace-nowrap"
                            >
                              <FileEdit className="w-3 h-3" aria-hidden="true" />
                              <span>{t.laporan.requestRevisionBtn}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {secPreviewTab === 'bridge' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColOrder}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColFg}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColCutRag}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColPrimaryPpg}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.laporan.secColTobaccoList}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColRawDocs}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.secColStatus}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {fifoResult.secondaryBridges.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-light-on-surface-variant">
                        {t.traceability.bridgeEmpty}
                      </td>
                    </tr>
                  ) : (
                    fifoResult.secondaryBridges.map((b, i) => (
                      <tr key={`${b.prodOrder}-${i}`} className="hover:bg-light-surface-container-low/60 align-top">
                        <td className="px-3 py-2 font-mono text-mono-sm whitespace-nowrap">
                          {b.prodDate} · {b.prodOrder}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-label text-label-lg">{b.fgName}</div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {b.fgCode} · {b.fgQty.toLocaleString('id-ID')} {b.fgUom}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div>{b.cutRagName}</div>
                          <div className="font-mono text-label-sm text-light-primary">
                            {b.cutRagCode} · {b.cutRagConsumedKg.toLocaleString('id-ID')} kg
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm whitespace-nowrap">
                          PPG {b.primaryPpgNo} · {b.primaryProdOrder}
                        </td>
                        <td className="px-3 py-2">
                          {b.tobaccoMaterials.length === 0 ? (
                            <span className="text-light-on-surface-variant">-</span>
                          ) : (
                            <div className="flex flex-col gap-0.5">
                              {b.tobaccoMaterials.slice(0, 5).map((tm) => (
                                <div key={`${b.id}-${tm.itemCode}`} className="font-mono text-label-sm">
                                  <span className="font-semibold text-light-on-surface">{tm.itemName}</span>{' '}
                                  <span className="text-light-primary">({tm.itemCode} · {tm.ratioPct}%)</span>
                                  {tm.lotIds.length > 0 && (
                                    <span className="text-light-on-surface-variant"> · {tm.lotIds.slice(0, 2).join(', ')}</span>
                                  )}
                                </div>
                              ))}
                              {b.tobaccoMaterials.length > 5 && (
                                <div className="font-mono text-label-sm text-light-on-surface-variant">
                                  +{b.tobaccoMaterials.length - 5} material lainnya (unduh Excel)
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm text-light-on-surface-variant">
                          {b.linkedPoAju.join(', ') || '-'}
                        </td>
                        <td className="px-3 py-2 font-mono text-label-sm">
                          <span className="px-2 py-0.5 rounded-DEFAULT bg-success-container/40 text-on-success-container">
                            {b.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {secPreviewTab === 'ntm' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmColWasteDoc}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmColFgOrder}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.traceability.ntmColWasteKg}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmColConversion}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmColLotAju}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.colStatus}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {ntmAuditReportRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-light-on-surface-variant">
                        {t.traceability.ntmEmptyTrace}
                      </td>
                    </tr>
                  ) : (
                    ntmAuditReportRows.map((r, i) => (
                      <tr key={`${r.Waste_Date}-${r.Waste_Code}-${i}`} className="hover:bg-light-surface-container-low/60">
                        <td className="px-3 py-2 font-mono text-mono-sm whitespace-nowrap">
                          <div>{r.Waste_Date}</div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            Doc: {r.Waste_Doc_No} · Issue: {r.Work_Order_Issue_Doc}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-label text-label-lg">{r.FG_Name}</div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {r.FG_Code} · WO {r.Work_Order}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right">
                          {Number(r.Waste_KG).toLocaleString('id-ID')} kg
                        </td>
                        <td className="px-3 py-2">
                          <div>
                            {r.Underlying_NTM_Name} ({r.Underlying_NTM_Code})
                          </div>
                          <div className="font-mono text-label-sm text-light-primary">
                            {Number(r.Converted_KG).toLocaleString('id-ID')} kg ({r.Converted_Units} {r.Native_UOM})
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm">
                          <div>{r.WMS_Original_Lots}</div>
                          <div className="text-label-sm text-success">AJU: {r.AJU_Links}</div>
                        </td>
                        <td className="px-3 py-2 font-mono text-label-sm">
                          {r.Status}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {secPreviewTab === 'ntm-gi' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmColGiOrderFg}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmColFgOrder}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmColGiMaterial}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.traceability.ntmColGiActualFifo}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmColLotAju}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.colStatus}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {ntmGiFifoReportRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-light-on-surface-variant">
                        {t.traceability.ntmEmptyGiFifo}
                      </td>
                    </tr>
                  ) : (
                    ntmGiFifoReportRows.map((g, i) => (
                      <tr key={`${g.Prod_Order}-${g.NTM_Code}-${i}`} className="hover:bg-light-surface-container-low/60 align-top">
                        <td className="px-3 py-2 font-mono text-mono-sm whitespace-nowrap">
                          <div>{g.Posting_Date} · WO {g.Prod_Order}</div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            GI: {g.SAP_GI_Doc} · GR: {g.SAP_GR_Doc}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-label text-label-lg">{g.FG_Name}</div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                            {g.FG_Code} · {g.FG_Output}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-label text-label-lg">{g.NTM_Name}</div>
                          <div className="font-mono text-label-sm text-light-primary">
                            {g.NTM_Code} · {g.Usage_Source}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                          <div className="font-semibold text-light-on-surface">
                            GI {Number(g.Actual_GI_Kg).toLocaleString('id-ID')} kg
                          </div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            BOM {Number(g.BOM_Std_Kg).toLocaleString('id-ID')} kg · Var{' '}
                            <span
                              className={
                                Number(g.Variance_Kg) > 0
                                  ? 'text-warning'
                                  : Number(g.Variance_Kg) < 0
                                  ? 'text-success'
                                  : ''
                              }
                            >
                              {Number(g.Variance_Kg) >= 0 ? '+' : ''}
                              {Number(g.Variance_Kg).toLocaleString('id-ID')} kg
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm">
                          <div>{g.WMS_Original_Lots}</div>
                          <div className="text-label-sm text-success">AJU: {g.AJU_Links}</div>
                        </td>
                        <td className="px-3 py-2 font-mono text-label-sm whitespace-nowrap">
                          {g.Status}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {secPreviewTab === 'ntm-lots' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmColWmsOrigLot}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmColAjuPoDoc}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.ntmColNtmMaterial}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.traceability.colInitialQty}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.traceability.ntmColGiConsumed}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      {t.traceability.colRemainingQty}
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      {t.traceability.colLotStatus}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
                  {ntmLotLedgerReportRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-light-on-surface-variant">
                        {t.traceability.ntmEmptyTrace}
                      </td>
                    </tr>
                  ) : (
                    ntmLotLedgerReportRows.map((l, i) => (
                      <tr key={`${l.WMS_Lot}-${l.NTM_Code}-${i}`} className="hover:bg-light-surface-container-low/60 align-top">
                        <td className="px-3 py-2 font-mono text-mono-sm whitespace-nowrap">
                          <div className="font-semibold text-light-primary">{l.WMS_Lot}</div>
                          <div className="text-label-sm text-light-on-surface-variant">{l.Original_Lot}</div>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm">
                          <div className={l.No_AJU !== '-' ? 'text-success font-medium' : 'text-warning font-medium'}>
                            {l.Jenis_Dokumen} · {l.No_AJU}
                          </div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            PO {l.PO_No} · GR {l.No_Bukti_Penerimaan}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-label text-label-lg">{l.NTM_Name}</div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {l.NTM_Code} · {l.Native_UOM}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                          {Number(l.Received_Kg).toLocaleString('id-ID')} kg
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                          <div>{Number(l.GI_Prod_Consumed_Kg).toLocaleString('id-ID')} kg</div>
                          {Number(l.Waste_Linked_Kg) > 0 && (
                            <div className="text-label-sm text-light-on-surface-variant">
                              Waste {Number(l.Waste_Linked_Kg).toLocaleString('id-ID')} kg
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm font-semibold tabular-nums text-right whitespace-nowrap">
                          {Number(l.Remaining_FIFO_Kg).toLocaleString('id-ID')} kg
                        </td>
                        <td className="px-3 py-2 font-mono text-label-sm whitespace-nowrap">
                          {l.Status}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Unified Report Download Center (Primary Workspace) */}
      {!isSecondaryWorkspace && (
      <section
        aria-label={t.laporan.hubTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.laporan.hubTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t.laporan.hubSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-gutter-sm">
            <Calendar className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
            <label
              htmlFor="report-hub-month"
              className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap"
            >
              {t.laporan.hubMonthLabel}
            </label>
            <select
              id="report-hub-month"
              value={activeMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 border border-light-outline-variant rounded-DEFAULT overflow-hidden divide-y md:divide-y-0">
          <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm border-b border-light-outline-variant md:border-r">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <PackageCheck className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                  <h4 className="font-label text-label-lg text-light-on-surface truncate">
                    {t.laporan.repSaldoTitle}
                  </h4>
                </div>
                <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                  {t.laporan.rowsKgBadge(
                    saldoReportRows.length,
                    totalStockKg.toLocaleString('id-ID')
                  )}
                </span>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.laporan.repSaldoDesc}
              </p>
            </div>
            <div className="flex items-center gap-gutter-xs pt-1">
              <button
                type="button"
                onClick={() =>
                  downloadWorkbook(`saldo_stok_cropyear_${activeMonth}.xlsx`, [
                    { name: 'Saldo_Stok_CropYear', rows: saldoReportRows },
                  ])
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnExcel}</span>
              </button>
              {!isViewer && (
                <button
                  type="button"
                  onClick={() =>
                    toCsvFromObjects(
                      `saldo_stok_cropyear_${activeMonth}.csv`,
                      Object.keys(saldoReportRows[0] ?? {}),
                      saldoReportRows
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.laporan.btnCsv}</span>
                </button>
              )}
            </div>
          </article>

          <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm border-b border-light-outline-variant xl:border-r">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <ArrowLeftRight className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                  <h4 className="font-label text-label-lg text-light-on-surface truncate">
                    {t.laporan.repMutasiTitle}
                  </h4>
                </div>
                <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                  {t.laporan.rowsBadge(mutasiReportRows.length)}
                </span>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.laporan.repMutasiDesc}
              </p>
            </div>
            <div className="flex items-center gap-gutter-xs pt-1">
              <button
                type="button"
                onClick={() =>
                  downloadWorkbook(`mutasi_stok_wms.xlsx`, [
                    { name: 'Mutasi_Stok', rows: mutasiReportRows },
                  ])
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnExcel}</span>
              </button>
              {!isViewer && (
                <button
                  type="button"
                  onClick={handleExportTxCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.laporan.btnCsv}</span>
                </button>
              )}
            </div>
          </article>

          <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm border-b border-light-outline-variant md:border-r xl:border-r-0">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <PackagePlus className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                  <h4 className="font-label text-label-lg text-light-on-surface truncate">
                    {t.laporan.repInboundTitle}
                  </h4>
                </div>
                <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                  {t.laporan.rowsKgBadge(
                    inboundReportRows.length,
                    totalInboundKg.toLocaleString('id-ID')
                  )}
                </span>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.laporan.repInboundDesc}
              </p>
            </div>
            <div className="flex items-center gap-gutter-xs pt-1">
              <button
                type="button"
                onClick={() =>
                  downloadWorkbook(`inbound_po_aju_${activeMonth}.xlsx`, [
                    { name: `Inbound_${activeMonth}`, rows: inboundReportRows },
                  ])
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnExcel}</span>
              </button>
              {!isViewer && (
                <button
                  type="button"
                  onClick={() =>
                    toCsvFromObjects(
                      `inbound_po_aju_${activeMonth}.csv`,
                      Object.keys(
                        inboundReportRows[0] ?? {
                          ID: '',
                          Timestamp: '',
                          Item_Code: '',
                          Item_Name: '',
                          Batch_No: '',
                          Lot_ID: '',
                          Qty_In_Kg: '',
                          PO_No: '',
                          AJU_Reg_No: '',
                        }
                      ),
                      inboundReportRows
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.laporan.btnCsv}</span>
                </button>
              )}
            </div>
          </article>

          <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm border-b xl:border-b-0 border-light-outline-variant xl:border-r">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <Factory className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                  <h4 className="font-label text-label-lg text-light-on-surface truncate">
                    {t.laporan.repProdTitle}
                  </h4>
                </div>
                <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                  {t.laporan.rowsKgBadge(
                    prodReportRows.length,
                    totalProdKg.toLocaleString('id-ID')
                  )}
                </span>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.laporan.repProdDesc}
              </p>
            </div>
            <div className="flex items-center gap-gutter-xs pt-1">
              <button
                type="button"
                onClick={() =>
                  downloadWorkbook(`move_produksi_${activeMonth}.xlsx`, [
                    { name: `Move_Prod_${activeMonth}`, rows: prodReportRows },
                  ])
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnExcel}</span>
              </button>
              {!isViewer && (
                <button
                  type="button"
                  onClick={() =>
                    toCsvFromObjects(
                      `move_produksi_${activeMonth}.csv`,
                      Object.keys(
                        prodReportRows[0] ?? {
                          ID: '',
                          Timestamp: '',
                          Item_Code: '',
                          Item_Name: '',
                          Batch_No: '',
                          Lot_ID: '',
                          Carton_No: '',
                          Barcode: '',
                          Qty_Moved_Kg: '',
                        }
                      ),
                      prodReportRows
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.laporan.btnCsv}</span>
                </button>
              )}
            </div>
          </article>

          {canTrace && (
            <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm border-b md:border-b-0 border-light-outline-variant md:border-r">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-center gap-gutter-xs min-w-0">
                    <GitBranch className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                    <h4 className="font-label text-label-lg text-light-on-surface truncate">
                      {isAdmin ? t.laporan.repTraceTitle : t.laporan.repTraceTitleOperator}
                    </h4>
                  </div>
                  <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                    {t.laporan.rowsKgBadge(
                      fifoResult.traceRows.length,
                      fifoResult.totalWaste.toLocaleString('id-ID')
                    )}
                  </span>
                </div>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {isAdmin ? t.laporan.repTraceDesc : t.laporan.repTraceDescOperator}
                </p>
              </div>
              <div className="flex items-center gap-gutter-xs pt-1">
                <button
                  type="button"
                  onClick={() =>
                    downloadWorkbook(`waste_fifo_trace_${activeMonth}.xlsx`, [
                      { name: `Waste_FIFO_${activeMonth}`, rows: traceReportRows },
                      { name: `FIFO_Lots_${activeMonth}`, rows: fifoLotRows },
                    ])
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.laporan.btnExcel}</span>
                </button>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() =>
                      toCsvFromObjects(
                        `waste_fifo_trace_${activeMonth}.csv`,
                        Object.keys(
                          traceReportRows[0] ?? {
                            Month: '',
                            Waste_Date: '',
                            Waste_Code: '',
                            Waste_Name: '',
                            Total_Waste_Kg: '',
                            Status: '',
                          }
                        ),
                        traceReportRows
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.laporan.btnCsv}</span>
                  </button>
                )}
              </div>
            </article>
          )}

          <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm border-b xl:border-b-0 border-light-outline-variant">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <ShieldCheck className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                  <h4 className="font-label text-label-lg text-light-on-surface truncate">
                    {t.laporan.repAuditTitle}
                  </h4>
                </div>
                <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                  {t.laporan.rowsBadge(auditReportRows.length)}
                </span>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.laporan.repAuditDesc}
              </p>
            </div>
            <div className="flex items-center gap-gutter-xs pt-1">
              <button
                type="button"
                onClick={() =>
                  downloadWorkbook(`audit_trail_wms.xlsx`, [
                    { name: 'Audit_Trail', rows: auditReportRows },
                  ])
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnExcel}</span>
              </button>
              {!isViewer && (
                <button
                  type="button"
                  onClick={handleExportAuditCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.laporan.btnCsv}</span>
                </button>
              )}
            </div>
          </article>

          <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm border-t border-light-outline-variant xl:border-r">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <Warehouse className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                  <h4 className="font-label text-label-lg text-light-on-surface truncate">
                    {t.laporan.repChamberTitle}
                  </h4>
                </div>
                <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                  {chamberReport.totalPct}% · {chamberReport.totalUsedBoxes.toLocaleString('id-ID')}/{chamberReport.totalMaxBoxes.toLocaleString('id-ID')} C48
                </span>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.laporan.repChamberDesc}
              </p>
            </div>
            <div className="flex items-center gap-gutter-xs pt-1">
              <button
                type="button"
                onClick={() => downloadChamberCapacityExcel(items, transactions)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnExcel}</span>
              </button>
              {!isViewer && (
                <button
                  type="button"
                  onClick={() => downloadChamberCapacityCsv(items, transactions)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.laporan.btnCsv}</span>
                </button>
              )}
            </div>
          </article>

          <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm border-t border-light-outline-variant md:border-r">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <PackageMinus className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                  <h4 className="font-label text-label-lg text-light-on-surface truncate">
                    {t.laporan.repSalesDisposeTitle}
                  </h4>
                </div>
                <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                  {t.laporan.rowsKgBadge(
                    salesDisposeReportRows.length,
                    totalSalesDisposeKg.toLocaleString('id-ID')
                  )}
                </span>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.laporan.repSalesDisposeDesc}
              </p>
            </div>
            <div className="flex items-center gap-gutter-xs pt-1">
              <button
                type="button"
                onClick={() =>
                  downloadWorkbook(`sales_dispose_${activeMonth}.xlsx`, [
                    { name: `Sales_Dispose_${activeMonth}`, rows: salesDisposeReportRows },
                  ])
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnExcel}</span>
              </button>
              {!isViewer && (
                <button
                  type="button"
                  onClick={() =>
                    toCsvFromObjects(
                      `sales_dispose_${activeMonth}.csv`,
                      Object.keys(
                        salesDisposeReportRows[0] ?? {
                          ID: '',
                          Timestamp: '',
                          Purpose: '',
                          Doc_Ref: '',
                          From_SLOC: '',
                          Item_Code: '',
                          Item_Name: '',
                          Qty_Out_Kg: '',
                          Barcode: '',
                          Operator: '',
                          Notes: '',
                        }
                      ),
                      salesDisposeReportRows
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.laporan.btnCsv}</span>
                </button>
              )}
            </div>
          </article>

          <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm border-t border-light-outline-variant xl:border-r">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <Layers className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                  <h4 className="font-label text-label-lg text-light-on-surface truncate">
                    {t.laporan.repWip7100Title}
                  </h4>
                </div>
                <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                  {t.laporan.rowsKgBadge(
                    wip7100ReportRows.length,
                    totalWip7100Kg.toLocaleString('id-ID')
                  )}
                </span>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.laporan.repWip7100Desc}
              </p>
            </div>
            <div className="flex items-center gap-gutter-xs pt-1">
              <button
                type="button"
                onClick={() =>
                  downloadWorkbook(`warehouse_list_7100_${activeMonth}.xlsx`, [
                    { name: 'Warehouse_List_7100', rows: wip7100ReportRows },
                  ])
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnExcel}</span>
              </button>
              {!isViewer && (
                <button
                  type="button"
                  onClick={() =>
                    toCsvFromObjects(
                      `warehouse_list_7100_${activeMonth}.csv`,
                      Object.keys(
                        wip7100ReportRows[0] ?? {
                          Item_Code: '',
                          Item_Name: '',
                          Category: '',
                          Masuk_7100_Kg: '',
                          GI_MES_Consumed_Kg: '',
                          Sisa_Qty_7100_Kg: '',
                        }
                      ),
                      wip7100ReportRows
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.laporan.btnCsv}</span>
                </button>
              )}
            </div>
          </article>

          <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm border-t border-light-outline-variant md:border-r xl:border-r">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <ShieldAlert className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
                  <h4 className="font-label text-label-lg text-light-on-surface truncate">
                    {t.laporan.repBlockStockTitle}
                  </h4>
                </div>
                <span className="font-mono text-label-sm text-warning tabular-nums whitespace-nowrap shrink-0">
                  {t.laporan.rowsKgBadge(
                    blockStockReportRows.length,
                    totalBlockStockKg.toLocaleString('id-ID')
                  )}
                </span>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t.laporan.repBlockStockDesc}
              </p>
            </div>
            <div className="flex items-center gap-gutter-xs pt-1">
              <button
                type="button"
                onClick={() =>
                  downloadWorkbook(`block_stock_tm_${activeMonth}.xlsx`, [
                    { name: 'Block_Stock_TM', rows: blockStockReportRows },
                  ])
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.laporan.btnExcel}</span>
              </button>
              {!isViewer && (
                <button
                  type="button"
                  onClick={() =>
                    toCsvFromObjects(
                      `block_stock_tm_${activeMonth}.csv`,
                      Object.keys(
                        blockStockReportRows[0] ?? {
                          ID: '',
                          Timestamp: '',
                          Block_Status: '',
                          TM_Doc_No: '',
                          Item_Code: '',
                          Item_Name: '',
                          Location: '',
                          Qty_Kg: '',
                          PO_No: '',
                          BL_No: '',
                          AJU_Reg_No: '',
                        }
                      ),
                      blockStockReportRows
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.laporan.btnCsv}</span>
                </button>
              )}
            </div>
          </article>

          {canTrace && (
            <article className="p-gutter-md flex flex-col justify-between gap-gutter-sm border-t border-light-outline-variant">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-center gap-gutter-xs min-w-0">
                    <GitBranch className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                    <h4 className="font-label text-label-lg text-light-on-surface truncate">
                      {t.laporan.repFifoQuotaTitle}
                    </h4>
                  </div>
                  <span className="font-mono text-label-sm text-light-primary tabular-nums whitespace-nowrap shrink-0">
                    {t.laporan.rowsKgBadge(
                      fifoQuotaReportRows.length,
                      fifoResult.quotaTotals.availableQuotaKg.toLocaleString('id-ID')
                    )}
                  </span>
                </div>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t.laporan.repFifoQuotaDesc}
                </p>
              </div>
              <div className="flex items-center gap-gutter-xs pt-1">
                <button
                  type="button"
                  onClick={() =>
                    downloadWorkbook(`kuota_stock_fifo_${activeMonth}.xlsx`, [
                      {
                        name: `Kuota_Stock_FIFO_${activeMonth}`,
                        rows: fifoQuotaReportRows,
                      },
                    ])
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap transition-colors duration-state-change"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.laporan.btnExcel}</span>
                </button>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() =>
                      toCsvFromObjects(
                        `kuota_stock_fifo_${activeMonth}.csv`,
                        Object.keys(
                          fifoQuotaReportRows[0] ?? {
                            Item_Code: '',
                            Item_Name: '',
                            Lot_Count: '',
                            Available_Quota_Kg: '',
                            Consumed_Waste_Kg: '',
                            Remaining_Quota_Kg: '',
                            Over_Quota_Kg: '',
                            Utilization_Pct: '',
                            Quota_Status: '',
                          }
                        ),
                        fifoQuotaReportRows
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container whitespace-nowrap transition-colors duration-state-change"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.laporan.btnCsv}</span>
                  </button>
                )}
              </div>
            </article>
          )}
        </div>
      </section>
      )}

      {/* Filter Bar + Mutation Table Card (Primary Workspace) */}
      {!isSecondaryWorkspace && (
      <section
        aria-label={t.laporan.title}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-gutter-sm items-end">
          <label className="lg:col-span-3 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.laporan.filterType}
            </span>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            >
              <option value="">{t.common.allTypes}</option>
              <option value="STOCK_IN">STOCK_IN</option>
              <option value="TRANSFER_WAREHOUSE">TRANSFER_WAREHOUSE</option>
              <option value="STOCK_OUT">STOCK_OUT</option>
              <option value="MOVE_TO_PRODUCTION">MOVE_TO_PRODUCTION</option>
              <option value="GOODS_ISSUE_MES">GOODS_ISSUE_MES</option>
              <option value="ADJUST_ADD">ADJUST_ADD</option>
              <option value="ADJUST_SUB">ADJUST_SUB</option>
            </select>
          </label>

          <label className="lg:col-span-2 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.laporan.fromDate}
            </span>
            <input
              type="date"
              value={filterFrom}
              onChange={(e) => setFilterFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </label>

          <label className="lg:col-span-2 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.laporan.toDate}
            </span>
            <input
              type="date"
              value={filterTo}
              onChange={(e) => setFilterTo(e.target.value)}
              className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </label>

          <label className="lg:col-span-3 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t.laporan.searchLabel}
            </span>
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder={t.laporan.searchPlaceholder}
              className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </label>

          <div className="lg:col-span-2 flex items-center gap-gutter-xs">
            <button
              type="button"
              onClick={handleReset}
              className="w-full px-3 py-2 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-label text-label-lg hover:bg-light-surface-container transition-colors duration-state-change"
            >
              {t.common.reset}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-xs">
          <button
            type="button"
            onClick={handlePresetAllDates}
            className={`px-2.5 py-1 rounded-DEFAULT border font-label text-label-sm transition-colors duration-state-change ${
              !filterFrom && !filterTo
                ? 'bg-light-primary text-light-on-primary border-light-primary'
                : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            {t.common.allPeriod}
          </button>
          <button
            type="button"
            onClick={handlePresetThisMonth}
            className="px-2.5 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change"
          >
            {t.common.thisMonth}
          </button>
          <button
            type="button"
            onClick={handlePresetLast30Days}
            className="px-2.5 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change"
          >
            {t.common.last30Days}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-xs">
          <button
            type="button"
            onClick={handlePresetAllDates}
            className={`px-2.5 py-1 rounded-DEFAULT border font-label text-label-sm transition-colors duration-state-change ${
              !filterFrom && !filterTo
                ? 'bg-light-primary text-light-on-primary border-light-primary'
                : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            {t.common.allPeriod}
          </button>
          <button
            type="button"
            onClick={handlePresetThisMonth}
            className="px-2.5 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change"
          >
            {t.common.thisMonth}
          </button>
          <button
            type="button"
            onClick={handlePresetLast30Days}
            className="px-2.5 py-1 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change"
          >
            {t.common.last30Days}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.laporan.colTime}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.laporan.colType}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.laporan.colItem}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.laporan.colQty}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.laporan.colBefore}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  {t.laporan.colAfter}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.laporan.colBarcodeGrade}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.laporan.colOperator}
                </th>
                <th className="px-3 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  {t.laporan.colNote}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-3 py-8 text-center text-light-on-surface-variant"
                  >
                    {t.laporan.emptyTx}
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => {
                  const txCy = resolveTxCropYear(tx, references);
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-light-surface-container-low transition-colors duration-state-change"
                    >
                      <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {tx.time}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <TransactionTypeBadge type={tx.type} />
                      </td>
                      <td className="px-3 py-2.5">
                        {tx.itemName} ({tx.itemCode})
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right">
                        {tx.type === 'TRANSFER_WAREHOUSE' && tx.transferQty
                          ? `⇄ ${tx.transferQty.toLocaleString('id-ID')}`
                          : tx.type === 'GOODS_ISSUE_MES'
                          ? `-${(tx.transferQty ?? Math.abs(tx.qtyDelta)).toLocaleString('id-ID')}`
                          : tx.qtyDelta > 0
                          ? `+${tx.qtyDelta.toLocaleString('id-ID')}`
                          : tx.qtyDelta.toLocaleString('id-ID')}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right text-light-on-surface-variant">
                        {tx.beforeStock.toLocaleString('id-ID')}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm tabular-nums text-right">
                        {tx.afterStock.toLocaleString('id-ID')}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm text-light-on-surface-variant">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(tx.fromLocation || tx.toLocation) && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-DEFAULT bg-light-primary/10 border border-light-primary/20 font-mono text-label-sm text-light-primary">
                              {tx.fromLocation && tx.toLocation
                                ? `${formatSlocLabel(tx.fromLocation)} → ${formatSlocLabel(tx.toLocation)}`
                                : formatSlocLabel(tx.toLocation || tx.fromLocation)}
                            </span>
                          )}
                          <span>
                            {tx.barcode !== '-'
                              ? `${tx.barcode} (${tx.gradeCode ?? '-'})`
                              : '-'}
                          </span>
                          {tx.batchNo && tx.batchNo !== '-' && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-label-sm text-light-on-surface">
                              Batch {tx.batchNo}
                            </span>
                          )}
                          {tx.lotId && tx.lotId !== '-' && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-label-sm text-light-primary">
                              {tx.lotId}
                            </span>
                          )}
                          {txCy && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant font-mono text-label-sm text-light-primary">
                              CY {txCy}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">{tx.operator}</td>
                      <td className="px-3 py-2.5 text-light-on-surface-variant">
                        <div>
                          {tx.note}
                          {tx.reversed ? ` [${t.laporan.reversedTag}]` : ''}
                        </div>
                        {(tx.poNo || tx.blNo || tx.ajuNo || tx.tmDocNo) && (
                          <div className="font-mono text-label-sm text-light-primary mt-0.5">
                            {[
                              tx.poNo,
                              tx.blNo ? `BL: ${tx.blNo}` : undefined,
                              tx.ajuNo,
                              tx.tmDocNo ? `TM: ${tx.tmDocNo}` : undefined,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                        {tx.blockStatus && (
                          <div
                            className={`font-mono text-label-sm mt-0.5 ${
                              tx.blockStatus === 'BLOCKED'
                                ? 'text-error'
                                : 'text-success'
                            }`}
                          >
                            Block: {tx.blockStatus}
                          </div>
                        )}
                        {(tx.chamberStartDate || tx.chamberEndDate) && (
                          <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                            Chamber: {tx.chamberStartDate || '-'} →{' '}
                            {tx.chamberEndDate || '-'}
                          </div>
                        )}
                        {(tx.fumigationStartDate ||
                          tx.fumigationEndDate ||
                          tx.stuffingDate) && (
                          <div className="font-mono text-label-sm text-warning mt-0.5">
                            {[
                              tx.fumigationStartDate || tx.fumigationEndDate
                                ? `Fumigasi: ${tx.fumigationStartDate || '-'}→${tx.fumigationEndDate || '-'}`
                                : undefined,
                              tx.stuffingDate
                                ? `Stuffing: ${tx.stuffingDate}`
                                : undefined,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                        {(tx.outflowPurpose || tx.docRef) && (
                          <div className="font-mono text-label-sm text-warning mt-0.5">
                            {[tx.outflowPurpose, tx.docRef].filter(Boolean).join(' · ')}
                          </div>
                        )}
                        {!isViewer &&
                          !tx.reversed &&
                          tx.type !== 'ADJUST_ADD' &&
                          tx.type !== 'ADJUST_SUB' &&
                          canViewPage('pembatalan') &&
                          onRequestRevision && (
                            <button
                              type="button"
                              onClick={() => onRequestRevision(tx.id)}
                              className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-DEFAULT border border-light-outline-variant bg-light-surface-container-low text-light-primary font-label text-label-sm hover:border-light-primary whitespace-nowrap"
                            >
                              <FileEdit className="w-3 h-3" aria-hidden="true" />
                              <span>{t.laporan.requestRevisionBtn}</span>
                            </button>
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

      {/* Audit Trail Summary Card */}
      <section
        aria-label={t.laporan.auditTitle}
        className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {t.laporan.auditTitle}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {isSecondaryWorkspace ? t.laporan.secAuditSubtitle : t.laporan.auditSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
              placeholder={t.laporan.auditSearchPlaceholder}
              className="px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none w-64"
            />
            {!isViewer && (
              <button
                type="button"
                onClick={handleExportAuditCsv}
                className="inline-flex items-center gap-gutter-xs px-3 py-1.5 rounded-DEFAULT bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-label text-label-lg hover:bg-light-surface-container transition-colors duration-state-change"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t.laporan.exportAuditCsv}</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-light-surface-container-low border-y border-light-outline-variant">
                <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                  {t.laporan.colTime}
                </th>
                <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                  {t.laporan.colUser}
                </th>
                <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                  {t.laporan.colAction}
                </th>
                <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                  {t.laporan.colTarget}
                </th>
                <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                  {t.laporan.colDetail}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant font-body text-body-md text-light-on-surface">
              {filteredAuditLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-6 text-center text-light-on-surface-variant"
                  >
                    -
                  </td>
                </tr>
              ) : (
                filteredAuditLogs.map((log, logIdx) => (
                  <tr key={`${log.id}-${logIdx}`}>
                    <td className="px-3 py-2 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {log.time}
                    </td>
                    <td className="px-3 py-2">{log.user}</td>
                    <td className="px-3 py-2 font-label text-label-sm">{log.action}</td>
                    <td className="px-3 py-2 font-mono text-mono-sm">{log.target}</td>
                    <td className="px-3 py-2 text-light-on-surface-variant">
                      {log.detail}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
