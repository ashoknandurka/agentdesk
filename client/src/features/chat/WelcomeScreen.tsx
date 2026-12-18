import { useState } from 'react';
import { getErrorMessage } from '../../api/errors';
import { useChatContext } from './chatContext';
import { MessageInput } from './components/MessageInput';

const SUGGESTIONS = [
  'What is your refund policy?',
  'Where is my order ORD1001?',
  'I want to cancel my order',
  'I want to talk to a human',
];

/** Route "/": no conversation yet. The first message creates one. */
export function WelcomeScreen() {
  const { startConversation } = useChatContext();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(text: string): Promise<boolean> {
    setStarting(true);
    setError(null);
    try {
      await startConversation(text);
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      setStarting(false);
      return false;
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 px-4">
      <div className="text-center">
        <h1 className="text-3xl font-semibold text-slate-900">How can we help you today?</h1>
        <p className="mt-2 text-slate-500">
          Ask about orders, returns, refunds or payments. Our AI assistant is here 24/7.
        </p>
      </div>

      <div className="grid w-full max-w-3xl gap-2 sm:grid-cols-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            onClick={() => void start(suggestion)}
            disabled={starting}
            className="rounded-xl bg-white px-4 py-3 text-left text-sm text-slate-700 shadow-sm ring-1 ring-slate-200 hover:ring-indigo-400 disabled:opacity-50"
          >
            {suggestion}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="w-full max-w-3xl">
        <MessageInput onSend={start} disabled={starting} autoFocus />
      </div>
    </div>
  );
}
