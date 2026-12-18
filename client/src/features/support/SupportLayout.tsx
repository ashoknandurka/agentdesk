import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { supportApi } from '../../api/support';
import { getErrorMessage } from '../../api/errors';
import type { QueueItem, QueueView } from '../../types/support';
import { formatShortDate } from '../../utils/formatTime';
import { usePolling } from '../../utils/usePolling';
import { useAuth } from '../auth/authContext';
import { PriorityBadge, StatusBadge } from './badges';
import type { SupportOutletContext } from './supportContext';

const VIEWS: { id: QueueView; label: string }[] = [
  { id: 'active', label: 'Open' },
  { id: 'mine', label: 'Mine' },
  { id: 'done', label: 'Resolved' },
];

/**
 * The support dashboard frame: ticket queue on the left, the selected ticket on the
 * right (<Outlet />). The queue refreshes every 10 seconds so new escalations appear.
 */
export function SupportLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [view, setView] = useState<QueueView>('active');
  const [tickets, setTickets] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setTickets(await supportApi.listQueue(view));
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [view]);

  // Load when the tab changes. `cancelled` ignores a slow answer for the PREVIOUS tab,
  // so it can't overwrite the list of the tab you are looking at now (a race condition).
  useEffect(() => {
    let cancelled = false;
    supportApi
      .listQueue(view)
      .then((list) => {
        if (cancelled) return;
        setTickets(list);
        setError(null);
      })
      .catch((err: unknown) => !cancelled && setError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [view]);
  usePolling(() => void load(), 10_000);

  const context: SupportOutletContext = { refreshQueue: () => void load() };

  async function handleLogout() {
    await navigate('/login', { replace: true });
    await logout();
  }

  return (
    <div className="flex h-dvh flex-col bg-slate-50">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="text-lg font-semibold text-slate-900">AgentDesk</span>
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
            Support dashboard
          </span>
        </div>
        <div className="flex items-center gap-4 text-sm">
          {user?.role === 'admin' && (
            <Link to="/knowledge-base" className="text-slate-600 hover:text-slate-900">
              📚 Knowledge base
            </Link>
          )}
          <span className="text-slate-500">
            {user?.name} · {user?.role}
          </span>
          <button
            onClick={() => void handleLogout()}
            className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            Log out
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-96 shrink-0 flex-col border-r border-slate-200 bg-white">
          <div className="flex gap-1 border-b border-slate-200 p-2" role="tablist">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                role="tab"
                aria-selected={view === v.id}
                onClick={() => {
                  if (v.id === view) return;
                  setLoading(true); // set here, in the event, not in an effect
                  setView(v.id);
                }}
                className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium ${
                  view === v.id
                    ? 'bg-indigo-50 text-indigo-900'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          <nav className="flex-1 overflow-y-auto" aria-label="Tickets">
            {loading && <p className="p-4 text-sm text-slate-400">Loading…</p>}
            {error && <p className="p-4 text-sm text-red-600">{error}</p>}
            {!loading && !error && tickets.length === 0 && (
              <p className="p-4 text-sm text-slate-400">No tickets here 🎉</p>
            )}
            {tickets.map((t) => (
              <NavLink
                key={t.ticketNumber}
                to={`/support/tickets/${t.ticketNumber}`}
                className={({ isActive }) =>
                  `block border-b border-slate-100 px-4 py-3 ${isActive ? 'bg-indigo-50' : 'hover:bg-slate-50'}`
                }
              >
                <div className="flex items-center gap-2">
                  {t.awaitingReply && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full bg-red-500"
                      title="The customer is waiting for a reply"
                    />
                  )}
                  <span className="font-mono text-xs text-slate-500">{t.ticketNumber}</span>
                  <PriorityBadge priority={t.priority} />
                  <StatusBadge status={t.status} />
                  <span className="ml-auto text-xs text-slate-400">
                    {formatShortDate(t.lastMessageAt ?? t.updatedAt)}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm font-medium text-slate-900">{t.subject}</p>
                <p className="truncate text-xs text-slate-500">
                  {t.customerName}
                  {t.orderNumber && ` · ${t.orderNumber}`}
                  {t.assignedTo ? ` · 👤 ${t.assignedTo.name}` : ' · unassigned'}
                  {t.aiPaused && ' · AI paused'}
                </p>
              </NavLink>
            ))}
          </nav>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <Outlet context={context} />
        </main>
      </div>
    </div>
  );
}

export function SupportHome() {
  return (
    <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
      Select a ticket from the queue.
    </div>
  );
}
