import { clsx } from 'clsx';
import { DatePicker } from '@/components/ui/DatePicker';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { controlClass, FormField, Select, TextArea } from '@/components/ui/controls';
import { Modal } from '@/components/ui/Modal';
import { PaidFromChoice } from '@/components/ui/PaidFromChoice';
import { toast } from '@/components/ui/Toast';
import { useSession } from '@/features/auth/session';
import { useBranch, useUnsaved } from '@/features/branches/useBranch';
import { ApiError } from '@/lib/api';
import { fieldErrorsOf, messageOf } from '@/lib/errors';
import { formatPaise, paiseToInput, parseRupees } from '@/lib/money';
import { useAddPurchase, type Perfume, type PurchaseItemInput, type StockPaidFrom } from './api';

const PRESET_SIZES = [30, 50, 60, 100];
const NEW = '__new';
const OTHER = 'other';

/** A perfume created in this form; saved together with the purchase. */
type PendingPerfume = { ref: string; name: string; description: string };
/** A size created in this form for an existing or pending perfume. */
type PendingSize = { perfumeRef: string; sizeMl: number; mrpPaise: number; pricePaise: number };
type SizeOption = { sizeMl: number; mrpPaise: number; pricePaise: number; isNew: boolean };

type Row = {
  key: string;
  perfume: string; // existing product id, pending ref ("new:…") or ''
  size: string; // ml or ''
  quantity: string;
  cost: string;
  /** Whether `cost` is the price of one bottle or of the whole line. */
  costMode: 'unit' | 'total';
};

type Creating = { kind: 'perfume'; rowKey: string } | { kind: 'size'; rowKey: string; perfumeRef: string } | null;

const emptyRow = (): Row => ({ key: crypto.randomUUID(), perfume: '', size: '', quantity: '', cost: '', costMode: 'unit' });
const today = () => new Date().toLocaleDateString('en-CA');
const isPending = (ref: string) => ref.startsWith('new:');

export function AddPurchaseDialog({ open, onClose, perfumes, bankName }: { open: boolean; onClose: () => void; perfumes: Perfume[]; bankName: string | null | undefined }) {
  const here = useBranch().branch?.name ?? '';
  return (
    <Modal open={open} onClose={onClose} title={`Add purchase · ${here}`} description={`Stock received at ${here}. Quantities are added as soon as you save.`}>
      {open && <PurchaseForm perfumes={perfumes} bankName={bankName} onDone={onClose} />}
    </Modal>
  );
}

function PurchaseForm({ perfumes, bankName, onDone }: { perfumes: Perfume[]; bankName: string | null | undefined; onDone: () => void }) {
  const { can } = useSession();
  const canManage = can('products.manage');
  const canCost = can('purchases.view_cost');
  const here = useBranch().branch?.name ?? '';
  const addPurchase = useAddPurchase();
  // One id per form: a double-click or retry can't record the delivery twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  // Nothing preselected: whether money leaves Accounts is always chosen by the person.
  const [paidFrom, setPaidFrom] = useState<StockPaidFrom | null>(null);
  // "Bank" stops counting as a choice if no account receives offline payments any more.
  const chosen = paidFrom === 'bank' && !bankName ? null : paidFrom;
  // A server not yet updated sends no `bankName` at all and would ignore `paidFrom`, so nothing is saved.
  const serverBehind = bankName === undefined;
  const [rows, setRows] = useState<Row[]>(() => [emptyRow()]);
  const [pendingPerfumes, setPendingPerfumes] = useState<PendingPerfume[]>([]);
  const [pendingSizes, setPendingSizes] = useState<PendingSize[]>([]);
  const [creating, setCreating] = useState<Creating>(null);
  // The checked purchase, waiting for a final yes: costs can't be changed once it is saved.
  const [confirming, setConfirming] = useState<PurchaseItemInput[] | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useUnsaved(Boolean(note.trim() || paidFrom || pendingPerfumes.length || pendingSizes.length || rows.some((row) => row.perfume || row.quantity || row.cost)));

  const update = (key: string, patch: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const perfumeName = (ref: string) => (isPending(ref) ? pendingPerfumes.find((p) => p.ref === ref)?.name : perfumes.find((p) => String(p.id) === ref)?.name) ?? '';

  function sizesFor(ref: string): SizeOption[] {
    const existing = isPending(ref) ? [] : (perfumes.find((p) => String(p.id) === ref)?.variants ?? []).map((v) => ({ sizeMl: v.sizeMl, mrpPaise: v.mrpPaise, pricePaise: v.pricePaise, isNew: false }));
    const added = pendingSizes.filter((s) => s.perfumeRef === ref).map((s) => ({ ...s, isNew: true }));
    return [...existing, ...added].sort((a, b) => a.sizeMl - b.sizeMl);
  }
  const sizeOf = (row: Row) => sizesFor(row.perfume).find((s) => String(s.sizeMl) === row.size);

  // ── Created from the sub-popups ──────────────────────────────────────────
  function createPerfume(rowKey: string, input: { name: string; description: string } & SizePrice) {
    const ref = `new:${crypto.randomUUID()}`;
    setPendingPerfumes((current) => [...current, { ref, name: input.name, description: input.description }]);
    setPendingSizes((current) => [...current, { perfumeRef: ref, sizeMl: input.sizeMl, mrpPaise: input.mrpPaise, pricePaise: input.pricePaise }]);
    update(rowKey, { perfume: ref, size: String(input.sizeMl) });
    setCreating(null);
  }

  function createSize(rowKey: string, perfumeRef: string, input: SizePrice) {
    setPendingSizes((current) => [...current, { perfumeRef, ...input }]);
    update(rowKey, { size: String(input.sizeMl) });
    setCreating(null);
  }

  // ── Save ─────────────────────────────────────────────────────────────────
  async function submit() {
    if (serverBehind) return;
    const next: Record<string, string> = {};
    rows.forEach((row, i) => {
      if (!row.perfume) next[`${i}.perfume`] = 'Choose a perfume';
      else if (!row.size || !sizeOf(row)) next[`${i}.size`] = 'Choose a size';
      if (!/^\d+$/.test(row.quantity) || Number(row.quantity) < 1) next[`${i}.quantity`] = 'Enter quantity';
      const cost = parseRupees(row.cost);
      if (cost == null || Number.isNaN(cost) || cost < 1) next[`${i}.cost`] = 'Enter the cost';
      else if (row.costMode === 'total' && Number(row.quantity) >= 1 && Math.round(cost / Number(row.quantity)) < 1) next[`${i}.cost`] = 'Too small for this quantity';
    });
    const combos = rows.filter((r) => r.perfume && r.size).map((r) => `${r.perfume}|${r.size}`);
    rows.forEach((row, i) => {
      if (row.perfume && row.size && combos.filter((c) => c === `${row.perfume}|${row.size}`).length > 1) next[`${i}.size`] = 'Already in the list — combine the quantities';
    });
    if (!chosen) next.paidFrom = 'Choose where the stock was paid from';
    setErrors(next);
    if (Object.keys(next).length) return;

    const items: PurchaseItemInput[] = rows.map((row) => {
      const size = sizeOf(row)!;
      const base = {
        sizeMl: size.sizeMl,
        quantity: Number(row.quantity),
        // Prices are only sent for sizes created in this form; existing sizes keep their catalogue prices.
        ...(size.isNew ? { mrpPaise: size.mrpPaise, pricePaise: size.pricePaise } : {}),
        ...(row.costMode === 'total' ? { totalCostPaise: parseRupees(row.cost)! } : { unitCostPaise: parseRupees(row.cost)! }),
      };
      if (isPending(row.perfume)) {
        const perfume = pendingPerfumes.find((p) => p.ref === row.perfume)!;
        return { ...base, newProduct: { name: perfume.name, description: perfume.description } };
      }
      return { ...base, productId: Number(row.perfume) };
    });
    setConfirming(items);
  }

  async function save(items: PurchaseItemInput[]) {
    if (!chosen || serverBehind) return;
    try {
      const result = await addPurchase.mutateAsync({ requestId, purchaseDate: date, note: note.trim() || null, paidFrom: chosen, items });
      setConfirming(null);
      toast(`Purchase saved: +${result.purchase.totalQuantity} units added to stock`);
      onDone();
    } catch (error) {
      const fieldErrors = fieldErrorsOf(error);
      const mapped: Record<string, string> = {};
      for (const [key, message] of Object.entries(fieldErrors)) {
        const match = /^items\.(\d+)\.(\w+)/.exec(key);
        if (!match) continue;
        const field = { mrpPaise: 'size', pricePaise: 'size', sizeMl: 'size', newProduct: 'perfume', productId: 'perfume', unitCostPaise: 'cost', totalCostPaise: 'cost' }[match[2]!] ?? match[2]!;
        mapped[`${match[1]}.${field}`] = message;
      }
      // "Not enough cash" and "no bank set" belong next to the Paid from choice.
      const paidFromError = fieldErrors.paidFrom ?? (error instanceof ApiError && error.code === 'INSUFFICIENT_CASH' ? error.message : undefined);
      if (paidFromError) mapped.paidFrom = paidFromError;
      setConfirming(null);
      if (Object.keys(mapped).length) setErrors(mapped);
      else toast(messageOf(error), 'error');
    }
  }

  const err = (i: number, field: string) => errors[`${i}.${field}`];
  const totalUnits = rows.reduce((total, row) => total + (/^\d+$/.test(row.quantity) ? Number(row.quantity) : 0), 0);
  const grid = 'lg:grid-cols-[minmax(10rem,1.5fr)_8.5rem_5rem_6rem_6rem_13.5rem_2.5rem]';

  /** The other way of reading the cost a row holds: the total for a per-bottle cost, and the reverse. */
  function costHint(row: Row) {
    const cost = parseRupees(row.cost);
    const quantity = Number(row.quantity);
    if (cost == null || Number.isNaN(cost) || cost < 1 || !/^\d+$/.test(row.quantity) || quantity < 1) return null;
    return row.costMode === 'total' ? `${formatPaise(Math.round(cost / quantity))} per bottle` : `${formatPaise(cost * quantity)} in total`;
  }
  const totalCost = rows.reduce((total, row) => {
    const cost = parseRupees(row.cost);
    const quantity = /^\d+$/.test(row.quantity) ? Number(row.quantity) : 0;
    if (cost == null || Number.isNaN(cost) || !quantity) return total;
    return total + (row.costMode === 'total' ? cost : cost * quantity);
  }, 0);
  const allPerfumeNames = [...perfumes.map((p) => p.name), ...pendingPerfumes.map((p) => p.name)];

  // Every bottle needs a cost, and costs are confidential.
  if (!canCost) {
    return (
      <div className="space-y-5">
        <p className="rounded-lg border border-warning/30 bg-warning-bg px-4 py-3 text-sm text-warning">
          Adding stock needs the cost of each bottle, and you don’t have permission to enter purchase costs. Ask the owner to switch on “See purchase prices and unit costs” for you.
        </p>
        <div className="flex justify-end border-t border-border pt-5">
          <Button variant="secondary" onClick={onDone}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Date received</span>
          <DatePicker label="Purchase date" max={today()} className="w-full" value={date} onChange={setDate} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">
            Note <span className="font-normal text-fg-subtle">(optional — supplier, invoice no.)</span>
          </span>
          <input className={`${controlClass} w-full`} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>

      <div>
        <div className={clsx('mb-2 hidden gap-3 px-1 text-xs font-medium text-fg-subtle lg:grid', grid)}>
          <span>Perfume</span>
          <span>Size</span>
          <span>Quantity</span>
          <span>MRP (₹)</span>
          <span>Selling (₹)</span>
          <span>Cost (₹)</span>
          <span />
        </div>

        <ul className="space-y-3">
          {rows.map((row, i) => {
            const size = sizeOf(row);
            return (
              <li key={row.key} className="rounded-xl border border-border p-3 lg:rounded-none lg:border-0 lg:p-0">
                <div className={clsx('grid grid-cols-2 gap-3 lg:items-start', grid)}>
                  <Cell label="Perfume" error={err(i, 'perfume')} className="col-span-2 lg:col-span-1">
                    <Select
                      aria-label="Perfume"
                      className="w-full"
                      value={row.perfume}
                      onChange={(e) => {
                        // "New perfume" opens a popup; the row keeps its value until the perfume is created.
                        if (e.target.value === NEW) setCreating({ kind: 'perfume', rowKey: row.key });
                        else update(row.key, { perfume: e.target.value, size: '' });
                      }}
                    >
                      <option value="">Choose perfume…</option>
                      {perfumes.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                      {pendingPerfumes.map((p) => (
                        <option key={p.ref} value={p.ref}>
                          {p.name} (new)
                        </option>
                      ))}
                      {canManage && <option value={NEW}>＋ New perfume…</option>}
                    </Select>
                  </Cell>
                  <Cell label="Size" error={err(i, 'size')}>
                    <Select
                      aria-label="Size"
                      className="w-full"
                      value={row.size}
                      disabled={!row.perfume}
                      onChange={(e) => {
                        if (e.target.value === NEW) setCreating({ kind: 'size', rowKey: row.key, perfumeRef: row.perfume });
                        else update(row.key, { size: e.target.value });
                      }}
                    >
                      <option value="">Size…</option>
                      {sizesFor(row.perfume).map((s) => (
                        <option key={s.sizeMl} value={s.sizeMl}>
                          {s.sizeMl} ML{s.isNew ? ' (new)' : ''}
                        </option>
                      ))}
                      {canManage && row.perfume && <option value={NEW}>＋ New size…</option>}
                    </Select>
                  </Cell>
                  <Cell label="Quantity" error={err(i, 'quantity')}>
                    <input aria-label="Quantity" inputMode="numeric" className={`${controlClass} w-full`} value={row.quantity} onChange={(e) => update(row.key, { quantity: e.target.value.replace(/\D/g, '') })} />
                  </Cell>
                  <Cell label="MRP (₹)">
                    <LockedPrice label="MRP" value={size?.mrpPaise} />
                  </Cell>
                  <Cell label="Selling (₹)">
                    <LockedPrice label="Selling price" value={size?.pricePaise} />
                  </Cell>
                  <Cell label="Cost (₹)" error={err(i, 'cost')} className="col-span-2 lg:col-span-1">
                    <div className="flex gap-2">
                      <input aria-label="Cost" inputMode="decimal" className={`${controlClass} w-full min-w-0`} value={row.cost} onChange={(e) => update(row.key, { cost: e.target.value })} />
                      <Select aria-label="Cost is per bottle or for the whole line" className="w-28 shrink-0" value={row.costMode} onChange={(e) => update(row.key, { costMode: e.target.value as Row['costMode'] })}>
                        <option value="unit">Per bottle</option>
                        <option value="total">Total</option>
                      </Select>
                    </div>
                    {costHint(row) && <p className="mt-1 text-xs text-fg-subtle">{costHint(row)}</p>}
                  </Cell>
                  <div className="col-span-2 flex justify-end lg:col-span-1">
                    <Button variant="ghost" aria-label="Remove row" disabled={rows.length === 1} onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}>
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <p className="mt-2 px-1 text-xs text-fg-subtle">
          MRP and selling price come from the Stock page. To change them, use Edit on that perfume. The cost is what you paid: for one bottle, or for the whole line. Profit is worked out from it.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <Button variant="secondary" size="sm" onClick={() => setRows((current) => [...current, emptyRow()])} disabled={rows.length >= 50}>
            <Plus className="size-3.5" aria-hidden />
            Add row
          </Button>
          <p className="text-sm text-fg-muted">
            Total <strong className="text-fg tabular-nums">{totalUnits}</strong> units
            {totalCost > 0 && (
              <>
                {' · '}cost <strong className="text-fg tabular-nums">{formatPaise(totalCost)}</strong>
              </>
            )}
          </p>
        </div>
      </div>

      <PaidFromChoice<StockPaidFrom>
        options={[
          { key: 'bank', label: bankName ? `Bank · ${bankName}` : 'Bank', disabled: !bankName },
          { key: 'cash', label: 'Cash in hand' },
          { key: 'none', label: 'Don’t deduct' },
        ]}
        value={chosen}
        hint={bankName === null ? 'No bank account is set to receive offline payments. Mark one in Accounts to pay from the bank.' : undefined}
        onChange={(next) => {
          setPaidFrom(next);
          setErrors((current) => {
            const { paidFrom: _, ...rest } = current;
            return rest;
          });
        }}
        error={errors.paidFrom}
      />

      {serverBehind && <p className="rounded-lg border border-warning/30 bg-warning-bg px-4 py-3 text-sm text-warning">The server is still updating. Refresh in a minute.</p>}

      <div className="flex justify-end gap-2 border-t border-border pt-5">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={submit} loading={addPurchase.isPending} disabled={serverBehind}>
          Add to {here} stock
        </Button>
      </div>

      <ConfirmDialog
        open={confirming !== null && chosen !== null && !serverBehind}
        title={`Add to ${here} stock?`}
        tone="primary"
        confirmLabel={`Yes, add to ${here} stock`}
        loading={addPurchase.isPending}
        onCancel={() => setConfirming(null)}
        onConfirm={() => confirming && void save(confirming)}
        message={
          <>
            <ul className="space-y-1 text-fg">
              {rows.map((row) => {
                const cost = parseRupees(row.cost) ?? 0;
                return (
                  <li key={row.key} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">
                      {perfumeName(row.perfume)} · {sizeOf(row)?.sizeMl} ml × {row.quantity}
                    </span>
                    <span className="shrink-0 tabular-nums">{formatPaise(row.costMode === 'total' ? cost : cost * Number(row.quantity))}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 border-t border-border pt-2 font-medium text-fg">
              {totalUnits} bottles · {formatPaise(totalCost)} · received {date}
            </p>
            <p className="mt-2 font-medium text-fg">
              {chosen === 'none' && 'No money will be taken from Accounts.'}
              {(chosen === 'cash' || chosen === 'bank') && `${formatPaise(totalCost)} will be taken from ${here}’s ${chosen === 'cash' ? 'Cash in hand' : `bank account, ${bankName}`}.`}
            </p>
            {(pendingPerfumes.length > 0 || pendingSizes.length > 0) && <p className="mt-2">New perfumes, sizes and their prices appear in every branch.</p>}
            <p className="mt-3">Check the costs carefully: they can’t be changed after saving. The bottles are added to {here} stock straight away.</p>
          </>
        }
      />

      {/* Sub-popups open above the purchase popup. */}
      <Modal size="md" open={creating?.kind === 'perfume'} onClose={() => setCreating(null)} title="New perfume" description="It will be saved together with this purchase.">
        {creating?.kind === 'perfume' && (
          <NewPerfumeForm existingNames={allPerfumeNames} onCancel={() => setCreating(null)} onCreate={(input) => createPerfume(creating.rowKey, input)} />
        )}
      </Modal>
      <Modal
        size="md"
        open={creating?.kind === 'size'}
        onClose={() => setCreating(null)}
        title="New size"
        description={creating?.kind === 'size' ? `For ${perfumeName(creating.perfumeRef)}` : undefined}
      >
        {creating?.kind === 'size' && (
          <NewSizeForm
            takenSizes={sizesFor(creating.perfumeRef).map((s) => s.sizeMl)}
            onCancel={() => setCreating(null)}
            onCreate={(input) => createSize(creating.rowKey, creating.perfumeRef, input)}
          />
        )}
      </Modal>
    </div>
  );
}

// ── Sub-popup forms ──────────────────────────────────────────────────────────

type SizePrice = { sizeMl: number; mrpPaise: number; pricePaise: number };

/** Size + MRP + selling price fields shared by both popups. */
function useSizePriceFields(takenSizes: number[]) {
  const presets = PRESET_SIZES.filter((ml) => !takenSizes.includes(ml));
  const [size, setSize] = useState('');
  const [custom, setCustom] = useState('');
  const [mrp, setMrp] = useState('');
  const [price, setPrice] = useState('');

  function validate(errors: Record<string, string>): SizePrice | null {
    const sizeMl = size === OTHER ? Number(custom) : Number(size);
    const mrpPaise = parseRupees(mrp);
    const pricePaise = parseRupees(price);
    if (!size || !Number.isInteger(sizeMl) || sizeMl < 1 || sizeMl > 1000) errors.size = 'Choose a size';
    else if (takenSizes.includes(sizeMl)) errors.size = `${sizeMl} ML already exists for this perfume`;
    if (mrpPaise == null || Number.isNaN(mrpPaise) || mrpPaise < 100) errors.mrp = 'Enter MRP';
    if (pricePaise == null || Number.isNaN(pricePaise) || pricePaise < 100) errors.price = 'Enter selling price';
    else if (mrpPaise != null && !Number.isNaN(mrpPaise) && pricePaise > mrpPaise) errors.price = 'Selling price can’t be more than MRP';
    return Object.keys(errors).length ? null : { sizeMl, mrpPaise: mrpPaise!, pricePaise: pricePaise! };
  }

  function render(errors: Record<string, string>) {
    return (
      <>
        <FormField label="Size" htmlFor="sp-size" error={errors.size}>
          <div className="flex gap-2">
            <Select id="sp-size" className="w-full" value={size} onChange={(e) => setSize(e.target.value)}>
              <option value="">Choose size…</option>
              {presets.map((ml) => (
                <option key={ml} value={ml}>
                  {ml} ML
                </option>
              ))}
              <option value={OTHER}>Other…</option>
            </Select>
            {size === OTHER && (
              <input aria-label="Size in ml" placeholder="ml" inputMode="numeric" className={`${controlClass} w-24`} value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ''))} autoFocus />
            )}
          </div>
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="MRP (₹)" htmlFor="sp-mrp" error={errors.mrp}>
            <input id="sp-mrp" inputMode="decimal" className={`${controlClass} w-full`} value={mrp} onChange={(e) => setMrp(e.target.value)} />
          </FormField>
          <FormField label="Selling price (₹)" htmlFor="sp-price" error={errors.price}>
            <input id="sp-price" inputMode="decimal" className={`${controlClass} w-full`} value={price} onChange={(e) => setPrice(e.target.value)} />
          </FormField>
        </div>
      </>
    );
  }

  return { validate, render };
}

function NewPerfumeForm({ existingNames, onCreate, onCancel }: { existingNames: string[]; onCreate: (input: { name: string; description: string } & SizePrice) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const sizeFields = useSizePriceFields([]);

  function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = 'Enter the perfume name';
    else if (existingNames.some((n) => n.toLowerCase() === name.trim().toLowerCase())) next.name = 'This perfume already exists — choose it from the list';
    if (description.trim().length < 10) next.description = 'Add a short description for the website';
    const sizePrice = sizeFields.validate(next);
    setErrors(next);
    if (Object.keys(next).length || !sizePrice) return;
    onCreate({ name: name.trim(), description: description.trim(), ...sizePrice });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormField label="Perfume name" htmlFor="np-name" error={errors.name}>
        <input id="np-name" className={`${controlClass} w-full`} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </FormField>
      <FormField label="Description" htmlFor="np-description" error={errors.description} hint="Shown on the website. Photos can be added later with Edit.">
        <TextArea id="np-description" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      </FormField>
      <div className="space-y-4 rounded-lg border border-border p-3">
        <p className="text-xs font-medium text-fg-subtle uppercase">First size</p>
        {sizeFields.render(errors)}
      </div>
      <PopupActions onCancel={onCancel}>Create perfume</PopupActions>
    </form>
  );
}

function NewSizeForm({ takenSizes, onCreate, onCancel }: { takenSizes: number[]; onCreate: (input: SizePrice) => void; onCancel: () => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const sizeFields = useSizePriceFields(takenSizes);

  function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    const next: Record<string, string> = {};
    const sizePrice = sizeFields.validate(next);
    setErrors(next);
    if (sizePrice) onCreate(sizePrice);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {sizeFields.render(errors)}
      <PopupActions onCancel={onCancel}>Create size</PopupActions>
    </form>
  );
}

function PopupActions({ onCancel, children }: { onCancel: () => void; children: ReactNode }) {
  return (
    <div className="flex justify-end gap-2 border-t border-border pt-4">
      <Button variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit">{children}</Button>
    </div>
  );
}

// ── Small pieces ─────────────────────────────────────────────────────────────

/** Catalogue price in a read-only box; prices are changed with Edit, not in a purchase. */
function LockedPrice({ label, value }: { label: string; value?: number }) {
  return (
    <input
      aria-label={label}
      readOnly
      tabIndex={-1}
      value={paiseToInput(value)}
      placeholder="—"
      title={value != null ? 'Change prices with Edit on the Stock page' : 'Choose a size first'}
      className={`${controlClass} w-full cursor-not-allowed bg-surface-muted text-fg-muted shadow-none`}
    />
  );
}

/** Field wrapper: label shown on mobile (desktop uses the column headings). */
function Cell({ label, error, className, children }: { label: string; error?: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <span className="mb-1 block text-xs font-medium text-fg-subtle lg:hidden">{label}</span>
      {children}
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
