import { model, Schema, type Types } from 'mongoose';

export const USER_ROLES = ['customer', 'agent', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/**
 * MongoDB collection: `users`. Minimal for now: Phase 10 adds the password hash and login.
 * The demo customer (DEMO_USER_ID) is created by `npm run seed:demo`.
 */
export interface UserDoc {
  _id: Types.ObjectId;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // unique → also an index; Phase 10 logs in by email.
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: String,
    role: { type: String, enum: USER_ROLES, default: 'customer' },
  },
  { timestamps: true, versionKey: false },
);

export const UserModel = model<UserDoc>('User', userSchema);
