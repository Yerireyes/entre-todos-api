import { encodePageCursor } from '../contracts/index.js';

/**
 * Arma una página a partir de `limit + 1` filas ya ordenadas: la fila de más solo indica que
 * hay otra página, sin contar el total. El cursor apunta a la última fila entregada.
 */
export function toCursorPage<Row extends { id: string }, Item>(
  rows: readonly Row[],
  limit: number,
  at: (row: Row) => Date,
  toItem: (row: Row) => Item,
): { items: Item[]; nextCursor: string | null } {
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(toItem),
    nextCursor:
      rows.length > limit && last ? encodePageCursor({ at: at(last), id: last.id }) : null,
  };
}
