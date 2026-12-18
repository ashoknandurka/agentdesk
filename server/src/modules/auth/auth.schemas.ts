import { z } from 'zod';

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address'))
  .pipe(z.string().max(254));

/**
 * Password rules follow current NIST guidance (SP 800-63B): a minimum length, a high
 * maximum, and NO forced mix of symbols/digits (that leads to "Password1!" patterns).
 * The maximum also caps how long one hash can take.
 */
const password = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128, 'Password must be at most 128 characters');

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  email,
  password,
});

export const loginSchema = z.object({
  email,
  // No length rules on login: just check it against the stored hash.
  password: z.string().min(1, 'Password is required').max(128),
});
