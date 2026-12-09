import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Permission } from '@/lib/permissions';
import { getSelection, setSelection } from './branch-store';
import { dropBranchData } from './useBranch';

export type Branch = {
  id: number;
  name: string;
  place: string;
  isMain: boolean;
  /** Fulfils website orders. */
  isOnline: boolean;
  isActive: boolean;
  /** What the signed-in person may do in this branch. */
  permissions: Permission[];
  /** Their role there; null for the owner or with no role. */
  roleName?: string | null;
};

export type NewBranch = { name: string; place: string; bankName: string; openingBankPaise: number; openingCashPaise: number; openingDate: string };

/** An account of any branch, as far as choosing where Razorpay payouts go needs it. */
export type PayoutAccount = { id: number; branchId: number; branchName: string; name: string; kind: 'bank' | 'cash'; isActive: boolean; receivesOnline: boolean };

export function usePayoutAccounts(enabled: boolean) {
  return useQuery({
    queryKey: ['finance', 'payout-accounts'],
    // Razorpay pays into one account of any branch, whichever branch this tab is in.
    queryFn: () => api<{ accounts: PayoutAccount[] }>('/admin/finance/accounts', { headers: { 'X-Branch': 'all' } }),
    select: (data) => data.accounts,
    enabled,
  });
}

export function useAddBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewBranch) => api<{ id: number }>('/admin/branches', { method: 'POST', body: input }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export function useUpdateBranch(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (change: { name?: string; place?: string; isActive?: boolean }) => {
      await api(`/admin/branches/${id}`, { method: 'PATCH', body: change });
      // Closing the branch in use goes back to the main branch.
      if (change.isActive === false && getSelection() === id) {
        setSelection(null);
        dropBranchData(queryClient);
      }
    },
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export function useSetOnlineBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { branchId: number; receivingAccountId: number }) => api('/admin/branches/online', { method: 'PUT', body: input }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
