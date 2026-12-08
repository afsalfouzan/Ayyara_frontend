import { clsx } from 'clsx';
import { Download, Landmark } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/controls';
import { ErrorState, TableSkeleton } from '@/components/ui/DataState';
import { DateRangePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pagination } from '@/components/ui/Pagination';
import { Panel } from '@/components/ui/Panel';
import { toast } from '@/components/ui/Toast';
import { useSession } from '@/features/auth/session';
import { BranchFilter } from '@/features/branches/BranchFilter';
import { FILTER_PRESETS } from '@/features/reports/range';
import { formatDay } from '@/lib/dates';
import { download } from '@/lib/download';
import { formatPaise } from '@/lib/money';
import { historyParams, TYPE_LABEL, useHistory, type Account, type EntryType, type HistoryFilters } from './api';
import { DirectionTabs, EntryFlags, EntryMeta, Signed } from './entry-parts';

/** What the two totals above the list add up. It changes with the account and branch chosen. */
function periodNote(account: Account | undefined, branchName: string | undefined) {
  if (account) return `Money in and out of ${account.branchName}’s ${account.name} for these dates, transfers and corrections included.`;
  if (branchName) return `Money in and out of ${branchName} for these dates. Corrections and transfers between its own accounts aren’t counted; money moved to or from another branch is.`;
  return 'Money in and out of all accounts for these dates. Transfers and corrections aren’t counted.';
}

/** All branches: one history of every account. View only. */
export function AllHistory({
  accounts,
  filters,
  onChange,
  periodLabel,
}: {
  accounts: Account[];
  filters: HistoryFilters;
  onChange: (change: Partial<HistoryFilters>) => void;
  periodLabel: string;
}) {
  const { can } = useSession();
  // Any change of filter starts again at the first page.
  const key = historyParams(filters).toString();
  const [paging, setPaging] = useState({ key, page: 1 });
  const page = paging.key === key ? paging.page : 1;
  const history = useHistory(filters, page);
  const [downloading, setDownloading] = useState(false);

  const account = accounts.find((item) => item.id === filters.accountId);
  const branchName = accounts.find((item) => item.branchId === filters.branch)?.branchName;
  const offered = accounts.filter((item) => !filters.branch || item.branchId === filters.branch);

  async function exportCsv() {
    setDownloading(true);
    try {
      await download(`/admin/finance/entries/export.csv?${historyParams(filters)}`, 'ayyara-account-history.csv');
    } catch {
      toast('Could not export the history. Please try again.', 'error');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Panel>
      <div className="space-y-3 border-b border-gray-100 px-4 pt-4 pb-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[13px] font-bold tracking-wide text-neutral-900 uppercase">All transactions</h2>
            <p className="text-[11px] text-gray-500">{periodLabel}. Newest first.</p>
          </div>
          {can('reports.export') && (
            <Button variant="secondary" size="sm" onClick={exportCsv} loading={downloading}>
              <Download className="size-3.5" aria-hidden />
              Export
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap lg:items-center">
          <BranchFilter value={filters.branch} onChange={(branch) => onChange({ branch, accountId: null })} />
          <Select aria-label="Account" value={filters.accountId ?? ''} onChange={(event) => onChange({ accountId: event.target.value ? Number(event.target.value) : null })}>
            <option value="">Every account</option>
            {offered.map((item) => (
              <option key={item.id} value={item.id}>
                {filters.branch ? item.name : `${item.branchName} · ${item.name}`}
              </option>
            ))}
          </Select>
          <Select aria-label="Type" value={filters.type} onChange={(event) => onChange({ type: event.target.value as EntryType | 'all' })}>
            <option value="all">Every type</option>
            {Object.entries(TYPE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <DateRangePicker label="Dates" className="w-full lg:w-60" value={filters} presets={FILTER_PRESETS} clearable onChange={(next) => onChange({ from: next.from, to: next.to })} />
          <div className="col-span-2">
            <DirectionTabs value={filters.direction} onChange={(direction) => onChange({ direction })} />
          </div>
        </div>
      </div>

      {history.data && (
        <div className="border-b border-gray-100 px-4 py-3 sm:px-5">
          <dl className="grid grid-cols-2 gap-4 text-xs sm:max-w-md">
            <div>
              <dt className="text-[11px] font-medium text-gray-500">Money in</dt>
              <dd className="font-mono font-bold text-emerald-600 tabular-nums">+{formatPaise(history.data.period.inPaise)}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-gray-500">Money out</dt>
              <dd className="font-mono font-bold text-rose-600 tabular-nums">−{formatPaise(history.data.period.outPaise)}</dd>
            </div>
          </dl>
          <p className="mt-2 text-[11px] text-gray-500">{periodNote(account, branchName)} The type and money in / out choices don’t change these two.</p>
        </div>
      )}

      {history.isPending ? (
        <TableSkeleton />
      ) : history.error ? (
        <ErrorState error={history.error} onRetry={() => void history.refetch()} />
      ) : history.data.items.length === 0 ? (
        <EmptyState icon={Landmark} title="Nothing matches" description="Try other dates or filters." />
      ) : (
        <>
          <table className="hidden w-full text-sm lg:table">
            <thead>
              <tr className="border-b border-border text-left text-xs text-fg-subtle">
                <th className="px-5 py-3 font-medium">Date</th>
                <th className="px-3 py-3 font-medium">Branch · Account</th>
                <th className="px-3 py-3 font-medium">Details</th>
                <th className="px-3 py-3 text-right font-medium">Money in</th>
                <th className="px-3 py-3 text-right font-medium">Money out</th>
                <th className="px-5 py-3 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {history.data.items.map((entry) => (
                <tr key={entry.id} className={clsx((entry.reversedByEntryId != null || entry.isReversal) && 'bg-gray-50/60 text-gray-500')}>
                  <td className="px-5 py-3 whitespace-nowrap text-fg-muted tabular-nums">{formatDay(entry.entryDate)}</td>
                  <td className="px-3 py-3">
                    <p className="text-xs font-bold text-neutral-900">{entry.branchName}</p>
                    <p className="text-[11px] text-gray-500">{entry.accountName}</p>
                  </td>
                  <td className="max-w-md px-3 py-3">
                    <p className={clsx('font-medium text-neutral-900', entry.reversedByEntryId != null && 'line-through decoration-gray-400')}>{entry.description}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      <EntryMeta entry={entry} />
                      <EntryFlags entry={entry} />
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right">{entry.amountPaise > 0 && <Signed paise={entry.amountPaise} />}</td>
                  <td className="px-3 py-3 text-right">{entry.amountPaise < 0 && <Signed paise={entry.amountPaise} />}</td>
                  <td className={clsx('px-5 py-3 text-right font-mono font-bold tabular-nums', entry.balanceAfterPaise < 0 ? 'text-rose-600' : 'text-neutral-900')}>{formatPaise(entry.balanceAfterPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="divide-y divide-border lg:hidden">
            {history.data.items.map((entry) => (
              <li key={entry.id} className={clsx('px-4 py-3', (entry.reversedByEntryId != null || entry.isReversal) && 'bg-gray-50/60')}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-neutral-900">
                      {entry.branchName} · {entry.accountName}
                    </p>
                    <p className={clsx('text-sm font-medium break-words text-neutral-900', entry.reversedByEntryId != null && 'line-through decoration-gray-400')}>{entry.description}</p>
                    <p className="mt-0.5 text-[11px] text-gray-500">
                      {formatDay(entry.entryDate)} · {TYPE_LABEL[entry.type]}
                    </p>
                    <EntryFlags entry={entry} />
                  </div>
                  <div className="shrink-0 text-right">
                    <Signed paise={entry.amountPaise} className="text-sm" />
                    <p className="font-mono text-[11px] text-gray-500 tabular-nums">Bal {formatPaise(entry.balanceAfterPaise)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={history.data.page} pageSize={history.data.pageSize} total={history.data.total} onPageChange={(next) => setPaging({ key, page: next })} />
        </>
      )}
    </Panel>
  );
}
