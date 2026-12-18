import { useOutletContext } from 'react-router';

/** What the support layout (queue owner) shares with the ticket page next to it. */
export interface SupportOutletContext {
  /** Re-fetch the queue after an action changed a ticket. */
  refreshQueue: () => void;
}

export const useSupportContext = () => useOutletContext<SupportOutletContext>();
