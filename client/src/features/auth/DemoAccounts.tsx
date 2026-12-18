/**
 * One-click login for the seeded demo accounts (`npm run seed:demo -w server`).
 *
 * Shown in development, or in a deployed demo when VITE_SHOW_DEMO_ACCOUNTS=true.
 * The accounts mirror server/src/scripts/seedDemoData.ts: keep both lists in sync.
 */
const ACCOUNTS = [
  {
    email: 'priya.sharma@example.com',
    name: 'Priya Sharma',
    role: 'customer',
    hint: '7 orders: track, cancel, return, escalate',
  },
  {
    email: 'rahul.verma@example.com',
    name: 'Rahul Verma',
    role: 'customer',
    hint: '1 order (ORD2001). Try asking about ORD1001',
  },
  {
    email: 'agent@agentdesk.example',
    name: 'Arjun Mehta',
    role: 'agent',
    hint: 'Support dashboard',
  },
  {
    email: 'admin@agentdesk.example',
    name: 'Store Admin',
    role: 'admin',
    hint: 'Support dashboard + knowledge base',
  },
] as const;

const showDemoAccounts = import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === 'true';

interface Props {
  /** Puts the values into the login form (and submits it when the password is known). */
  fill: (values: Record<string, string>) => void;
}

export function DemoAccounts({ fill }: Props) {
  if (!showDemoAccounts) return null;
  const password = import.meta.env.VITE_DEMO_PASSWORD;

  return (
    <section className="w-full max-w-sm rounded-2xl border border-dashed border-slate-300 bg-white/60 p-4">
      <h2 className="text-sm font-semibold text-slate-700">Demo accounts</h2>
      <p className="text-xs text-slate-500">
        {password
          ? 'Click one to log in.'
          : 'Click one to fill in the email. The password is SEED_DEMO_PASSWORD in server/.env.'}
      </p>
      <ul className="mt-3 space-y-1.5">
        {ACCOUNTS.map((account) => (
          <li key={account.email}>
            <button
              type="button"
              onClick={() =>
                fill(password ? { email: account.email, password } : { email: account.email })
              }
              className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100"
            >
              <span className="flex items-center gap-2">
                <span className="text-sm font-medium text-slate-900">{account.name}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                  {account.role}
                </span>
              </span>
              <span className="block text-xs text-slate-500">
                {account.email} · {account.hint}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
