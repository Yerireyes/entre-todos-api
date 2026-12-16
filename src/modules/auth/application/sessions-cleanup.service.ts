import { Injectable } from '@nestjs/common';
import { expiredSessionsCutoff } from '../../../domain/index.js';
import { ExpiredSessionsCleaner } from './ports.js';

/** Sesiones que se borran en cada consulta: lotes cortos para no bloquear la tabla. */
export const SESSIONS_CLEANUP_BATCH_SIZE = 1000;

/**
 * Borra las sesiones que vencieron hace más de lo que se conservan (ver
 * `SESSION_RETENTION_AFTER_EXPIRY_DAYS`), para que la tabla no crezca sin fin. Idempotente:
 * repetirlo no borra nada más.
 */
@Injectable()
export class SessionsCleanupService {
  constructor(private readonly cleaner: ExpiredSessionsCleaner) {}

  /** Devuelve cuántas sesiones borró. */
  async purgeExpired(now: Date, batchSize = SESSIONS_CLEANUP_BATCH_SIZE): Promise<number> {
    const cutoff = expiredSessionsCutoff(now);
    let total = 0;
    let deleted: number;
    do {
      deleted = await this.cleaner.deleteExpiredBefore(cutoff, batchSize);
      total += deleted;
    } while (deleted === batchSize);
    return total;
  }
}
