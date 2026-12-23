import type { Metadata } from 'next';
import { StaffNotice } from '../_components/order-parts';
import { OrderView } from '../_components/order-view';
import { customerOrLogin } from '../_lib/guard';

export const metadata: Metadata = { title: 'Track order' };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ placed?: string }> };

export default async function OrderPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { placed } = await searchParams;
  if (!(await customerOrLogin(`/my-orders/${id}`))) return <StaffNotice />;
  return <OrderView id={id} justPlaced={!!placed} />;
}
