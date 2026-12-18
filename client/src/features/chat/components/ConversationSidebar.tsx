import { NavLink } from 'react-router';
import type { Conversation } from '../../../types/chat';
import { formatShortDate } from '../../../utils/formatTime';
import { ApiStatus } from '../../system/ApiStatus';

interface Props {
  conversations: Conversation[];
  loading: boolean;
  error: string | null;
  onNewChat: () => void;
  onDelete: (id: string) => void;
}

/** Left panel: "New chat" button and the list of previous conversations. */
export function ConversationSidebar({ conversations, loading, error, onNewChat, onDelete }: Props) {
  return (
    <aside className="hidden w-72 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
      <div className="flex items-center justify-between px-4 py-4">
        <span className="text-lg font-semibold text-slate-900">AgentDesk</span>
        <button
          onClick={onNewChat}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
        >
          + New chat
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-2 pb-4" aria-label="Conversations">
        {loading && <p className="px-3 py-2 text-sm text-slate-400">Loading…</p>}
        {error && <p className="px-3 py-2 text-sm text-red-600">{error}</p>}
        {!loading && !error && conversations.length === 0 && (
          <p className="px-3 py-2 text-sm text-slate-400">No conversations yet</p>
        )}

        {conversations.map((conversation) => (
          <div key={conversation.id} className="group relative">
            <NavLink
              to={`/c/${conversation.id}`}
              className={({ isActive }) =>
                `block rounded-lg px-3 py-2 pr-9 ${isActive ? 'bg-indigo-50 text-indigo-900' : 'text-slate-700 hover:bg-slate-100'}`
              }
            >
              <p className="truncate text-sm font-medium">{conversation.title}</p>
              <p className="text-xs text-slate-400">{formatShortDate(conversation.updatedAt)}</p>
            </NavLink>
            <button
              onClick={() => onDelete(conversation.id)}
              aria-label={`Delete conversation ${conversation.title}`}
              className="absolute top-1/2 right-2 hidden -translate-y-1/2 rounded p-1 text-slate-400 group-hover:block hover:bg-slate-200 hover:text-red-600"
            >
              ✕
            </button>
          </div>
        ))}
      </nav>

      <div className="space-y-2 border-t border-slate-200 px-4 py-3">
        <NavLink
          to="/knowledge-base"
          className={({ isActive }) =>
            `block rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-indigo-50 text-indigo-900' : 'text-slate-700 hover:bg-slate-100'}`
          }
        >
          📚 Knowledge base
        </NavLink>
        <ApiStatus />
      </div>
    </aside>
  );
}
