import type { MemberRole, TaskLogStatus } from './enums.js';

/** Ajustes de cada familia que cambian las reglas de permisos. */
export interface FamilySettings {
  /** Las tareas que registra un niño quedan pendientes hasta que un adulto las apruebe. */
  childLogsRequireApproval: boolean;
  /** Los adultos (no solo los admins) pueden crear tareas y editar sus pesos. */
  adultsCanManageCatalog: boolean;
}

export const DEFAULT_FAMILY_SETTINGS: FamilySettings = {
  childLogsRequireApproval: true,
  adultsCanManageCatalog: false,
};

/** El miembro que realiza una acción dentro de una familia. */
export interface Actor {
  memberId: string;
  role: MemberRole;
}

export type PenaltyResolution = 'done' | 'forgiven';

/** Cualquiera registra sus propias tareas; solo adultos y admins registran las de otros. */
export function canLogTaskFor(actor: Actor, doneByMemberId: string): boolean {
  return actor.memberId === doneByMemberId || actor.role !== 'child';
}

/** Estado inicial de un registro según quién lo hace y los ajustes de la familia. */
export function initialTaskLogStatus(actor: Actor, settings: FamilySettings): TaskLogStatus {
  return actor.role === 'child' && settings.childLogsRequireApproval ? 'pending' : 'approved';
}

/** Aprobar o rechazar registros pendientes. Nadie revisa sus propios registros. */
export function canReviewTaskLog(actor: Actor, doneByMemberId: string): boolean {
  return actor.role !== 'child' && actor.memberId !== doneByMemberId;
}

export function canManageCatalog(actor: Actor, settings: FamilySettings): boolean {
  return actor.role === 'admin' || (actor.role === 'adult' && settings.adultsCanManageCatalog);
}

/** Alta y baja de miembros, invitaciones, metas, reglas y ajustes de la familia. */
export function canManageFamily(actor: Actor): boolean {
  return actor.role === 'admin';
}

/** Un adulto puede dar una penitencia por cumplida; solo un admin puede perdonarla. */
export function canResolvePenalty(actor: Actor, resolution: PenaltyResolution): boolean {
  if (actor.role === 'admin') return true;
  return actor.role === 'adult' && resolution === 'done';
}

/** Bonos y descuentos de puntos: solo un admin, y nunca a sí mismo. */
export function canAdjustPoints(actor: Actor, memberId: string): boolean {
  return actor.role === 'admin' && actor.memberId !== memberId;
}
