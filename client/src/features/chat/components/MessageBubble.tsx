import type { ActionDecision, MessageAction, UiMessage } from '../../../types/chat';
import { formatTime } from '../../../utils/formatTime';

const ACTION_STATUS_TEXT: Record<Exclude<MessageAction['status'], 'pending'>, string> = {
  confirmed: '✓ You confirmed this',
  declined: 'You kept the order',
  failed: 'Could not be completed',
  expired: 'This request expired',
};

/** Confirm / keep buttons for an action the assistant proposed. */
function ActionCard({
  action,
  onDecide,
  busy,
}: {
  action: MessageAction;
  onDecide: (decision: ActionDecision) => void;
  busy: boolean;
}) {
  return (
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
      <p className="text-sm text-slate-700">{action.summary}</p>
      {action.status === 'pending' ? (
        <div className="mt-2 flex gap-2">
          <button
            onClick={() => onDecide('confirm')}
            disabled={busy}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            Confirm cancellation
          </button>
          <button
            onClick={() => onDecide('decline')}
            disabled={busy}
            className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
          >
            Keep order
          </button>
        </div>
      ) : (
        <p className="mt-1 text-xs font-medium text-slate-500">
          {ACTION_STATUS_TEXT[action.status]}
        </p>
      )}
    </div>
  );
}

interface Props {
  message: UiMessage;
  onDecide: (messageId: string, decision: ActionDecision) => void;
  busy: boolean;
}

/** One chat bubble. Customer messages on the right, assistant messages on the left. */
export function MessageBubble({ message, onDecide, busy }: Props) {
  const isUser = message.role === 'user';
  const isHumanAgent = message.role === 'agent';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[80%] rounded-2xl px-4 py-2.5 shadow-sm ${
          isUser
            ? 'rounded-br-md bg-indigo-600 text-white'
            : isHumanAgent
              ? 'rounded-bl-md bg-emerald-50 text-slate-800 ring-1 ring-emerald-200'
              : 'rounded-bl-md bg-white text-slate-800 ring-1 ring-slate-200'
        } ${message.pending ? 'opacity-70' : ''}`}
      >
        {isHumanAgent && (
          <p className="mb-1 text-xs font-semibold text-emerald-700">
            👤 {message.authorName ? `${message.authorName} · Support team` : 'Support team'}
          </p>
        )}
        {/* whitespace-pre-wrap keeps the customer's line breaks */}
        <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{message.content}</p>
        {message.action && (
          <ActionCard
            action={message.action}
            onDecide={(decision) => onDecide(message.id, decision)}
            busy={busy}
          />
        )}
        {/* Citations: which policy pages the answer was based on */}
        {message.sources && message.sources.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Sources">
            {message.sources.map((source) => (
              <li
                key={`${source.documentId}-${source.page ?? 0}`}
                title={source.fileName}
                className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600"
              >
                📄 {source.title}
                {source.page ? ` · p. ${source.page}` : ''}
              </li>
            ))}
          </ul>
        )}
        <p className={`mt-1 text-[11px] ${isUser ? 'text-indigo-200' : 'text-slate-400'}`}>
          {message.pending ? 'Sending…' : formatTime(message.createdAt)}
          {/* Debug aid: which branch of the agent answered. Stripped from production builds. */}
          {import.meta.env.DEV && message.intent && (
            <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
              {message.intent}
            </span>
          )}
          {import.meta.env.DEV &&
            message.toolsUsed?.map((tool, i) => (
              <span
                key={`${tool}-${i}`}
                className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] text-amber-800"
              >
                🔧 {tool}
              </span>
            ))}
        </p>
      </div>
    </div>
  );
}
