import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  FamilyNotFoundError,
  MemberNotFoundError,
  NotFamilyAdminError,
} from '../../../application/errors.js';
import { DEFAULT_FAMILY_SETTINGS, MEMBER_COLORS } from '../../../domain/index.js';
import {
  AccountNotFoundError,
  AdminRequiresAccountError,
  LastAdminError,
  PeriodChangeInProgressError,
} from './families.errors.js';
import { FamiliesService } from './families.service.js';
import { FixedClock, InMemoryAccounts, InMemoryFamilies } from './testing/in-memory.js';

// ─── Tests ───────────────────────────────────────────────────────────────────

const body = {
  name: 'Casa Reyes',
  timezone: 'America/Lima',
  weekStartsOn: 1,
  periodType: 'weekly' as const,
  targetPoints: null,
};

let families: InMemoryFamilies;
let accounts: InMemoryAccounts;
let clock: FixedClock;
let service: FamiliesService;
const ana = randomUUID();
const beto = randomUUID();

beforeEach(() => {
  families = new InMemoryFamilies();
  accounts = new InMemoryAccounts();
  accounts.names.set(ana, 'Ana');
  accounts.names.set(beto, 'Beto');
  clock = new FixedClock();
  service = new FamiliesService(families, accounts, clock);
});

/** Añade a Beto como miembro con cuenta y el rol indicado. */
function joinBeto(role: 'admin' | 'adult' | 'child') {
  const member = families.member({ displayName: 'Beto', role, userId: beto });
  families.rows[0]!.members.push(member);
  return member;
}

describe('FamiliesService', () => {
  it('crear: quien crea la familia queda como admin con el nombre de su cuenta', async () => {
    const family = await service.create(ana, body);

    expect(family).toMatchObject({
      name: 'Casa Reyes',
      timezone: 'America/Lima',
      settings: DEFAULT_FAMILY_SETTINGS,
    });
    expect(family.members).toEqual([
      expect.objectContaining({
        displayName: 'Ana',
        role: 'admin',
        capacityPercent: 100,
        hasAccount: true,
        isMe: true,
      }),
    ]);
    expect(family.members[0]).not.toHaveProperty('userId');
  });

  it('crear: rechaza una cuenta que ya no existe', async () => {
    await expect(service.create(randomUUID(), body)).rejects.toBeInstanceOf(AccountNotFoundError);
    expect(families.rows).toHaveLength(0);
  });

  it('mis familias: vacía al principio; después, una por cada familia con mi rol', async () => {
    expect(await service.listMine(ana)).toEqual([]);

    const casa = await service.create(ana, body);
    const playa = await service.create(ana, { ...body, name: 'Casa de la playa' });

    expect(await service.listMine(ana)).toEqual([
      { id: casa.id, name: 'Casa Reyes', myMemberId: casa.members[0]!.id, myRole: 'admin' },
      {
        id: playa.id,
        name: 'Casa de la playa',
        myMemberId: playa.members[0]!.id,
        myRole: 'admin',
      },
    ]);
    expect(await service.listMine(beto)).toEqual([]);
  });

  it('detalle: marca mi miembro y ordena por rol', async () => {
    const created = await service.create(ana, body);
    const row = families.rows[0]!;
    row.members.push(
      families.member({ displayName: 'Mateo', role: 'child', capacityPercent: 40 }),
      families.member({ displayName: 'Beto', role: 'adult', userId: beto }),
    );

    const seenByBeto = await service.get(beto, created.id);

    expect(seenByBeto.members.map((m) => [m.displayName, m.isMe, m.hasAccount])).toEqual([
      ['Ana', false, true],
      ['Beto', true, true],
      ['Mateo', false, false],
    ]);
  });

  it('detalle: 404 si no soy miembro, si me dieron de baja o si no existe', async () => {
    const created = await service.create(ana, body);
    await expect(service.get(beto, created.id)).rejects.toBeInstanceOf(FamilyNotFoundError);

    families.rows[0]!.members.push(
      families.member({ displayName: 'Beto', role: 'adult', userId: beto, active: false }),
    );
    await expect(service.get(beto, created.id)).rejects.toBeInstanceOf(FamilyNotFoundError);

    await expect(service.get(ana, randomUUID())).rejects.toBeInstanceOf(FamilyNotFoundError);
  });

  describe('miembros', () => {
    let familyId: string;
    let anaMemberId: string;

    beforeEach(async () => {
      const family = await service.create(ana, body);
      familyId = family.id;
      anaMemberId = family.members[0]!.id;
    });

    it('alta: capacidad según el rol y color libre de la paleta', async () => {
      const mateo = await service.addMember(ana, familyId, {
        displayName: 'Mateo',
        role: 'child',
        targetPoints: null,
      });
      const papa = await service.addMember(ana, familyId, {
        displayName: 'Papá',
        role: 'adult',
        capacityPercent: 80,
        targetPoints: 50,
        color: '#123456',
      });

      expect(mateo).toMatchObject({
        displayName: 'Mateo',
        role: 'child',
        capacityPercent: 40,
        color: MEMBER_COLORS[1], // el primero ya es de Ana, la fundadora
        hasAccount: false,
        isMe: false,
        active: true,
      });
      expect(papa).toMatchObject({ capacityPercent: 80, targetPoints: 50, color: '#123456' });
      expect((await service.get(ana, familyId)).members).toHaveLength(3);
    });

    it('alta: 403 si no soy admin y 404 si no soy miembro', async () => {
      const member = { displayName: 'X', role: 'adult' as const, targetPoints: null };

      await expect(service.addMember(beto, familyId, member)).rejects.toBeInstanceOf(
        FamilyNotFoundError,
      );
      joinBeto('adult');
      await expect(service.addMember(beto, familyId, member)).rejects.toBeInstanceOf(
        NotFamilyAdminError,
      );
    });

    it('editar: cambia solo lo enviado', async () => {
      const mateo = await service.addMember(ana, familyId, {
        displayName: 'Mateo',
        role: 'child',
        targetPoints: null,
      });

      const updated = await service.updateMember(ana, familyId, mateo.id, {
        capacityPercent: 60,
        color: null,
      });

      expect(updated).toMatchObject({
        displayName: 'Mateo',
        role: 'child',
        capacityPercent: 60,
        color: null,
      });
    });

    it('editar: baja y reactivación', async () => {
      const mateo = await service.addMember(ana, familyId, {
        displayName: 'Mateo',
        role: 'child',
        targetPoints: null,
      });

      expect(await service.updateMember(ana, familyId, mateo.id, { active: false })).toMatchObject({
        active: false,
      });
      expect(await service.updateMember(ana, familyId, mateo.id, { active: true })).toMatchObject({
        active: true,
      });
    });

    it('editar: un miembro sin cuenta no puede ser admin', async () => {
      const mateo = await service.addMember(ana, familyId, {
        displayName: 'Mateo',
        role: 'child',
        targetPoints: null,
      });
      await expect(
        service.updateMember(ana, familyId, mateo.id, { role: 'admin' }),
      ).rejects.toBeInstanceOf(AdminRequiresAccountError);
    });

    it('editar: el último admin no puede dejar de serlo ni darse de baja', async () => {
      await expect(
        service.updateMember(ana, familyId, anaMemberId, { role: 'adult' }),
      ).rejects.toBeInstanceOf(LastAdminError);
      await expect(
        service.updateMember(ana, familyId, anaMemberId, { active: false }),
      ).rejects.toBeInstanceOf(LastAdminError);

      // Con otro admin con cuenta, sí puede.
      const betoMember = joinBeto('adult');
      await service.updateMember(ana, familyId, betoMember.id, { role: 'admin' });
      expect(
        await service.updateMember(ana, familyId, anaMemberId, { role: 'adult' }),
      ).toMatchObject({ role: 'adult', isMe: true });
    });

    it('editar: la regla de admin se comprueba con el estado del momento de guardar', async () => {
      const betoMember = joinBeto('admin');
      // Entre la comprobación inicial y el guardado, Beto le quita el rol a Ana.
      const original = families.updateMember.bind(families);
      families.updateMember = async (fid, mid, patch, guard) => {
        families.rows[0]!.members.find((m) => m.userId === ana)!.role = 'adult';
        return original(fid, mid, patch, guard);
      };

      await expect(
        service.updateMember(ana, familyId, betoMember.id, { role: 'adult' }),
      ).rejects.toBeInstanceOf(NotFamilyAdminError);
    });

    it('editar: 404 si el miembro no es de la familia', async () => {
      await expect(
        service.updateMember(ana, familyId, randomUUID(), { active: false }),
      ).rejects.toBeInstanceOf(MemberNotFoundError);
    });
  });
  describe('editar la familia', () => {
    // FixedClock: martes 15 de diciembre de 2026, 07:00 en Lima → la semana acaba el lunes 21.
    const nextMonday = '2026-12-21T05:00:00.000Z';
    let familyId: string;

    beforeEach(async () => {
      familyId = (await service.create(ana, body)).id;
    });

    it('el nombre y los ajustes cambian al momento, cada clave por separado', async () => {
      const family = await service.update(ana, familyId, {
        name: 'Los Reyes',
        settings: { adultsCanManageCatalog: true },
      });
      expect(family).toMatchObject({
        name: 'Los Reyes',
        settings: { ...DEFAULT_FAMILY_SETTINGS, adultsCanManageCatalog: true },
        pendingChange: null,
      });
    });

    it('la meta y la configuración de periodos quedan programadas para el próximo periodo', async () => {
      const family = await service.update(ana, familyId, { targetPoints: 120, weekStartsOn: 4 });
      expect(family).toMatchObject({
        targetPoints: null,
        weekStartsOn: 1,
        pendingChange: { effectiveFrom: nextMonday, targetPoints: 120, weekStartsOn: 4 },
      });
    });

    it('una segunda edición se combina con lo programado', async () => {
      await service.update(ana, familyId, { targetPoints: 120 });
      const family = await service.update(ana, familyId, { periodType: 'biweekly' });
      expect(family.pendingChange).toEqual({
        effectiveFrom: nextMonday,
        targetPoints: 120,
        periodType: 'biweekly',
      });
    });

    it('cuando el cambio ya está en vigor se muestra aplicado', async () => {
      await service.update(ana, familyId, { targetPoints: 120 });
      clock.current = new Date('2026-12-21T05:30:00Z');
      expect(await service.get(ana, familyId)).toMatchObject({
        targetPoints: 120,
        pendingChange: null,
      });
    });

    it('mientras el worker no aplica el cambio vencido, no se programa otro ni se anula', async () => {
      await service.update(ana, familyId, { targetPoints: 120 });
      clock.current = new Date('2026-12-21T05:30:00Z');

      await expect(service.update(ana, familyId, { targetPoints: 90 })).rejects.toBeInstanceOf(
        PeriodChangeInProgressError,
      );
      await expect(service.cancelPendingChange(ana, familyId)).rejects.toBeInstanceOf(
        PeriodChangeInProgressError,
      );
      // El nombre sí se puede cambiar.
      expect(await service.update(ana, familyId, { name: 'Los Reyes' })).toMatchObject({
        name: 'Los Reyes',
      });
    });

    it('anular el cambio programado deja la configuración como estaba', async () => {
      await service.update(ana, familyId, { targetPoints: 120 });
      await service.cancelPendingChange(ana, familyId);
      expect(await service.get(ana, familyId)).toMatchObject({
        targetPoints: null,
        pendingChange: null,
      });
    });

    it('solo un admin puede editarla', async () => {
      joinBeto('adult');
      await expect(service.update(beto, familyId, { name: 'Otra' })).rejects.toBeInstanceOf(
        NotFamilyAdminError,
      );
      await expect(service.cancelPendingChange(beto, familyId)).rejects.toBeInstanceOf(
        NotFamilyAdminError,
      );
    });

    it('una familia ajena no existe', async () => {
      await expect(service.update(beto, familyId, { name: 'Otra' })).rejects.toBeInstanceOf(
        FamilyNotFoundError,
      );
    });
  });
});
