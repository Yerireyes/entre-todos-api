import { BadRequestException, StandardSchemaValidationPipe } from '@nestjs/common';
import type { ApiError } from '../../contracts/index.js';

/** Forma de un issue de Standard Schema (la que devuelven Zod y el resto de librerías). */
interface Issue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
}

/**
 * Pipe global de validación. Cada parámetro declara su esquema Zod en el propio decorador:
 *
 *   register(@Body({ schema: registerBodySchema }) body: RegisterBody) {}
 *
 * Nest valida con él (Standard Schema) y @nestjs/swagger lo publica en OpenAPI como cuerpo de
 * la petición, sin DTOs duplicados. Los errores salen con la forma estándar `ApiError`.
 */
export function createValidationPipe(): StandardSchemaValidationPipe {
  return new StandardSchemaValidationPipe({
    exceptionFactory: (issues) =>
      new BadRequestException({
        statusCode: 400,
        message: 'Datos inválidos',
        issues: issues.map((issue) => ({ path: issuePath(issue), message: issue.message })),
      } satisfies ApiError),
  });
}

function issuePath(issue: Issue): string {
  return (issue.path ?? [])
    .map((segment) => String(typeof segment === 'object' ? segment.key : segment))
    .join('.');
}
