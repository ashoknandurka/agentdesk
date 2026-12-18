import { isAxiosError } from 'axios';

/** Our server always answers errors as { error: { code, message } }. */
interface ApiErrorBody {
  error?: { code?: string; message?: string };
}

/** Turns any thrown value into a message we can show to the user. */
export function getErrorMessage(error: unknown): string {
  if (isAxiosError<ApiErrorBody>(error)) {
    if (error.response?.data?.error?.message) return error.response.data.error.message;
    if (error.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
    if (!error.response) return 'Cannot reach the server. Is it running?';
  }
  return error instanceof Error ? error.message : 'Something went wrong';
}

export const isNotFoundError = (error: unknown) =>
  isAxiosError(error) && error.response?.status === 404;

export const isUnauthorizedError = (error: unknown) =>
  isAxiosError(error) && error.response?.status === 401;
