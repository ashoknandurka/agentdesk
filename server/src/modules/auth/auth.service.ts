import { mongo } from 'mongoose';
import { AppError } from '../../utils/AppError.js';
import { toPublicUser, UserModel, type PublicUser, type UserDoc } from '../users/user.model.js';
import { hashPassword, verifyAgainstDummy, verifyPassword } from './password.js';
import { signToken } from './token.js';

export interface AuthResult {
  user: PublicUser;
  token: string;
}

const tokenFor = (user: Pick<UserDoc, '_id' | 'role' | 'tokenVersion'>) =>
  signToken({ userId: user._id.toString(), role: user.role, tokenVersion: user.tokenVersion });

/** One message for every login failure: never reveal whether the email exists. */
const invalidCredentials = () =>
  new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');

export const authService = {
  /** Public sign-up. Always creates a CUSTOMER: a request can't choose its own role. */
  async register(input: { name: string; email: string; password: string }): Promise<AuthResult> {
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await UserModel.create({
        name: input.name,
        email: input.email,
        passwordHash,
        role: 'customer',
        lastLoginAt: new Date(),
      });
      return { user: toPublicUser(user), token: await tokenFor(user) };
    } catch (error) {
      // The unique index on email decides, even if two sign-ups race each other.
      if (error instanceof mongo.MongoServerError && error.code === 11000) {
        throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
      }
      throw error;
    }
  },

  async login(input: { email: string; password: string }): Promise<AuthResult> {
    const user = await UserModel.findOne({ email: input.email })
      .select('+passwordHash')
      .lean<UserDoc>();
    // Same work and same answer whether the email is unknown or the password is wrong.
    const valid = user
      ? await verifyPassword(input.password, user.passwordHash)
      : await verifyAgainstDummy(input.password);
    if (!user || !valid) throw invalidCredentials();

    await UserModel.updateOne({ _id: user._id }, { lastLoginAt: new Date() });
    return { user: toPublicUser(user), token: await tokenFor(user) };
  },

  /** Invalidates every token this user has (all browsers and devices). */
  async logoutEverywhere(userId: string): Promise<void> {
    await UserModel.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
  },
};
