import { clsx } from 'clsx';
import { History, PackagePlus } from 'lucide-react';
import { useState } from 'react';
import { ErrorState, TableSkeleton } from '@/components/ui/DataState';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pagination } from '@/components/ui/Pagination';
import { Sheet } from '@/components/ui/Sheet';
import { useBranch } from '@/features/branches/useBranch';
import { formatDateTime } from '@/lib/format';
import { formatPaise } from '@/lib/money';
import { usePurchaseHistory, useVariantHistory, type HistoryEntry, type Variant } from './api';

const TYPE_LABEL = { purchase: 'Purchase', sale: 'Sold', return: 'Returned', adjustment: 'Correction', cancellation: 'Order cancelled' } as const;
const PAID_FROM = { bank: 'Paid from bank', cash: 'Paid from cash', none: 'Not paid from Accounts' } as const;

/** What the bottles on this line cost and, for sales, what they sold for. Only shown to people who can see cost. */
function CostDetails({ entry }: { entry: HistoryEntry }) {
  const lines = entry.costLines ?? [];
  const bottles = Math.abs(entry.quantity);
  const sale = entry.type === 'sale' || entry.type === 'return' || entry.type === 'cancellation';
  if (lines.length === 0 && entry.soldEachPaise == null) {
    return <p className="mt-1.5 text-xs text-fg-subtle">Cost not recorded for this line</p>;
  }
  const label = entry.type === 'purchase' ? 'Bought at' : entry.quantity < 0 ? 'Cost of bottles taken' : 'Cost of bottles put back';
  return (
    <div className="mt-2 rounded-md border border-border bg-surface-muted px-3 py-2 text-xs">
      {lines.length > 0 && (
        <>
          <p className="text-fg-muted">{label}</p>
          <ul className="mt-0.5 space-y-0.5">
            {lines.map((line) => (
              <li key={line.unitCostPaise} className="flex justify-between gap-3 tabular-nums">
                <span>
                  {line.quantity} × {formatPaise(line.unitCostPaise)}
                </span>
                <span>{formatPaise(line.quantity * line.unitCostPaise)}</span>
              </li>
            ))}
          </ul>
          {entry.costTotalPaise != null && (lines.length > 1 || entry.costTotalPaise !== lines[0]!.quantity * lines[0]!.unitCostPaise) && (
            <p className="mt-0.5 flex justify-between gap-3 font-medium tabular-nums">
              <span>Total cost</span>
              <span>{formatPaise(entry.costTotalPaise)}</span>
            </p>
          )}
        </>
      )}
      {entry.type === 'purchase' && entry.paidFrom && <p className="mt-1 text-fg-muted">{PAID_FROM[entry.paidFrom]}</p>}
      {sale && entry.soldEachPaise != null && (
        <div className="mt-1 border-t border-border pt-1 tabular-nums">
          <p className="flex justify-between gap-3">
            <span>{entry.type === 'sale' ? 'Sold at' : 'Had sold at'}</span>
            <span>
              {bottles} × {formatPaise(entry.soldEachPaise)} = {formatPaise(bottles * entry.soldEachPaise)}
            </span>
          </p>
          {entry.type === 'sale' && entry.costTotalPaise != null && (
            <p className="flex justify-between gap-3 font-medium">
              <span>Sold price − cost</span>
              <span>{formatPaise(bottles * entry.soldEachPaise - entry.costTotalPaise)}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export type HistoryTarget = { name: string; variant: Variant } | null;

export function VariantHistorySheet({ target, onClose }: { target: HistoryTarget; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const history = useVariantHistory(target?.variant.id ?? null, page);
  const { isAll, branches } = useBranch();
  const branchName = (id: number) => branches.find((branch) => branch.id === id)?.name ?? 'Closed branch';
  return (
    <Sheet open={target != null} onClose={() => { setPage(1); onClose(); }} title="History" description={target ? `${target.name} · ${target.variant.sizeMl} ML` : undefined}>
      {history.isPending ? (
        <TableSkeleton rows={5} />
      ) : history.error ? (
        <ErrorState error={history.error} onRetry={() => void history.refetch()} />
      ) : history.data.items.length === 0 ? (
        <EmptyState icon={History} title="No history yet" />
      ) : (
        <div className="-mx-5 sm:-mx-6">
          <ul className="divide-y divide-border">
            {history.data.items.map((entry) => (
              <li key={entry.id} className="flex items-start gap-4 px-5 py-3 sm:px-6">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {TYPE_LABEL[entry.type]}
                    {isAll && <span className="font-normal text-fg-muted"> · {branchName(entry.branchId)}</span>}
                  </p>
                  <p className="text-xs text-fg-muted">
                    {formatDateTime(entry.createdAt)}
                    {entry.createdBy && ` · ${entry.createdBy}`}
                  </p>
                  {entry.reason && entry.type !== 'purchase' && <p className="mt-0.5 text-xs text-fg-muted">{entry.reason}</p>}
                  {history.data.canViewCost && <CostDetails entry={entry} />}
                </div>
                <div className="text-right">
                  <p className={clsx('text-sm font-semibold tabular-nums', entry.quantity > 0 ? 'text-success' : 'text-danger')}>
                    {entry.quantity > 0 ? '+' : ''}
                    {entry.quantity}
                  </p>
                  <p className="text-xs text-fg-subtle tabular-nums">now {entry.balanceAfter}</p>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={history.data.page} pageSize={history.data.pageSize} total={history.data.total} onPageChange={setPage} />
        </div>
      )}
    </Sheet>
  );
}

export function PurchaseHistorySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const purchases = usePurchaseHistory(page, open);
  const { isAll } = useBranch();
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  return (
    <Sheet open={open} onClose={onClose} title="Purchase history" description={isAll ? 'Every delivery recorded, in every branch.' : 'Every delivery recorded at the godown.'}>
      {purchases.isPending ? (
        <TableSkeleton rows={4} />
      ) : purchases.error ? (
        <ErrorState error={purchases.error} onRetry={() => void purchases.refetch()} />
      ) : purchases.data.items.length === 0 ? (
        <EmptyState icon={PackagePlus} title="No purchases yet" />
      ) : (
        <div className="-mx-5 sm:-mx-6">
          <ul className="divide-y divide-border">
            {purchases.data.items.map((purchase) => (
              <li key={purchase.id} className="px-5 py-4 sm:px-6">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-medium">
                    {dateFormat.format(new Date(`${purchase.purchaseDate}T00:00:00`))}
                    {isAll && <span className="font-normal text-fg-muted"> · {purchase.branchName}</span>}
                  </p>
                  <p className="text-sm font-semibold tabular-nums">+{purchase.totalQuantity}</p>
                </div>
                <p className="text-xs text-fg-muted">
                  {purchase.createdBy ?? 'Unknown'}
                  {purchase.note && ` · ${purchase.note}`}
                </p>
                <ul className="mt-2 space-y-1 text-sm">
                  {purchase.items.map((item) => (
                    <li key={item.id} className="flex justify-between gap-3 text-fg-muted">
                      <span>
                        {item.productName} · {item.sizeMl} ML × {item.quantity}
                      </span>
                      {purchases.data.canViewCost && <span className="tabular-nums">{item.unitCostPaise != null ? `${formatPaise(item.unitCostPaise)} each` : '—'}</span>}
                    </li>
                  ))}
                </ul>
                {purchases.data.canViewCost && purchase.totalCostPaise != null && (
                  <p className="mt-1 text-right text-xs text-fg-subtle tabular-nums">Total cost {formatPaise(purchase.totalCostPaise)}</p>
                )}
              </li>
            ))}
          </ul>
          <Pagination page={purchases.data.page} pageSize={purchases.data.pageSize} total={purchases.data.total} onPageChange={setPage} />
        </div>
      )}
    </Sheet>
  );
}
