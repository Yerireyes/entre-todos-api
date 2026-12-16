import { Inject, Injectable } from '@nestjs/common';
import { inArray, lt } from 'drizzle-orm';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { sessions } from '../../../infrastructure/database/schema.js';
import { ExpiredSessionsCleaner } from '../application/ports.js';

@Injectable()
export class DrizzleExpiredSessionsCleaner extends ExpiredSessionsCleaner {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  async deleteExpiredBefore(cutoff: Date, limit: number): Promise<number> {
    // DELETE no admite LIMIT en Postgres: se elige el lote con una subconsulta (usa el índice
    // por `expires_at`).
    const batch = this.db
      .select({ id: sessions.id })
      .from(sessions)
      .where(lt(sessions.expiresAt, cutoff))
      .limit(limit);
    const deleted = await this.db
      .delete(sessions)
      .where(inArray(sessions.id, batch))
      .returning({ id: sessions.id });
    return deleted.length;
  }
}
