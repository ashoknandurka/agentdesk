import { useCallback, useEffect, useState } from 'react';
import {
  createConversation,
  deleteConversation,
  listConversations,
} from '../../../api/conversations';
import { getErrorMessage } from '../../../api/errors';
import type { Conversation } from '../../../types/chat';

/** The sidebar's data: the list of conversations, plus create / delete / refresh. */
export function useConversations() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setConversations(await listConversations());
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load (same logic as refresh, written inline so we can ignore a late answer
  // after the component unmounts).
  useEffect(() => {
    let cancelled = false;
    listConversations()
      .then((list) => !cancelled && setConversations(list))
      .catch((err: unknown) => !cancelled && setError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const create = useCallback(async () => {
    const conversation = await createConversation();
    setConversations((list) => [conversation, ...list]);
    return conversation;
  }, []);

  const remove = useCallback(async (id: string) => {
    await deleteConversation(id);
    setConversations((list) => list.filter((c) => c.id !== id));
  }, []);

  return { conversations, loading, error, refresh, create, remove };
}
