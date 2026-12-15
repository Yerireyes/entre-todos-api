import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_FAMILY_SETTINGS, MEMBER_COLORS } from '../../../domain/index.js';
import {
  AccountNotFoundError,
  AdminRequiresAccountError,
  FamilyNotFoundError,
  LastAdminError,
  MemberNotFoundError,
  NotFamilyAdminError,
} from './families.errors.js';
import { FamiliesService } from './families.service.js';
import {
  AccountsReader,
  FamiliesRepository,
  type FamilyWithMembers,
  type MemberPatch,
  type MemberRecord,
  type MembersGuard,
  type NewFamily,
  type NewFounder,
  type NewMember,
} from './ports.js';

// ─── Dobles en memoria ───────────────────────────────────────────────────────

class InMemoryFamilies extends FamiliesRepository {
  rows: FamilyWithMembers[] = [];
  private clock = Date.UTC(2026, 11, 1);

  private tick(): Date {
    this.clock += 60_000;
    return new Date(this.clock);
  }

  async create(family: NewFamily, founder: NewFounder) {
    const { createdByUserId: _, ...data } = family;
    const createdAt = this.tick();
    const row: FamilyWithMembers = {
      ...data,
      id: randomUUID(),
      settings: { ...DEFAULT_FAMILY_SETTINGS },
      createdAt,
      members: [],
    };
    row.members.push(this.member({ ...founder, createdAt }));
    this.rows.push(row);
    return structuredClone(row);
  }

  async findWithMembers(familyId: string) {
    const row = this.rows.find((f) => f.id === familyId);
    return row ? structuredClone(row) : null;
  }

  async listMemberships(userId: string) {
    return this.rows.flatMap((family) =>
      family.members
        .filter((m) => m.userId === userId && m.active)
        .map((m) => ({
          familyId: family.id,
          familyName: family.name,
          memberId: m.id,
          role: m.role,
        })),
    );
  }

  async addMember(familyId: string, data: NewMember) {
    const member = this.member(data);
    this.rows.find((f) => f.id === familyId)!.members.push(member);
    return structuredClone(member);
  }

  async updateMember(familyId: string, memberId: string, patch: MemberPatch, guard: MembersGuard) {
    const family = this.rows.find((f) => f.id === familyId);
    const member = family?.members.find((m) => m.id === memberId);
    if (!family || !member) return null;
    guard(structuredClone(family.members));
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) Object.assign(member, { [key]: value });
    }
    return structuredClone(member);
  }

  /** Crea un miembro sin guardarlo, para preparar escenarios. */
  member(data: Partial<MemberRecord> & Pick<MemberRecord, 'displayName' | 'role'>): MemberRecord {
    return {
      id: randomUUID(),
      userId: null,
      capacityPercent: 100,
      targetPoints: null,
      color: null,
      avatarUrl: null,
      active: true,
      createdAt: this.tick(),
      ...data,
    };
  }
}

class InMemoryAccounts extends AccountsReader {
  names = new Map<string, string>();
  async findName(userId: string) {
    return this.names.get(userId) ?? null;
  }
}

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
let service: FamiliesService;
const ana = randomUUID();
const beto = randomUUID();

beforeEach(() => {
  families = new InMemoryFamilies();
  accounts = new InMemoryAccounts();
  accounts.names.set(ana, 'Ana');
  accounts.names.set(beto, 'Beto');
  service = new FamiliesService(families, accounts);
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
});
