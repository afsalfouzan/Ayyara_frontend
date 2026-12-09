import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSelection } from '@/features/branches/branch-store';
import { api } from '@/lib/api';
import { FINANCE_KEY, STOCK_KEY } from '@/lib/queryKeys';
import type { StockStatus } from '@/components/ui/StatusBadges';

export type Photo = { id: number; url: string; alt: string; width: number; height: number; sortOrder: number };

export type Variant = {
  id: number;
  sizeMl: number;
  mrpPaise: number;
  pricePaise: number;
  lowStockThreshold: number;
  maxPerOrder: number;
  /** Every bottle ever received from purchases (corrections and sales don't count). */
  totalPurchased: number;
  stock: { onHand: number; reserved: number; available: number; status: StockStatus };
  /** All branches only: each branch's own count (`stock` is then the sum). */
  byBranch?: { branchId: number; onHand: number; reserved: number }[];
};

export type Gender = 'men' | 'women' | 'unisex';
export const GENDER_LABEL: Record<Gender, string> = { men: 'Men', women: 'Women', unisex: 'Unisex' };

export type Perfume = {
  id: number;
  name: string;
  slug: string;
  description: string;
  status: 'active' | 'hidden';
  gender: Gender;
  images: Photo[];
  variants: Variant[];
  totalOnHand: number;
  updatedAt: string;
};

export type StockOverview = {
  items: Perfume[];
  summary: { perfumes: number; totalOnHand: number; lowStock: number; outOfStock: number };
  adjustmentReasons: Record<string, string>;
  /** The account "Bank" would pay from; null when none receives offline payments. Missing from a server that doesn't take `paidFrom` yet. */
  bankName?: string | null;
};

/** Where the money for a delivery came from; `none` = nothing deducted in Accounts. */
export type StockPaidFrom = 'bank' | 'cash' | 'none';

export type PurchaseLine = { id: number; variantId: number; productName: string; sizeMl: number; quantity: number; unitCostPaise?: number | null; lineCostPaise?: number | null };
/** `paidFrom` is null on purchases recorded before it was asked. */
export type Purchase = { id: number; branchName: string; purchaseDate: string; note: string | null; paidFrom: StockPaidFrom | null; createdBy: string | null; createdAt: string; items: PurchaseLine[]; totalQuantity: number; totalCostPaise?: number | null };

export type PurchaseItemInput = {
  productId?: number;
  newProduct?: { name: string; description: string };
  sizeMl: number;
  quantity: number;
  mrpPaise?: number;
  pricePaise?: number;
  /** What the bottles cost: per bottle, or for the whole line. Exactly one is sent. */
  unitCostPaise?: number;
  totalCostPaise?: number;
};

export type HistoryEntry = {
  id: number;
  branchId: number;
  type: 'purchase' | 'sale' | 'return' | 'adjustment' | 'cancellation';
  quantity: number;
  balanceAfter: number;
  reason: string | null;
  createdBy: string | null;
  createdAt: string;
  orderNumber: string | null;
  /** Only sent to people who can see cost. Bottles grouped by what they cost. */
  costLines?: { quantity: number; unitCostPaise: number }[];
  costTotalPaise?: number | null;
  /** What each bottle of the order sold for (sales, cancellations and returns). */
  soldEachPaise?: number | null;
  paidFrom?: 'bank' | 'cash' | 'none' | null;
};

export function useStock() {
  return useQuery({ queryKey: STOCK_KEY, queryFn: () => api<StockOverview>('/admin/stock') });
}

export function usePerfume(id: number | null) {
  return useQuery({
    queryKey: [...STOCK_KEY, 'perfume', id],
    queryFn: () => api<{ perfume: Perfume }>(`/admin/stock/products/${id}`).then((d) => d.perfume),
    enabled: id != null,
  });
}

/**
 * Mutations return the fresh overview; write it straight into the cache, unless the branch was
 * switched since the mutation started (`startedIn`, from onMutate): that answer belongs to the other branch.
 */
function useRefresh() {
  const queryClient = useQueryClient();
  return (overview?: Partial<StockOverview>, startedIn: ReturnType<typeof getSelection> = getSelection()) => {
    if (overview?.items && startedIn === getSelection()) queryClient.setQueryData(STOCK_KEY, (current: StockOverview | undefined) => ({ ...current!, ...overview }));
    void queryClient.invalidateQueries({ queryKey: STOCK_KEY });
  };
}

export function useAddPurchase() {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { requestId: string; purchaseDate: string; note: string | null; paidFrom: StockPaidFrom; items: PurchaseItemInput[] }) =>
      api<{ purchase: Purchase } & StockOverview>('/admin/stock/purchases', { method: 'POST', body: input }),
    onMutate: () => getSelection(),
    onSuccess: (data, _input, startedIn) => {
      refresh(data, startedIn);
      // The payment changes balances and statements in Accounts.
      void queryClient.invalidateQueries({ queryKey: FINANCE_KEY });
    },
  });
}

export function useSavePerfume(id: number) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: { name: string; description: string; status: 'active' | 'hidden'; gender: Gender; variants: { id?: number; sizeMl: number; mrpPaise: number; pricePaise: number; lowStockThreshold: number }[] }) =>
      api<{ perfume: Perfume }>(`/admin/stock/products/${id}`, { method: 'PUT', body: input }).then((d) => d.perfume),
    onSuccess: () => refresh(),
  });
}

export function usePhotos(id: number) {
  const refresh = useRefresh();
  const base = `/admin/stock/products/${id}/images`;
  const done = { onSuccess: () => refresh() };
  return {
    upload: useMutation({
      mutationFn: (file: File) => {
        const form = new FormData();
        form.append('image', file);
        return api<{ perfume: Perfume }>(base, { method: 'POST', body: form });
      },
      ...done,
    }),
    reorder: useMutation({ mutationFn: (imageIds: number[]) => api<{ perfume: Perfume }>(`${base}/order`, { method: 'PUT', body: { imageIds } }), ...done }),
    remove: useMutation({ mutationFn: (imageId: number) => api<{ perfume: Perfume }>(`${base}/${imageId}`, { method: 'DELETE' }), ...done }),
  };
}

export function useCorrectStock() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: { variantId: number; quantity: number; reasonCode: string; note: string; givenTo?: string; requestId: string }) =>
      api<StockOverview & { orderNumber?: string }>('/admin/stock/adjustments', { method: 'POST', body: input }),
    onMutate: () => getSelection(),
    onSuccess: (data, _input, startedIn) => refresh(data, startedIn),
  });
}

export function useVariantHistory(variantId: number | null, page: number) {
  return useQuery({
    queryKey: [...STOCK_KEY, 'history', variantId, page],
    queryFn: () => api<{ items: HistoryEntry[]; page: number; pageSize: number; total: number; canViewCost?: boolean }>(`/admin/stock/variants/${variantId}/history?page=${page}&pageSize=20`),
    enabled: variantId != null,
    placeholderData: keepPreviousData,
  });
}

export function usePurchaseHistory(page: number, enabled: boolean) {
  return useQuery({
    queryKey: [...STOCK_KEY, 'purchases', page],
    queryFn: () => api<{ items: Purchase[]; page: number; pageSize: number; total: number; canViewCost: boolean }>(`/admin/stock/purchases?page=${page}&pageSize=10`),
    enabled,
    placeholderData: keepPreviousData,
  });
}
