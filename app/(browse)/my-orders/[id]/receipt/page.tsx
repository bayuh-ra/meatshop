import type { Metadata } from 'next';
import { StaffNotice } from '../../_components/order-parts';
import { ReceiptView } from '../../_components/receipt-view';
import { customerOrLogin } from '../../_lib/guard';

export const metadata: Metadata = { title: 'Receipt' };

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (await customerOrLogin(`/my-orders/${id}/receipt`)) ? <ReceiptView id={id} /> : <StaffNotice />;
}
