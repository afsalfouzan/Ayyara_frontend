import { clsx } from 'clsx';
import { Badge } from '@/components/ui/Badge';
import { formatPaise } from '@/lib/money';
import { TYPE_LABEL, type Entry } from './api';

/** Money with an explicit sign: "+₹4,500" in green, "−₹1,200" in red. */
export function Signed({ paise, className }: { paise: number; className?: string }) {
  return (
    <span className={clsx('font-mono font-bold tabular-nums', paise > 0 ? 'text-emerald-600' : 'text-rose-600', className)}>
      {paise > 0 ? '+' : '−'}
      {formatPaise(Math.abs(paise))}
    </span>
  );
}

export function EntryMeta({ entry }: { entry: Entry }) {
  return (
    <span className="text-[11px] text-gray-500">
      {TYPE_LABEL[entry.type]} · {entry.automatic ? 'Automatic' : (entry.createdByName ?? 'Staff')}
    </span>
  );
}

export function EntryFlags({ entry }: { entry: Entry }) {
  if (entry.isReversal) return <Badge tone="neutral">Cancellation</Badge>;
  if (entry.reversedByEntryId) return <Badge tone="danger">Cancelled</Badge>;
  return null;
}

const DIRECTIONS = [
  ['all', 'All'],
  ['in', 'Money in'],
  ['out', 'Money out'],
] as const;

export function DirectionTabs({ value, onChange }: { value: 'all' | 'in' | 'out'; onChange: (value: 'all' | 'in' | 'out') => void }) {
  return (
    <div role="tablist" aria-label="Show" className="flex gap-1 rounded-xl border border-gray-200 bg-white p-1">
      {DIRECTIONS.map(([key, label]) => (
        <button
          key={key}
          role="tab"
          type="button"
          aria-selected={value === key}
          onClick={() => onChange(key)}
          className={clsx('flex-1 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors', value === key ? 'bg-neutral-900 text-white shadow-sm' : 'text-gray-500 hover:bg-gray-50 hover:text-neutral-900')}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
