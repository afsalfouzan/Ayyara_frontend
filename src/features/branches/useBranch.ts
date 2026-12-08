import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect } from 'react';
import { sessionQueryKey, useSession, type SessionUser } from '@/features/auth/session';
import type { Branch } from './api';
import { getSelection, hasUnsaved, registerUnsaved, setBranchPrompt, setSelection, startingChoices, useSelection, type Selection } from './branch-store';

const openBranches = (user: SessionUser) => (user.branches ?? []).filter((branch) => branch.isActive);

/** "All branches" is for combined access; with one branch only the owner has it. */
export const offersAll = (user: SessionUser) => Boolean(user.isCombined) && (user.isOwner || openBranches(user).length > 1);

/** Keeps `current` while the person may open it; otherwise the next best, or null with no branch at all. */
function resolveSelection(user: SessionUser, current: Selection): Selection {
  const open = openBranches(user);
  const allowed = (choice: Selection) => (choice === 'all' ? offersAll(user) : open.some((branch) => branch.id === choice));
  if (allowed(current)) return current;
  return startingChoices().find(allowed) ?? open.find((branch) => branch.isMain)?.id ?? open[0]?.id ?? null;
}

/** Throws away everything loaded for the old branch, including saves still waiting for a connection. */
export function dropBranchData(queryClient: QueryClient) {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== sessionQueryKey[0] });
  queryClient.getMutationCache().clear();
}

const nameOf = (user: SessionUser, selection: Selection) => (selection === 'all' ? 'All branches' : (user.branches?.find((branch) => branch.id === selection)?.name ?? 'That branch'));

/**
 * Keeps the selection valid for the signed-in person. Returns false while it is
 * being changed, so that no page loads or saves under the wrong branch.
 */
export function useBranchSync(user: SessionUser | null): boolean {
  const queryClient = useQueryClient();
  const selection = useSelection();
  const wanted = user ? resolveSelection(user, selection) : selection;
  const ready = wanted === selection;

  useLayoutEffect(() => {
    if (!user || ready) return;
    if (selection !== null) {
      dropBranchData(queryClient);
      if (wanted !== null) setBranchPrompt({ kind: 'moved', from: nameOf(user, selection), to: nameOf(user, wanted) });
    }
    setSelection(wanted);
  }, [user, ready, selection, wanted, queryClient]);

  return ready;
}

export function useBranch() {
  const { user } = useSession();
  const selection = useSelection();
  const queryClient = useQueryClient();
  const branches: Branch[] = user?.branches ?? [];

  /** Changes branch without asking. */
  const moveTo = useCallback(
    (next: Selection) => {
      setSelection(next);
      dropBranchData(queryClient);
    },
    [queryClient],
  );

  /** Changes branch, asking first when a form has unsaved entries. */
  const switchTo = useCallback(
    (next: Selection) => {
      if (next === getSelection()) return;
      if (hasUnsaved()) setBranchPrompt({ kind: 'unsaved', next });
      else moveTo(next);
    },
    [moveTo],
  );

  return {
    selection,
    /** The branch in use; null in All branches. */
    branch: branches.find((branch) => branch.id === selection) ?? null,
    isAll: selection === 'all',
    /** Every branch the person is told about; the owner's includes closed ones (`isActive: false`). */
    branches,
    canSeeAll: Boolean(user?.isCombined),
    switchTo,
    moveTo,
  };
}

/**
 * Whether the business has more than one open branch, for wording such as "every branch".
 * Someone with chosen branches is not told how many there are, so for them it is assumed.
 */
export function useSeveralBranches() {
  const { user } = useSession();
  return Boolean(user) && (!user!.isCombined || openBranches(user!).length > 1);
}

/** The signed-in person's role in a branch, or null where it isn't known. Never another branch's role. */
export function roleIn(user: SessionUser, branch: Branch | null): string | null {
  if (user.isOwner || user.isCombined || !branch) return user.role;
  if (branch.roleName !== undefined) return branch.roleName ?? 'No role';
  // `role` is the one held in the main branch, or the first open one.
  const home = openBranches(user).find((item) => item.isMain) ?? openBranches(user)[0];
  return home?.id === branch.id ? user.role : null;
}

/** A form with unsaved entries calls this, so that switching branch asks first. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => (dirty ? registerUnsaved() : undefined), [dirty]);
}
