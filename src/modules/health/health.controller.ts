import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { healthResponseSchema, type HealthResponse } from '../../contracts/index.js';
import type { Database } from '../../infrastructure/database/client.js';
import { Queue } from 'bullmq';
import { sql } from 'drizzle-orm';
import { DATABASE } from '../../infrastructure/database/database.module.js';
import { QUEUES } from '../../infrastructure/queue/queues.js';
import { Public } from '../auth/http/auth.decorators.js';

const CHECK_TIMEOUT_MS = 2_000;

@Public()
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @InjectQueue(QUEUES.periods) private readonly periodsQueue: Queue,
  ) {}

  /** Usado por el balanceador / la plataforma para saber si la instancia puede recibir tráfico. */
  @Get()
  @ApiOkResponse({ standardSchema: healthResponseSchema })
  @ApiServiceUnavailableResponse({ description: 'Alguna dependencia no responde' })
  async check(): Promise<HealthResponse> {
    const [database, redis] = await Promise.all([
      probe(() => this.db.execute(sql`select 1`)),
      // Una consulta real a la cola: comprueba Redis sea cual sea el backend de BullMQ.
      probe(() => this.periodsQueue.getJobCounts('active')),
    ]);
    const body: HealthResponse = {
      status: database === 'up' && redis === 'up' ? 'ok' : 'degraded',
      checks: { database, redis },
      timestamp: new Date().toISOString(),
    };
    if (body.status !== 'ok') throw new ServiceUnavailableException(body);
    return body;
  }
}

async function probe(check: () => Promise<unknown>): Promise<'up' | 'down'> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS);
  });
  try {
    await Promise.race([check(), timeout]);
    return 'up';
  } catch {
    return 'down';
  } finally {
    clearTimeout(timer);
  }
}
