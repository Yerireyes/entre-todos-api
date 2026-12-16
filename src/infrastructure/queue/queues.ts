/** Nombres de colas y trabajos. Centralizados para que API y worker no se desincronicen. */
export const QUEUES = {
  periods: 'periods',
  sessions: 'sessions',
} as const;

export const JOBS = {
  closePeriods: 'close-periods',
  cleanSessions: 'clean-sessions',
} as const;

export interface RedisConnectionOptions {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: Record<string, never>;
  /** Requisito de BullMQ para los workers. */
  maxRetriesPerRequest: null;
}

/** Convierte `redis://user:pass@host:6379/0` (o `rediss://` con TLS) en opciones de conexión. */
export function redisOptionsFromUrl(url: string): RedisConnectionOptions {
  const parsed = new URL(url);
  const db = parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : undefined;
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: Number.isInteger(db) ? db : undefined,
    tls: parsed.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}
