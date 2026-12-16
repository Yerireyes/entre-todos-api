import { describe, expect, it } from 'vitest';
import { ExpiredSessionsCleaner } from './ports.js';
import { SessionsCleanupService } from './sessions-cleanup.service.js';

const DAY = 86_400_000;
const now = new Date('2026-12-16T03:30:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);

/** Sesiones con su vencimiento; anota cada consulta para comprobar los lotes. */
class InMemoryCleaner extends ExpiredSessionsCleaner {
  calls: Array<{ cutoff: Date; limit: number }> = [];
  constructor(public expiresAt: Date[]) {
    super();
  }
  async deleteExpiredBefore(cutoff: Date, limit: number) {
    this.calls.push({ cutoff, limit });
    const expired = this.expiresAt.filter((d) => d < cutoff).slice(0, limit);
    this.expiresAt = this.expiresAt.filter((d) => !expired.includes(d));
    return expired.length;
  }
}

describe('SessionsCleanupService', () => {
  it('borra solo las sesiones vencidas hace más de 30 días', async () => {
    const kept = [daysAgo(29), daysAgo(1), new Date(now.getTime() + 10 * DAY)];
    const cleaner = new InMemoryCleaner([daysAgo(31), daysAgo(90), ...kept]);

    await expect(new SessionsCleanupService(cleaner).purgeExpired(now)).resolves.toBe(2);
    expect(cleaner.expiresAt).toEqual(kept);
    expect(cleaner.calls[0]!.cutoff).toEqual(daysAgo(30));
  });

  it('borra por lotes hasta que un lote sale incompleto', async () => {
    const cleaner = new InMemoryCleaner(Array.from({ length: 5 }, (_, i) => daysAgo(40 + i)));

    await expect(new SessionsCleanupService(cleaner).purgeExpired(now, 2)).resolves.toBe(5);
    expect(cleaner.calls).toHaveLength(3);
    expect(cleaner.expiresAt).toEqual([]);
  });

  it('con un múltiplo exacto del lote, una última consulta vacía confirma que no queda nada', async () => {
    const cleaner = new InMemoryCleaner([daysAgo(40), daysAgo(41)]);

    await expect(new SessionsCleanupService(cleaner).purgeExpired(now, 2)).resolves.toBe(2);
    expect(cleaner.calls).toHaveLength(2);
  });
});
