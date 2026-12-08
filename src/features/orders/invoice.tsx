import { FileDown } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/Toast';
import { download } from '@/lib/download';
import type { OrderSummary } from './api';

/** An invoice exists once an order has gone through (UK sales too); unpaid website orders, expired and cancelled ones have none. */
export const hasInvoice = (order: Pick<OrderSummary, 'status'>) => order.status === 'confirmed';

/** Fetches the invoice PDF for an order and saves it to the device. */
export const downloadInvoice = (order: Pick<OrderSummary, 'id' | 'orderNumber'>) => download(`/admin/orders/${order.id}/invoice.pdf`, `Ayyara-invoice-${order.orderNumber}.pdf`);

/** "Invoice" download button. Shows nothing for orders that have no invoice. */
export function InvoiceButton({ order, variant = 'secondary', size = 'sm', label = 'Invoice', className }: { order: Pick<OrderSummary, 'id' | 'orderNumber' | 'status' | 'sellingRegion'>; variant?: 'primary' | 'secondary'; size?: 'sm' | 'md'; label?: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  if (!hasInvoice(order)) return null;

  async function save(event: MouseEvent) {
    // The button sits inside clickable rows; downloading must not also open the order.
    event.stopPropagation();
    setBusy(true);
    try {
      await downloadInvoice(order);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not download the invoice. Please try again.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant={variant} size={size} loading={busy} onClick={save} className={className} aria-label={`Download invoice for order ${order.orderNumber}`} title="Download invoice (PDF)">
      {!busy && <FileDown className={size === 'sm' ? 'size-3.5' : 'size-4'} aria-hidden />}
      {label}
    </Button>
  );
}
