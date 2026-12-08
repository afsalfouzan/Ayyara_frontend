import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { controlClass, FormField, Select } from '@/components/ui/controls';
import { DatePicker } from '@/components/ui/DatePicker';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';
import { formatDay, istToday } from '@/lib/dates';
import { fieldErrorsOf, messageOf } from '@/lib/errors';
import { formatPaise, parseRupees } from '@/lib/money';
import { useAddBranch, usePayoutAccounts, useSetOnlineBranch, useUpdateBranch, type Branch, type NewBranch } from './api';
import { useBranch } from './useBranch';

/** The owner's popup: add a branch (`branchId` null), or change one. */
export function BranchDialog({ open, branchId, onClose }: { open: boolean; branchId: number | null; onClose: () => void }) {
  const { branches } = useBranch();
  const branch = branches.find((item) => item.id === branchId) ?? null;
  return (
    <Modal size="md" open={open} onClose={onClose} title={branchId === null ? 'Add new branch' : `${branch?.name ?? 'Branch'} settings`} description={branchId === null ? 'A new shop with its own stock, customers and money.' : undefined}>
      {open && (branchId === null ? <AddBranch onDone={onClose} /> : branch && <EditBranch key={branch.id} branch={branch} onDone={onClose} />)}
    </Modal>
  );
}

/** Rupees that may be below zero (an overdrawn bank account). */
function parseSigned(input: string) {
  const text = input.trim();
  const negative = /^[-−]/.test(text);
  const paise = parseRupees(negative ? text.slice(1) : text);
  return negative && paise != null ? -paise : paise;
}

const money = (paise: number) => (paise < 0 ? `−${formatPaise(-paise)}` : formatPaise(paise));

function AddBranch({ onDone }: { onDone: () => void }) {
  const add = useAddBranch();
  const [name, setName] = useState('');
  const [place, setPlace] = useState('');
  const [bankName, setBankName] = useState('');
  const [bank, setBank] = useState('');
  const [cash, setCash] = useState('');
  const [date, setDate] = useState(istToday);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState<NewBranch | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const openingBankPaise = parseSigned(bank);
    const openingCashPaise = parseRupees(cash);
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = 'Give the branch a name';
    if (openingBankPaise == null || Number.isNaN(openingBankPaise)) next.openingBankPaise = 'Enter the balance, or 0';
    if (openingCashPaise == null || Number.isNaN(openingCashPaise)) next.openingCashPaise = 'Enter the cash, or 0';
    setErrors(next);
    if (Object.keys(next).length) return;
    setConfirming({ name: name.trim(), place: place.trim(), bankName: bankName.trim(), openingBankPaise: openingBankPaise!, openingCashPaise: openingCashPaise!, openingDate: date });
  }

  async function save(input: NewBranch) {
    try {
      await add.mutateAsync(input);
      setConfirming(null);
      toast(`${input.name} added. Choose it at the top to work in it.`);
      onDone();
    } catch (error) {
      setConfirming(null);
      const fieldErrors = fieldErrorsOf(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      else toast(messageOf(error), 'error');
    }
  }

  const input = `${controlClass} w-full`;
  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <FormField label="Branch name" htmlFor="branch-name" error={errors.name}>
        <input id="branch-name" className={input} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </FormField>
      <FormField label="Place (optional)" htmlFor="branch-place" error={errors.place}>
        <input id="branch-place" className={input} maxLength={120} value={place} onChange={(e) => setPlace(e.target.value)} />
      </FormField>
      <FormField label="Bank account name (optional)" htmlFor="branch-bank-name" error={errors.bankName} hint="Left empty, it is called “Main bank account”.">
        <input id="branch-bank-name" className={input} maxLength={80} placeholder="e.g. SBI current account" value={bankName} onChange={(e) => setBankName(e.target.value)} />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Money in the bank (₹)" htmlFor="branch-bank" error={errors.openingBankPaise}>
          <input id="branch-bank" inputMode="decimal" className={input} value={bank} onChange={(e) => setBank(e.target.value)} />
        </FormField>
        <FormField label="Cash in hand (₹)" htmlFor="branch-cash" error={errors.openingCashPaise}>
          <input id="branch-cash" inputMode="decimal" className={input} value={cash} onChange={(e) => setCash(e.target.value)} />
        </FormField>
      </div>
      <FormField label="Opening date" htmlFor="branch-date" error={errors.openingDate} hint="The balances above are as on this day, and profit is counted from it.">
        <DatePicker id="branch-date" label="Opening date" className="w-full" max={istToday()} value={date} onChange={setDate} />
      </FormField>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={add.isPending}>
          Add branch
        </Button>
      </div>

      <ConfirmDialog
        open={confirming !== null}
        title={`Add ${confirming?.name ?? 'this branch'}?`}
        tone="primary"
        confirmLabel="Yes, add branch"
        loading={add.isPending}
        onCancel={() => setConfirming(null)}
        onConfirm={() => confirming && void save(confirming)}
        message={
          confirming && (
            <>
              <dl className="space-y-1 text-fg">
                <Line label={confirming.bankName || 'Main bank account'}>{money(confirming.openingBankPaise)}</Line>
                <Line label="Cash in hand">{money(confirming.openingCashPaise)}</Line>
                <Line label="Opening date">{formatDay(confirming.openingDate)}</Line>
              </dl>
              <p className="mt-3">It starts with no stock. A branch can’t be deleted later.</p>
            </>
          )
        }
      />
    </form>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="min-w-0 truncate">{label}</dt>
      <dd className="shrink-0 font-mono font-bold tabular-nums">{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-border pt-5 first:border-0 first:pt-0">
      <h3 className="text-[11px] font-bold tracking-wider text-gray-500 uppercase">{title}</h3>
      {children}
    </section>
  );
}

function EditBranch({ branch, onDone }: { branch: Branch; onDone: () => void }) {
  return (
    <div className="space-y-5">
      <Details branch={branch} />
      {branch.isActive && <WebsiteOrders branch={branch} />}
      <OpenOrClosed branch={branch} onDone={onDone} />
    </div>
  );
}

function Details({ branch }: { branch: Branch }) {
  const update = useUpdateBranch(branch.id);
  const [name, setName] = useState(branch.name);
  const [place, setPlace] = useState(branch.place);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const changed = name.trim() !== branch.name || place.trim() !== branch.place;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) return setErrors({ name: 'Give the branch a name' });
    setErrors({});
    try {
      await update.mutateAsync({ name: name.trim(), place: place.trim() });
      toast('Branch saved');
    } catch (error) {
      const fieldErrors = fieldErrorsOf(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      else toast(messageOf(error), 'error');
    }
  }

  return (
    <Section title="Name and place">
      <form noValidate onSubmit={submit} className="space-y-3">
        <FormField label="Branch name" htmlFor="edit-branch-name" error={errors.name}>
          <input id="edit-branch-name" className={`${controlClass} w-full`} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label="Place" htmlFor="edit-branch-place" error={errors.place}>
          <input id="edit-branch-place" className={`${controlClass} w-full`} maxLength={120} value={place} onChange={(e) => setPlace(e.target.value)} />
        </FormField>
        <div className="flex justify-end">
          <Button type="submit" disabled={!changed} loading={update.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Section>
  );
}

function WebsiteOrders({ branch }: { branch: Branch }) {
  const { branches } = useBranch();
  const accounts = usePayoutAccounts(true);
  const setOnline = useSetOnlineBranch();
  // Null until the owner picks one: the account receiving now stays chosen.
  const [picked, setPicked] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();

  const online = branches.find((item) => item.isOnline);
  const receiving = accounts.data?.find((account) => account.receivesOnline);
  const open = new Set(branches.filter((item) => item.isActive).map((item) => item.id));
  const choices = (accounts.data ?? []).filter((account) => account.kind === 'bank' && account.isActive && open.has(account.branchId));
  const chosen = choices.find((account) => account.id === (picked ?? receiving?.id));
  const describe = (account: { name: string; branchName: string }) => `${account.name} (${account.branchName})`;

  async function save() {
    if (!chosen) return;
    setError(undefined);
    try {
      await setOnline.mutateAsync({ branchId: branch.id, receivingAccountId: chosen.id });
      toast(branch.isOnline ? 'Razorpay payout account saved' : `Website orders now go to ${branch.name}`);
      setPicked(null);
    } catch (failure) {
      const fieldErrors = fieldErrorsOf(failure);
      setError(fieldErrors.receivingAccountId ?? fieldErrors.branchId ?? messageOf(failure));
    } finally {
      setConfirming(false);
    }
  }

  return (
    <Section title="Website orders">
      <p className="text-sm text-fg-muted">
        {branch.isOnline ? `Website orders come to ${branch.name}.` : `Website orders come to ${online?.name ?? 'another branch'} now.`}{' '}
        {receiving ? `Razorpay payouts are recorded in ${describe(receiving)}.` : accounts.data ? 'No account is chosen for Razorpay payouts.' : ''}
      </p>
      {accounts.error ? (
        <p className="text-sm text-danger">{messageOf(accounts.error)}</p>
      ) : (
        <FormField label="Account that receives Razorpay payouts" htmlFor="payout-account" error={error} hint="Choose the real bank account Razorpay pays into.">
          <Select id="payout-account" aria-label="Account that receives Razorpay payouts" className="w-full" value={chosen?.id ?? ''} disabled={!accounts.data} onChange={(e) => setPicked(Number(e.target.value))}>
            <option value="" disabled>
              Choose account…
            </option>
            {choices.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} · {account.branchName}
              </option>
            ))}
          </Select>
        </FormField>
      )}
      <div className="flex justify-end">
        <Button variant="secondary" disabled={!chosen || (branch.isOnline && chosen.id === receiving?.id)} onClick={() => setConfirming(true)}>
          {branch.isOnline ? 'Save payout account' : 'Send website orders here'}
        </Button>
      </div>

      <ConfirmDialog
        open={confirming && chosen !== undefined}
        title={branch.isOnline ? 'Change the payout account?' : `Send website orders to ${branch.name}?`}
        tone="primary"
        confirmLabel="Yes, save"
        loading={setOnline.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void save()}
        message={
          chosen && (
            <>
              {!branch.isOnline && <p>The website will show and sell only {branch.name}’s stock. Orders already placed stay with their own branch.</p>}
              <p className="mt-2 font-medium text-fg">Razorpay payouts will be recorded in {describe(chosen)}.</p>
            </>
          )
        }
      />
    </Section>
  );
}

const BEFORE_CLOSING = 'Pay final salaries first, then remove staff from payroll: someone removed can’t be paid.';
const AFTER_CLOSING = 'To refund an old order of this branch, you must reopen it first.';

function OpenOrClosed({ branch, onDone }: { branch: Branch; onDone: () => void }) {
  const update = useUpdateBranch(branch.id);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const closing = branch.isActive;

  async function save() {
    setError(undefined);
    try {
      await update.mutateAsync({ isActive: !closing });
      toast(closing ? `${branch.name} is closed` : `${branch.name} is open again`);
      onDone();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setConfirming(false);
    }
  }

  if (branch.isMain) {
    return (
      <Section title="Close branch">
        <p className="text-sm text-fg-muted">{branch.name} is the main branch and can’t be closed.</p>
      </Section>
    );
  }

  return (
    <Section title={closing ? 'Close branch' : 'Reopen branch'}>
      {closing ? (
        <div className="space-y-2 text-sm text-fg-muted">
          <p>A branch can be closed only with no stock, unfinished orders, unpaid bills or money left, and nobody on payroll. Its history is kept.</p>
          <p className="rounded-lg border border-warning/30 bg-warning-bg px-3 py-2 text-warning">
            {BEFORE_CLOSING} {AFTER_CLOSING}
          </p>
        </div>
      ) : (
        <p className="text-sm text-fg-muted">This branch is closed. Reopen it to work in it again.</p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button variant={closing ? 'danger' : 'primary'} onClick={() => setConfirming(true)}>
          {closing ? 'Close branch' : 'Reopen branch'}
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        title={closing ? `Close ${branch.name}?` : `Reopen ${branch.name}?`}
        tone={closing ? 'danger' : 'primary'}
        confirmLabel={closing ? 'Yes, close it' : 'Yes, reopen it'}
        loading={update.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void save()}
        message={
          closing ? (
            <>
              <p>{BEFORE_CLOSING}</p>
              <p className="mt-2">{AFTER_CLOSING}</p>
            </>
          ) : (
            'It appears in the branch menu again.'
          )
        }
      />
    </Section>
  );
}
