import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { FamilyNotFoundError } from '../../../application/errors.js';
import { DEFAULT_FAMILY_SETTINGS, type MemberRole } from '../../../domain/index.js';
import {
  CannotManageCatalogError,
  CategoryNotFoundError,
  TaskNameTakenError,
  TaskNotFoundError,
} from './catalog.errors.js';
import { CatalogService } from './catalog.service.js';
import { InMemoryCatalog, InMemoryCatalogAccess } from './testing/in-memory.js';

const familyId = randomUUID();
const userId = randomUUID();
const memberId = randomUUID();

let access: InMemoryCatalogAccess;
let catalog: InMemoryCatalog;
let service: CatalogService;

beforeEach(() => {
  access = new InMemoryCatalogAccess();
  catalog = new InMemoryCatalog();
  service = new CatalogService(access, catalog);
});

/** El usuario de los tests entra a la familia con ese rol y esos ajustes. */
function joinAs(role: MemberRole, adultsCanManageCatalog = false) {
  access.grant(familyId, userId, {
    actor: { memberId, role },
    settings: { ...DEFAULT_FAMILY_SETTINGS, adultsCanManageCatalog },
  });
}

const newTask = {
  name: 'Bañar al perro',
  categoryId: null,
  points: 6,
  description: null,
  estimatedMinutes: 40,
};

describe('CatalogService', () => {
  describe('ver el catálogo', () => {
    it('ordena las tareas por puntos y nombre, y dice si puede editarlo', async () => {
      joinAs('admin');
      const cocina = catalog.addCategory(familyId, 'Cocina');
      catalog.addTask(familyId, { name: 'Cocinar', points: 8, categoryId: cocina.id });
      catalog.addTask(familyId, { name: 'Sacar la basura', points: 2 });
      catalog.addTask(familyId, { name: 'Barrer', points: 2 });

      const result = await service.get(userId, familyId);

      expect(result.canManage).toBe(true);
      expect(result.categories).toEqual([{ id: cocina.id, name: 'Cocina', icon: null }]);
      expect(result.tasks.map((t) => t.name)).toEqual(['Barrer', 'Sacar la basura', 'Cocinar']);
      expect(result.tasks[2]).toMatchObject({ categoryId: cocina.id, isDefault: true });
    });

    it('las tareas inactivas solo las ve quien puede editar el catálogo', async () => {
      catalog.addTask(familyId, { name: 'Activa' });
      catalog.addTask(familyId, { name: 'Retirada', active: false });

      joinAs('child');
      const child = await service.get(userId, familyId);
      expect(child.canManage).toBe(false);
      expect(child.tasks.map((t) => t.name)).toEqual(['Activa']);

      joinAs('adult', true);
      const adult = await service.get(userId, familyId);
      expect(adult.canManage).toBe(true);
      expect(adult.tasks.map((t) => t.name)).toEqual(['Activa', 'Retirada']);
    });

    it('404 si no es miembro activo de la familia', async () => {
      await expect(service.get(userId, familyId)).rejects.toBeInstanceOf(FamilyNotFoundError);
    });
  });

  describe('crear una tarea', () => {
    it('la crea como propia de la familia, con quien la creó', async () => {
      joinAs('admin');
      const ropa = catalog.addCategory(familyId, 'Ropa');

      const task = await service.createTask(userId, familyId, { ...newTask, categoryId: ropa.id });

      expect(task).toMatchObject({
        name: 'Bañar al perro',
        categoryId: ropa.id,
        points: 6,
        estimatedMinutes: 40,
        isDefault: false,
        active: true,
      });
      expect(catalog.tasks[0]!.createdByMemberId).toBe(memberId);
    });

    it('un adulto solo puede si la familia lo permite; un niño, nunca', async () => {
      joinAs('adult');
      await expect(service.createTask(userId, familyId, newTask)).rejects.toBeInstanceOf(
        CannotManageCatalogError,
      );

      joinAs('child', true);
      await expect(service.createTask(userId, familyId, newTask)).rejects.toBeInstanceOf(
        CannotManageCatalogError,
      );

      joinAs('adult', true);
      await expect(service.createTask(userId, familyId, newTask)).resolves.toMatchObject({
        name: 'Bañar al perro',
      });
    });

    it('rechaza una categoría de otra familia', async () => {
      joinAs('admin');
      const ajena = catalog.addCategory(randomUUID(), 'Cocina');

      await expect(
        service.createTask(userId, familyId, { ...newTask, categoryId: ajena.id }),
      ).rejects.toBeInstanceOf(CategoryNotFoundError);
      expect(catalog.tasks).toHaveLength(0);
    });

    it('no repite nombres, sin distinguir mayúsculas', async () => {
      joinAs('admin');
      catalog.addTask(familyId, { name: 'Bañar al perro' });

      await expect(
        service.createTask(userId, familyId, { ...newTask, name: 'BAÑAR AL PERRO' }),
      ).rejects.toBeInstanceOf(TaskNameTakenError);
    });
  });

  describe('editar una tarea', () => {
    it('solo cambia lo que se envía', async () => {
      joinAs('admin');
      const task = catalog.addTask(familyId, { name: 'Barrer', points: 3, estimatedMinutes: 15 });

      const updated = await service.updateTask(userId, familyId, task.id, { points: 4 });

      expect(updated).toMatchObject({ name: 'Barrer', points: 4, estimatedMinutes: 15 });
    });

    it('desactiva y reactiva sin perder la tarea', async () => {
      joinAs('admin');
      const task = catalog.addTask(familyId, { name: 'Barrer' });

      await service.updateTask(userId, familyId, task.id, { active: false });
      expect(catalog.tasks[0]!.active).toBe(false);

      const back = await service.updateTask(userId, familyId, task.id, { active: true });
      expect(back.active).toBe(true);
    });

    it('puede dejarla sin categoría o moverla a otra de la familia', async () => {
      joinAs('admin');
      const cocina = catalog.addCategory(familyId, 'Cocina');
      const otros = catalog.addCategory(familyId, 'Otros');
      const task = catalog.addTask(familyId, { name: 'Regar', categoryId: cocina.id });

      const moved = await service.updateTask(userId, familyId, task.id, { categoryId: otros.id });
      expect(moved.categoryId).toBe(otros.id);

      const none = await service.updateTask(userId, familyId, task.id, { categoryId: null });
      expect(none.categoryId).toBeNull();
    });

    it('conserva su propio nombre, pero no puede tomar el de otra', async () => {
      joinAs('admin');
      const barrer = catalog.addTask(familyId, { name: 'Barrer' });
      catalog.addTask(familyId, { name: 'Trapear' });

      await expect(
        service.updateTask(userId, familyId, barrer.id, { name: 'barrer' }),
      ).resolves.toMatchObject({ name: 'barrer' });
      await expect(
        service.updateTask(userId, familyId, barrer.id, { name: 'Trapear' }),
      ).rejects.toBeInstanceOf(TaskNameTakenError);
    });

    it('404 si la tarea es de otra familia; 403 si no puede editar', async () => {
      joinAs('admin');
      const ajena = catalog.addTask(randomUUID(), { name: 'Barrer' });
      await expect(
        service.updateTask(userId, familyId, ajena.id, { points: 5 }),
      ).rejects.toBeInstanceOf(TaskNotFoundError);

      joinAs('child');
      const propia = catalog.addTask(familyId, { name: 'Barrer' });
      await expect(
        service.updateTask(userId, familyId, propia.id, { points: 5 }),
      ).rejects.toBeInstanceOf(CannotManageCatalogError);
    });
  });
});
