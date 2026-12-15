import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_FAMILY_SETTINGS } from '../../../domain/index.js';
import { AccountNotFoundError, FamilyNotFoundError } from './families.errors.js';
import { FamiliesService } from './families.service.js';
import {
  AccountsReader,
  FamiliesRepository,
  type FamilyWithMembers,
  type MemberRecord,
  type NewFamily,
  type NewFounder,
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

  /** Añade un miembro directamente, para preparar escenarios. */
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
});
