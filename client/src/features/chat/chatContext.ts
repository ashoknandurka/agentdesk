import { useOutletContext } from 'react-router';

/**
 * What the chat layout (sidebar owner) shares with the page shown next to it.
 * React Router passes it through <Outlet context={...}>.
 */
export interface ChatOutletContext {
  /** Create a conversation and open it, sending `firstMessage` as its first message. */
  startConversation: (firstMessage: string) => Promise<void>;
  /** Re-fetch the sidebar list (titles and order change after each message). */
  refreshConversations: () => void;
}

export const useChatContext = () => useOutletContext<ChatOutletContext>();
