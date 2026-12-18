import { pino } from 'pino';
import { env, isProduction } from './env.js';

/**
 * One shared logger. JSON lines in production (easy for log tools to parse),
 * colourful readable lines in development.
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  // Never write secrets into logs, even by accident.
  redact: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.passwordHash'],
  ...(isProduction
    ? {}
    : { transport: { target: 'pino-pretty', options: { colorize: true, singleLine: true } } }),
});
