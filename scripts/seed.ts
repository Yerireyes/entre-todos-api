/**
 * Datos de ejemplo para desarrollo: una familia con miembros sin cuenta, el catálogo base y
 * registros de las últimas dos semanas. Es idempotente: si la familia ya existe, no hace nada.
 *
 *   pnpm db:seed
 */
import { and, eq } from 'drizzle-orm';
import { insertDefaultCatalog } from '../src/infrastructure/database/catalog.js';
import { createDb } from '../src/infrastructure/database/client.js';
import { loadDotEnv, requireEnv } from '../src/config/load-env.js';
import { families, members, taskLogs, tasks } from '../src/infrastructure/database/schema.js';

const FAMILY_NAME = 'Familia Demo';
const DAY = 24 * 60 * 60 * 1000;

loadDotEnv();
const { db, close } = createDb(requireEnv('DATABASE_URL'), { max: 1 });

try {
  const existing = await db.query.families.findFirst({ where: eq(families.name, FAMILY_NAME) });
  if (existing) {
    console.log(`• "${FAMILY_NAME}" ya existe (${existing.id}); no se hace nada.`);
  } else {
    // Familia y miembros con un mes de antigüedad: así el worker cierra la semana pasada
    // al primer arranque (solo evalúa a quien ya existía durante el periodo).
    const createdAt = new Date(Date.now() - 30 * DAY);

    const familyId = await db.transaction(async (tx) => {
      const [family] = await tx
        .insert(families)
        .values({
          name: FAMILY_NAME,
          timezone: process.env.SEED_TIMEZONE ?? 'America/Mexico_City',
          targetPoints: 160,
          createdAt,
        })
        .returning({ id: families.id });
      if (!family) throw new Error('No se pudo crear la familia');

      await insertDefaultCatalog(tx, family.id);

      const seededMembers = await tx
        .insert(members)
        .values(
          [
            { displayName: 'Mamá', role: 'admin' as const, color: '#e76f51' },
            { displayName: 'Papá', role: 'adult' as const, color: '#2a9d8f' },
            {
              displayName: 'Valeria',
              role: 'adult' as const,
              capacityPercent: 80,
              color: '#8e7dbe',
            },
            { displayName: 'Mateo', role: 'child' as const, capacityPercent: 40, color: '#f4a261' },
          ].map((member) => ({ ...member, familyId: family.id, createdAt })),
        )
        .returning({ id: members.id, displayName: members.displayName });

      const familyTasks = await tx
        .select({ id: tasks.id, points: tasks.points })
        .from(tasks)
        .where(and(eq(tasks.familyId, family.id), eq(tasks.active, true)));

      // Generador determinista para que el seed produzca siempre los mismos datos.
      let state = 42;
      const random = () => (state = (state * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31;
      const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

      const admin = seededMembers[0]!;
      const now = Date.now();
      const logs = Array.from({ length: 60 }, () => {
        const doer = pick(seededMembers);
        const task = pick(familyTasks);
        // Algunas tareas de Mateo las registra un adulto (no tiene dispositivo).
        const loggedBy = doer.displayName === 'Mateo' && random() < 0.7 ? admin : doer;
        return {
          familyId: family.id,
          taskId: task.id,
          doneByMemberId: doer.id,
          loggedByMemberId: loggedBy.id,
          pointsAwarded: task.points,
          doneAt: new Date(now - Math.floor(random() * 14 * DAY)),
        };
      });
      await tx.insert(taskLogs).values(logs);

      return family.id;
    });
    console.log(`✔ "${FAMILY_NAME}" creada (${familyId}) con catálogo, 4 miembros y 60 registros.`);
  }
} finally {
  await close();
}
