import { Injectable } from '@nestjs/common';
import { FamilyNotFoundError, MemberNotFoundError } from '../../../application/errors.js';
import type {
  CreateFamilyBody,
  CreateMemberBody,
  Family,
  FamilyMember,
  FamilySummary,
  UpdateFamilyBody,
  UpdateMemberBody,
} from '../../../contracts/index.js';
import {
  applyDueChange,
  checkMemberChange,
  DEFAULT_CAPACITY_BY_ROLE,
  FOUNDER_DEFAULTS,
  memberOfUser,
  pickMemberColor,
  schedulePeriodChange,
  withDueChangeApplied,
  type MemberChangeViolation,
  type PeriodSettingsChange,
  type WeekStartsOn,
} from '../../../domain/index.js';
import { Clock } from '../../../infrastructure/time/clock.js';
import {
  AccountNotFoundError,
  AdminRequiresAccountError,
  LastAdminError,
  PeriodChangeInProgressError,
} from './families.errors.js';
import { assertCanManage, requireFamilyAdmin } from './family-access.js';
import { toFamily, toMember } from './family-mappers.js';
import { AccountsReader, FamiliesRepository } from './ports.js';

@Injectable()
export class FamiliesService {
  constructor(
    private readonly families: FamiliesRepository,
    private readonly accounts: AccountsReader,
    private readonly clock: Clock,
  ) {}

  /** Crea una familia con el catálogo base; quien la crea queda como su primer admin. */
  async create(userId: string, body: CreateFamilyBody): Promise<Family> {
    const displayName = await this.accounts.findName(userId);
    if (displayName === null) throw new AccountNotFoundError();

    const family = await this.families.create(
      { ...body, weekStartsOn: body.weekStartsOn as WeekStartsOn, createdByUserId: userId },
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
    // Si un cambio programado ya está en vigor pero el worker aún no lo aplicó, se muestra aplicado.
    return toFamily(withDueChangeApplied(family, this.clock.now()), userId);
  }

  /**
   * Edita la familia. Solo para admins. El nombre y los ajustes cambian al momento; la meta y
   * la configuración de los periodos quedan programadas para el próximo periodo, de modo que el
   * periodo en curso (y el que espera a que el worker lo cierre) conserva sus reglas.
   */
  async update(userId: string, familyId: string, body: UpdateFamilyBody): Promise<Family> {
    await requireFamilyAdmin(this.families, userId, familyId);
    const now = this.clock.now();
    const requested = periodChangeOf(body);

    const updated = await this.families.updateFamily(familyId, (current) => {
      // Con la familia ya bloqueada: lo nuevo se combina con lo que otro admin pudo programar
      // entretanto. Un cambio vencido solo lo aplica el worker, tras cerrar el periodo anterior
      // con sus reglas; hasta entonces no se puede programar otro.
      if (requested && applyDueChange(current, now)) throw new PeriodChangeInProgressError();
      return {
        name: body.name,
        settings: body.settings ? { ...current.settings, ...body.settings } : undefined,
        pendingChange: requested ? schedulePeriodChange(current, requested, now) : undefined,
      };
    });
    if (!updated) throw new FamilyNotFoundError();
    return toFamily(withDueChangeApplied(updated, now), userId);
  }

  /** Anula el cambio programado. Solo para admins, y mientras no esté ya en vigor. */
  async cancelPendingChange(userId: string, familyId: string): Promise<void> {
    await requireFamilyAdmin(this.families, userId, familyId);
    const now = this.clock.now();
    const updated = await this.families.updateFamily(familyId, (current) => {
      if (applyDueChange(current, now)) throw new PeriodChangeInProgressError();
      return { pendingChange: null };
    });
    if (!updated) throw new FamilyNotFoundError();
  }

  /** Da de alta un miembro sin cuenta. Solo para admins. */
  async addMember(userId: string, familyId: string, body: CreateMemberBody): Promise<FamilyMember> {
    const { family } = await requireFamilyAdmin(this.families, userId, familyId);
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
    await requireFamilyAdmin(this.families, userId, familyId);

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
}

/** Lo que el cuerpo pide cambiar en los periodos, o `null` si no toca ninguno. */
function periodChangeOf(body: UpdateFamilyBody): PeriodSettingsChange | null {
  const change: PeriodSettingsChange = {};
  if (body.timezone !== undefined) change.timezone = body.timezone;
  if (body.weekStartsOn !== undefined) change.weekStartsOn = body.weekStartsOn as WeekStartsOn;
  if (body.periodType !== undefined) change.periodType = body.periodType;
  if (body.targetPoints !== undefined) change.targetPoints = body.targetPoints;
  return Object.keys(change).length > 0 ? change : null;
}

function violationError(violation: MemberChangeViolation): Error {
  return violation === 'last_admin' ? new LastAdminError() : new AdminRequiresAccountError();
}
