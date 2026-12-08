import { clsx } from 'clsx';
import { Store } from 'lucide-react';
import type { ReactNode } from 'react';
import { Panel, PanelHeader } from '@/components/ui/Panel';
import { formatPaise } from '@/lib/money';
import { useBranch } from './useBranch';

type Column<Row> = { label: string; value: (row: Row) => ReactNode };

/** All branches: a figure or a few for each branch, and what they add up to. */
export function BranchTable<Row extends { branchId: number; name: string }>({ rows, columns, total }: { rows: Row[]; columns: Column<Row>[]; total: Omit<Row, 'branchId' | 'name'> }) {
  const sum = { ...total, branchId: 0, name: 'All branches' } as Row;
  const cell = (index: number) => clsx('py-2.5 text-right tabular-nums', index === columns.length - 1 ? 'pr-4 pl-2 font-mono sm:pr-5' : 'px-2 sm:px-3');
  const line = (row: Row) => (
    <>
      <th scope="row" className="py-2.5 pr-2 pl-4 text-left font-bold text-neutral-900 sm:pl-5">
        {row.name}
      </th>
      {columns.map((column, index) => (
        <td key={column.label} className={cell(index)}>
          {column.value(row)}
        </td>
      ))}
    </>
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50/60">
            <th className="py-3 pr-2 pl-4 text-left sm:pl-5">Branch</th>
            {columns.map((column, index) => (
              <th key={column.label} className={clsx('py-3 text-right', index === columns.length - 1 ? 'pr-4 pl-2 sm:pr-5' : 'px-2 sm:px-3')}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row) => (
            <tr key={row.branchId}>{line(row)}</tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-gray-200 bg-gray-50 font-bold">{line(sum)}</tr>
        </tfoot>
      </table>
    </div>
  );
}

const useClosedBranches = () => new Set(useBranch().branches.filter((branch) => !branch.isActive).map((branch) => branch.id));

/** The table in its card, as the Dashboard and Reports show it. */
export function BranchSalesCard({ rows }: { rows: { branchId: number; name: string; orders: number; salesPaise: number; bottles: number }[] }) {
  const closed = useClosedBranches();
  // A closed branch keeps its row only while the period has something of its.
  const shown = rows.filter((row) => !closed.has(row.branchId) || row.orders > 0 || row.salesPaise !== 0 || row.bottles !== 0);
  const total = (get: (row: (typeof rows)[number]) => number) => shown.reduce((sum, row) => sum + get(row), 0);
  return (
    <Panel className="overflow-hidden">
      <PanelHeader icon={Store} iconClass="text-indigo-600" title="Sales by branch" description="Sales in this period, before refunds" />
      <BranchTable
        rows={shown}
        columns={[
          { label: 'Orders', value: (row) => row.orders },
          { label: 'Bottles', value: (row) => row.bottles },
          { label: 'Sales', value: (row) => formatPaise(row.salesPaise) },
        ]}
        total={{ orders: total((row) => row.orders), bottles: total((row) => row.bottles), salesPaise: total((row) => row.salesPaise) }}
      />
    </Panel>
  );
}
