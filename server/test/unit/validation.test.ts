import { describe, expect, it } from 'vitest';
import { registerSchema } from '../../src/modules/auth/auth.schemas.js';
import { orderNumberSchema } from '../../src/modules/orders/order.types.js';
import { ticketNumberSchema } from '../../src/modules/support/support.schemas.js';
import { maskEmail } from '../../src/modules/users/customer.service.js';

describe('input validation', () => {
  it('normalises order numbers from customers or the LLM', () => {
    expect(orderNumberSchema.parse(' ord1001 ')).toBe('ORD1001');
    for (const bad of ['1001', 'ORD', 'ORD1001; drop', 'ORD12']) {
      expect(orderNumberSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('normalises ticket numbers and rejects anything else', () => {
    expect(ticketNumberSchema.parse('tkt-100001')).toBe('TKT-100001');
    expect(ticketNumberSchema.safeParse('TKT-1').success).toBe(false);
  });

  it('enforces the password policy (10–128 characters) and normalises the email', () => {
    const base = { name: 'Meera', email: '  Meera@Example.COM ' };
    expect(registerSchema.safeParse({ ...base, password: 'short' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: 'x'.repeat(129) }).success).toBe(false);
    expect(registerSchema.parse({ ...base, password: 'long enough phrase' }).email).toBe(
      'meera@example.com',
    );
  });

  it('masks emails before they are shown to the LLM', () => {
    expect(maskEmail('priya.sharma@example.com')).toBe('p***@example.com');
  });
});
