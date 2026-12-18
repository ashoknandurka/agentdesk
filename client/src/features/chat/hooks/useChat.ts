import { useCallback, useEffect, useState } from 'react';
import { respondToAction, sendMessage } from '../../../api/chat';
import { getConversation } from '../../../api/conversations';
import { getErrorMessage, isNotFoundError } from '../../../api/errors';
import type { ActionDecision, UiMessage } from '../../../types/chat';

type LoadStatus = 'loading' | 'ready' | 'not-found' | 'error';

/**
 * Everything one open conversation needs: its messages, loading state, and send().
 * The component using it gets a `key={conversationId}`, so switching conversations
 * creates a fresh hook state instead of mixing two conversations' messages.
 */
export function useChat(conversationId: string, onActivity: () => void) {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // Load the conversation history once when the conversation opens.
  useEffect(() => {
    let cancelled = false; // ignore the answer if the user already left this conversation
    getConversation(conversationId)
      .then(({ conversation, messages }) => {
        if (cancelled) return;
        setTitle(conversation.title);
        setMessages(messages);
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setStatus(isNotFoundError(err) ? 'not-found' : 'error');
        setLoadError(getErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  /**
   * Sends a message with an "optimistic update": the user's bubble appears immediately,
   * before the server answers. Returns false on failure so the input can restore the text.
   */
  const send = useCallback(
    async (text: string): Promise<boolean> => {
      const tempId = `temp-${Date.now()}`;
      const optimistic: UiMessage = {
        id: tempId,
        conversationId,
        role: 'user',
        content: text,
        createdAt: new Date().toISOString(),
        pending: true,
      };

      setMessages((list) => [...list, optimistic]);
      setSending(true);
      setSendError(null);

      try {
        const { userMessage, assistantMessage, conversation } = await sendMessage(
          conversationId,
          text,
        );
        // Swap the temporary bubble for the saved one, then add the reply.
        setMessages((list) => [
          ...list.filter((m) => m.id !== tempId),
          userMessage,
          assistantMessage,
        ]);
        setTitle(conversation.title);
        onActivity();
        return true;
      } catch (err) {
        setMessages((list) => list.filter((m) => m.id !== tempId));
        setSendError(getErrorMessage(err));
        return false;
      } finally {
        setSending(false);
      }
    },
    [conversationId, onActivity],
  );

  /**
   * Confirm or decline an action the assistant proposed (e.g. "Cancel order ORD1003?").
   * Nothing is optimistic here: the UI shows the outcome only after the backend did it.
   */
  const decide = useCallback(
    async (messageId: string, decision: ActionDecision) => {
      setSending(true);
      setSendError(null);
      try {
        const { actionMessage, assistantMessage } = await respondToAction(
          conversationId,
          messageId,
          decision,
        );
        setMessages((list) => [
          ...list.map((m) => (m.id === actionMessage.id ? actionMessage : m)),
          assistantMessage,
        ]);
        onActivity();
      } catch (err) {
        setSendError(getErrorMessage(err));
        // The action may have expired or been handled in another tab: reload the truth.
        getConversation(conversationId)
          .then(({ messages }) => setMessages(messages))
          .catch(() => undefined);
      } finally {
        setSending(false);
      }
    },
    [conversationId, onActivity],
  );

  return { messages, title, status, loadError, sending, sendError, send, decide };
}
