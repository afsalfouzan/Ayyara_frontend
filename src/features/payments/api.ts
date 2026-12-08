import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type PaymentRow = {
  id: number;
  orderId: number;
  orderNumber: string;
  branchName: string;
  customerName: string;
  provider: 'razorpay' | 'offline';
  reference: string | null;
  razorpayPaymentId: string | null;
  amountPaise: number;
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded' | 'partially_refunded';
  method: string | null;
  errorDescription: string | null;
  refundedPaise: number;
  createdAt: string;
};

/** `branch`: All branches only, one branch's payments. */
export type PaymentFilters = { channel: 'online' | 'offline'; status: 'all' | 'successful' | 'failed' | 'refunded'; page: number; search: string; from: string; to: string; branch: number | null };

/** The cards above the list. They follow the chosen dates, not the tab or the search. */
export type PaymentSummary = {
  online: { receivedPaise: number; count: number; failed: number };
  offline: { receivedPaise: number; count: number; cashPaise: number; otherPaise: number };
  refunded: { onlinePaise: number; offlinePaise: number };
  awaitingPayment: number;
  /** Money moving from Razorpay to the bank, for the whole business. Null for staff who can't see the accounts, and for a branch that doesn't receive the payouts. */
  payouts: { onTheWayPaise: number; onTheWayCount: number; feesPaise: number; feesKnown: boolean; creditedPaise: number; payoutCount: number; lastPayoutAt: string | null } | null;
};

/** The query for the list and for its CSV. */
export function paymentParams(filters: PaymentFilters) {
  const params = new URLSearchParams({ channel: filters.channel, status: filters.status });
  for (const key of ['search', 'from', 'to'] as const) if (filters[key]) params.set(key, filters[key]);
  if (filters.branch !== null) params.set('branch', String(filters.branch));
  return params;
}

export function usePayments(filters: PaymentFilters) {
  const params = paymentParams(filters);
  params.set('page', String(filters.page));
  params.set('pageSize', '25');
  return useQuery({
    queryKey: ['payments', filters],
    queryFn: () =>
      api<{
        items: PaymentRow[];
        page: number;
        pageSize: number;
        total: number;
        summary: PaymentSummary;
        configured: { payments: boolean; webhook: boolean; mode: 'live' | 'test' | null };
      }>(`/admin/payments?${params}`),
    placeholderData: keepPreviousData,
  });
}

export type RefundRow = {
  id: number;
  orderId: number;
  orderNumber: string;
  branchName: string;
  customerName: string;
  amountPaise: number;
  reason: string;
  status: 'pending' | 'processed' | 'failed';
  stockAction: 'none' | 'cancel_restock' | 'returned';
  automatic: boolean;
  razorpayRefundId: string | null;
  failureReason: string | null;
  initiatedBy: string | null;
  processedAt: string | null;
  createdAt: string;
};

export function useRefunds(status: string, page: number, branch: number | null) {
  return useQuery({
    queryKey: ['refunds', status, page, branch],
    queryFn: () => api<{ items: RefundRow[]; page: number; pageSize: number; total: number }>(`/admin/refunds?status=${status}&page=${page}&pageSize=25${branch === null ? '' : `&branch=${branch}`}`),
    placeholderData: keepPreviousData,
  });
}

function useInvalidateMoney() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(['payments', 'refunds', 'orders', 'stock', 'customers'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

export function useSyncRefund() {
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: (id: number) => api<{ refund: RefundRow }>(`/admin/refunds/${id}/sync`, { method: 'POST' }), onSuccess: invalidate });
}

export function useCreateRefund(orderId: number) {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: (input: { amountPaise: number; reason: string; stockAction: 'none' | 'cancel_restock' | 'returned'; idempotencyKey: string }) =>
      api<{ refund: RefundRow }>(`/admin/orders/${orderId}/refunds`, { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export const REFUND_STATUS_LABEL = { pending: 'Processing', processed: 'Refunded', failed: 'Failed' } as const;
export const STOCK_ACTION_LABEL = { none: 'Money only', cancel_restock: 'Cancelled · restocked', returned: 'Returned · restocked' } as const;

const METHOD_LABEL: Record<string, string> = { upi: 'UPI', card: 'Card', netbanking: 'Net banking', wallet: 'Wallet', emi: 'EMI', paylater: 'Pay later', cardless_emi: 'Cardless EMI', cash: 'Cash', bank_transfer: 'Bank transfer', other: 'Other' };
export const methodLabel = (method: string | null) => (method ? (METHOD_LABEL[method] ?? method) : '—');

export const PAYMENT_STATUS_LABEL: Record<string, string> = { created: 'Pending', authorized: 'Authorised', captured: 'Paid', failed: 'Failed', refunded: 'Refunded', partially_refunded: 'Partly refunded' };
