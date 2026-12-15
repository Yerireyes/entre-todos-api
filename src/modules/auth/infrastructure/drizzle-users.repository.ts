import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { users } from '../../../infrastructure/database/schema.js';
import {
  EmailAlreadyRegisteredError,
  UsersRepository,
  type NewUser,
  type UserRecord,
} from '../application/ports.js';

const UNIQUE_VIOLATION = '23505';

const columns = {
  id: users.id,
  email: users.email,
  name: users.name,
  passwordHash: users.passwordHash,
  emailVerifiedAt: users.emailVerifiedAt,
};

@Injectable()
export class DrizzleUsersRepository extends UsersRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    // Usa el índice único sobre lower(email).
    const [user] = await this.db
      .select(columns)
      .from(users)
      .where(sql`lower(${users.email}) = lower(${email})`)
      .limit(1);
    return user ?? null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const [user] = await this.db.select(columns).from(users).where(eq(users.id, id)).limit(1);
    return user ?? null;
  }

  async create(user: NewUser): Promise<UserRecord> {
    try {
      const [created] = await this.db.insert(users).values(user).returning(columns);
      return created!;
    } catch (error) {
      if (isUniqueViolation(error)) throw new EmailAlreadyRegisteredError();
      throw error;
    }
  }
}

/** Drizzle envuelve el error de postgres.js; el código SQLSTATE está en `cause`. */
function isUniqueViolation(error: unknown): boolean {
  const candidates = [error, (error as { cause?: unknown } | null)?.cause];
  return candidates.some(
    (e) =>
      typeof e === 'object' && e !== null && (e as { code?: unknown }).code === UNIQUE_VIOLATION,
  );
}
