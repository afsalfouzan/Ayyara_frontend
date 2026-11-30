import { clsx } from 'clsx';

/** Where money is paid from, as a row of choices: it leaves that account in Accounts. */
export function PaidFromChoice<T extends string>({
  options,
  value,
  onChange,
  error,
  hint,
}: {
  options: { key: T; label: string; disabled?: boolean }[];
  value: T | null;
  onChange: (next: T) => void;
  error?: string;
  hint?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Paid from</legend>
      <div role="radiogroup" className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={value === option.key}
            disabled={option.disabled}
            onClick={() => onChange(option.key)}
            className={clsx('rounded-lg border px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50', value === option.key ? 'border-fg bg-surface-muted text-fg' : 'border-border text-fg-muted hover:text-fg')}
          >
            {option.label}
          </button>
        ))}
      </div>
      {hint && <p className="mt-1.5 text-xs text-fg-muted">{hint}</p>}
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </fieldset>
  );
}
