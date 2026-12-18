import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { FamilyNotFoundError, NotFamilyAdminError } from '../../../application/errors.js';
import { DEFAULT_FAMILY_SETTINGS, type MemberRole } from '../../../domain/index.js';
import {
  InvalidPenaltyRuleError,
  PenaltyNameTakenError,
  PenaltyNotFoundError,
  PenaltyRuleNotFoundError,
} from './penalty-catalog.errors.js';
import { PenaltyCatalogService } from './penalty-catalog.service.js';
import { InMemoryFamilyContexts, InMemoryPenaltyCatalog } from './testing/in-memory.js';

const familyId = randomUUID();
const users = { ana: randomUUID(), beto: randomUUID() };

let families: InMemoryFamilyContexts;
let catalog: InMemoryPenaltyCatalog;
let service: PenaltyCatalogService;

function grant(userId: string, role: MemberRole) {
  families.grant(familyId, userId, {
    actor: { memberId: randomUUID(), role },
    settings: { ...DEFAULT_FAMILY_SETTINGS },
    targetPoints: 40,
    periodType: 'weekly',
    timezone: 'America/Lima',
    weekStartsOn: 1,
    periodAnchor: null,
    periodsSince: null,
    pendingChange: null,
    createdAt: new Date('2026-11-01T00:00:00Z'),
  });
}

beforeEach(() => {
  families = new InMemoryFamilyContexts();
  catalog = new InMemoryPenaltyCatalog();
  service = new PenaltyCatalogService(families, catalog);
  grant(users.ana, 'admin');
  grant(users.beto, 'adult');
});

const twoOfFour = {
  name: 'Dos de cuatro',
  mode: 'window' as const,
  missesRequired: 2,
  windowPeriods: 4,
  penaltyId: null,
};

describe('PenaltyCatalogService', () => {
  describe('penitencias', () => {
    it('cualquier miembro ve todas, activas e inactivas', async () => {
      catalog.addPenalty(familyId, { name: 'Sin postre' });
      catalog.addPenalty(familyId, { name: 'Día sin pantallas', active: false });
      catalog.addPenalty(randomUUID(), { name: 'Ajena' });

      const { penalties } = await service.listPenalties(users.beto, familyId);

      expect(penalties.map((p) => [p.name, p.active])).toEqual([
        ['Sin postre', true],
        ['Día sin pantallas', false],
      ]);
    });

    it('un admin crea una propia y la edita, también para desactivarla', async () => {
      const created = await service.createPenalty(users.ana, familyId, {
        name: 'Lavar el coche',
        description: 'Por dentro y por fuera',
      });
      expect(created).toEqual({
        id: expect.any(String),
        name: 'Lavar el coche',
        description: 'Por dentro y por fuera',
        isDefault: false,
        active: true,
      });

      const updated = await service.updatePenalty(users.ana, familyId, created.id, {
        description: null,
        active: false,
      });
      expect(updated).toMatchObject({ name: 'Lavar el coche', description: null, active: false });
    });

    it('no repite nombres, sin distinguir mayúsculas', async () => {
      catalog.addPenalty(familyId, { name: 'Sin postre' });
      const other = catalog.addPenalty(familyId, { name: 'Día sin pantallas' });

      await expect(
        service.createPenalty(users.ana, familyId, { name: 'SIN POSTRE', description: null }),
      ).rejects.toBeInstanceOf(PenaltyNameTakenError);
      await expect(
        service.updatePenalty(users.ana, familyId, other.id, { name: 'sin postre' }),
      ).rejects.toBeInstanceOf(PenaltyNameTakenError);
    });

    it('404 si es de otra familia', async () => {
      const ajena = catalog.addPenalty(randomUUID(), { name: 'Ajena' });

      await expect(
        service.updatePenalty(users.ana, familyId, ajena.id, { active: false }),
      ).rejects.toBeInstanceOf(PenaltyNotFoundError);
    });
  });

  describe('reglas', () => {
    it('cualquier miembro las ve, con su penitencia fija y si sigue activa', async () => {
      const retirada = catalog.addPenalty(familyId, { name: 'Sin postre', active: false });
      catalog.addRule(familyId, { name: 'Dos seguidas' });
      catalog.addRule(familyId, { name: 'Tres seguidas', penaltyId: retirada.id });

      const { rules } = await service.listRules(users.beto, familyId);

      expect(rules.map((r) => [r.name, r.penalty])).toEqual([
        ['Dos seguidas', null],
        ['Tres seguidas', { id: retirada.id, name: 'Sin postre', active: false }],
      ]);
    });

    it('un admin crea una regla, con una penitencia fija de la familia', async () => {
      const postre = catalog.addPenalty(familyId, { name: 'Sin postre' });

      const rule = await service.createRule(users.ana, familyId, {
        ...twoOfFour,
        penaltyId: postre.id,
      });

      expect(rule).toEqual({
        id: expect.any(String),
        name: 'Dos de cuatro',
        mode: 'window',
        missesRequired: 2,
        windowPeriods: 4,
        penalty: { id: postre.id, name: 'Sin postre', active: true },
        active: true,
      });
    });

    it('rechaza una penitencia de otra familia', async () => {
      const ajena = catalog.addPenalty(randomUUID(), { name: 'Ajena' });
      const rule = catalog.addRule(familyId);

      await expect(
        service.createRule(users.ana, familyId, { ...twoOfFour, penaltyId: ajena.id }),
      ).rejects.toBeInstanceOf(PenaltyNotFoundError);
      await expect(
        service.updateRule(users.ana, familyId, rule.id, { penaltyId: ajena.id }),
      ).rejects.toBeInstanceOf(PenaltyNotFoundError);
    });

    it('edita solo lo que se envía; al pasar a consecutiva se quita la ventana', async () => {
      const rule = catalog.addRule(familyId, { ...twoOfFour });

      expect(
        await service.updateRule(users.ana, familyId, rule.id, { name: 'Renombrada' }),
      ).toMatchObject({ name: 'Renombrada', mode: 'window', windowPeriods: 4 });

      expect(
        await service.updateRule(users.ana, familyId, rule.id, { mode: 'consecutive' }),
      ).toMatchObject({ mode: 'consecutive', missesRequired: 2, windowPeriods: null });

      expect(
        await service.updateRule(users.ana, familyId, rule.id, { active: false, penaltyId: null }),
      ).toMatchObject({ active: false, penalty: null });
    });

    it('422 si el cambio deja una combinación imposible, sin guardar nada', async () => {
      const rule = catalog.addRule(familyId, { ...twoOfFour });

      for (const change of [
        { missesRequired: 5 },
        { mode: 'consecutive' as const, windowPeriods: 4 },
        { windowPeriods: null },
      ]) {
        await expect(
          service.updateRule(users.ana, familyId, rule.id, { name: 'Otra', ...change }),
        ).rejects.toBeInstanceOf(InvalidPenaltyRuleError);
      }
      const [stored] = (await service.listRules(users.ana, familyId)).rules;
      expect(stored).toMatchObject({ name: 'Dos de cuatro', missesRequired: 2, windowPeriods: 4 });
    });

    it('404 si la regla es de otra familia', async () => {
      const ajena = catalog.addRule(randomUUID());

      await expect(
        service.updateRule(users.ana, familyId, ajena.id, { active: false }),
      ).rejects.toBeInstanceOf(PenaltyRuleNotFoundError);
    });
  });

  it('solo un admin cambia penitencias y reglas; quien no es miembro no ve nada', async () => {
    const penalty = catalog.addPenalty(familyId, { name: 'Sin postre' });
    const rule = catalog.addRule(familyId);
    const changes = [
      () => service.createPenalty(users.beto, familyId, { name: 'Otra', description: null }),
      () => service.updatePenalty(users.beto, familyId, penalty.id, { active: false }),
      () => service.createRule(users.beto, familyId, twoOfFour),
      () => service.updateRule(users.beto, familyId, rule.id, { active: false }),
    ];
    for (const change of changes) {
      await expect(change()).rejects.toBeInstanceOf(NotFamilyAdminError);
    }

    const stranger = randomUUID();
    await expect(service.listPenalties(stranger, familyId)).rejects.toBeInstanceOf(
      FamilyNotFoundError,
    );
    await expect(service.listRules(stranger, familyId)).rejects.toBeInstanceOf(FamilyNotFoundError);
  });
});
