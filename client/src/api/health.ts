import { api } from './client';

export interface HealthResponse {
  status: 'ok' | 'degraded';
  db: 'connected' | 'disconnected';
  uptimeSeconds: number;
  timestamp: string;
}

export async function getHealth(): Promise<HealthResponse> {
  // validateStatus: a 503 "degraded" answer is still a valid health report, not an exception.
  const { data } = await api.get<HealthResponse>('/health', {
    validateStatus: (s) => s === 200 || s === 503,
  });
  return data;
}
