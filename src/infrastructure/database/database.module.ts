import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ENV, type Env } from '../../config/env.js';
import { createDb, type DbConnection } from './client.js';
import { assertRestrictedConnection, contextualDatabase } from './request-context.js';

/** Token para inyectar la instancia de Drizzle (`Database`). */
export const DATABASE = Symbol('DATABASE');
const DB_CONNECTION = Symbol('DB_CONNECTION');

export interface DatabaseModuleOptions {
  /**
   * La API se conecta con su usuario restringido (`API_DATABASE_URL`, Row-Level Security) y con
   * el contexto de cada petición; si ese usuario se salta RLS, no arranca. El worker no: cierra
   * periodos de todas las familias como dueño de las tablas (`DATABASE_URL`).
   */
  restricted: boolean;
}

@Global()
@Module({})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DB_CONNECTION) private readonly connection: DbConnection) {}

  static forRoot({ restricted }: DatabaseModuleOptions): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [
        {
          provide: DB_CONNECTION,
          inject: [ENV],
          useFactory: async (env: Env) => {
            if (!restricted) return createDb(env.DATABASE_URL);
            if (!env.API_DATABASE_URL) {
              throw new Error('Falta la variable de entorno API_DATABASE_URL (revisa tu .env)');
            }
            const connection = createDb(env.API_DATABASE_URL);
            try {
              await assertRestrictedConnection(connection.db);
            } catch (error) {
              await connection.close();
              throw error;
            }
            return connection;
          },
        },
        {
          provide: DATABASE,
          inject: [DB_CONNECTION],
          useFactory: (connection: DbConnection) => contextualDatabase(connection.db),
        },
      ],
      exports: [DATABASE],
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.connection.close();
  }
}
