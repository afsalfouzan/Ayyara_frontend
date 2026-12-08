import { clsx } from 'clsx';
import { Check, ChevronDown, Plus, Settings, Store } from 'lucide-react';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { popoverReset, useAnchoredPopover } from '@/components/ui/Popover';
import { useSession } from '@/features/auth/session';
import { BranchDialog } from './BranchDialog';
import { setBranchPrompt, useBranchPrompt, type Selection } from './branch-store';
import { offersAll, useBranch } from './useBranch';

const itemClass = 'flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left text-xs font-semibold hover:bg-gray-100 disabled:hover:bg-transparent';

/** Header menu for choosing the branch. Someone with one branch only sees its name. */
export function BranchSwitcher() {
  const { user } = useSession();
  const { selection, branch, branches, switchTo } = useBranch();
  const { anchorRef, popoverRef, open, hide, toggle } = useAnchoredPopover<HTMLButtonElement>();
  const [dialog, setDialog] = useState<{ id: number | null } | null>(null);

  useEffect(() => {
    if (open) popoverRef.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus();
  }, [open, popoverRef]);

  if (!user || !branches.length) return null;
  const isOwner = user.isOwner;
  const label = selection === 'all' ? 'All branches' : (branch?.name ?? 'No branch');

  if (!isOwner && branches.filter((item) => item.isActive).length <= 1) {
    return (
      <p className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-neutral-900">
        <Store className="size-4 shrink-0 text-gray-500" aria-hidden />
        <span className="truncate">{label}</span>
      </p>
    );
  }

  function choose(next: Selection) {
    hide();
    anchorRef.current?.focus();
    switchTo(next);
  }

  function openDialog(id: number | null) {
    hide();
    anchorRef.current?.focus();
    setDialog({ id });
  }

  // Up and down move between the branches; left and right between a branch and its gear.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const focused = document.activeElement as HTMLElement | null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const target = focused?.closest('li')?.querySelector<HTMLElement>(event.key === 'ArrowRight' ? '[data-gear]' : '[data-row]:not(:disabled)');
      if (!target) return;
      event.preventDefault();
      return target.focus();
    }
    // A closed branch has only its gear to land on.
    const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('li, [data-add]')].map((item) => item.querySelector<HTMLElement>('[data-row]:not(:disabled), [data-gear]') ?? item);
    const at = stops.findIndex((stop) => stop === focused || stop.closest('li')?.contains(focused));
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: stops.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    stops[(next + stops.length) % stops.length]?.focus();
  }

  const row = (value: Selection, name: string, badges?: { isMain: boolean; isOnline: boolean; isActive: boolean }) => (
    <button type="button" data-row className={clsx(itemClass, badges?.isActive === false ? 'text-gray-400' : 'text-neutral-800')} aria-current={selection === value} disabled={badges?.isActive === false} onClick={() => choose(value)}>
      <Check className={clsx('size-3.5 shrink-0', selection !== value && 'invisible')} aria-hidden />
      <span className="truncate">{name}</span>
      {badges?.isMain && <Badge>Main</Badge>}
      {badges?.isOnline && <Badge tone="info">Online</Badge>}
      {badges?.isActive === false && <Badge tone="warning">Closed</Badge>}
    </button>
  );

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={toggle}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Branch: ${label}`}
        className={clsx('flex h-[38px] min-w-0 items-center gap-1.5 rounded-xl border bg-white px-3 text-xs font-bold text-neutral-900 hover:bg-neutral-50', open ? 'border-neutral-900' : 'border-neutral-200')}
      >
        <Store className="hidden size-4 shrink-0 text-gray-500 sm:block" aria-hidden />
        <span className="max-w-40 truncate">{label}</span>
        <ChevronDown className={clsx('size-4 shrink-0 text-gray-400 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      <div ref={popoverRef} popover="auto" className={popoverReset}>
        <div role="group" aria-label="Your branches" onKeyDown={onKeyDown} className="max-h-[70dvh] w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-1.5 shadow-pop">
          <p className="px-2 pt-1.5 pb-1 text-[10px] font-bold tracking-wider text-gray-400 uppercase">Your branches</p>
          <ul>
            {offersAll(user) && <li className="flex">{row('all', 'All branches')}</li>}
            {branches.map((item) => (
              <li key={item.id} className="flex items-center gap-1">
                {row(item.id, item.name, item)}
                {isOwner && (
                  <button type="button" data-gear onClick={() => openDialog(item.id)} aria-label={`Settings for ${item.name}`} title="Branch settings" className="grid size-10 shrink-0 place-items-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-neutral-900">
                    <Settings className="size-4" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {isOwner && (
            <div className="mt-1 flex border-t border-gray-100 pt-1">
              <button type="button" data-add className={clsx(itemClass, 'text-emerald-700')} onClick={() => openDialog(null)}>
                <Plus className="size-3.5 shrink-0" aria-hidden />
                Add new branch
              </button>
            </div>
          )}
        </div>
      </div>
      {isOwner && <BranchDialog open={dialog !== null} branchId={dialog?.id ?? null} onClose={() => setDialog(null)} />}
    </>
  );
}

/** The questions and notices about the branch, wherever they were raised. */
export function BranchPrompts() {
  const prompt = useBranchPrompt();
  const { moveTo } = useBranch();
  const close = () => setBranchPrompt(null);
  return (
    <>
      <ConfirmDialog
        open={prompt?.kind === 'unsaved'}
        title="Switch branch?"
        message="What you have typed here has not been saved and will be lost."
        confirmLabel="Switch"
        tone="primary"
        onCancel={close}
        onConfirm={() => {
          if (prompt?.kind !== 'unsaved') return;
          close();
          moveTo(prompt.next);
        }}
      />
      <Modal size="md" open={prompt?.kind === 'moved'} onClose={close} title="Branch changed">
        {prompt?.kind === 'moved' && (
          <div className="space-y-5">
            <p className="text-sm text-fg-muted">
              {prompt.from} is no longer available to you. You are now in <strong className="text-fg">{prompt.to}</strong>. Anything not saved was not kept.
            </p>
            <div className="flex justify-end">
              <Button onClick={close}>OK</Button>
            </div>
          </div>
        )}
      </Modal>
      {/* Last, so that it opens above any other message. */}
      <ConfirmDialog
        open={prompt?.kind === 'refresh'}
        title="Refresh this page"
        message="Branches have changed since this page was opened. Nothing was saved. Refresh, then check the branch at the top and try again."
        confirmLabel="Refresh"
        tone="primary"
        onCancel={close}
        onConfirm={() => window.location.reload()}
      />
    </>
  );
}
