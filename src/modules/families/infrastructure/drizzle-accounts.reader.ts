import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { users } from '../../../infrastructure/database/schema.js';
import { AccountsReader } from '../application/ports.js';

/** Solo lectura sobre `users`: las cuentas las escribe el módulo de autenticación. */
@Injectable()
export class DrizzleAccountsReader extends AccountsReader {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  async findName(userId: string): Promise<string | null> {
    const [user] = await this.db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return user?.name ?? null;
  }
}
