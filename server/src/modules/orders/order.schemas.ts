import { z } from 'zod';
import { RETURN_REASONS } from './order.rules.js';

export const returnEligibilityQuerySchema = z.object({
  reason: z.enum(RETURN_REASONS).default('changed_mind'),
});
