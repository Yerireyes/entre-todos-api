import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { insertDefaultCatalog } from '../../../infrastructure/database/catalog.js';
import type { Database, DbExecutor } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { definedOnly } from '../../../infrastructure/database/patch.js';
import {
  fromStoredPendingChange,
  toStoredPendingChange,
} from '../../../infrastructure/database/pending-period-change.js';
import { asSystem } from '../../../infrastructure/database/request-context.js';
import { families, members } from '../../../infrastructure/database/schema.js';
import type { WeekStartsOn } from '../../../domain/index.js';
import {
  FamiliesRepository,
  type FamilyPatch,
  type FamilyRecord,
  type FamilyWithMembers,
  type MemberPatch,
  type MemberRecord,
  type MembersGuard,
  type MembershipRecord,
  type NewFamily,
  type NewFounder,
  type NewMember,
} from '../application/ports.js';

const familyColumns = {
  id: families.id,
  name: families.name,
  timezone: families.timezone,
  weekStartsOn: families.weekStartsOn,
  periodType: families.periodType,
  targetPoints: families.targetPoints,
  settings: families.settings,
  periodAnchor: families.periodAnchor,
  periodsSince: families.periodsSince,
  pendingChange: families.pendingChange,
  createdAt: families.createdAt,
};

type FamilyRow = Pick<typeof families.$inferSelect, keyof typeof familyColumns>;

function toFamilyRecord(row: FamilyRow): FamilyRecord {
  return {
    ...row,
    weekStartsOn: row.weekStartsOn as WeekStartsOn,
    pendingChange: fromStoredPendingChange(row.pendingChange),
  };
}

const memberColumns = {
  id: members.id,
  userId: members.userId,
  displayName: members.displayName,
  role: members.role,
  capacityPercent: members.capacityPercent,
  targetPoints: members.targetPoints,
  color: members.color,
  avatarUrl: members.avatarUrl,
  active: members.active,
  createdAt: members.createdAt,
};

@Injectable()
export class DrizzleFamiliesRepository extends FamiliesRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  create(family: NewFamily, founder: NewFounder): Promise<FamilyWithMembers> {
    // Sin RLS: la familia no es visible para nadie hasta que existe su fundador, así que ni
    // siquiera se podría insertar al fundador (ni el catálogo) con las políticas activas.
    return asSystem(this.db, async (tx) => {
      const [created] = await tx.insert(families).values(family).returning(familyColumns);
      if (!created) throw new Error('No se pudo crear la familia');

      await tx.insert(members).values({ ...founder, familyId: created.id });
      await insertDefaultCatalog(tx, created.id);

      return this.withMembers(tx, toFamilyRecord(created));
    });
  }

  async findWithMembers(familyId: string): Promise<FamilyWithMembers | null> {
    const [family] = await this.db
      .select(familyColumns)
      .from(families)
      .where(eq(families.id, familyId))
      .limit(1);
    return family ? this.withMembers(this.db, toFamilyRecord(family)) : null;
  }

  updateFamily(
    familyId: string,
    decide: (current: FamilyRecord) => FamilyPatch,
  ): Promise<FamilyWithMembers | null> {
    return this.db.transaction(async (tx) => {
      // Bloquea la familia: otra edición simultánea espera aquí y, al seguir, ve el cambio
      // programado ya actualizado (y no lo pisa con uno calculado sobre el estado viejo).
      const [row] = await tx
        .select(familyColumns)
        .from(families)
        .where(eq(families.id, familyId))
        .for('update');
      if (!row) return null;

      const { pendingChange, ...rest } = decide(toFamilyRecord(row));
      const values = definedOnly({
        ...rest,
        pendingChange:
          pendingChange === undefined ? undefined : toStoredPendingChange(pendingChange),
      });
      if (Object.keys(values).length === 0) return this.withMembers(tx, toFamilyRecord(row));

      const [updated] = await tx
        .update(families)
        .set(values)
        .where(eq(families.id, familyId))
        .returning(familyColumns);
      return this.withMembers(tx, toFamilyRecord(updated!));
    });
  }

  listMemberships(userId: string): Promise<MembershipRecord[]> {
    return this.db
      .select({
        familyId: families.id,
        familyName: families.name,
        memberId: members.id,
        role: members.role,
      })
      .from(members)
      .innerJoin(families, eq(families.id, members.familyId))
      .where(and(eq(members.userId, userId), eq(members.active, true)))
      .orderBy(asc(families.createdAt), asc(families.id));
  }

  async addMember(familyId: string, member: NewMember): Promise<MemberRecord> {
    const [created] = await this.db
      .insert(members)
      .values({ ...member, familyId })
      .returning(memberColumns);
    return created!;
  }

  updateMember(
    familyId: string,
    memberId: string,
    patch: MemberPatch,
    guard: MembersGuard,
  ): Promise<MemberRecord | null> {
    return this.db.transaction(async (tx) => {
      // Bloquea a todos los miembros de la familia: otro cambio simultáneo espera aquí y,
      // al seguir, ve el estado ya actualizado.
      const current = await tx
        .select(memberColumns)
        .from(members)
        .where(eq(members.familyId, familyId))
        .orderBy(asc(members.createdAt))
        .for('update');
      if (!current.some((member) => member.id === memberId)) return null;

      guard(current);

      const [updated] = await tx
        .update(members)
        .set(definedOnly(patch))
        .where(and(eq(members.id, memberId), eq(members.familyId, familyId)))
        .returning(memberColumns);
      return updated ?? null;
    });
  }

  private async withMembers(db: DbExecutor, family: FamilyRecord): Promise<FamilyWithMembers> {
    const rows = await db
      .select(memberColumns)
      .from(members)
      .where(eq(members.familyId, family.id))
      .orderBy(asc(members.createdAt));
    return { ...family, members: rows };
  }
}
