/**
 * Creates the demo customers and their orders.
 *   npm run seed:demo -w server
 *
 * Dates are RELATIVE to now ("delivered 3 days ago"), so return windows and delivery
 * estimates stay realistic. Re-run it any time to reset the demo orders (for example,
 * after cancelling one, or a week later when the windows have moved on).
 */
import { connectDB, disconnectDB } from '../config/db.js';
import { OrderModel, type OrderDoc } from '../modules/orders/order.model.js';
import type { OrderItem, OrderStatus, PaymentMethod } from '../modules/orders/order.types.js';
import { UserModel } from '../modules/users/user.model.js';
import { DEMO_USER_ID } from '../utils/currentUser.js';

const OTHER_USER_ID = '000000000000000000000002';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms);
const inFuture = (ms: number) => new Date(Date.now() + ms);

/** The order's journey, oldest first: each step becomes a statusHistory entry. */
type Step = [OrderStatus, Date, string?];

function order(input: {
  orderNumber: string;
  userId: string;
  items: OrderItem[];
  paymentMethod: PaymentMethod;
  steps: Step[];
  estimatedDelivery?: Date;
  carrier?: string;
  trackingNumber?: string;
  shippingCity: string;
}): Omit<OrderDoc, '_id' | 'userId'> & { userId: string } {
  const subtotal = input.items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const shippingFee = subtotal >= 499 ? 0 : 49; // Shipping Policy: free from ₹499
  const codFee = input.paymentMethod === 'cod' ? 30 : 0;
  const [, placedAt] = input.steps[0]!;
  const [status] = input.steps.at(-1)!;
  const at = (s: OrderStatus) => input.steps.find(([st]) => st === s)?.[1];
  const delivered = status === 'delivered';

  return {
    orderNumber: input.orderNumber,
    userId: input.userId,
    status,
    items: input.items,
    subtotal,
    shippingFee,
    codFee,
    total: subtotal + shippingFee + codFee,
    paymentMethod: input.paymentMethod,
    paymentStatus:
      input.paymentMethod !== 'cod'
        ? 'paid'
        : delivered
          ? 'paid'
          : status === 'cancelled'
            ? 'not_charged'
            : 'cod_pending',
    placedAt,
    estimatedDelivery: input.estimatedDelivery,
    shippedAt: at('shipped'),
    deliveredAt: at('delivered'),
    cancelledAt: at('cancelled'),
    ...(status === 'cancelled' ? { cancellationReason: 'Ordered by mistake' } : {}),
    carrier: input.carrier,
    trackingNumber: input.trackingNumber,
    shippingCity: input.shippingCity,
    statusHistory: input.steps.map(([s, date, note]) => ({
      status: s,
      at: date,
      ...(note ? { note } : {}),
    })),
  };
}

const item = (
  sku: string,
  name: string,
  category: OrderItem['category'],
  unitPrice: number,
  quantity = 1,
): OrderItem => ({
  sku,
  name,
  category,
  unitPrice,
  quantity,
});

const orders = [
  // In transit: "where is my order?"
  order({
    orderNumber: 'ORD1001',
    userId: DEMO_USER_ID,
    items: [item('TS-NAVY-M', 'Classic Cotton T-Shirt (Navy, M)', 'clothing', 799)],
    paymentMethod: 'upi',
    steps: [
      ['placed', ago(4 * DAY)],
      ['confirmed', ago(4 * DAY - HOUR)],
      ['packed', ago(3 * DAY)],
      ['shipped', ago(2 * DAY), 'Left Mumbai warehouse'],
    ],
    estimatedDelivery: inFuture(2 * DAY),
    carrier: 'BlueDart',
    trackingNumber: 'BD7781234567',
    shippingCity: 'Pune',
  }),
  // Delivered 3 days ago: electronics (defect-only, 7 days) + an accessory.
  order({
    orderNumber: 'ORD1002',
    userId: DEMO_USER_ID,
    items: [
      item('HP-WL-200', 'SoundWave Wireless Headphones', 'electronics', 2499),
      item('CASE-HP-200', 'Headphone Travel Case', 'home', 399),
    ],
    paymentMethod: 'card',
    steps: [
      ['placed', ago(8 * DAY)],
      ['confirmed', ago(8 * DAY)],
      ['packed', ago(7 * DAY)],
      ['shipped', ago(6 * DAY)],
      ['delivered', ago(3 * DAY)],
    ],
    carrier: 'Delhivery',
    trackingNumber: 'DL5512098873',
    shippingCity: 'Pune',
  }),
  // Not dispatched yet: can be cancelled (prepaid → refund).
  order({
    orderNumber: 'ORD1003',
    userId: DEMO_USER_ID,
    items: [item('BS-COT-Q', 'Cotton Bedsheet Set (Queen)', 'home', 1299)],
    paymentMethod: 'upi',
    steps: [
      ['placed', ago(1 * DAY)],
      ['confirmed', ago(1 * DAY - HOUR)],
    ],
    estimatedDelivery: inFuture(4 * DAY),
    shippingCity: 'Pune',
  }),
  // Delivered 20 days ago: return window closed.
  order({
    orderNumber: 'ORD1004',
    userId: DEMO_USER_ID,
    items: [item('SH-RUN-9', 'Stride Running Shoes (UK 9)', 'footwear', 3499)],
    paymentMethod: 'netbanking',
    steps: [
      ['placed', ago(26 * DAY)],
      ['confirmed', ago(26 * DAY)],
      ['packed', ago(25 * DAY)],
      ['shipped', ago(24 * DAY)],
      ['delivered', ago(20 * DAY)],
    ],
    carrier: 'BlueDart',
    trackingNumber: 'BD7780011223',
    shippingCity: 'Pune',
  }),
  // Delivered yesterday, COD: kurta returnable (₹99 fee), socks never (hygiene).
  order({
    orderNumber: 'ORD1005',
    userId: DEMO_USER_ID,
    items: [
      item('KU-LIN-L', 'Linen Kurta (White, L)', 'clothing', 999),
      item('SK-PACK-3', 'Ankle Socks (Pack of 3)', 'innerwear', 299),
    ],
    paymentMethod: 'cod',
    steps: [
      ['placed', ago(5 * DAY)],
      ['confirmed', ago(5 * DAY)],
      ['packed', ago(4 * DAY)],
      ['shipped', ago(3 * DAY)],
      ['delivered', ago(1 * DAY)],
    ],
    carrier: 'Ekart',
    trackingNumber: 'EK3345091122',
    shippingCity: 'Pune',
  }),
  // Packed, COD: cancellable, nothing to refund.
  order({
    orderNumber: 'ORD1006',
    userId: DEMO_USER_ID,
    items: [item('BK-NOVEL-01', 'The Monsoon Letters (Paperback)', 'books', 399)],
    paymentMethod: 'cod',
    steps: [
      ['placed', ago(2 * DAY)],
      ['confirmed', ago(2 * DAY)],
      ['packed', ago(6 * HOUR)],
    ],
    estimatedDelivery: inFuture(3 * DAY),
    shippingCity: 'Pune',
  }),
  // Out for delivery: too late to cancel.
  order({
    orderNumber: 'ORD1007',
    userId: DEMO_USER_ID,
    items: [item('MUG-CER-2', 'Ceramic Coffee Mugs (Set of 2)', 'home', 649)],
    paymentMethod: 'wallet',
    steps: [
      ['placed', ago(3 * DAY)],
      ['confirmed', ago(3 * DAY)],
      ['packed', ago(2 * DAY)],
      ['shipped', ago(1 * DAY)],
      ['out_for_delivery', ago(3 * HOUR)],
    ],
    estimatedDelivery: inFuture(6 * HOUR),
    carrier: 'Delhivery',
    trackingNumber: 'DL5512777001',
    shippingCity: 'Pune',
  }),
  // Belongs to ANOTHER customer: the demo user must never see it.
  order({
    orderNumber: 'ORD2001',
    userId: OTHER_USER_ID,
    items: [item('WT-SMART-1', 'Pulse Smartwatch', 'electronics', 4999)],
    paymentMethod: 'card',
    steps: [
      ['placed', ago(6 * DAY)],
      ['shipped', ago(4 * DAY)],
      ['delivered', ago(2 * DAY)],
    ],
    shippingCity: 'Bengaluru',
  }),
];

await connectDB();

for (const user of [
  {
    _id: DEMO_USER_ID,
    name: 'Priya Sharma',
    email: 'priya.sharma@example.com',
    phone: '+91 98765 43210',
    createdAt: new Date('2024-03-15'),
  },
  {
    _id: OTHER_USER_ID,
    name: 'Rahul Verma',
    email: 'rahul.verma@example.com',
    createdAt: new Date('2025-01-20'),
  },
]) {
  // timestamps: false so our fixed "member since" date is kept.
  await UserModel.updateOne(
    { _id: user._id },
    { $set: { ...user, role: 'customer' } },
    { upsert: true, timestamps: false },
  );
}

await OrderModel.deleteMany({ userId: { $in: [DEMO_USER_ID, OTHER_USER_ID] } });
await OrderModel.insertMany(orders);
for (const o of orders) {
  console.log(
    `✅ ${o.orderNumber} ${o.status.padEnd(16)} ₹${String(o.total).padStart(5)} ${o.paymentMethod.padEnd(10)} ${o.items.map((i) => i.name).join(' + ')}`,
  );
}
console.log(
  `\nDemo customer: Priya Sharma (${orders.filter((o) => o.userId === DEMO_USER_ID).length} orders). ORD2001 belongs to another customer.`,
);
await disconnectDB();
