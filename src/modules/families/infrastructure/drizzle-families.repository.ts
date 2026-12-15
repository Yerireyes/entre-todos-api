import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { insertDefaultCatalog } from '../../../infrastructure/database/catalog.js';
import type { Database, DbExecutor } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { families, members } from '../../../infrastructure/database/schema.js';
import {
  FamiliesRepository,
  type FamilyRecord,
  type FamilyWithMembers,
  type MembershipRecord,
  type NewFamily,
  type NewFounder,
} from '../application/ports.js';

const familyColumns = {
  id: families.id,
  name: families.name,
  timezone: families.timezone,
  weekStartsOn: families.weekStartsOn,
  periodType: families.periodType,
  targetPoints: families.targetPoints,
  settings: families.settings,
  createdAt: families.createdAt,
};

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
    return this.db.transaction(async (tx) => {
      const [created] = await tx.insert(families).values(family).returning(familyColumns);
      if (!created) throw new Error('No se pudo crear la familia');

      await tx.insert(members).values({ ...founder, familyId: created.id });
      await insertDefaultCatalog(tx, created.id);

      return this.withMembers(tx, created);
    });
  }

  async findWithMembers(familyId: string): Promise<FamilyWithMembers | null> {
    const [family] = await this.db
      .select(familyColumns)
      .from(families)
      .where(eq(families.id, familyId))
      .limit(1);
    return family ? this.withMembers(this.db, family) : null;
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

  private async withMembers(db: DbExecutor, family: FamilyRecord): Promise<FamilyWithMembers> {
    const rows = await db
      .select(memberColumns)
      .from(members)
      .where(eq(members.familyId, family.id))
      .orderBy(asc(members.createdAt));
    return { ...family, members: rows };
  }
}
