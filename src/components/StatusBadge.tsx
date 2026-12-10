import { CheckCircle2 } from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { StockStatus, TransactionType } from '../types/wms';

export function StockStatusBadge({
  status,
  withIcon = false,
}: {
  status: StockStatus;
  withIcon?: boolean;
}) {
  const { t } = useWms();

  if (status === 'Aman') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-DEFAULT bg-success-container text-on-success-container font-label text-label-sm whitespace-nowrap">
        {withIcon && <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
        <span>{t.common.statusSafe}</span>
      </span>
    );
  }
  if (status === 'Menipis') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-warning-container text-on-warning-container font-label text-label-sm whitespace-nowrap">
        {t.common.statusLow}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-light-error-container text-light-on-error-container font-label text-label-sm whitespace-nowrap">
      {t.common.statusCritical}
    </span>
  );
}

export function TransactionTypeBadge({ type }: { type: TransactionType }) {
  if (type === 'STOCK_IN' || type === 'ADJUST_ADD') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-success-container text-on-success-container font-label text-label-sm whitespace-nowrap">
        {type}
      </span>
    );
  }
  if (type === 'STOCK_OUT' || type === 'ADJUST_SUB') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-warning-container text-on-warning-container font-label text-label-sm whitespace-nowrap">
        {type}
      </span>
    );
  }
  if (type === 'GOODS_ISSUE_MES') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-purple-100 text-purple-800 border border-purple-200 font-label text-label-sm whitespace-nowrap">
        {type}
      </span>
    );
  }
  if (type === 'TRANSFER_WAREHOUSE') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-light-primary/10 text-light-primary border border-light-primary/20 font-label text-label-sm whitespace-nowrap">
        {type}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-DEFAULT bg-light-surface-container-high text-light-primary font-label text-label-sm whitespace-nowrap">
      {type}
    </span>
  );
}
