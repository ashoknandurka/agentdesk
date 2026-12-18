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
          {/* Debug aid: which branch of the agent answered. Stripped from production builds. */}
          {import.meta.env.DEV && message.intent && (
            <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
              {message.intent}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}
