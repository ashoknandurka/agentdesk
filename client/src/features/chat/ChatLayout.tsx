import { useCallback } from 'react';
import { Outlet, useNavigate, useParams } from 'react-router';
import type { ChatOutletContext } from './chatContext';
import { ConversationSidebar } from './components/ConversationSidebar';
import { useConversations } from './hooks/useConversations';

/**
 * The page frame: sidebar on the left, the current route on the right (<Outlet />).
 * It owns the conversation list, so the sidebar stays mounted (no flicker) while
 * you move between conversations.
 */
export function ChatLayout() {
  const navigate = useNavigate();
  const { conversationId } = useParams();
  const { conversations, loading, error, refresh, create, remove } = useConversations();

  const startConversation = useCallback(
    async (firstMessage: string) => {
      const conversation = await create();
      // Hand the first message to the conversation page through router state.
      navigate(`/c/${conversation.id}`, { state: { pendingMessage: firstMessage } });
    },
    [create, navigate],
  );

  const refreshConversations = useCallback(() => void refresh(), [refresh]);

  async function handleDelete(id: string) {
    if (!window.confirm('Delete this conversation?')) return;
    try {
      await remove(id);
      if (id === conversationId) navigate('/');
    } catch {
      window.alert('Could not delete the conversation. Please try again.');
    }
  }

  const context: ChatOutletContext = { startConversation, refreshConversations };

  return (
    <div className="flex h-dvh bg-slate-50">
      <ConversationSidebar
        conversations={conversations}
        loading={loading}
        error={error}
        onNewChat={() => navigate('/')}
        onDelete={handleDelete}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Small screens: the sidebar is hidden, so show a compact top bar */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <span className="font-semibold text-slate-900">AgentDesk</span>
          <button onClick={() => navigate('/')} className="text-sm font-medium text-indigo-600">
            + New chat
          </button>
        </div>
        <Outlet context={context} />
      </main>
    </div>
  );
}
