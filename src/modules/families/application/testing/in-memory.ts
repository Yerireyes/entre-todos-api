/**
 * Dobles en memoria de los puertos del módulo, para los tests unitarios de los servicios.
 * Esta carpeta no entra en el build (tsconfig.build.json la excluye).
 */
import { randomUUID } from 'node:crypto';
import { DEFAULT_FAMILY_SETTINGS } from '../../../../domain/index.js';
import { Clock } from '../../../../infrastructure/time/clock.js';
import {
  AccountsReader,
  FamiliesRepository,
  InvitesRepository,
  UserAlreadyInFamilyError,
  type FamilyPatch,
  type FamilyRecord,
  type FamilyWithMembers,
  type InviteAcceptanceGuard,
  type MemberPatch,
  type MemberRecord,
  type MembersGuard,
  type NewFamily,
  type NewFounder,
  type NewInvite,
  type NewMember,
} from '../ports.js';

export class InMemoryFamilies extends FamiliesRepository {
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
      periodAnchor: null,
      periodsSince: null,
      pendingChange: null,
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

  async updateFamily(familyId: string, decide: (current: FamilyRecord) => FamilyPatch) {
    const family = this.rows.find((f) => f.id === familyId);
    if (!family) return null;
    const { members: _, ...record } = structuredClone(family);
    for (const [key, value] of Object.entries(decide(record))) {
      if (value !== undefined) Object.assign(family, { [key]: value });
    }
    return structuredClone(family);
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

export class InMemoryAccounts extends AccountsReader {
  names = new Map<string, string>();
  async findName(userId: string) {
    return this.names.get(userId) ?? null;
  }
}

interface StoredInvite extends NewInvite {
  id: string;
  acceptedAt: Date | null;
  acceptedByUserId: string | null;
}

export class InMemoryInvites extends InvitesRepository {
  rows: StoredInvite[] = [];

  constructor(private readonly families: InMemoryFamilies) {
    super();
  }

  async replacePending(invite: NewInvite) {
    this.rows = this.rows.filter((i) => i.memberId !== invite.memberId || i.acceptedAt !== null);
    this.rows.push({ ...invite, id: randomUUID(), acceptedAt: null, acceptedByUserId: null });
  }

  async findByTokenHash(tokenHash: string) {
    const invite = this.rows.find((i) => i.tokenHash === tokenHash);
    return invite ? this.toRecord(invite) : null;
  }

  async accept(inviteId: string, userId: string, now: Date, guard: InviteAcceptanceGuard) {
    const invite = this.rows.find((i) => i.id === inviteId);
    if (!invite) return null;
    const { family, member } = this.locate(invite.memberId);
    guard({
      ...this.toRecord(invite),
      userAlreadyInFamily: family.members.some((m) => m.userId === userId),
    });
    if (family.members.some((m) => m.userId === userId)) throw new UserAlreadyInFamilyError();
    member.userId = userId;
    invite.acceptedAt = now;
    invite.acceptedByUserId = userId;
    return { familyId: family.id };
  }

  private locate(memberId: string) {
    for (const family of this.families.rows) {
      const member = family.members.find((m) => m.id === memberId);
      if (member) return { family, member };
    }
    throw new Error(`Miembro ${memberId} inexistente`);
  }

  private toRecord(invite: StoredInvite) {
    const { family, member } = this.locate(invite.memberId);
    return {
      id: invite.id,
      expiresAt: invite.expiresAt,
      acceptedAt: invite.acceptedAt,
      familyId: family.id,
      familyName: family.name,
      member: {
        id: member.id,
        userId: member.userId,
        active: member.active,
        displayName: member.displayName,
      },
    };
  }
}

/** Reloj fijo que avanza solo cuando el test lo pide. */
export class FixedClock extends Clock {
  current = new Date('2026-12-15T12:00:00Z');
  now() {
    return new Date(this.current);
  }
  advance(ms: number) {
    this.current = new Date(this.current.getTime() + ms);
  }
}
