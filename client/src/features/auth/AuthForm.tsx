import { useRef, useState, type ComponentType, type FormEvent, type ReactNode } from 'react';
import { getErrorMessage } from '../../api/errors';

export interface Field {
  name: string;
  label: string;
  type: 'text' | 'email' | 'password';
  autoComplete: string;
  minLength?: number;
  hint?: string;
}

interface Props {
  title: string;
  subtitle: string;
  fields: Field[];
  submitLabel: string;
  onSubmit: (values: Record<string, string>) => Promise<void>;
  footer: ReactNode;
  /** Optional component under the card; its `fill` prop puts values into the form. */
  Below?: ComponentType<{ fill: (values: Record<string, string>) => void }>;
}

/** The card shared by the login and sign-up pages. */
export function AuthForm({ title, subtitle, fields, submitLabel, onSubmit, footer, Below }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(
      [...new FormData(event.currentTarget)].map(([k, v]) => [k, String(v)]),
    );
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(values);
    } catch (err) {
      setError(getErrorMessage(err));
      setSubmitting(false);
    }
  }

  /** Fills fields by name; submits if the form is then complete (one-click demo login). */
  function fill(values: Record<string, string>) {
    const form = formRef.current;
    if (!form || submitting) return;
    for (const [name, value] of Object.entries(values)) {
      const input = form.elements.namedItem(name);
      if (input instanceof HTMLInputElement) input.value = value;
    }
    if (form.checkValidity()) form.requestSubmit();
    else form.querySelector<HTMLInputElement>('input:invalid')?.focus();
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-50 p-4">
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div>
          <p className="text-sm font-semibold text-indigo-600">AgentDesk Store</p>
          <h1 className="mt-1 text-xl font-semibold text-slate-900">{title}</h1>
          <p className="text-sm text-slate-500">{subtitle}</p>
        </div>

        {fields.map((field) => (
          <label key={field.name} className="block">
            <span className="text-sm font-medium text-slate-700">{field.label}</span>
            <input
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              minLength={field.minLength}
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 focus:outline-none"
            />
            {field.hint && <span className="text-xs text-slate-400">{field.hint}</span>}
          </label>
        ))}

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {submitting ? 'Please wait…' : submitLabel}
        </button>
        <p className="text-center text-sm text-slate-500">{footer}</p>
      </form>
      {Below && <Below fill={fill} />}
    </main>
  );
}
