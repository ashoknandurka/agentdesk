import { useState, type FormEvent, type KeyboardEvent } from 'react';

/** Must match the server's limit (server/src/modules/chat/chat.schemas.ts). */
const MAX_LENGTH = 2000;

interface Props {
  /** Returns false if sending failed, so we can put the text back. */
  onSend: (text: string) => Promise<boolean>;
  disabled?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}

/** Text box + send button. Enter sends, Shift+Enter adds a new line. */
export function MessageInput({ onSend, disabled, placeholder, autoFocus }: Props) {
  const [text, setText] = useState('');
  const trimmed = text.trim();
  const canSend = trimmed.length > 0 && trimmed.length <= MAX_LENGTH && !disabled;

  async function submit() {
    if (!canSend) return;
    setText(''); // clear immediately: feels instant
    const ok = await onSend(trimmed);
    if (!ok) setText(trimmed); // restore on failure so nothing is lost
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void submit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // isComposing: don't send while typing with an IME (e.g. Hindi, Japanese keyboards)
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl">
      <div className="flex items-end gap-2 rounded-2xl bg-white p-2 shadow-sm ring-1 ring-slate-200 focus-within:ring-2 focus-within:ring-indigo-500">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder ?? 'Type your message…'}
          rows={1}
          autoFocus={autoFocus}
          aria-label="Message"
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none [field-sizing:content]"
        />
        <button
          type="submit"
          disabled={!canSend}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          Send
        </button>
      </div>
      <div className="mt-1 flex justify-between px-2 text-[11px] text-slate-400">
        <span>Enter to send · Shift+Enter for a new line</span>
        {text.length > MAX_LENGTH * 0.8 && (
          <span className={text.length > MAX_LENGTH ? 'text-red-500' : ''}>
            {text.length}/{MAX_LENGTH}
          </span>
        )}
      </div>
    </form>
  );
}
