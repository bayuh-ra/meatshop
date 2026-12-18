// Every delivery needs a supplier. DB tests share one active supplier, made once and kept on the test branch.
import { prisma } from '../../lib/db';

const NAME = 'DB test supplier';

export async function testSupplierId(): Promise<string> {
  const found = await prisma.supplier.findFirst({ where: { name: NAME, status: 'active' }, select: { id: true } });
  return found?.id ?? (await prisma.supplier.create({ data: { name: NAME, status: 'active' }, select: { id: true } })).id;
}
