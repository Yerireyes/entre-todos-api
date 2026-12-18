const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';

interface PostgresError {
  code?: unknown;
  constraint_name?: unknown;
}

/**
 * El error de postgres.js que causó el fallo, si lo hay. Drizzle lo envuelve: puede ser el propio
 * error o su `cause`.
 */
function postgresErrors(error: unknown): PostgresError[] {
  const candidates = [error, (error as { cause?: unknown } | null)?.cause];
  return candidates.filter((e): e is PostgresError => typeof e === 'object' && e !== null);
}

/** La consulta violó una restricción única; si se indica, esa en concreto. */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  return postgresErrors(error).some(
    (e) =>
      e.code === UNIQUE_VIOLATION && (constraint === undefined || e.constraint_name === constraint),
  );
}

/** La consulta violó esa clave foránea: la fila a la que apunta ya no existe. */
export function isForeignKeyViolation(error: unknown, constraint: string): boolean {
  return postgresErrors(error).some(
    (e) => e.code === FOREIGN_KEY_VIOLATION && e.constraint_name === constraint,
  );
}
