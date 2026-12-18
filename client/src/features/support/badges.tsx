import type { TicketPriority, TicketStatus } from '../../types/support';
import { STATUS_LABELS } from '../../types/support';

const PRIORITY_STYLES: Record<TicketPriority, string> = {
  urgent: 'bg-red-100 text-red-800',
  high: 'bg-orange-100 text-orange-800',
  normal: 'bg-slate-100 text-slate-700',
  low: 'bg-slate-50 text-slate-500',
};

const STATUS_STYLES: Record<TicketStatus, string> = {
  open: 'bg-blue-100 text-blue-800',
  in_progress: 'bg-indigo-100 text-indigo-800',
  waiting_on_customer: 'bg-amber-100 text-amber-800',
  resolved: 'bg-emerald-100 text-emerald-800',
  closed: 'bg-slate-100 text-slate-600',
};

const badge = 'inline-block rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap';

export const PriorityBadge = ({ priority }: { priority: TicketPriority }) => (
  <span className={`${badge} ${PRIORITY_STYLES[priority]}`}>{priority}</span>
);

export const StatusBadge = ({ status }: { status: TicketStatus }) => (
  <span className={`${badge} ${STATUS_STYLES[status]}`}>{STATUS_LABELS[status]}</span>
);
