import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ENV, type Env } from '../../config/env.js';
import { API_DB_ROLE, createDb, type DbConnection } from './client.js';
import { contextualDatabase } from './request-context.js';

/** Token para inyectar la instancia de Drizzle (`Database`). */
export const DATABASE = Symbol('DATABASE');
const DB_CONNECTION = Symbol('DB_CONNECTION');

export interface DatabaseModuleOptions {
  /**
   * La API trabaja con el rol restringido (Row-Level Security) y con el contexto de cada
   * petición. El worker no: cierra periodos de todas las familias como dueño de las tablas.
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
          useFactory: (env: Env) =>
            createDb(env.DATABASE_URL, restricted ? { role: API_DB_ROLE } : {}),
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
