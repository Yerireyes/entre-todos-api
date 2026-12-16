import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { families, members } from '../../../infrastructure/database/schema.js';
import { CatalogAccessReader, type CatalogAccess } from '../application/ports.js';

@Injectable()
export class DrizzleCatalogAccessReader extends CatalogAccessReader {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  async find(familyId: string, userId: string): Promise<CatalogAccess | null> {
    // Un miembro dado de baja ya no da acceso, aunque siga enlazado a la cuenta.
    const [row] = await this.db
      .select({ memberId: members.id, role: members.role, settings: families.settings })
      .from(members)
      .innerJoin(families, eq(families.id, members.familyId))
      .where(
        and(eq(members.familyId, familyId), eq(members.userId, userId), eq(members.active, true)),
      )
      .limit(1);
    return row
      ? { actor: { memberId: row.memberId, role: row.role }, settings: row.settings }
      : null;
  }
}
