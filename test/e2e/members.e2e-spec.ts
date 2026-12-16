import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiError, Family, FamilyMember } from '../../src/contracts/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { DATABASE } from '../../src/infrastructure/database/database.module.js';
import { members } from '../../src/infrastructure/database/schema.js';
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

/** Ana crea una familia; devuelve su sesión, la familia y la URL de sus miembros. */
async function familyOfAna() {
  const ana = await signUp('Ana');
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/families',
    headers: ana.headers,
    payload: { name: 'Casa', timezone: 'America/Lima' },
  });
  const family = json<Family>(res);
  return { ana, family, membersUrl: `/api/v1/families/${family.id}/members` };
}

/** Une a un usuario con cuenta a la familia, como lo hará una invitación aceptada. */
async function join(familyId: string, userId: string, role: 'admin' | 'adult') {
  const [row] = await db
    .insert(members)
    .values({ familyId, userId, displayName: 'Beto', role })
    .returning({ id: members.id });
  return row!.id;
}

const add = (url: string, headers: Headers, payload: object) =>
  app.inject({ method: 'POST', url, headers, payload });
const patch = (url: string, headers: Headers, payload: object) =>
  app.inject({ method: 'PATCH', url, headers, payload });

describe('miembros (e2e)', () => {
  it('alta: un niño sin cuenta, con capacidad y color por defecto', async () => {
    const { ana, family, membersUrl } = await familyOfAna();

    const res = await add(membersUrl, ana.headers, { displayName: 'Mateo', role: 'child' });

    expect(res.statusCode).toBe(201);
    const mateo = json<FamilyMember>(res);
    expect(mateo).toMatchObject({
      displayName: 'Mateo',
      role: 'child',
      capacityPercent: 40,
      targetPoints: null,
      hasAccount: false,
      isMe: false,
      active: true,
    });
    expect(mateo.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(mateo.color).not.toBe(family.members[0]!.color);

    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/families/${family.id}`,
      ...ana,
    });
    expect(json<Family>(detail).members.map((m) => m.displayName)).toEqual(['Ana', 'Mateo']);
  });

  it('alta: valida los datos y no permite crear admins sin cuenta', async () => {
    const { ana, membersUrl } = await familyOfAna();

    const res = await add(membersUrl, ana.headers, {
      displayName: ' A ',
      role: 'admin',
      capacityPercent: 300,
      color: 'rojo',
    });

    expect(res.statusCode).toBe(400);
    expect(
      json<ApiError>(res)
        .issues!.map((i) => i.path)
        .toSorted(),
    ).toEqual(['capacityPercent', 'color', 'displayName', 'role']);
  });

  it('permisos: 404 a quien no es miembro y 403 a un miembro que no es admin', async () => {
    const { family, membersUrl } = await familyOfAna();
    const beto = await signUp('Beto');

    const outsider = await add(membersUrl, beto.headers, { displayName: 'Xu' });
    expect(outsider.statusCode).toBe(404);
    expect(json<ApiError>(outsider).code).toBe('family_not_found');

    await join(family.id, beto.userId, 'adult');
    const notAdmin = await add(membersUrl, beto.headers, { displayName: 'Xu' });
    expect(notAdmin.statusCode).toBe(403);
    expect(json<ApiError>(notAdmin).code).toBe('not_family_admin');
  });

  it('editar: cambia solo lo enviado, da de baja y reactiva', async () => {
    const { ana, membersUrl } = await familyOfAna();
    const mateo = json<FamilyMember>(
      await add(membersUrl, ana.headers, { displayName: 'Mateo', role: 'child' }),
    );
    const url = `${membersUrl}/${mateo.id}`;

    const edited = await patch(url, ana.headers, { displayName: 'Mateo R.', targetPoints: 30 });
    expect(edited.statusCode).toBe(200);
    expect(json<FamilyMember>(edited)).toMatchObject({
      displayName: 'Mateo R.',
      targetPoints: 30,
      role: 'child',
      capacityPercent: 40,
      color: mateo.color,
    });

    expect(json<FamilyMember>(await patch(url, ana.headers, { active: false })).active).toBe(false);
    expect(json<FamilyMember>(await patch(url, ana.headers, { active: true })).active).toBe(true);

    const empty = await patch(url, ana.headers, {});
    expect(empty.statusCode).toBe(400);
  });

  it('editar: 409 si dejaría la familia sin admin o haría admin a alguien sin cuenta', async () => {
    const { ana, family, membersUrl } = await familyOfAna();
    const anaUrl = `${membersUrl}/${family.members[0]!.id}`;
    const mateo = json<FamilyMember>(await add(membersUrl, ana.headers, { displayName: 'Mateo' }));

    const lastAdmin = await patch(anaUrl, ana.headers, { active: false });
    expect(lastAdmin.statusCode).toBe(409);
    expect(json<ApiError>(lastAdmin).code).toBe('last_admin');

    const noAccount = await patch(`${membersUrl}/${mateo.id}`, ana.headers, { role: 'admin' });
    expect(noAccount.statusCode).toBe(409);
    expect(json<ApiError>(noAccount).code).toBe('admin_requires_account');
  });

  it('editar: 404 si el miembro es de otra familia', async () => {
    const first = await familyOfAna();
    const second = await familyOfAna();
    const foreign = second.family.members[0]!.id;

    const res = await patch(`${first.membersUrl}/${foreign}`, first.ana.headers, { active: false });
    expect(res.statusCode).toBe(404);
    expect(json<ApiError>(res).code).toBe('member_not_found');
  });

  it('concurrencia: dos admins que se quitan el rol a la vez no dejan la familia sin admin', async () => {
    const { ana, family, membersUrl } = await familyOfAna();
    const beto = await signUp('Beto');
    const betoMemberId = await join(family.id, beto.userId, 'admin');
    const anaMemberId = family.members[0]!.id;

    // El test retiene los miembros bloqueados mientras lanza las dos peticiones, y los suelta
    // cuando las dos ya pasaron la comprobación inicial: así coinciden siempre en el punto
    // crítico. Sin el bloqueo del repositorio, ambas leerían a los dos como admins y ganarían.
    let requests!: Promise<[{ statusCode: number }, { statusCode: number }]>;
    await db.transaction(async (tx) => {
      await tx
        .select({ id: members.id })
        .from(members)
        .where(eq(members.familyId, family.id))
        .for('update');
      requests = Promise.all([
        patch(`${membersUrl}/${betoMemberId}`, ana.headers, { role: 'adult' }),
        patch(`${membersUrl}/${anaMemberId}`, beto.headers, { role: 'adult' }),
      ]);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    const [anaDemotesBeto, betoDemotesAna] = await requests;

    // Uno gana; el otro llega cuando ya no es admin.
    expect([anaDemotesBeto.statusCode, betoDemotesAna.statusCode].toSorted()).toEqual([200, 403]);
    const detail = json<Family>(
      await app.inject({ method: 'GET', url: `/api/v1/families/${family.id}`, ...ana }),
    );
    expect(detail.members.filter((m) => m.role === 'admin')).toHaveLength(1);
  });
});
