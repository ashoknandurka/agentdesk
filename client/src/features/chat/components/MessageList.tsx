import { useEffect, useRef } from 'react';
import type { ActionDecision, UiMessage } from '../../../types/chat';
import { MessageBubble } from './MessageBubble';
import { TypingIndicator } from './TypingIndicator';

interface Props {
  messages: UiMessage[];
  isTyping: boolean;
  onDecide: (messageId: string, decision: ActionDecision) => void;
  /** True while a request is running: action buttons are disabled. */
  busy: boolean;
}

/** The scrollable message history. Scrolls to the newest message automatically. */
export function MessageList({ messages, isTyping, onDecide, busy }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isTyping]);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6">
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        {messages.length === 0 && !isTyping && (
          <p className="py-10 text-center text-sm text-slate-400">No messages yet. Say hello!</p>
        )}
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} onDecide={onDecide} busy={busy} />
        ))}
        {isTyping && <TypingIndicator />}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
