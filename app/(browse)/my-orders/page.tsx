import type { Metadata } from 'next';
import { StaffNotice } from './_components/order-parts';
import { OrdersView } from './_components/orders-view';
import { customerOrLogin } from './_lib/guard';

export const metadata: Metadata = { title: 'My orders' };

export default async function MyOrdersPage() {
  return (await customerOrLogin('/my-orders')) ? <OrdersView /> : <StaffNotice />;
}
