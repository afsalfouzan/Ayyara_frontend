import { clsx } from 'clsx';
import { BarChart3, Boxes, CalendarDays, Download, Globe2, IndianRupee, Lock, PieChart, ReceiptText, ShoppingBag, TrendingUp, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/controls';
import { ErrorState } from '@/components/ui/DataState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Panel, PanelHeader } from '@/components/ui/Panel';
import { StatTile } from '@/components/ui/StatTile';
import { toast } from '@/components/ui/Toast';
import { useSession } from '@/features/auth/session';
import { BranchSalesCard } from '@/features/branches/BranchTable';
import { useBranch } from '@/features/branches/useBranch';
import { useFirstDay, useReport, type GroupBy, type Report, type ReportRegion } from '@/features/reports/api';
import { ChannelPie, SalesTrendChart } from '@/features/reports/charts';
import { allTimeRange, defaultGroupBy, periodLabel, presetRange, type Range } from '@/features/reports/range';
import { RangePicker } from '@/features/reports/RangePicker';
import { download } from '@/lib/download';
import { formatPaise } from '@/lib/money';

export default function ReportsPage() {
  const { can } = useSession();
  const { branch, isAll } = useBranch();
  // UK sales are the main branch's, so they show there and in All branches only.
  const showUk = isAll || Boolean(branch?.isMain);
  const firstDay = useFirstDay();
  const [picked, setRange] = useState<Range | null>(null);
  // Opens on "All time"; if the first day can't be loaded, on the last 30 days instead.
  const range = picked ?? (firstDay.isSuccess ? allTimeRange(firstDay.data) : firstDay.isError ? presetRange('30d') : null);
  const [groupBy, setGroupBy] = useState<GroupBy | 'auto'>('auto');
  const effectiveGroup = range && groupBy === 'auto' ? defaultGroupBy(range) : groupBy === 'auto' ? 'day' : groupBy;
  const [region, setRegion] = useState<ReportRegion>('all');
  const report = useReport(range?.from ?? '', range?.to ?? '', effectiveGroup, region);
  const [exporting, setExporting] = useState<string | null>(null);

  async function exportCsv(kind: 'sales' | 'products') {
    if (!range) return;
    setExporting(kind);
    try {
      const params = new URLSearchParams({ from: range.from, to: range.to, groupBy: effectiveGroup, region, kind });
      await download(`/admin/reports/export.csv?${params}`, `ayyara-${kind}${region === 'all' ? '' : `-${region}`}-${range.from}-to-${range.to}.csv`);
    } catch {
      toast('Could not export the report. Please try again.', 'error');
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Online and offline sales, products and stock movement. Days are in India time."
        actions={
          can('reports.export') && (
            <>
              <Button variant="secondary" size="sm" loading={exporting === 'sales'} onClick={() => void exportCsv('sales')}>
                <Download className="size-3.5" aria-hidden />
                Sales CSV
              </Button>
              <Button variant="secondary" size="sm" loading={exporting === 'products'} onClick={() => void exportCsv('products')}>
                <Download className="size-3.5" aria-hidden />
                Products CSV
              </Button>
            </>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        {range && <RangePicker value={range} onChange={setRange} firstDay={firstDay.data ?? null} />}
        {showUk && (
          <Select aria-label="Region" value={region} onChange={(e) => setRegion(e.target.value as ReportRegion)}>
            <option value="all">All regions</option>
            <option value="india">India</option>
            <option value="uk">UK</option>
          </Select>
        )}
        <Select aria-label="Group by" value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy | 'auto')}>
          <option value="auto">Group: automatic</option>
          <option value="day">Daily</option>
          <option value="week">Weekly</option>
          <option value="month">Monthly</option>
        </Select>
      </div>

      {report.error && !report.data ? (
        <Panel>
          <ErrorState error={report.error} onRetry={() => void report.refetch()} />
        </Panel>
      ) : !report.data ? (
        <div className="h-96 animate-pulse rounded-xl bg-gray-200/60" />
      ) : (
        <ReportBody report={report.data} region={region} showUk={showUk} />
      )}
    </div>
  );
}

function ReportBody({ report, region, showUk }: { report: Report; region: ReportRegion; showUk: boolean }) {
  // The godown is in India; UK sales never move stock, so its stock panels stay hidden for the UK.
  const godown = region !== 'uk';
  // Purchase costs are confidential; the backend sends them only to those allowed to see costs.
  const showCost = report.purchased.some((row) => row.totalCostPaise != null);
  const t = report.totals;
  const f = report.financial;
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <li>
          <StatTile label="Net sales" value={formatPaise(t.netSalesPaise)} hint={`${formatPaise(t.grossSalesPaise)} sales − ${formatPaise(t.refundsPaise)} refunds`} icon={IndianRupee} color="blue" highlight />
        </li>
        <li>
          <StatTile label="Orders" value={t.orders} hint={report.channels.map((c) => `${c.orders} ${c.channel}`).join(' · ')} icon={ReceiptText} color="neutral" />
        </li>
        <li>
          <StatTile label="Bottles sold" value={t.unitsSold} hint={`Average order ${formatPaise(t.averageOrderPaise)}`} icon={ShoppingBag} color="purple" />
        </li>
        <li>
          <StatTile label="Bottles received" value={report.stockFlow.received} hint="From purchases" icon={Boxes} color="teal" />
        </li>
      </ul>

      {report.byBranch && <BranchSalesCard rows={report.byBranch} />}

      {/* Profit second, after the headline figures, for those allowed to see it. */}
      {f ? (
        <Panel>
          <PanelHeader icon={TrendingUp} iconClass="text-emerald-600" title="Profit" description="Cost uses the average purchase price of each size" actions={<Badge tone="warning"><Lock className="size-3" aria-hidden />Confidential</Badge>} />
          <ul className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
            <li><StatTile label="Cost of goods sold" value={formatPaise(f.costOfGoodsPaise)} icon={Boxes} color="cost" /></li>
            <li><StatTile label="Gross profit" value={f.grossProfitPaise != null ? formatPaise(f.grossProfitPaise) : '—'} hint={f.marginPercent != null ? `${f.marginPercent}% margin` : 'Needs purchase costs'} icon={TrendingUp} color="emerald" highlight /></li>
            <li><StatTile label="Stock value now" value={formatPaise(f.stockValuePaise)} hint="At average cost" icon={Boxes} color="neutral" /></li>
            <li><StatTile label="Sold without a cost" value={f.unitsWithoutCost} hint={f.unitsWithoutCost ? `${formatPaise(f.revenueWithoutCostPaise)} of sales left out of profit. Add costs in Purchase history.` : 'All costs recorded'} icon={IndianRupee} color={f.unitsWithoutCost ? 'rose' : 'emerald'} highlight={f.unitsWithoutCost > 0} /></li>
          </ul>
        </Panel>
      ) : null}

      {godown && (
        <Panel>
          <PanelHeader icon={Boxes} iconClass="text-teal-600" title="Purchased by perfume" description="Bottles received from purchases, for each size" actions={showCost ? <Badge tone="warning"><Lock className="size-3" aria-hidden />Confidential</Badge> : undefined} />
          {report.purchased.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-fg-muted">No purchases recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-fg-muted">
                    <th className="px-5 py-3 font-medium">Perfume</th>
                    <th className="px-3 py-3 text-right font-medium">In this period</th>
                    {showCost && <th className="px-3 py-3 text-right font-medium">Cost in this period</th>}
                    <th className={clsx('py-3 text-right font-medium', showCost ? 'px-3' : 'px-5')}>Total purchased</th>
                    {showCost && <th className="px-5 py-3 text-right font-medium">Total cost</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {report.purchased.map((row) => (
                    <tr key={row.variantId}>
                      <td className="px-5 py-2.5">
                        {row.productName} <span className="text-fg-muted">· {row.sizeMl} ml</span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{row.inPeriod}</td>
                      {showCost && <td className="px-3 py-2.5 text-right tabular-nums">{formatPaise(row.periodCostPaise ?? 0)}</td>}
                      <td className={clsx('py-2.5 text-right font-medium tabular-nums', showCost ? 'px-3' : 'px-5')}>{row.total}</td>
                      {showCost && <td className="px-5 py-2.5 text-right font-medium tabular-nums">{formatPaise(row.totalCostPaise ?? 0)}</td>}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border bg-surface-muted font-medium">
                    <td className="px-5 py-2.5">All perfumes</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{report.purchased.reduce((sum, row) => sum + row.inPeriod, 0)}</td>
                    {showCost && <td className="px-3 py-2.5 text-right tabular-nums">{formatPaise(report.purchased.reduce((sum, row) => sum + (row.periodCostPaise ?? 0), 0))}</td>}
                    <td className={clsx('py-2.5 text-right tabular-nums', showCost ? 'px-3' : 'px-5')}>{report.purchased.reduce((sum, row) => sum + row.total, 0)}</td>
                    {showCost && <td className="px-5 py-2.5 text-right tabular-nums">{formatPaise(report.purchased.reduce((sum, row) => sum + (row.totalCostPaise ?? 0), 0))}</td>}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Panel>
      )}

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Panel>
          <PanelHeader icon={BarChart3} iconClass="text-emerald-600" title="Sales Trend" description={`Per ${report.groupBy} · online + offline`} />
          <div className="px-5 pt-3 pb-5">
            <SalesTrendChart report={report} height={280} />
          </div>
        </Panel>
        <Panel>
          <PanelHeader icon={PieChart} iconClass="text-blue-600" title="Online vs Offline" description="Share of sales in this period" />
          <div className="p-5">
            <ChannelPie report={report} />
          </div>
        </Panel>
      </div>

      {showUk && (
        <Panel>
          <PanelHeader icon={Globe2} iconClass="text-blue-600" title="Sales by region" description="India covers the website and Indian offline sales. UK sales are entered in rupees and don’t change godown stock." />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[26rem] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-fg-subtle">
                  <th className="px-5 py-3 font-medium">Region</th>
                  <th className="px-3 py-3 text-right font-medium">Orders</th>
                  <th className="px-3 py-3 text-right font-medium">Bottles</th>
                  <th className="px-5 py-3 text-right font-medium">Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.regions.map((r) => (
                  <tr key={r.region}>
                    <td className="px-5 py-2.5 font-medium">{r.region === 'uk' ? 'UK' : 'India'}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.orders}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.unitsSold}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums">{formatPaise(r.salesPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Panel>
        <PanelHeader icon={Trophy} iconClass="text-amber-500" title="Sales by perfume" description={showUk ? 'Booked orders in this period. UK bottles are part of Offline.' : 'Booked orders in this period.'} />
        {report.products.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-fg-muted">No sales in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-fg-subtle">
                  <th className="px-5 py-3 font-medium">Perfume</th>
                  <th className="px-3 py-3 text-right font-medium">Online</th>
                  <th className="px-3 py-3 text-right font-medium">Offline</th>
                  {showUk && <th className="px-3 py-3 text-right font-medium">Of which UK</th>}
                  <th className="px-3 py-3 text-right font-medium">Units</th>
                  <th className="px-3 py-3 text-right font-medium">Revenue</th>
                  <th className="px-3 py-3 text-right font-medium">Share</th>
                  {f && <th className="px-3 py-3 text-right font-medium">Cost</th>}
                  {f && <th className="px-5 py-3 text-right font-medium">Gross profit</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.products.map((p) => {
                  const cost = f?.byProduct.find((b) => b.variantId === p.variantId);
                  return (
                    <tr key={p.variantId}>
                      <td className="px-5 py-2.5">
                        {p.productName} <span className="text-fg-muted">· {p.sizeMl} ML</span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{p.online}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{p.offline}</td>
                      {showUk && <td className="px-3 py-2.5 text-right text-fg-muted tabular-nums">{p.uk || '—'}</td>}
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums">{p.units}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatPaise(p.revenue)}</td>
                      <td className="px-3 py-2.5 text-right text-fg-muted tabular-nums">{(p.share * 100).toFixed(1)}%</td>
                      {f && <td className="px-3 py-2.5 text-right tabular-nums">{cost?.costPaise != null ? formatPaise(cost.costPaise) : <span className="text-fg-subtle">no cost</span>}</td>}
                      {f && <td className="px-5 py-2.5 text-right tabular-nums">{cost?.profitPaise != null ? formatPaise(cost.profitPaise) : '—'}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className={godown ? 'grid gap-6 xl:grid-cols-2' : 'grid gap-6'}>
        <Panel>
          <PanelHeader icon={ReceiptText} iconClass="text-indigo-600" title="Orders by status" description="All orders placed in this period" />
          <dl className="grid grid-cols-2 gap-px bg-border sm:grid-cols-3">
            {(
              [
                ['Completed', report.orderStatus.completed],
                ['In progress', report.orderStatus.inProgress],
                ['Awaiting payment', report.orderStatus.awaitingPayment],
                ['Cancelled', report.orderStatus.cancelled],
                ['Expired (not paid)', report.orderStatus.expired],
                ['Returned', report.orderStatus.returned],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="bg-surface px-5 py-4">
                <dt className="text-xs text-fg-muted">{label}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-border px-5 py-3 text-xs text-fg-muted">
            Online payments: {t.paymentsSuccessful} successful · {t.paymentsFailed} failed attempts
            {t.toCollectOrders > 0 && ` · ${formatPaise(t.toCollectPaise)} to collect from ${t.toCollectOrders} offline orders`}
          </p>
        </Panel>

        {godown && (
          <Panel>
            <PanelHeader icon={Boxes} iconClass="text-orange-500" title="Stock movement" description="Bottles in and out of the godown in this period" />
            <dl className="divide-y divide-border text-sm">
              {(
                [
                  ['Received from purchases', report.stockFlow.received, '+'],
                  ['Sold', report.stockFlow.sold, '−'],
                  ['Back from cancelled orders', report.stockFlow.cancelled, '+'],
                  ['Returned by customers', report.stockFlow.returned, '+'],
                  ['Corrections', report.stockFlow.adjusted, report.stockFlow.adjusted >= 0 ? '+' : '−'],
                ] as const
              ).map(([label, value, sign]) => (
                <div key={label} className="flex justify-between px-5 py-2.5">
                  <dt className="text-fg-muted">{label}</dt>
                  <dd className="tabular-nums">
                    {value ? sign : ''}
                    {Math.abs(value)}
                  </dd>
                </div>
              ))}
              <div className="flex justify-between bg-surface-muted px-5 py-2.5 font-medium">
                <dt>Net bottles sold</dt>
                <dd className="tabular-nums">{report.stockFlow.unitsSold}</dd>
              </div>
            </dl>
          </Panel>
        )}
      </div>

      <PeriodDetails report={report} />
    </>
  );
}

/** Table of the period's days (or weeks / months). Quiet ones are left out; the chart above still shows them. */
function PeriodDetails({ report }: { report: Report }) {
  // The chart needs every day, including quiet ones; the table lists only periods where something happened.
  const activePeriods = report.timeseries.filter((row) => row.orders > 0 || row.salesPaise !== 0 || row.refundsPaise !== 0 || row.unitsSold !== 0 || row.unitsReceived !== 0);
  const hiddenPeriods = report.timeseries.length - activePeriods.length;
  const unit = report.groupBy;

  return (
    <Panel>
      <PanelHeader
        icon={CalendarDays}
        title="Period details"
        description={
          hiddenPeriods > 0
            ? `Only ${unit}s with activity are listed. ${hiddenPeriods} ${unit}${hiddenPeriods === 1 ? '' : 's'} with nothing sold, refunded or received ${hiddenPeriods === 1 ? 'is' : 'are'} hidden.`
            : undefined
        }
      />
      {activePeriods.length === 0 && <p className="px-5 py-8 text-center text-xs text-gray-500">Nothing was sold, refunded or received in this period.</p>}
      <div className={activePeriods.length === 0 ? 'hidden' : 'max-h-96 overflow-auto'}>
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="sticky top-0 bg-surface">
            <tr className="border-b border-border text-left text-xs text-fg-subtle">
              <th className="px-5 py-2.5 font-medium">Period</th>
              <th className="px-3 py-2.5 text-right font-medium">Orders</th>
              <th className="px-3 py-2.5 text-right font-medium">Sales</th>
              <th className="px-3 py-2.5 text-right font-medium">Refunds</th>
              <th className="px-3 py-2.5 text-right font-medium">Sold</th>
              <th className="px-5 py-2.5 text-right font-medium">Received</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {activePeriods.map((row) => (
              <tr key={row.period}>
                <td className="px-5 py-2">{periodLabel(row.period, report.groupBy)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{row.orders}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatPaise(row.salesPaise)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{row.refundsPaise ? `−${formatPaise(row.refundsPaise)}` : '—'}</td>
                <td className="px-3 py-2 text-right tabular-nums">{row.unitsSold}</td>
                <td className="px-5 py-2 text-right tabular-nums">{row.unitsReceived}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
