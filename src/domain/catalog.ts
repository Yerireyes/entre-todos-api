/**
 * Catálogo base que se copia a cada familia nueva. Cada familia edita su copia
 * (puntos, nombres, activar o desactivar) sin afectar a las demás.
 */

export interface DefaultCategory {
  key: string;
  name: string;
  icon: string;
}

export type DefaultCategoryKey = (typeof DEFAULT_CATEGORIES)[number]['key'];

export interface DefaultTask {
  name: string;
  categoryKey: DefaultCategoryKey;
  points: number;
  estimatedMinutes: number;
}

export interface DefaultPenalty {
  name: string;
  description: string;
}

export interface DefaultPenaltyRule {
  name: string;
  mode: 'consecutive' | 'window';
  missesRequired: number;
  windowPeriods: number | null;
}

export const DEFAULT_CATEGORIES = [
  { key: 'cocina', name: 'Cocina', icon: '🍳' },
  { key: 'limpieza', name: 'Limpieza', icon: '🧹' },
  { key: 'ropa', name: 'Ropa', icon: '👕' },
  { key: 'otros', name: 'Exterior y otros', icon: '🌿' },
] as const satisfies readonly DefaultCategory[];

export const DEFAULT_TASKS: readonly DefaultTask[] = [
  { name: 'Poner y levantar la mesa', categoryKey: 'cocina', points: 2, estimatedMinutes: 10 },
  { name: 'Lavar platos del desayuno', categoryKey: 'cocina', points: 4, estimatedMinutes: 15 },
  { name: 'Lavar platos de la cena', categoryKey: 'cocina', points: 5, estimatedMinutes: 20 },
  { name: 'Lavar platos del almuerzo', categoryKey: 'cocina', points: 6, estimatedMinutes: 25 },
  { name: 'Limpiar el refrigerador', categoryKey: 'cocina', points: 7, estimatedMinutes: 40 },
  { name: 'Cocinar una comida', categoryKey: 'cocina', points: 8, estimatedMinutes: 60 },
  { name: 'Limpiar la cocina a fondo', categoryKey: 'cocina', points: 8, estimatedMinutes: 60 },
  { name: 'Tender la cama', categoryKey: 'limpieza', points: 1, estimatedMinutes: 5 },
  { name: 'Sacar la basura', categoryKey: 'limpieza', points: 2, estimatedMinutes: 5 },
  { name: 'Barrer la sala', categoryKey: 'limpieza', points: 3, estimatedMinutes: 15 },
  { name: 'Sacudir muebles', categoryKey: 'limpieza', points: 3, estimatedMinutes: 20 },
  { name: 'Trapear pisos', categoryKey: 'limpieza', points: 5, estimatedMinutes: 30 },
  { name: 'Aspirar la casa', categoryKey: 'limpieza', points: 5, estimatedMinutes: 30 },
  { name: 'Limpiar el baño', categoryKey: 'limpieza', points: 8, estimatedMinutes: 45 },
  { name: 'Poner la lavadora', categoryKey: 'ropa', points: 3, estimatedMinutes: 10 },
  { name: 'Tender la ropa', categoryKey: 'ropa', points: 3, estimatedMinutes: 15 },
  { name: 'Cambiar sábanas', categoryKey: 'ropa', points: 3, estimatedMinutes: 15 },
  { name: 'Doblar y guardar ropa', categoryKey: 'ropa', points: 4, estimatedMinutes: 20 },
  { name: 'Planchar', categoryKey: 'ropa', points: 6, estimatedMinutes: 45 },
  { name: 'Regar plantas', categoryKey: 'otros', points: 1, estimatedMinutes: 10 },
  { name: 'Alimentar a la mascota', categoryKey: 'otros', points: 1, estimatedMinutes: 5 },
  { name: 'Pasear al perro', categoryKey: 'otros', points: 3, estimatedMinutes: 30 },
  { name: 'Hacer las compras', categoryKey: 'otros', points: 6, estimatedMinutes: 60 },
  { name: 'Lavar el auto', categoryKey: 'otros', points: 6, estimatedMinutes: 45 },
];

export const DEFAULT_PENALTIES: readonly DefaultPenalty[] = [
  { name: 'Platos de la cena x3', description: 'Lavar los platos de la cena durante 3 días.' },
  { name: 'Día sin pantallas', description: 'Un día sin videojuegos ni redes sociales.' },
  { name: 'Tarea extra pesada', description: 'Hacer una tarea extra de 8 puntos o más.' },
  { name: 'Baño de la semana', description: 'Limpiar el baño durante la siguiente semana.' },
  { name: 'Sin postre', description: 'Dos días sin postre.' },
  { name: 'Película ajena', description: 'Otro miembro elige la película del fin de semana.' },
];

export const DEFAULT_PENALTY_RULES: readonly DefaultPenaltyRule[] = [
  {
    name: 'Dos periodos seguidos sin llegar a la meta',
    mode: 'consecutive',
    missesRequired: 2,
    windowPeriods: null,
  },
];

/**
 * Un nuevo orden de categorías es válido si nombra exactamente las que tiene la familia, cada una
 * una vez. Si falta o sobra alguna, quien lo envía tenía una lista vieja (otra persona creó o
 * quitó una mientras tanto) y debe recargarla.
 */
export function isCompleteCategoryOrder(
  currentIds: readonly string[],
  requestedIds: readonly string[],
): boolean {
  const requested = new Set(requestedIds);
  return (
    requested.size === requestedIds.length &&
    requested.size === currentIds.length &&
    currentIds.every((id) => requested.has(id))
  );
}
