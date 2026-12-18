import type { UiMessage } from '../../../types/chat';
import { formatTime } from '../../../utils/formatTime';

/** One chat bubble. Customer messages on the right, assistant messages on the left. */
export function MessageBubble({ message }: { message: UiMessage }) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[80%] rounded-2xl px-4 py-2.5 shadow-sm ${
          isUser
            ? 'rounded-br-md bg-indigo-600 text-white'
            : 'rounded-bl-md bg-white text-slate-800 ring-1 ring-slate-200'
        } ${message.pending ? 'opacity-70' : ''}`}
      >
        {/* whitespace-pre-wrap keeps the customer's line breaks */}
        <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{message.content}</p>
        <p className={`mt-1 text-[11px] ${isUser ? 'text-indigo-200' : 'text-slate-400'}`}>
          {message.pending ? 'Sending…' : formatTime(message.createdAt)}
        </p>
      </div>
    </div>
  );
}
