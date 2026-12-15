const UNIQUE_VIOLATION = '23505';

/**
 * La consulta violó una restricción única. Drizzle envuelve el error de postgres.js; el código
 * SQLSTATE puede estar en el propio error o en `cause`.
 */
export function isUniqueViolation(error: unknown): boolean {
  const candidates = [error, (error as { cause?: unknown } | null)?.cause];
  return candidates.some(
    (e) =>
      typeof e === 'object' && e !== null && (e as { code?: unknown }).code === UNIQUE_VIOLATION,
  );
}
