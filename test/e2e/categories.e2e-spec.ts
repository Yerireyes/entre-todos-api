import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  ApiError,
  CatalogCategory,
  CatalogTask,
  CategoryList,
  Family,
  FamilyCatalog,
} from '../../src/contracts/index.js';
import { DEFAULT_CATEGORIES, DEFAULT_FAMILY_SETTINGS } from '../../src/domain/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import {
  families,
  members,
  taskCategories,
  tasks,
} from '../../src/infrastructure/database/schema.js';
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

/** Ana crea una familia (con las categorías base); devuelve su sesión y las URLs. */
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
  return {
    ana,
    family,
    catalogUrl: `${base}/catalog`,
    tasksUrl: `${base}/tasks`,
    categoriesUrl: `${base}/categories`,
  };
}

async function join(familyId: string, role: 'adult' | 'child') {
  const user = await signUp(role === 'adult' ? 'Beto' : 'Mateo');
  await db.insert(members).values({ familyId, userId: user.userId, displayName: 'X', role });
  return user;
}

const categoriesOf = async (url: string, headers: Headers) =>
  json<FamilyCatalog>(await app.inject({ method: 'GET', url, headers })).categories;
const send = (
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  url: string,
  headers: Headers,
  payload?: object,
) => app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('categorías del catálogo (e2e)', () => {
  it('crear, renombrar, ordenar y quitar una categoría', async () => {
    const { ana, catalogUrl, categoriesUrl } = await familyOfAna();

    const created = await send('POST', categoriesUrl, ana.headers, {
      name: ' Jardín ',
      icon: '🌱',
    });
    expect(created.statusCode).toBe(201);
    const jardin = json<CatalogCategory>(created);
    expect(jardin).toEqual({ id: expect.any(String), name: 'Jardín', icon: '🌱' });

    const base = DEFAULT_CATEGORIES.map((c) => c.name);
    expect((await categoriesOf(catalogUrl, ana.headers)).map((c) => c.name)).toEqual([
      ...base,
      'Jardín',
    ]);

    const renamed = await send('PATCH', `${categoriesUrl}/${jardin.id}`, ana.headers, {
      name: 'Patio',
      icon: null,
    });
    expect(renamed.statusCode).toBe(200);
    expect(json<CatalogCategory>(renamed)).toEqual({ id: jardin.id, name: 'Patio', icon: null });

    const current = await categoriesOf(catalogUrl, ana.headers);
    const reversed = current.map((c) => c.id).toReversed();
    const ordered = await send('PUT', `${categoriesUrl}/order`, ana.headers, {
      categoryIds: reversed,
    });
    expect(ordered.statusCode).toBe(200);
    expect(json<CategoryList>(ordered).categories.map((c) => c.id)).toEqual(reversed);
    expect((await categoriesOf(catalogUrl, ana.headers)).map((c) => c.id)).toEqual(reversed);

    const removed = await send('DELETE', `${categoriesUrl}/${jardin.id}`, ana.headers);
    expect(removed.statusCode).toBe(204);
    expect((await categoriesOf(catalogUrl, ana.headers)).map((c) => c.id)).toEqual(
      reversed.filter((id) => id !== jardin.id),
    );
  });

  it('el nombre no se repite en la familia, sin distinguir mayúsculas', async () => {
    const { ana, catalogUrl, categoriesUrl } = await familyOfAna();
    const [cocina, limpieza] = await categoriesOf(catalogUrl, ana.headers);

    const dup = await send('POST', categoriesUrl, ana.headers, {
      name: cocina!.name.toUpperCase(),
    });
    expect(dup.statusCode).toBe(409);
    expect(json<ApiError>(dup).code).toBe('category_name_taken');

    const renamed = await send('PATCH', `${categoriesUrl}/${limpieza!.id}`, ana.headers, {
      name: cocina!.name.toLowerCase(),
    });
    expect(renamed.statusCode).toBe(409);
    expect(json<ApiError>(renamed).code).toBe('category_name_taken');

    // Otra familia puede usar el mismo nombre.
    const otra = await familyOfAna();
    const same = await send('POST', otra.categoriesUrl, otra.ana.headers, { name: 'Jardín' });
    const again = await send('POST', categoriesUrl, ana.headers, { name: 'Jardín' });
    expect([same.statusCode, again.statusCode]).toEqual([201, 201]);
  });

  it('no se quita una categoría con tareas, ni desactivadas; al moverlas, sí', async () => {
    const { ana, catalogUrl, tasksUrl, categoriesUrl } = await familyOfAna();
    const jardin = json<CatalogCategory>(
      await send('POST', categoriesUrl, ana.headers, { name: 'Jardín' }),
    );
    const task = json<CatalogTask>(
      await send('POST', tasksUrl, ana.headers, {
        name: 'Podar el césped',
        points: 6,
        categoryId: jardin.id,
      }),
    );
    await send('PATCH', `${tasksUrl}/${task.id}`, ana.headers, { active: false });

    const blocked = await send('DELETE', `${categoriesUrl}/${jardin.id}`, ana.headers);
    expect(blocked.statusCode).toBe(409);
    expect(json<ApiError>(blocked).code).toBe('category_has_tasks');

    await send('PATCH', `${tasksUrl}/${task.id}`, ana.headers, { categoryId: null });
    const removed = await send('DELETE', `${categoriesUrl}/${jardin.id}`, ana.headers);
    expect(removed.statusCode).toBe(204);
    expect((await categoriesOf(catalogUrl, ana.headers)).some((c) => c.id === jardin.id)).toBe(
      false,
    );
  });

  it('ordenar exige exactamente las categorías actuales', async () => {
    const { ana, catalogUrl, categoriesUrl } = await familyOfAna();
    const ids = (await categoriesOf(catalogUrl, ana.headers)).map((c) => c.id);
    const url = `${categoriesUrl}/order`;

    const missing = await send('PUT', url, ana.headers, { categoryIds: ids.slice(1) });
    expect(missing.statusCode).toBe(409);
    expect(json<ApiError>(missing).code).toBe('category_order_outdated');

    const foreign = await send('PUT', url, ana.headers, {
      categoryIds: [...ids.slice(1), randomUUID()],
    });
    expect(json<ApiError>(foreign).code).toBe('category_order_outdated');

    const repeated = await send('PUT', url, ana.headers, { categoryIds: [...ids, ids[0]] });
    expect(repeated.statusCode).toBe(400);

    expect((await categoriesOf(catalogUrl, ana.headers)).map((c) => c.id)).toEqual(ids);
  });

  it('validaciones', async () => {
    const { ana, catalogUrl, categoriesUrl } = await familyOfAna();
    const [cocina] = await categoriesOf(catalogUrl, ana.headers);

    for (const payload of [{ name: 'J' }, { name: 'x'.repeat(41) }, { name: 'Jardín', icon: '' }]) {
      expect((await send('POST', categoriesUrl, ana.headers, payload)).statusCode).toBe(400);
    }
    expect(
      (await send('PATCH', `${categoriesUrl}/${cocina!.id}`, ana.headers, {})).statusCode,
    ).toBe(400);
  });

  it('una categoría de otra familia no se encuentra', async () => {
    const { ana, categoriesUrl } = await familyOfAna();
    const otra = await familyOfAna();
    const [ajena] = await categoriesOf(otra.catalogUrl, otra.ana.headers);

    for (const res of [
      await send('PATCH', `${categoriesUrl}/${ajena!.id}`, ana.headers, { name: 'Mía' }),
      await send('DELETE', `${categoriesUrl}/${ajena!.id}`, ana.headers),
    ]) {
      expect(res.statusCode).toBe(422);
      expect(json<ApiError>(res).code).toBe('category_not_found');
    }
  });

  it('permisos: como las tareas (admin, o adulto si la familia lo permite)', async () => {
    const { family, categoriesUrl } = await familyOfAna();
    const beto = await join(family.id, 'adult');
    const mateo = await join(family.id, 'child');

    for (const user of [beto, mateo]) {
      const res = await send('POST', categoriesUrl, user.headers, { name: 'Jardín' });
      expect(res.statusCode).toBe(403);
      expect(json<ApiError>(res).code).toBe('cannot_manage_catalog');
    }

    await db
      .update(families)
      .set({ settings: { ...DEFAULT_FAMILY_SETTINGS, adultsCanManageCatalog: true } })
      .where(eq(families.id, family.id));
    expect((await send('POST', categoriesUrl, beto.headers, { name: 'Jardín' })).statusCode).toBe(
      201,
    );
    expect((await send('POST', categoriesUrl, mateo.headers, { name: 'Patio' })).statusCode).toBe(
      403,
    );

    const stranger = await signUp('Zoe');
    const res = await send('POST', categoriesUrl, stranger.headers, { name: 'Patio' });
    expect(json<ApiError>(res).code).toBe('family_not_found');
  });

  it('concurrencia: una tarea que entra a la categoría mientras se quita la conserva', async () => {
    const { ana, family, catalogUrl, categoriesUrl } = await familyOfAna();
    const jardin = json<CatalogCategory>(
      await send('POST', categoriesUrl, ana.headers, { name: 'Jardín' }),
    );

    // El test guarda una tarea en la categoría sin confirmarla y lanza la baja. Sin el bloqueo del
    // repositorio, la baja no la contaría, borraría la categoría y la tarea quedaría sin ella.
    let removal!: ReturnType<typeof send>;
    await db.transaction(async (tx) => {
      await tx
        .insert(tasks)
        .values({ familyId: family.id, categoryId: jardin.id, name: 'Podar', points: 5 });
      removal = send('DELETE', `${categoriesUrl}/${jardin.id}`, ana.headers);
      await wait(500);
    });

    const res = await removal;
    expect(res.statusCode).toBe(409);
    expect(json<ApiError>(res).code).toBe('category_has_tasks');
    expect((await categoriesOf(catalogUrl, ana.headers)).some((c) => c.id === jardin.id)).toBe(
      true,
    );
  });

  it('concurrencia: una tarea a una categoría que se quita a la vez responde 422', async () => {
    const { ana, tasksUrl, categoriesUrl } = await familyOfAna();
    const jardin = json<CatalogCategory>(
      await send('POST', categoriesUrl, ana.headers, { name: 'Jardín' }),
    );

    // El test quita la categoría sin confirmarlo: la petición la ve todavía, pero al guardar la
    // clave foránea espera y falla. Sin traducir ese error, sería un 500.
    let creation!: ReturnType<typeof send>;
    await db.transaction(async (tx) => {
      await tx.delete(taskCategories).where(eq(taskCategories.id, jardin.id));
      creation = send('POST', tasksUrl, ana.headers, {
        name: 'Podar',
        points: 5,
        categoryId: jardin.id,
      });
      await wait(500);
    });

    const res = await creation;
    expect(res.statusCode).toBe(422);
    expect(json<ApiError>(res).code).toBe('category_not_found');
  });
});
