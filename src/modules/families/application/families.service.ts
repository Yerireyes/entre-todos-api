import { Injectable } from '@nestjs/common';
import type {
  CreateFamilyBody,
  CreateMemberBody,
  Family,
  FamilyMember,
  FamilySummary,
  UpdateMemberBody,
} from '../../../contracts/index.js';
import {
  canManageFamily,
  checkMemberChange,
  compareMembers,
  DEFAULT_CAPACITY_BY_ROLE,
  FOUNDER_DEFAULTS,
  memberOfUser,
  pickMemberColor,
  type MemberChangeViolation,
} from '../../../domain/index.js';
import {
  AccountNotFoundError,
  AdminRequiresAccountError,
  FamilyNotFoundError,
  LastAdminError,
  MemberNotFoundError,
  NotFamilyAdminError,
} from './families.errors.js';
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
      { userId, displayName, ...FOUNDER_DEFAULTS, color: pickMemberColor([]) },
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

  /** Da de alta un miembro sin cuenta. Solo para admins. */
  async addMember(userId: string, familyId: string, body: CreateMemberBody): Promise<FamilyMember> {
    const family = await this.familyManagedBy(userId, familyId);
    const usedColors = family.members.filter((m) => m.active).map((m) => m.color);

    const member = await this.families.addMember(familyId, {
      displayName: body.displayName,
      role: body.role,
      capacityPercent: body.capacityPercent ?? DEFAULT_CAPACITY_BY_ROLE[body.role],
      targetPoints: body.targetPoints,
      color: body.color ?? pickMemberColor(usedColors),
    });
    return toMember(member, userId);
  }

  /**
   * Edita un miembro, también para darlo de baja o reactivarlo. Solo para admins, y sin dejar
   * nunca la familia sin un admin activo con cuenta.
   */
  async updateMember(
    userId: string,
    familyId: string,
    memberId: string,
    body: UpdateMemberBody,
  ): Promise<FamilyMember> {
    await this.familyManagedBy(userId, familyId);

    const updated = await this.families.updateMember(familyId, memberId, body, (members) => {
      // Se repite con los miembros ya bloqueados: entre la primera comprobación y esta, otro
      // admin pudo quitarle el rol a quien hace el cambio.
      assertCanManage(memberOfUser(members, userId));
      const violation = checkMemberChange(members, memberId, body);
      if (violation) throw violationError(violation);
    });
    if (!updated) throw new MemberNotFoundError();
    return toMember(updated, userId);
  }

  /** La familia, si el usuario es uno de sus admins. 404 si no es miembro; 403 si no es admin. */
  private async familyManagedBy(userId: string, familyId: string): Promise<FamilyWithMembers> {
    const family = await this.families.findWithMembers(familyId);
    const actor = family && memberOfUser(family.members, userId);
    if (!family || !actor) throw new FamilyNotFoundError();
    assertCanManage(actor);
    return family;
  }
}

function assertCanManage(actor: MemberRecord | null): void {
  if (!actor) throw new FamilyNotFoundError();
  if (!canManageFamily({ memberId: actor.id, role: actor.role })) throw new NotFamilyAdminError();
}

function violationError(violation: MemberChangeViolation): Error {
  return violation === 'last_admin' ? new LastAdminError() : new AdminRequiresAccountError();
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
