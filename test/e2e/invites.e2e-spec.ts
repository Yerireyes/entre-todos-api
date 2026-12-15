import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  ApiError,
  Family,
  FamilyMember,
  FamilySummary,
  InvitePreview,
  MemberInvite,
} from '../../src/contracts/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { DATABASE } from '../../src/infrastructure/database/database.module.js';
import { hashOpaqueToken } from '../../src/infrastructure/security/opaque-token.js';
import { memberInvites, members } from '../../src/infrastructure/database/schema.js';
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

/** Ana crea una familia y da de alta a un niño sin cuenta, Mateo. */
async function familyWithMateo() {
  const ana = await signUp('Ana');
  const family = json<Family>(
    await app.inject({
      method: 'POST',
      url: '/api/v1/families',
      headers: ana.headers,
      payload: { name: 'Casa Reyes', timezone: 'America/Lima' },
    }),
  );
  const membersUrl = `/api/v1/families/${family.id}/members`;
  const mateo = json<FamilyMember>(
    await app.inject({
      method: 'POST',
      url: membersUrl,
      headers: ana.headers,
      payload: { displayName: 'Mateo', role: 'child' },
    }),
  );
  return { ana, family, membersUrl, mateo };
}

const invite = (membersUrl: string, memberId: string, headers: Headers) =>
  app.inject({ method: 'POST', url: `${membersUrl}/${memberId}/invites`, headers });
const preview = (token: string) =>
  app.inject({ method: 'POST', url: '/api/v1/invites/preview', payload: { token } });
const accept = (token: string, headers: Headers) =>
  app.inject({ method: 'POST', url: '/api/v1/invites/accept', headers, payload: { token } });
const code = (res: Response) => json<ApiError>(res).code;

describe('invitaciones (e2e)', () => {
  it('un niño sin cuenta reclama su perfil: mismo miembro, ahora con cuenta', async () => {
    const { ana, family, membersUrl, mateo } = await familyWithMateo();
    const created = await invite(membersUrl, mateo.id, ana.headers);
    expect(created.statusCode).toBe(201);
    const { token, expiresAt } = json<MemberInvite>(created);

    // Solo se guarda el hash del token.
    const [row] = await db.select().from(memberInvites).where(eq(memberInvites.memberId, mateo.id));
    expect(row!.tokenHash).toBe(hashOpaqueToken(token));
    expect(JSON.stringify(row)).not.toContain(token);

    // Se ve sin sesión, antes de registrarse.
    const seen = await preview(token);
    expect(seen.statusCode).toBe(200);
    expect(json<InvitePreview>(seen)).toEqual({
      familyName: 'Casa Reyes',
      memberDisplayName: 'Mateo',
      expiresAt,
    });

    const mateoAccount = await signUp('Mateo');
    const accepted = await accept(token, mateoAccount.headers);
    expect(accepted.statusCode).toBe(200);
    const joined = json<Family>(accepted);
    expect(joined.id).toBe(family.id);
    expect(joined.members.find((m) => m.isMe)).toMatchObject({
      id: mateo.id,
      role: 'child',
      hasAccount: true,
    });

    const mine = json<FamilySummary[]>(
      await app.inject({ method: 'GET', url: '/api/v1/families/mine', ...mateoAccount }),
    );
    expect(mine).toEqual([
      { id: family.id, name: 'Casa Reyes', myMemberId: mateo.id, myRole: 'child' },
    ]);

    // Un solo uso.
    const again = await accept(token, (await signUp('Carla')).headers);
    expect(again.statusCode).toBe(409);
    expect(code(again)).toBe('invite_already_used');
    // Y Mateo ya tiene cuenta: no se le puede invitar otra vez.
    const reinvite = await invite(membersUrl, mateo.id, ana.headers);
    expect(reinvite.statusCode).toBe(409);
    expect(code(reinvite)).toBe('member_has_account');
  });

  it('crear: solo admins, solo miembros sin cuenta y activos de la familia', async () => {
    const { ana, family, membersUrl, mateo } = await familyWithMateo();
    const beto = await signUp('Beto');

    const outsider = await invite(membersUrl, mateo.id, beto.headers);
    expect([outsider.statusCode, code(outsider)]).toEqual([404, 'family_not_found']);

    await db
      .insert(members)
      .values({ familyId: family.id, userId: beto.userId, displayName: 'Beto' });
    const notAdmin = await invite(membersUrl, mateo.id, beto.headers);
    expect([notAdmin.statusCode, code(notAdmin)]).toEqual([403, 'not_family_admin']);

    const self = await invite(membersUrl, family.members[0]!.id, ana.headers);
    expect([self.statusCode, code(self)]).toEqual([409, 'member_has_account']);

    const unknown = await invite(membersUrl, randomUUID(), ana.headers);
    expect([unknown.statusCode, code(unknown)]).toEqual([404, 'member_not_found']);

    await app.inject({
      method: 'PATCH',
      url: `${membersUrl}/${mateo.id}`,
      headers: ana.headers,
      payload: { active: false },
    });
    const inactive = await invite(membersUrl, mateo.id, ana.headers);
    expect([inactive.statusCode, code(inactive)]).toEqual([409, 'member_inactive']);
  });

  it('una invitación nueva anula la anterior; las inválidas no revelan nada', async () => {
    const { ana, membersUrl, mateo } = await familyWithMateo();
    const first = json<MemberInvite>(await invite(membersUrl, mateo.id, ana.headers));
    const second = json<MemberInvite>(await invite(membersUrl, mateo.id, ana.headers));

    const replaced = await preview(first.token);
    expect([replaced.statusCode, code(replaced)]).toEqual([404, 'invite_not_found']);
    expect((await preview(second.token)).statusCode).toBe(200);

    const invented = await preview(randomUUID() + randomUUID());
    expect([invented.statusCode, code(invented)]).toEqual([404, 'invite_not_found']);
    expect((await preview('corto')).statusCode).toBe(400);
  });

  it('caducada: 410; aceptar exige sesión; no se acepta si ya estás en la familia', async () => {
    const { ana, membersUrl, mateo } = await familyWithMateo();
    const { token } = json<MemberInvite>(await invite(membersUrl, mateo.id, ana.headers));

    expect((await accept(token, {})).statusCode).toBe(401);

    const already = await accept(token, ana.headers);
    expect([already.statusCode, code(already)]).toEqual([409, 'already_member']);

    await db
      .update(memberInvites)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(memberInvites.tokenHash, hashOpaqueToken(token)));
    const expired = await accept(token, (await signUp('Beto')).headers);
    expect([expired.statusCode, code(expired)]).toEqual([410, 'invite_expired']);
    expect(code(await preview(token))).toBe('invite_expired');
  });

  it('concurrencia: dos personas aceptan la misma invitación a la vez y solo una gana', async () => {
    const { ana, membersUrl, mateo } = await familyWithMateo();
    const { token } = json<MemberInvite>(await invite(membersUrl, mateo.id, ana.headers));
    const [beto, carla] = [await signUp('Beto'), await signUp('Carla')];

    // El test retiene la invitación bloqueada hasta que las dos peticiones ya pasaron la
    // validación inicial. Sin el bloqueo del repositorio, ambas enlazarían su cuenta y la
    // última pisaría a la primera.
    let requests!: Promise<[Response, Response]>;
    await db.transaction(async (tx) => {
      await tx
        .select({ id: memberInvites.id })
        .from(memberInvites)
        .where(eq(memberInvites.memberId, mateo.id))
        .for('update');
      requests = Promise.all([accept(token, beto.headers), accept(token, carla.headers)]);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    const results = await requests;

    expect(results.map((r) => r.statusCode).toSorted()).toEqual([200, 409]);
    const loser = results.find((r) => r.statusCode === 409)!;
    expect(code(loser)).toBe('invite_already_used');
    const winner = results[0]!.statusCode === 200 ? beto : carla;
    const [row] = await db.select().from(members).where(eq(members.id, mateo.id));
    expect(row!.userId).toBe(winner.userId);
  });

  it('concurrencia: la misma cuenta no reclama dos perfiles de una familia', async () => {
    const { ana, membersUrl, mateo } = await familyWithMateo();
    const lucia = json<FamilyMember>(
      await app.inject({
        method: 'POST',
        url: membersUrl,
        headers: ana.headers,
        payload: { displayName: 'Lucía', role: 'child' },
      }),
    );
    const { token } = json<MemberInvite>(await invite(membersUrl, lucia.id, ana.headers));
    const beto = await signUp('Beto');

    // Otra transacción enlaza a Beto con Mateo y aún no confirma: la comprobación previa no lo
    // ve, así que la última defensa es la restricción única (familia, usuario) de la BD.
    let request!: Promise<Response>;
    await db.transaction(async (tx) => {
      await tx.update(members).set({ userId: beto.userId }).where(eq(members.id, mateo.id));
      request = accept(token, beto.headers);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    const res = await request;

    expect([res.statusCode, code(res)]).toEqual([409, 'already_member']);
    const [row] = await db.select().from(members).where(eq(members.id, lucia.id));
    expect(row!.userId).toBeNull();
  });
});
