import { useEffect, useState } from 'react';
import { getHealth } from '../../api/health';

type Status = 'checking' | 'ok' | 'degraded' | 'down';

const labels: Record<Status, { text: string; dot: string }> = {
  checking: { text: 'Checking…', dot: 'bg-slate-300' },
  ok: { text: 'All systems operational', dot: 'bg-emerald-500' },
  degraded: { text: 'Database unavailable', dot: 'bg-amber-500' },
  down: { text: 'API unreachable', dot: 'bg-red-500' },
};

/** Small status line from GET /api/health (re-checked every 30 seconds). */
export function ApiStatus() {
  const [status, setStatus] = useState<Status>('checking');

  useEffect(() => {
    const check = () =>
      getHealth()
        .then((health) => setStatus(health.status))
        .catch(() => setStatus('down'));
    void check();
    const timer = setInterval(check, 30_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <p className="flex items-center gap-2 text-xs text-slate-500">
      <span className={`h-2 w-2 rounded-full ${labels[status].dot}`} />
      {labels[status].text}
    </p>
  );
}
