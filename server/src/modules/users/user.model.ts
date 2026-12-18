import { model, Schema, type Types } from 'mongoose';

/**
 * Roles decide what a user may do (checked by requireRole on the server):
 *  - customer: chat, own orders and tickets
 *  - agent:    human support staff (support dashboard, Phase 11)
 *  - admin:    everything, including the knowledge base
 * Public registration always creates a 'customer'; staff accounts are created by an admin
 * (or the seed script in development).
 */
export const USER_ROLES = ['customer', 'agent', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** MongoDB collection: `users`. */
export interface UserDoc {
  _id: Types.ObjectId;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  /** Argon2id hash (see auth/password.ts). Never the password itself. */
  passwordHash: string;
  /** Incremented to invalidate every existing login token ("log out everywhere"). */
  tokenVersion: number;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // unique → also the index used to log in by email.
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: String,
    role: { type: String, enum: USER_ROLES, default: 'customer' },
    // select: false → never loaded unless a query asks for it explicitly (login).
    passwordHash: { type: String, required: true, select: false },
    tokenVersion: { type: Number, default: 0 },
    lastLoginAt: Date,
  },
  { timestamps: true, versionKey: false },
);

export const UserModel = model<UserDoc>('User', userSchema);

/** What the API and the rest of the app may know about a user (no hash, no version). */
export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export const toPublicUser = (
  doc: Pick<UserDoc, '_id' | 'name' | 'email' | 'role'>,
): PublicUser => ({
  id: doc._id.toString(),
  name: doc.name,
  email: doc.email,
  role: doc.role,
});
