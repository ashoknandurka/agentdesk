import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  verifyAgainstDummy,
  verifyPassword,
} from '../../src/modules/auth/password.js';

describe('password hashing (Argon2id)', () => {
  it('stores a self-describing PHC string, never the password', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[^$]+\$[^$]+$/);
    expect(hash).not.toContain('correct horse');
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(await verifyPassword('correct horse battery', hash)).toBe(true);
    expect(await verifyPassword('correct horse battery!', hash)).toBe(false);
  });

  it('salts every hash: the same password gives different hashes', async () => {
    expect(await hashPassword('same password')).not.toBe(await hashPassword('same password'));
  });

  it('rejects malformed stored hashes instead of throwing', async () => {
    expect(await verifyPassword('anything', 'not-a-hash')).toBe(false);
    expect(await verifyPassword('anything', '')).toBe(false);
  });

  it('the dummy check (unknown email) always fails', async () => {
    expect(await verifyAgainstDummy('not-a-real-password')).toBe(false);
  });
});
