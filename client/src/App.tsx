import { useEffect, useState } from 'react';
import { getHealth, type HealthResponse } from './api/health';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; health: HealthResponse }
  | { kind: 'error'; message: string };

export default function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    getHealth()
      .then((health) => setState({ kind: 'ready', health }))
      .catch((error: unknown) =>
        setState({ kind: 'error', message: error instanceof Error ? error.message : 'Unknown' }),
      );
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <h1 className="text-2xl font-semibold text-slate-900">AgentDesk</h1>
        <p className="mt-1 text-sm text-slate-500">Customer support AI agent: setup check</p>

        <div className="mt-6 space-y-3 text-sm">
          <StatusRow label="API" ok={state.kind === 'ready'} pending={state.kind === 'loading'} />
          <StatusRow
            label="Database"
            ok={state.kind === 'ready' && state.health.db === 'connected'}
            pending={state.kind === 'loading'}
          />
        </div>

        {state.kind === 'error' && (
          <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            Cannot reach the API ({state.message}). Is the server running on port 4000?
          </p>
        )}
      </div>
    </main>
  );
}

function StatusRow({ label, ok, pending }: { label: string; ok: boolean; pending: boolean }) {
  const text = pending ? 'checking…' : ok ? 'connected' : 'down';
  const color = pending ? 'bg-slate-300' : ok ? 'bg-emerald-500' : 'bg-red-500';
  return (
    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3">
      <span className="font-medium text-slate-700">{label}</span>
      <span className="flex items-center gap-2 text-slate-600">
        <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
        {text}
      </span>
    </div>
  );
}
