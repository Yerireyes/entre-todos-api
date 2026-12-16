import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiError, CatalogTask, Family, FamilyCatalog } from '../../src/contracts/index.js';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_FAMILY_SETTINGS,
  DEFAULT_TASKS,
} from '../../src/domain/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { DATABASE } from '../../src/infrastructure/database/database.module.js';
import { families, members } from '../../src/infrastructure/database/schema.js';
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

/** Ana crea una familia (con el catálogo base); devuelve su sesión y las URLs del catálogo. */
async function familyOfAna() {
  const ana = await signUp('Ana');
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/families',
    headers: ana.headers,
    payload: { name: 'Casa', timezone: 'America/Lima' },
  });
  const family = json<Family>(res);
  const base = `/api/v1/families/${family.id}`;
  return { ana, family, catalogUrl: `${base}/catalog`, tasksUrl: `${base}/tasks` };
}

/** Une a un usuario con cuenta a la familia, como lo hará una invitación aceptada. */
async function join(familyId: string, role: 'adult' | 'child') {
  const user = await signUp(role === 'adult' ? 'Beto' : 'Mateo');
  await db.insert(members).values({ familyId, userId: user.userId, displayName: 'X', role });
  return user;
}

async function allowAdults(familyId: string) {
  await db
    .update(families)
    .set({ settings: { ...DEFAULT_FAMILY_SETTINGS, adultsCanManageCatalog: true } })
    .where(eq(families.id, familyId));
}

const getCatalog = async (url: string, headers: Headers) =>
  json<FamilyCatalog>(await app.inject({ method: 'GET', url, headers }));
const post = (url: string, headers: Headers, payload: object) =>
  app.inject({ method: 'POST', url, headers, payload });
const patch = (url: string, headers: Headers, payload: object) =>
  app.inject({ method: 'PATCH', url, headers, payload });

const banarPerro = { name: 'Bañar al perro', points: 6, estimatedMinutes: 40 };

describe('catálogo de la familia (e2e)', () => {
  it('ver: la familia empieza con su copia del catálogo base', async () => {
    const { ana, catalogUrl } = await familyOfAna();

    const catalog = await getCatalog(catalogUrl, ana.headers);

    expect(catalog.canManage).toBe(true);
    expect(catalog.categories.map((c) => c.name)).toEqual(DEFAULT_CATEGORIES.map((c) => c.name));
    expect(catalog.tasks).toHaveLength(DEFAULT_TASKS.length);
    expect(catalog.tasks.every((t) => t.isDefault && t.active)).toBe(true);
    const points = catalog.tasks.map((t) => t.points);
    expect(points).toEqual(points.toSorted((a, b) => a - b));
    const categoryIds = new Set(catalog.categories.map((c) => c.id));
    expect(catalog.tasks.every((t) => t.categoryId && categoryIds.has(t.categoryId))).toBe(true);
  });

  it('permisos: 404 fuera de la familia; un adulto edita solo si la familia lo permite', async () => {
    const { family, catalogUrl, tasksUrl } = await familyOfAna();
    const outsider = await signUp('Zoe');
    const beto = await join(family.id, 'adult');
    const mateo = await join(family.id, 'child');

    const notMember = await app.inject({ method: 'GET', url: catalogUrl, ...outsider });
    expect(notMember.statusCode).toBe(404);
    expect(json<ApiError>(notMember).code).toBe('family_not_found');

    expect((await getCatalog(catalogUrl, beto.headers)).canManage).toBe(false);
    const denied = await post(tasksUrl, beto.headers, banarPerro);
    expect(denied.statusCode).toBe(403);
    expect(json<ApiError>(denied).code).toBe('cannot_manage_catalog');

    await allowAdults(family.id);
    expect((await getCatalog(catalogUrl, beto.headers)).canManage).toBe(true);
    expect((await post(tasksUrl, beto.headers, banarPerro)).statusCode).toBe(201);

    const child = await post(tasksUrl, mateo.headers, { ...banarPerro, name: 'Otra' });
    expect(child.statusCode).toBe(403);
  });

  it('crear: una tarea propia aparece en el catálogo', async () => {
    const { ana, catalogUrl, tasksUrl } = await familyOfAna();
    const [cocina] = (await getCatalog(catalogUrl, ana.headers)).categories;

    const res = await post(tasksUrl, ana.headers, { ...banarPerro, categoryId: cocina!.id });

    expect(res.statusCode).toBe(201);
    const task = json<CatalogTask>(res);
    expect(task).toMatchObject({
      ...banarPerro,
      categoryId: cocina!.id,
      description: null,
      isDefault: false,
      active: true,
    });
    const catalog = await getCatalog(catalogUrl, ana.headers);
    expect(catalog.tasks.find((t) => t.id === task.id)).toEqual(task);
  });

  it('crear: valida los datos, la categoría y que el nombre no se repita', async () => {
    const { ana, tasksUrl } = await familyOfAna();
    const other = await familyOfAna();
    const [ajena] = (await getCatalog(other.catalogUrl, other.ana.headers)).categories;

    const invalid = await post(tasksUrl, ana.headers, { name: 'x', points: 0 });
    expect(invalid.statusCode).toBe(400);
    expect(
      json<ApiError>(invalid)
        .issues!.map((i) => i.path)
        .toSorted(),
    ).toEqual(['name', 'points']);

    const foreign = await post(tasksUrl, ana.headers, { ...banarPerro, categoryId: ajena!.id });
    expect(foreign.statusCode).toBe(422);
    expect(json<ApiError>(foreign).code).toBe('category_not_found');

    // Del catálogo base, con otras mayúsculas.
    const taken = await post(tasksUrl, ana.headers, { name: 'TENDER LA CAMA', points: 2 });
    expect(taken.statusCode).toBe(409);
    expect(json<ApiError>(taken).code).toBe('task_name_taken');
  });

  it('crear: dos altas simultáneas con el mismo nombre, solo una entra', async () => {
    const { ana, catalogUrl, tasksUrl } = await familyOfAna();

    const results = await Promise.all([
      post(tasksUrl, ana.headers, banarPerro),
      post(tasksUrl, ana.headers, { ...banarPerro, name: 'bañar al perro' }),
    ]);

    expect(results.map((r) => r.statusCode).toSorted()).toEqual([201, 409]);
    const catalog = await getCatalog(catalogUrl, ana.headers);
    expect(catalog.tasks.filter((t) => t.name.toLowerCase() === 'bañar al perro')).toHaveLength(1);
  });

  it('editar: cambia solo lo enviado; desactivar la oculta a quien no edita', async () => {
    const { ana, family, catalogUrl, tasksUrl } = await familyOfAna();
    const beto = await join(family.id, 'adult');
    const [barrer] = (await getCatalog(catalogUrl, ana.headers)).tasks.filter(
      (t) => t.name === 'Barrer la sala',
    );
    const url = `${tasksUrl}/${barrer!.id}`;

    const res = await patch(url, ana.headers, { points: 4, description: 'Con escoba' });
    expect(res.statusCode).toBe(200);
    expect(json<CatalogTask>(res)).toEqual({ ...barrer, points: 4, description: 'Con escoba' });

    const off = await patch(url, ana.headers, { active: false });
    expect(json<CatalogTask>(off).active).toBe(false);
    const forBeto = await getCatalog(catalogUrl, beto.headers);
    expect(forBeto.tasks.some((t) => t.id === barrer!.id)).toBe(false);
    const forAna = await getCatalog(catalogUrl, ana.headers);
    expect(forAna.tasks.find((t) => t.id === barrer!.id)?.active).toBe(false);

    const on = await patch(url, ana.headers, { active: true, categoryId: null });
    expect(json<CatalogTask>(on)).toMatchObject({ active: true, categoryId: null, points: 4 });
  });

  it('editar: errores de tarea ajena, nombre repetido y cuerpo vacío', async () => {
    const { ana, catalogUrl, tasksUrl } = await familyOfAna();
    const other = await familyOfAna();
    const [ajena] = (await getCatalog(other.catalogUrl, other.ana.headers)).tasks;
    const [first, second] = (await getCatalog(catalogUrl, ana.headers)).tasks;

    const foreign = await patch(`${tasksUrl}/${ajena!.id}`, ana.headers, { points: 5 });
    expect(foreign.statusCode).toBe(404);
    expect(json<ApiError>(foreign).code).toBe('task_not_found');

    const taken = await patch(`${tasksUrl}/${first!.id}`, ana.headers, { name: second!.name });
    expect(taken.statusCode).toBe(409);
    expect(json<ApiError>(taken).code).toBe('task_name_taken');

    const empty = await patch(`${tasksUrl}/${first!.id}`, ana.headers, {});
    expect(empty.statusCode).toBe(400);
  });
});
