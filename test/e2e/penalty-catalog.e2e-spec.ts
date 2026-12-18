import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  ApiError,
  Family,
  Penalty,
  PenaltyList,
  PenaltyRule,
  PenaltyRuleList,
} from '../../src/contracts/index.js';
import { DEFAULT_PENALTIES, DEFAULT_PENALTY_RULES } from '../../src/domain/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { members, penaltyRules } from '../../src/infrastructure/database/schema.js';
import { createTestApp, ownerDb, uniqueEmail } from './app.js';

let app: NestFastifyApplication;
let db: Database;

beforeAll(async () => {
  app = await createTestApp();
  db = ownerDb();
});
afterAll(async () => {
  await app?.close();
});

const json = <T>(res: { body: string }) => JSON.parse(res.body) as T;
const code = (res: { body: string }) => json<ApiError>(res).code;
type Headers = Record<string, string>;

async function signUp(name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: uniqueEmail(name.toLowerCase()), name, password: randomUUID() },
  });
  const { accessToken, user } = json<{ accessToken: string; user: { id: string } }>(res);
  return { userId: user.id, headers: { authorization: `Bearer ${accessToken}` } as Headers };
}

async function join(familyId: string, name: string, role: 'admin' | 'adult' | 'child') {
  const user = await signUp(name);
  await db.insert(members).values({ familyId, userId: user.userId, displayName: name, role });
  return user;
}

/** Ana (admin) crea la familia; Beto es adulto y Mateo niño. */
async function family() {
  const ana = await signUp('Ana');
  const created = json<Family>(
    await app.inject({
      method: 'POST',
      url: '/api/v1/families',
      headers: ana.headers,
      payload: { name: 'Casa', timezone: 'America/Lima' },
    }),
  );
  const base = `/api/v1/families/${created.id}`;
  return {
    familyId: created.id,
    ana,
    beto: await join(created.id, 'Beto', 'adult'),
    mateo: await join(created.id, 'Mateo', 'child'),
    penaltiesUrl: `${base}/penalties`,
    rulesUrl: `${base}/penalty-rules`,
  };
}

const get = (url: string, headers: Headers) => app.inject({ method: 'GET', url, headers });
const post = (url: string, headers: Headers, payload: object) =>
  app.inject({ method: 'POST', url, headers, payload });
const patch = (url: string, headers: Headers, payload: object) =>
  app.inject({ method: 'PATCH', url, headers, payload });

const twoOfFour = { name: 'Dos de cuatro', mode: 'window', missesRequired: 2, windowPeriods: 4 };

describe('catálogo de penitencias (e2e)', () => {
  it('la familia empieza con el catálogo base, visible para cualquier miembro', async () => {
    const f = await family();

    const res = await get(f.penaltiesUrl, f.mateo.headers);
    expect(res.statusCode).toBe(200);
    const { penalties } = json<PenaltyList>(res);
    expect(penalties.map((p) => p.name)).toEqual(
      DEFAULT_PENALTIES.map((p) => p.name).toSorted((a, b) => (a < b ? -1 : 1)),
    );
    expect(penalties.every((p) => p.isDefault && p.active)).toBe(true);

    const rules = json<PenaltyRuleList>(await get(f.rulesUrl, f.mateo.headers)).rules;
    expect(rules).toEqual([
      { id: expect.any(String), ...DEFAULT_PENALTY_RULES[0], penalty: null, active: true },
    ]);
  });

  it('un admin crea, edita y desactiva una penitencia', async () => {
    const f = await family();

    const created = await post(f.penaltiesUrl, f.ana.headers, {
      name: ' Lavar el coche ',
      description: 'Por dentro y por fuera',
    });
    expect(created.statusCode).toBe(201);
    const coche = json<Penalty>(created);
    expect(coche).toEqual({
      id: expect.any(String),
      name: 'Lavar el coche',
      description: 'Por dentro y por fuera',
      isDefault: false,
      active: true,
    });

    const updated = await patch(`${f.penaltiesUrl}/${coche.id}`, f.ana.headers, {
      description: null,
      active: false,
    });
    expect(updated.statusCode).toBe(200);
    expect(json<Penalty>(updated)).toMatchObject({ description: null, active: false });

    const listed = json<PenaltyList>(await get(f.penaltiesUrl, f.beto.headers)).penalties;
    expect(listed.at(-1)).toMatchObject({ id: coche.id, active: false });
  });

  it('el nombre de una penitencia no se repite, sin distinguir mayúsculas', async () => {
    const f = await family();
    const [first, second] = json<PenaltyList>(await get(f.penaltiesUrl, f.ana.headers)).penalties;

    const dup = await post(f.penaltiesUrl, f.ana.headers, { name: first!.name.toUpperCase() });
    expect(dup.statusCode).toBe(409);
    expect(code(dup)).toBe('penalty_name_taken');

    const renamed = await patch(`${f.penaltiesUrl}/${second!.id}`, f.ana.headers, {
      name: first!.name.toLowerCase(),
    });
    expect(code(renamed)).toBe('penalty_name_taken');
  });

  it('un admin crea una regla con penitencia fija; si la retira, el listado lo muestra', async () => {
    const f = await family();
    const coche = json<Penalty>(
      await post(f.penaltiesUrl, f.ana.headers, { name: 'Lavar el coche' }),
    );

    const created = await post(f.rulesUrl, f.ana.headers, { ...twoOfFour, penaltyId: coche.id });
    expect(created.statusCode).toBe(201);
    const rule = json<PenaltyRule>(created);
    expect(rule).toEqual({
      id: expect.any(String),
      ...twoOfFour,
      penalty: { id: coche.id, name: 'Lavar el coche', active: true },
      active: true,
    });

    await patch(`${f.penaltiesUrl}/${coche.id}`, f.ana.headers, { active: false });
    const rules = json<PenaltyRuleList>(await get(f.rulesUrl, f.ana.headers)).rules;
    expect(rules.find((r) => r.id === rule.id)?.penalty).toEqual({
      id: coche.id,
      name: 'Lavar el coche',
      active: false,
    });
  });

  it('editar una regla: solo lo enviado; a consecutiva sin ventana; 422 si queda imposible', async () => {
    const f = await family();
    const rule = json<PenaltyRule>(await post(f.rulesUrl, f.ana.headers, twoOfFour));
    const url = `${f.rulesUrl}/${rule.id}`;

    const toConsecutive = await patch(url, f.ana.headers, { mode: 'consecutive' });
    expect(toConsecutive.statusCode).toBe(200);
    expect(json<PenaltyRule>(toConsecutive)).toMatchObject({
      name: 'Dos de cuatro',
      mode: 'consecutive',
      missesRequired: 2,
      windowPeriods: null,
    });

    for (const payload of [{ mode: 'window' }, { windowPeriods: 3 }]) {
      const res = await patch(url, f.ana.headers, payload);
      expect(res.statusCode).toBe(422);
      expect(code(res)).toBe('invalid_penalty_rule');
    }

    const off = await patch(url, f.ana.headers, { active: false, name: 'Apagada' });
    expect(json<PenaltyRule>(off)).toMatchObject({ name: 'Apagada', active: false });
  });

  it('validaciones al crear', async () => {
    const f = await family();

    for (const payload of [
      { ...twoOfFour, windowPeriods: 1 },
      { ...twoOfFour, windowPeriods: null },
      { ...twoOfFour, mode: 'consecutive' },
      { ...twoOfFour, missesRequired: 0 },
      { ...twoOfFour, name: 'X' },
    ]) {
      expect((await post(f.rulesUrl, f.ana.headers, payload)).statusCode).toBe(400);
    }
    expect((await post(f.penaltiesUrl, f.ana.headers, { name: 'X' })).statusCode).toBe(400);
    expect((await patch(`${f.rulesUrl}/${randomUUID()}`, f.ana.headers, {})).statusCode).toBe(400);
  });

  it('penitencias y reglas de otra familia no se encuentran', async () => {
    const f = await family();
    const otra = await family();
    const [ajena] = json<PenaltyList>(await get(otra.penaltiesUrl, otra.ana.headers)).penalties;
    const [reglaAjena] = json<PenaltyRuleList>(await get(otra.rulesUrl, otra.ana.headers)).rules;

    const editPenalty = await patch(`${f.penaltiesUrl}/${ajena!.id}`, f.ana.headers, {
      active: false,
    });
    expect([editPenalty.statusCode, code(editPenalty)]).toEqual([404, 'penalty_not_found']);

    const fixed = await post(f.rulesUrl, f.ana.headers, { ...twoOfFour, penaltyId: ajena!.id });
    expect([fixed.statusCode, code(fixed)]).toEqual([404, 'penalty_not_found']);

    const editRule = await patch(`${f.rulesUrl}/${reglaAjena!.id}`, f.ana.headers, {
      active: false,
    });
    expect([editRule.statusCode, code(editRule)]).toEqual([404, 'penalty_rule_not_found']);
  });

  it('permisos: solo un admin cambia; quien no es miembro no ve nada', async () => {
    const f = await family();
    const [penalty] = json<PenaltyList>(await get(f.penaltiesUrl, f.ana.headers)).penalties;
    const [rule] = json<PenaltyRuleList>(await get(f.rulesUrl, f.ana.headers)).rules;

    for (const user of [f.beto, f.mateo]) {
      for (const res of [
        await post(f.penaltiesUrl, user.headers, { name: 'Otra' }),
        await patch(`${f.penaltiesUrl}/${penalty!.id}`, user.headers, { active: false }),
        await post(f.rulesUrl, user.headers, twoOfFour),
        await patch(`${f.rulesUrl}/${rule!.id}`, user.headers, { active: false }),
      ]) {
        expect([res.statusCode, code(res)]).toEqual([403, 'not_family_admin']);
      }
    }

    const stranger = await signUp('Zoe');
    for (const url of [f.penaltiesUrl, f.rulesUrl]) {
      const res = await get(url, stranger.headers);
      expect([res.statusCode, code(res)]).toEqual([404, 'family_not_found']);
    }
  });

  it('concurrencia: la segunda edición de una regla decide sobre lo que guardó la primera', async () => {
    const f = await family();
    const beatriz = await join(f.familyId, 'Beatriz', 'admin');
    const rule = json<PenaltyRule>(
      await post(f.rulesUrl, f.ana.headers, {
        name: 'Dos seguidas',
        mode: 'consecutive',
        missesRequired: 2,
      }),
    );
    const url = `${f.rulesUrl}/${rule.id}`;

    // El test retiene la regla bloqueada mientras lanza las dos ediciones. Cada una es válida por
    // separado, pero no juntas (ventana 2 con 3 incumplimientos). Sin el bloqueo del repositorio,
    // las dos decidirían sobre la regla original y responderían 200, y la segunda pisaría a la
    // primera sin que nadie lo supiera.
    let requests!: Promise<Array<{ statusCode: number; body: string }>>;
    await db.transaction(async (tx) => {
      await tx
        .select({ id: penaltyRules.id })
        .from(penaltyRules)
        .where(eq(penaltyRules.id, rule.id))
        .for('update');
      requests = Promise.all([
        patch(url, f.ana.headers, { mode: 'window', windowPeriods: 2 }),
        patch(url, beatriz.headers, { missesRequired: 3 }),
      ]);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    const responses = await requests;

    expect(responses.map((r) => r.statusCode).toSorted()).toEqual([200, 422]);
    expect(code(responses.find((r) => r.statusCode === 422)!)).toBe('invalid_penalty_rule');
  });
});
