import { Global, Module } from '@nestjs/common';
import { loadWorkspaceEnv } from '@entre-todos/db';
import { ENV, parseEnv } from './env.js';

@Global()
@Module({
  providers: [
    {
      provide: ENV,
      useFactory: () => {
        loadWorkspaceEnv();
        return parseEnv();
      },
    },
  ],
  exports: [ENV],
})
export class ConfigModule {}
