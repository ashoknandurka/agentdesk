import type { Message } from '../types/chat';
import type { QueueItem, QueueView, TicketDetail, TicketStatus } from '../types/support';
import { api } from './client';

const ticketUrl = (ticketNumber: string) => `/support/tickets/${encodeURIComponent(ticketNumber)}`;

/** The support dashboard API (agent/admin only; the server answers 403 to customers). */
export const supportApi = {
  async listQueue(view: QueueView): Promise<QueueItem[]> {
    const { data } = await api.get<{ tickets: QueueItem[] }>('/support/tickets', {
      params: { view },
    });
    return data.tickets;
  },
  async getTicket(ticketNumber: string): Promise<TicketDetail> {
    const { data } = await api.get<TicketDetail>(ticketUrl(ticketNumber));
    return data;
  },
  async assignToMe(ticketNumber: string): Promise<TicketDetail> {
    const { data } = await api.post<TicketDetail>(`${ticketUrl(ticketNumber)}/assign`);
    return data;
  },
  async changeStatus(ticketNumber: string, status: TicketStatus): Promise<TicketDetail> {
    const { data } = await api.patch<TicketDetail>(`${ticketUrl(ticketNumber)}/status`, { status });
    return data;
  },
  async reply(ticketNumber: string, message: string): Promise<Message> {
    const { data } = await api.post<{ message: Message }>(`${ticketUrl(ticketNumber)}/replies`, {
      message,
    });
    return data.message;
  },
  /** Resolves the ticket and resumes the AI (runs the LLM: can take a few seconds). */
  async handBack(ticketNumber: string, note?: string): Promise<Message> {
    const { data } = await api.post<{ assistantMessage: Message }>(
      `${ticketUrl(ticketNumber)}/handback`,
      note ? { note } : {},
      { timeout: 90_000 },
    );
    return data.assistantMessage;
  },
};
