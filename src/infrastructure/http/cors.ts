import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/**
 * CORS para el frontend (`WEB_ORIGIN`, varios separados por comas). Compartido por main.ts y los
 * tests e2e, para probar el preflight real.
 */
export function configureCors(app: NestFastifyApplication, webOrigin: string): void {
  app.enableCors({
    origin: webOrigin.split(','),
    // @fastify/cors solo permite GET, HEAD y POST si no se declaran: sin esto, un navegador desde
    // otro origen no podría editar ni borrar nada.
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'],
    credentials: true,
    // El navegador oculta las cabeceras no estándar: el cliente necesita saber cuánto esperar (429).
    exposedHeaders: ['Retry-After'],
  });
}
