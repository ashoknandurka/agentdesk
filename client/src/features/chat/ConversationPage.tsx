import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useChatContext } from './chatContext';
import { MessageInput } from './components/MessageInput';
import { MessageList } from './components/MessageList';
import { useChat } from './hooks/useChat';

/** Route "/c/:conversationId". */
export function ConversationPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  if (!conversationId) return null;
  // key: a different conversation = a brand-new ChatWindow with fresh state
  return <ChatWindow key={conversationId} conversationId={conversationId} />;
}

function ChatWindow({ conversationId }: { conversationId: string }) {
  const { refreshConversations } = useChatContext();
  const {
    messages,
    title,
    conversationStatus,
    status,
    loadError,
    sending,
    sendError,
    send,
    decide,
  } = useChat(conversationId, refreshConversations);

  // A brand-new conversation arrives with its first message in router state
  // (see ChatLayout.startConversation). Send it once, then clear the state so a
  // page refresh doesn't send it again.
  const location = useLocation();
  const navigate = useNavigate();
  const pendingMessage = (location.state as { pendingMessage?: string } | null)?.pendingMessage;
  const pendingHandled = useRef(false);

  useEffect(() => {
    if (!pendingMessage || pendingHandled.current || status !== 'ready') return;
    pendingHandled.current = true;
    navigate(location.pathname, { replace: true, state: null });
    void send(pendingMessage);
  }, [pendingMessage, status, send, navigate, location.pathname]);

  if (status === 'not-found') {
    return (
      <CenteredNote>
        This conversation doesn&apos;t exist (it may have been deleted, or the server restarted).{' '}
        <Link to="/" className="font-medium text-indigo-600">
          Start a new one
        </Link>
      </CenteredNote>
    );
  }
  if (status === 'error') return <CenteredNote>{loadError}</CenteredNote>;
  if (status === 'loading') return <CenteredNote>Loading conversation…</CenteredNote>;

  return (
    <>
      <header className="border-b border-slate-200 bg-white px-6 py-3">
        <h2 className="truncate font-medium text-slate-900">{title}</h2>
      </header>

      {conversationStatus === 'escalated' && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-6 py-2 text-sm text-emerald-800">
          👤 A member of our support team is handling this conversation and will reply here. The
          assistant is paused until then.
        </div>
      )}

      <MessageList
        messages={messages}
        // While a human handles the chat, sending doesn't wait for an AI reply.
        isTyping={sending && conversationStatus !== 'escalated'}
        onDecide={decide}
        busy={sending}
      />

      <div className="border-t border-slate-200 bg-slate-50 px-4 pt-3 pb-4">
        {sendError && (
          <p className="mx-auto mb-2 max-w-3xl rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {sendError}
          </p>
        )}
        <MessageInput onSend={send} disabled={sending} autoFocus />
      </div>
    </>
  );
}

function CenteredNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-slate-500">
      <p>{children}</p>
    </div>
  );
}
