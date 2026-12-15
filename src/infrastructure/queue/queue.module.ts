import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../../config/env.js';
import { QUEUES, redisOptionsFromUrl } from './queues.js';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        connection: redisOptionsFromUrl(env.REDIS_URL),
        prefix: 'entre-todos',
      }),
    }),
    BullModule.registerQueue({ name: QUEUES.periods }),
  ],
  exports: [BullModule],
})
export class QueueModule {}
