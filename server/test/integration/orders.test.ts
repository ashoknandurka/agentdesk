import { describe, expect, it } from 'vitest';
import { OrderModel } from '../../src/modules/orders/order.model.js';
import { orderService } from '../../src/modules/orders/order.service.js';
import { DEMO_CUSTOMER_ID, OTHER_CUSTOMER_ID } from '../../src/scripts/demoAccounts.js';
import { loginAs } from '../helpers/api.js';

describe('orders API (database + business rules)', () => {
  it('returns order details with the rules applied', async () => {
    const priya = await loginAs('priya');
    const order = await priya.get('/api/orders/ord1001').expect(200); // normalised
    expect(order.body.order).toMatchObject({ orderNumber: 'ORD1001', status: 'shipped' });
    expect(order.body.order).not.toHaveProperty('userId');

    const cancel = await priya.get('/api/orders/ORD1001/cancellation').expect(200);
    expect(cancel.body.cancellation.cancellable).toBe(false); // already shipped
  });
});

describe('cancelOrder (atomic database update)', () => {
  it('cancels a cancellable order and records the refund', async () => {
    const before = await OrderModel.findOne({ orderNumber: 'ORD1003' }).lean();
    expect(before?.status).toBe('confirmed');

    await orderService.cancelOrder(DEMO_CUSTOMER_ID, 'ORD1003', 'Ordered by mistake');

    const after = await OrderModel.findOne({ orderNumber: 'ORD1003' }).lean();
    expect(after).toMatchObject({ status: 'cancelled', cancellationReason: 'Ordered by mistake' });
    expect(after?.statusHistory.at(-1)?.status).toBe('cancelled');
  });

  it('lets exactly ONE of two simultaneous cancellations succeed', async () => {
    const results = await Promise.allSettled([
      orderService.cancelOrder(DEMO_CUSTOMER_ID, 'ORD1006', 'race A'),
      orderService.cancelOrder(DEMO_CUSTOMER_ID, 'ORD1006', 'race B'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const order = await OrderModel.findOne({ orderNumber: 'ORD1006' }).lean();
    expect(order?.statusHistory.filter((s) => s.status === 'cancelled')).toHaveLength(1);
  });

  it('refuses to cancel a shipped order or someone else’s order', async () => {
    await expect(orderService.cancelOrder(DEMO_CUSTOMER_ID, 'ORD1001', 'x')).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(orderService.cancelOrder(OTHER_CUSTOMER_ID, 'ORD1004', 'x')).rejects.toMatchObject(
      {
        statusCode: 404,
      },
    );
  });
});
