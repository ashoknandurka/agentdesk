import { model, Schema, type Types } from 'mongoose';
import {
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PRODUCT_CATEGORIES,
  type OrderItem,
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
} from './order.types.js';

/** MongoDB collection: `orders`. Dates are real Dates here; the service converts them. */
export interface OrderDoc {
  _id: Types.ObjectId;
  orderNumber: string;
  userId: Types.ObjectId;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  codFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  refundAmount?: number;
  placedAt: Date;
  estimatedDelivery?: Date;
  shippedAt?: Date;
  deliveredAt?: Date;
  cancelledAt?: Date;
  cancellationReason?: string;
  carrier?: string;
  trackingNumber?: string;
  shippingCity: string;
  statusHistory: { status: OrderStatus; at: Date; note?: string }[];
}

const orderSchema = new Schema<OrderDoc>(
  {
    // The readable id customers use. unique → also an index for lookups by number.
    orderNumber: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ORDER_STATUSES, required: true },
    items: {
      type: [
        new Schema<OrderItem>(
          {
            sku: { type: String, required: true },
            name: { type: String, required: true },
            category: { type: String, enum: PRODUCT_CATEGORIES, required: true },
            quantity: { type: Number, required: true, min: 1 },
            unitPrice: { type: Number, required: true, min: 0 },
          },
          { _id: false },
        ),
      ],
      validate: (items: unknown[]) => items.length > 0,
    },
    subtotal: { type: Number, required: true, min: 0 },
    shippingFee: { type: Number, required: true, min: 0 },
    codFee: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, required: true },
    refundAmount: Number,
    placedAt: { type: Date, required: true },
    estimatedDelivery: Date,
    shippedAt: Date,
    deliveredAt: Date, // return windows are counted from here
    cancelledAt: Date,
    cancellationReason: { type: String, maxlength: 500 },
    carrier: String,
    trackingNumber: String,
    shippingCity: { type: String, required: true },
    statusHistory: {
      type: [
        new Schema(
          {
            status: { type: String, enum: ORDER_STATUSES, required: true },
            at: { type: Date, required: true },
            note: String,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  { versionKey: false },
);

// "My orders, newest first".
orderSchema.index({ userId: 1, placedAt: -1 });

export const OrderModel = model<OrderDoc>('Order', orderSchema);
