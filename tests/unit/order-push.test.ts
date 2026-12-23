import { beforeEach, describe, expect, it, vi } from 'vitest';

const { envMock, sendNotification, setVapidDetails, listSubscriptions, deleteSubscription } = vi.hoisted(() => ({
  envMock: { VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', VAPID_SUBJECT: 'mailto:a@b.co' } as Record<string, string | undefined>,
  sendNotification: vi.fn(),
  setVapidDetails: vi.fn(),
  listSubscriptions: vi.fn(),
  deleteSubscription: vi.fn(),
}));
vi.mock('../../lib/env', () => ({ env: envMock }));
vi.mock('web-push', () => ({ default: { setVapidDetails, sendNotification } }));
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../prisma/helper/push', () => ({
  listSubscriptions: (u: string) => listSubscriptions(u),
  deleteSubscription: (e: string) => deleteSubscription(e),
}));

import { sendOrderPush } from '../../lib/notifications/push';

const SUBS = [
  { id: 's1', endpoint: 'https://push/1', p256dh: 'k1', auth: 'a1', userId: 'u1', createdAt: new Date() },
  { id: 's2', endpoint: 'https://push/2', p256dh: 'k2', auth: 'a2', userId: 'u1', createdAt: new Date() },
];
const payload = { title: 'T', body: 'B', url: '/my-orders/o1' };

describe('sendOrderPush', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    envMock.VAPID_PUBLIC_KEY = 'pub';
    envMock.VAPID_PRIVATE_KEY = 'priv';
    listSubscriptions.mockResolvedValue(SUBS);
    sendNotification.mockResolvedValue({});
  });

  it('sends once per subscription', async () => {
    await sendOrderPush('u1', payload);
    expect(sendNotification).toHaveBeenCalledTimes(2);
  });

  it('prunes a dead subscription on 410 but keeps it on 500', async () => {
    sendNotification.mockImplementation((sub: { endpoint: string }) =>
      sub.endpoint === 'https://push/1' ? Promise.reject({ statusCode: 410 }) : Promise.reject({ statusCode: 500 }),
    );
    await sendOrderPush('u1', payload);
    expect(deleteSubscription).toHaveBeenCalledWith('https://push/1');
    expect(deleteSubscription).not.toHaveBeenCalledWith('https://push/2');
  });

  it('never throws even when every send fails', async () => {
    sendNotification.mockRejectedValue({ statusCode: 500 });
    await expect(sendOrderPush('u1', payload)).resolves.toBeUndefined();
  });

  it('sends nothing when VAPID keys are unset', async () => {
    envMock.VAPID_PRIVATE_KEY = undefined;
    await sendOrderPush('u1', payload);
    expect(listSubscriptions).not.toHaveBeenCalled();
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
