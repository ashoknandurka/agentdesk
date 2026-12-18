import { Types } from 'mongoose';
import { z } from 'zod';

/**
 * We generate MongoDB ObjectIds even while data lives in memory (Phase 3), so ids look
 * exactly the same when we move to MongoDB in Phase 5 and the frontend never notices.
 */
export const newId = () => new Types.ObjectId().toString();

/** Validates a route param like /conversations/:id before we use it. */
export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
