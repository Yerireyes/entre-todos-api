import { Injectable } from '@nestjs/common';
import type {
  CreateFamilyBody,
  Family,
  FamilyMember,
  FamilySummary,
} from '../../../contracts/index.js';
import { compareMembers, FOUNDER_DEFAULTS, memberOfUser } from '../../../domain/index.js';
import { AccountNotFoundError, FamilyNotFoundError } from './families.errors.js';
import {
  AccountsReader,
  FamiliesRepository,
  type FamilyWithMembers,
  type MemberRecord,
} from './ports.js';

@Injectable()
export class FamiliesService {
  constructor(
    private readonly families: FamiliesRepository,
    private readonly accounts: AccountsReader,
  ) {}

  /** Crea una familia con el catálogo base; quien la crea queda como su primer admin. */
  async create(userId: string, body: CreateFamilyBody): Promise<Family> {
    const displayName = await this.accounts.findName(userId);
    if (displayName === null) throw new AccountNotFoundError();

    const family = await this.families.create(
      { ...body, createdByUserId: userId },
      { userId, displayName, ...FOUNDER_DEFAULTS },
    );
    return toFamily(family, userId);
  }

  async listMine(userId: string): Promise<FamilySummary[]> {
    const memberships = await this.families.listMemberships(userId);
    return memberships.map((m) => ({
      id: m.familyId,
      name: m.familyName,
      myMemberId: m.memberId,
      myRole: m.role,
    }));
  }

  /** @throws FamilyNotFoundError si no existe o el usuario no es miembro activo. */
  async get(userId: string, familyId: string): Promise<Family> {
    const family = await this.families.findWithMembers(familyId);
    if (!family || !memberOfUser(family.members, userId)) throw new FamilyNotFoundError();
    return toFamily(family, userId);
  }
}

function toFamily(family: FamilyWithMembers, userId: string): Family {
  return {
    id: family.id,
    name: family.name,
    timezone: family.timezone,
    weekStartsOn: family.weekStartsOn,
    periodType: family.periodType,
    targetPoints: family.targetPoints,
    settings: {
      childLogsRequireApproval: family.settings.childLogsRequireApproval,
      adultsCanManageCatalog: family.settings.adultsCanManageCatalog,
    },
    createdAt: family.createdAt.toISOString(),
    members: family.members.toSorted(compareMembers).map((member) => toMember(member, userId)),
  };
}

function toMember(member: MemberRecord, userId: string): FamilyMember {
  return {
    id: member.id,
    displayName: member.displayName,
    role: member.role,
    capacityPercent: member.capacityPercent,
    targetPoints: member.targetPoints,
    color: member.color,
    avatarUrl: member.avatarUrl,
    // Nunca se expone el userId: basta con saber si tiene cuenta y si es el de la sesión.
    hasAccount: member.userId !== null,
    isMe: member.userId === userId,
    active: member.active,
  };
}
