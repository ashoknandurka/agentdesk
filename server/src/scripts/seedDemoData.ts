/**
 * Creates the demo accounts (2 customers, 1 support agent, 1 admin) and the orders.
 *   npm run seed:demo -w server
 *
 * DEVELOPMENT ONLY. Every account gets the password from SEED_DEMO_PASSWORD (server/.env),
 * so no password is written in the code. The script refuses to run in production.
 *
 * Dates are RELATIVE to now ("delivered 3 days ago"), so return windows and delivery
 * estimates stay realistic. Re-run it any time to reset the demo orders (for example,
 * after cancelling one, or a week later when the windows have moved on).
 */
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { seedDemoData } from './demoData.js';

if (env.NODE_ENV === 'production') {
  console.error(
    'seed:demo creates accounts with a shared demo password: not allowed in production.',
  );
  process.exit(1);
}
if (!env.SEED_DEMO_PASSWORD) {
  console.error('Set SEED_DEMO_PASSWORD in server/.env (any password of 8+ characters) first.');
  process.exit(1);
}

await connectDB();
const { accounts, orders } = await seedDemoData(env.SEED_DEMO_PASSWORD);
for (const o of orders) {
  console.log(
    `✅ ${o.orderNumber} ${o.status.padEnd(16)} ₹${String(o.total).padStart(5)} ${o.paymentMethod.padEnd(10)} ${o.items.map((i) => i.name).join(' + ')}`,
  );
}
console.log('\nDemo accounts (password = SEED_DEMO_PASSWORD from server/.env):');
for (const a of accounts) console.log(`  ${a.role.padEnd(8)} ${a.email.padEnd(26)} ${a.name}`);
console.log('ORD1001–ORD1007 belong to Priya; ORD2001 belongs to Rahul.');
await disconnectDB();
