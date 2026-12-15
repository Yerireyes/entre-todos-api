import { Global, Module } from '@nestjs/common';
import { loadDotEnv } from './load-env.js';
import { ENV, parseEnv } from './env.js';

@Global()
@Module({
  providers: [
    {
      provide: ENV,
      useFactory: () => {
        loadDotEnv();
        return parseEnv();
      },
    },
  ],
  exports: [ENV],
})
export class ConfigModule {}
