import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  ApiError,
  Family,
  PenaltyAssignment,
  PenaltyAssignmentPage,
} from '../../src/contracts/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { DATABASE } from '../../src/infrastructure/database/database.module.js';
import {
  members,
  penalties,
  penaltyAssignments,
  penaltyRules,
  periodResults,
} from '../../src/infrastructure/database/schema.js';
import { createTestApp, uniqueEmail } from './app.js';

let app: NestFastifyApplication;
let db: Database;

beforeAll(async () => {
  app = await createTestApp();
  db = app.get<Database>(DATABASE);
});
afterAll(async () => {
  await app?.close();
});

const json = <T>(res: { body: string }) => JSON.parse(res.body) as T;
const code = (res: { body: string }) => json<ApiError>(res).code;
type Headers = Record<string, string>;
type Response = { statusCode: number; body: string };

async function signUp(name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: uniqueEmail(name.toLowerCase()), name, password: randomUUID() },
  });
  const { accessToken, user } = json<{ accessToken: string; user: { id: string } }>(res);
  return { userId: user.id, headers: { authorization: `Bearer ${accessToken}` } as Headers };
}

async function join(familyId: string, name: string, role: 'adult' | 'child') {
  const user = await signUp(name);
  const [row] = await db
    .insert(members)
    .values({ familyId, userId: user.userId, displayName: name, role })
    .returning({ id: members.id });
  return { ...user, memberId: row!.id };
}

/** Ana (admin), Beto (adulto) y Mateo (niño), con la penitencia y la regla del catálogo base. */
async function family() {
  const ana = await signUp('Ana');
  const created = json<Family>(
    await app.inject({
      method: 'POST',
      url: '/api/v1/families',
      headers: ana.headers,
      payload: { name: 'Casa', timezone: 'America/Lima', targetPoints: 70 },
    }),
  );
  const [penalty] = await db
    .select({ id: penalties.id, name: penalties.name })
    .from(penalties)
    .where(eq(penalties.familyId, created.id))
    .limit(1);
  const [rule] = await db
    .select({ id: penaltyRules.id, name: penaltyRules.name })
    .from(penaltyRules)
    .where(eq(penaltyRules.familyId, created.id))
    .limit(1);
  return {
    familyId: created.id,
    ana: { ...ana, memberId: created.members[0]!.id },
    beto: await join(created.id, 'Beto', 'adult'),
    mateo: await join(created.id, 'Mateo', 'child'),
    penalty: penalty!,
    rule: rule!,
    url: `/api/v1/families/${created.id}/penalty-assignments`,
  };
}

type Fam = Awaited<ReturnType<typeof family>>;

/** Asigna penitencias como lo hace el cierre del worker (una sola inserción). */
async function assign(f: Fam, memberIds: string[], createdAt?: Date) {
  const rows = await db
    .insert(penaltyAssignments)
    .values(
      memberIds.map((memberId) => ({
        familyId: f.familyId,
        memberId,
        penaltyId: f.penalty.id,
        ...(createdAt ? { createdAt } : {}),
      })),
    )
    .returning({ id: penaltyAssignments.id });
  return rows.map((row) => row.id);
}

const get = (url: string, headers: Headers) => app.inject({ method: 'GET', url, headers });
const resolve = (f: Fam, id: string, headers: Headers, payload: object) =>
  app.inject({ method: 'POST', url: `${f.url}/${id}/resolve`, headers, payload });

describe('penitencias asignadas (e2e)', () => {
  it('lista con la penitencia, la regla y el periodo incumplido; filtra y pagina', async () => {
    const f = await family();
    const period = {
      start: new Date('2026-12-07T05:00:00Z'),
      end: new Date('2026-12-14T05:00:00Z'),
    };
    const [result] = await db
      .insert(periodResults)
      .values({
        familyId: f.familyId,
        memberId: f.mateo.memberId,
        periodStart: period.start,
        periodEnd: period.end,
        targetPoints: 20,
        earnedPoints: 5,
        met: false,
      })
      .returning({ id: periodResults.id });
    await db.insert(penaltyAssignments).values({
      familyId: f.familyId,
      memberId: f.mateo.memberId,
      penaltyId: f.penalty.id,
      ruleId: f.rule.id,
      periodResultId: result!.id,
      createdAt: new Date('2026-12-14T06:00:00Z'),
    });
    await assign(f, [f.beto.memberId], new Date('2026-12-07T06:00:00Z'));

    const all = json<PenaltyAssignmentPage>(await get(f.url, f.mateo.headers));
    expect(all.items).toHaveLength(2);
    expect(all.items[0]).toMatchObject({
      memberId: f.mateo.memberId,
      penalty: { id: f.penalty.id, name: f.penalty.name },
      ruleName: f.rule.name,
      period: { start: period.start.toISOString(), end: period.end.toISOString() },
      status: 'pending',
      resolvedAt: null,
    });
    expect(all.items[1]).toMatchObject({ memberId: f.beto.memberId, ruleName: null, period: null });

    const ofBeto = json<PenaltyAssignmentPage>(
      await get(`${f.url}?memberId=${f.beto.memberId}&status=pending`, f.ana.headers),
    );
    expect(ofBeto.items.map((a) => a.memberId)).toEqual([f.beto.memberId]);
    const done = json<PenaltyAssignmentPage>(await get(`${f.url}?status=done`, f.ana.headers));
    expect(done.items).toEqual([]);

    const outsider = await signUp('Zoe');
    const denied = await get(f.url, outsider.headers);
    expect(denied.statusCode).toBe(404);
    expect(code(denied)).toBe('family_not_found');
  });

  it('paginar no repite ni salta las que el worker asignó en la misma inserción', async () => {
    const f = await family();
    // Mismo `created_at` (con microsegundos) para las tres, como en un cierre real.
    const ids = await assign(f, [f.ana.memberId, f.beto.memberId, f.mateo.memberId]);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `?limit=1&cursor=${cursor}` : '?limit=1';
      const page = json<PenaltyAssignmentPage>(await get(`${f.url}${query}`, f.ana.headers));
      seen.push(...page.items.map((a) => a.id));
      cursor = page.nextCursor;
    } while (cursor && seen.length < 10);

    expect(seen.toSorted()).toEqual(ids.toSorted());
  });

  it('resolver: un adulto la da por cumplida; solo un admin perdona; nadie las suyas', async () => {
    const f = await family();
    const [ofMateo, ofBeto, ofAna] = await assign(f, [
      f.mateo.memberId,
      f.beto.memberId,
      f.ana.memberId,
    ]);

    const done = await resolve(f, ofMateo!, f.beto.headers, { resolution: 'done', note: 'Hecho' });
    expect(done.statusCode).toBe(200);
    expect(json<PenaltyAssignment>(done)).toMatchObject({
      status: 'done',
      note: 'Hecho',
      resolvedByMemberId: f.beto.memberId,
    });
    const again = await resolve(f, ofMateo!, f.ana.headers, { resolution: 'forgiven' });
    expect(again.statusCode).toBe(409);
    expect(code(again)).toBe('penalty_already_resolved');

    for (const [id, who, resolution] of [
      [ofBeto, f.beto, 'done'],
      [ofBeto, f.mateo, 'done'],
      [ofAna, f.beto, 'forgiven'],
      [ofAna, f.ana, 'forgiven'],
    ] as const) {
      const res = await resolve(f, id!, who.headers, { resolution });
      expect(res.statusCode).toBe(403);
      expect(code(res)).toBe('cannot_resolve_penalty');
    }

    const forgiven = await resolve(f, ofBeto!, f.ana.headers, { resolution: 'forgiven' });
    expect(json<PenaltyAssignment>(forgiven)).toMatchObject({ status: 'forgiven', note: null });

    const other = await family();
    const [foreign] = await assign(other, [other.mateo.memberId]);
    const notFound = await resolve(f, foreign!, f.ana.headers, { resolution: 'done' });
    expect(notFound.statusCode).toBe(404);
    expect(code(notFound)).toBe('penalty_assignment_not_found');

    const invalid = await resolve(f, ofAna!, f.beto.headers, { resolution: 'pending' });
    expect(invalid.statusCode).toBe(400);
  });

  it('concurrencia: dos resoluciones a la vez y solo una cuenta', async () => {
    const f = await family();
    const [id] = await assign(f, [f.mateo.memberId]);

    // El test retiene la penitencia bloqueada mientras llegan las dos peticiones. Sin el
    // bloqueo del repositorio, ambas la verían pendiente y la última pisaría a la primera.
    let requests!: Promise<[Response, Response]>;
    await db.transaction(async (tx) => {
      await tx
        .select({ id: penaltyAssignments.id })
        .from(penaltyAssignments)
        .where(eq(penaltyAssignments.id, id!))
        .for('update');
      requests = Promise.all([
        resolve(f, id!, f.ana.headers, { resolution: 'forgiven' }),
        resolve(f, id!, f.beto.headers, { resolution: 'done' }),
      ]);
      await new Promise((r) => setTimeout(r, 500));
    });
    const results = await requests;

    expect(results.map((r) => r.statusCode).toSorted()).toEqual([200, 409]);
    const winner = json<PenaltyAssignment>(results.find((r) => r.statusCode === 200)!);
    const [row] = await db.select().from(penaltyAssignments).where(eq(penaltyAssignments.id, id!));
    expect(row!.status).toBe(winner.status);
    expect(row!.resolvedByMemberId).toBe(winner.resolvedByMemberId);
  });
});
