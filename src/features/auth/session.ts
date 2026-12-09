import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { Branch } from '@/features/branches/api';
import { setBranchPrompt, setSelection, useSelection, type Selection } from '@/features/branches/branch-store';
import { api, ApiError } from '@/lib/api';
import type { Permission } from '@/lib/permissions';

export type SessionUser = {
  id: number;
  name: string;
  email: string;
  role: string;
  isOwner: boolean;
  mustChangePassword: boolean;
  permissions: Permission[];
  /** Combined access: every branch and the All branches view. */
  isCombined?: boolean;
  branches?: Branch[];
  /** How many branches the business has, closed ones and ones they can't open included. */
  branchCount?: number;
  /** What they may do in All branches. */
  allPermissions?: Permission[];
};

/** What the person may do in the branch selected. */
function permissionsFor(user: SessionUser, selection: Selection): Permission[] {
  if (selection === 'all') return user.allPermissions ?? [];
  if (selection === null) return user.permissions;
  return user.branches?.find((branch) => branch.id === selection)?.permissions ?? [];
}

export const sessionQueryKey = ['session'] as const;

async function fetchSession(): Promise<SessionUser | null> {
  try {
    const { user } = await api<{ user: SessionUser }>('/admin/auth/me');
    return user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function useSession() {
  const query = useQuery({
    queryKey: sessionQueryKey,
    queryFn: fetchSession,
    staleTime: 60_000,
    retry: false,
  });

  const user = query.data ?? null;
  const selection = useSelection();
  const can = useCallback(
    (permission: Permission) => Boolean(user && (user.isOwner || permissionsFor(user, selection).includes(permission))),
    [user, selection],
  );

  return { user, can, isLoading: query.isPending, error: query.error, refetch: query.refetch };
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await api('/admin/auth/logout', { method: 'POST' }).catch(() => undefined);
    // Drop every cached response so nothing from this session survives in memory.
    queryClient.clear();
    queryClient.setQueryData(sessionQueryKey, null);
    setBranchPrompt(null);
    setSelection(null);
  }, [queryClient]);
}
