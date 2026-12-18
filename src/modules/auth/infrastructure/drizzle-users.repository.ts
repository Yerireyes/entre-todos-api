import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { isUniqueViolation } from '../../../infrastructure/database/errors.js';
import { oauthAccounts, users } from '../../../infrastructure/database/schema.js';
import {
  EmailAlreadyRegisteredError,
  GoogleAccountAlreadyLinkedError,
  UsersRepository,
  type NewGoogleUser,
  type NewUser,
  type UserRecord,
} from '../application/ports.js';

const GOOGLE = 'google';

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

  async findByGoogleSubject(subject: string): Promise<UserRecord | null> {
    const [user] = await this.db
      .select(columns)
      .from(oauthAccounts)
      .innerJoin(users, eq(users.id, oauthAccounts.userId))
      .where(and(eq(oauthAccounts.provider, GOOGLE), eq(oauthAccounts.providerAccountId, subject)))
      .limit(1);
    return user ?? null;
  }

  createWithGoogle(user: NewGoogleUser, now: Date): Promise<UserRecord> {
    return withGoogleUniqueness(() =>
      this.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(users)
          .values({ email: user.email, name: user.name, passwordHash: null, emailVerifiedAt: now })
          .returning(columns);
        await tx
          .insert(oauthAccounts)
          .values({ userId: created!.id, provider: GOOGLE, providerAccountId: user.googleSubject });
        return created!;
      }),
    );
  }

  linkGoogle(
    userId: string,
    subject: string,
    { dropPassword, now }: { dropPassword: boolean; now: Date },
  ): Promise<UserRecord> {
    return withGoogleUniqueness(() =>
      this.db.transaction(async (tx) => {
        await tx
          .insert(oauthAccounts)
          .values({ userId, provider: GOOGLE, providerAccountId: subject });
        const [updated] = await tx
          .update(users)
          .set({
            emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, ${now.toISOString()}::timestamptz)`,
            ...(dropPassword ? { passwordHash: null } : {}),
          })
          .where(eq(users.id, userId))
          .returning(columns);
        return updated!;
      }),
    );
  }
}

/**
 * Traduce las violaciones de unicidad de una alta o un enlace simultáneos: el correo
 * (`users_email_lower_key`) o la cuenta de Google (`oauth_accounts` por proveedor e id).
 */
async function withGoogleUniqueness<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (error) {
    if (isUniqueViolation(error, 'users_email_lower_key')) throw new EmailAlreadyRegisteredError();
    if (isUniqueViolation(error)) throw new GoogleAccountAlreadyLinkedError();
    throw error;
  }
}
