import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createDb, type DbConnection } from '@entre-todos/db';
import { ENV, type Env } from '../../config/env.js';

/** Token para inyectar la instancia de Drizzle (`Database`). */
export const DATABASE = Symbol('DATABASE');
const DB_CONNECTION = Symbol('DB_CONNECTION');

@Global()
@Module({
  providers: [
    {
      provide: DB_CONNECTION,
      inject: [ENV],
      useFactory: (env: Env) => createDb(env.DATABASE_URL),
    },
    {
      provide: DATABASE,
      inject: [DB_CONNECTION],
      useFactory: (connection: DbConnection) => connection.db,
    },
  ],
  exports: [DATABASE],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DB_CONNECTION) private readonly connection: DbConnection) {}

  async onApplicationShutdown(): Promise<void> {
    await this.connection.close();
  }
}
