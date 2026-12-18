import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import { getErrorMessage, isNotFoundError } from '../../api/errors';
import { supportApi } from '../../api/support';
import type { Message } from '../../types/chat';
import { STATUS_LABELS, type TicketDetail, type TicketStatus } from '../../types/support';
import { formatShortDate, formatTime } from '../../utils/formatTime';
import { usePolling } from '../../utils/usePolling';
import { useAuth } from '../auth/authContext';
import { PriorityBadge, StatusBadge } from './badges';
import { useSupportContext } from './supportContext';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** The conversation as the AGENT sees it: who said what, including the AI. */
function Transcript({ messages }: { messages: Message[] }) {
  const end = useRef<HTMLDivElement>(null);
  // Block body on purpose: an effect may only return a cleanup FUNCTION. Newer browsers
  // return a Promise from scrollIntoView(), which React would try to call on unmount.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  if (messages.length === 0) return <p className="text-sm text-slate-400">No messages.</p>;
  return (
    <div className="space-y-3">
      {messages.map((m) => {
        const label =
          m.role === 'user'
            ? 'Customer'
            : m.role === 'agent'
              ? `👤 ${m.authorName ?? 'Agent'}`
              : '🤖 AI assistant';
        const style =
          m.role === 'user'
            ? 'bg-white ring-1 ring-slate-200'
            : m.role === 'agent'
              ? 'ml-auto bg-emerald-50 ring-1 ring-emerald-200'
              : 'bg-slate-100';
        return (
          <div key={m.id} className={`max-w-[85%] rounded-xl px-3 py-2 ${style}`}>
            <p className="text-[11px] font-semibold text-slate-500">
              {label} · {formatTime(m.createdAt)}
            </p>
            <p className="text-sm whitespace-pre-wrap text-slate-800">{m.content}</p>
          </div>
        );
      })}
      <div ref={end} />
    </div>
  );
}

/**
 * `key={ticketNumber}`: opening another ticket mounts a FRESH TicketView, so the draft,
 * note and errors of the previous ticket can't leak into it (no manual reset needed).
 */
export function TicketDetailPage() {
  const { ticketNumber = '' } = useParams();
  return <TicketView key={ticketNumber} ticketNumber={ticketNumber} />;
}

function TicketView({ ticketNumber }: { ticketNumber: string }) {
  const { refreshQueue } = useSupportContext();
  const { user } = useAuth();
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | 'reply' | 'handback' | 'status' | 'assign'>(null);
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      setDetail(await supportApi.getTicket(ticketNumber));
      setError(null);
    } catch (err) {
      setError(isNotFoundError(err) ? `Ticket ${ticketNumber} not found` : getErrorMessage(err));
    }
  }, [ticketNumber]);

  // Initial load (inline, so a late answer after leaving the page is ignored).
  useEffect(() => {
    let cancelled = false;
    supportApi
      .getTicket(ticketNumber)
      .then((d) => !cancelled && setDetail(d))
      .catch(
        (err: unknown) =>
          !cancelled &&
          setError(
            isNotFoundError(err) ? `Ticket ${ticketNumber} not found` : getErrorMessage(err),
          ),
      );
    return () => {
      cancelled = true;
    };
  }, [ticketNumber]);
  // While a customer is waiting in the chat, refresh often so their messages show up.
  usePolling(() => void load(), 5_000, detail?.aiPaused ?? false);

  /** Runs an action; on success, shows the new state and refreshes the queue. */
  async function run(kind: NonNullable<typeof busy>, action: () => Promise<unknown>) {
    setBusy(kind);
    setActionError(null);
    try {
      await action();
      await load();
      refreshQueue();
      return true;
    } catch (err) {
      setActionError(getErrorMessage(err));
      await load(); // e.g. someone else changed it: show the current state
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function handleReply(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (await run('reply', () => supportApi.reply(ticketNumber, text))) setDraft('');
  }

  async function handleHandBack() {
    const ok = window.confirm(
      'Resolve this ticket and hand the conversation back to the AI assistant?',
    );
    if (!ok) return;
    await run('handback', () => supportApi.handBack(ticketNumber, note.trim() || undefined));
  }

  if (error) return <p className="p-6 text-sm text-red-600">{error}</p>;
  if (!detail) return <p className="p-6 text-sm text-slate-400">Loading…</p>;

  const { ticket, customer, order, conversation, messages, history } = detail;
  const mine = ticket.assignedTo?.id === user?.id;

  return (
    <div className="flex min-h-0 flex-1">
      {/* Middle: ticket header + conversation + reply box */}
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-slate-200 bg-white px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm text-slate-500">{ticket.ticketNumber}</span>
            <PriorityBadge priority={ticket.priority} />
            <StatusBadge status={ticket.status} />
            <span className="text-xs text-slate-400">{ticket.category}</span>
            {detail.aiPaused && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                AI paused · customer is waiting for a human
              </span>
            )}
          </div>
          <h1 className="mt-1 text-lg font-semibold text-slate-900">{ticket.subject}</h1>
          <p className="mt-1 text-sm text-slate-600">{ticket.description}</p>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-50 px-6 py-4">
          {conversation ? (
            <Transcript messages={messages} />
          ) : (
            <p className="text-sm text-slate-400">This ticket has no chat conversation.</p>
          )}
        </div>

        {actionError && (
          <p role="alert" className="mx-6 mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {actionError}
          </p>
        )}

        {detail.canReply ? (
          <div className="space-y-3 border-t border-slate-200 bg-white px-6 py-4">
            <form onSubmit={handleReply} className="flex gap-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                rows={2}
                maxLength={2000}
                placeholder={`Reply to ${customer.name.split(' ')[0]}… (Enter to send)`}
                className="flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy !== null || !draft.trim()}
                className="self-end rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy === 'reply' ? 'Sending…' : 'Send'}
              </button>
            </form>
            <div className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                placeholder="Optional note for the AI, which it may share with the customer (e.g. “refund approved, 5–7 business days”)"
                className="flex-1 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-sm focus:outline-none"
              />
              <button
                onClick={() => void handleHandBack()}
                disabled={busy !== null}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium whitespace-nowrap text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy === 'handback' ? 'Handing back…' : '✓ Resolve & hand back to AI'}
              </button>
            </div>
          </div>
        ) : (
          <p className="border-t border-slate-200 bg-white px-6 py-3 text-sm text-slate-500">
            {['resolved', 'closed'].includes(ticket.status)
              ? `This ticket is ${STATUS_LABELS[ticket.status].toLowerCase()}. The AI assistant is answering the customer again.`
              : 'The AI assistant is not waiting on this ticket, so replies are off.'}
          </p>
        )}
      </section>

      {/* Right: customer, order, actions, history */}
      <aside className="w-80 shrink-0 space-y-5 overflow-y-auto border-l border-slate-200 bg-white p-5 text-sm">
        <div>
          <h2 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Customer</h2>
          <p className="mt-1 font-medium text-slate-900">{customer.name}</p>
          <p className="text-slate-500">{customer.email}</p>
          {customer.memberSince && (
            <p className="text-xs text-slate-400">
              Member since {new Date(customer.memberSince).toLocaleDateString()}
            </p>
          )}
        </div>

        {order && (
          <div>
            <h2 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Order</h2>
            <p className="mt-1 font-medium text-slate-900">
              {order.orderNumber} · {order.status.replaceAll('_', ' ')}
            </p>
            <ul className="mt-1 text-slate-600">
              {order.items.map((item) => (
                <li key={item.name}>
                  {item.quantity} × {item.name}
                </li>
              ))}
            </ul>
            <p className="text-slate-500">
              {rupees(order.total)} · {order.paymentMethod} ({order.paymentStatus})
            </p>
          </div>
        )}

        <div className="space-y-2">
          <h2 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Ticket</h2>
          <p className="text-slate-600">
            Assigned to: {ticket.assignedTo ? ticket.assignedTo.name : 'nobody'}
          </p>
          {!mine && !['resolved', 'closed'].includes(ticket.status) && (
            <button
              onClick={() => void run('assign', () => supportApi.assignToMe(ticketNumber))}
              disabled={busy !== null}
              className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
            >
              Assign to me
            </button>
          )}
          {detail.allowedStatuses.length > 0 && (
            <label className="block">
              <span className="text-slate-600">Change status</span>
              <select
                value=""
                disabled={busy !== null}
                onChange={(e) => {
                  const status = e.target.value as TicketStatus;
                  if (status)
                    void run('status', () => supportApi.changeStatus(ticketNumber, status));
                }}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-1.5"
              >
                <option value="">Move to…</option>
                {detail.allowedStatuses.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {detail.aiPaused && (
            <p className="text-xs text-slate-400">
              To resolve, use “Resolve &amp; hand back to AI” so the customer isn’t left waiting.
            </p>
          )}
        </div>

        <div>
          <h2 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">History</h2>
          <ol className="mt-2 space-y-2 border-l border-slate-200 pl-3">
            {history.map((event, i) => (
              <li key={i} className="text-xs text-slate-600">
                <span className="font-medium text-slate-800">{event.by}</span>{' '}
                {event.type.replaceAll('_', ' ')}
                {event.detail && <span className="text-slate-500"> · {event.detail}</span>}
                <span className="block text-slate-400">{formatShortDate(event.at)}</span>
              </li>
            ))}
          </ol>
        </div>
      </aside>
    </div>
  );
}
