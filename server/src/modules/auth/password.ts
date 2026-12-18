import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

/**
 * PASSWORD HASHING with Argon2id, built into Node.js (24.7+): no native package needed.
 *
 * We never store passwords, only a slow, salted hash:
 *  - salted: a random salt per password, so equal passwords get different hashes
 *    and precomputed "rainbow tables" are useless;
 *  - slow and memory-hard: each guess costs ~50 ms and 19 MiB, which makes guessing
 *    billions of passwords on stolen hashes impractical.
 * Parameters follow the OWASP Password Storage Cheat Sheet (m=19 MiB, t=2, p=1).
 *
 * Stored in the standard "PHC" string format, which records the parameters, so they
 * can be raised later without breaking existing hashes:
 *   $argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>
 */
const argon2Async = promisify(argon2);

interface Argon2Params {
  memory: number;
  passes: number;
  parallelism: number;
  tagLength: number;
}

const PARAMS: Argon2Params = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };

/** Base64 without the trailing "=" padding, as the PHC format expects. */
const toB64 = (buf: Buffer) => buf.toString('base64').replace(/=+$/, '');

function derive(password: string, nonce: Buffer, params: Argon2Params = PARAMS): Promise<Buffer> {
  return argon2Async('argon2id', { message: password, nonce, ...params });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  const { memory, passes, parallelism } = PARAMS;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${toB64(salt)}$${toB64(hash)}`;
}

const PHC_PATTERN = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/;

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const match = PHC_PATTERN.exec(stored);
  if (!match) return false;
  const [, memory, passes, parallelism, salt = '', hash = ''] = match;
  const expected = Buffer.from(hash, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'), {
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    tagLength: expected.length,
  });
  // Constant-time comparison: doesn't leak how many bytes matched.
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Used when the email doesn't exist: we still run one full verification, so
 * "unknown email" and "wrong password" take the same time and look identical.
 */
let dummyHash: Promise<string> | undefined;
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummyHash ??= hashPassword('not-a-real-password');
  await verifyPassword(password, await dummyHash);
  return false;
}
