/**
 * Puertos de los registros de tareas y del progreso del periodo. Los servicios dependen de
 * estas clases abstractas; Drizzle las implementa y los tests usan dobles en memoria.
 */
import type { TaskLogCursor } from '../../../contracts/index.js';
import type {
  Actor,
  FamilyPeriodFields,
  FamilySettings,
  MemberRole,
  MemberTargetInput,
  PointEntry,
  PeriodBounds,
  TaskLogStatus,
} from '../../../domain/index.js';

/** La familia vista por uno de sus miembros activos: con qué rol actúa y sus reglas. */
export interface FamilyContext extends FamilyPeriodFields {
  actor: Actor;
  settings: FamilySettings;
  targetPoints: number | null;
}

export abstract class FamilyContextReader {
  /** `null` si la familia no existe o el usuario no es uno de sus miembros activos. */
  abstract find(familyId: string, userId: string): Promise<FamilyContext | null>;
}

export interface TaskLogRecord {
  id: string;
  taskId: string;
  taskName: string;
  doneByMemberId: string;
  loggedByMemberId: string;
  pointsAwarded: number;
  doneAt: Date;
  note: string | null;
  status: TaskLogStatus;
  reviewedByMemberId: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}

export interface NewTaskLog {
  taskId: string;
  doneByMemberId: string;
  loggedByMemberId: string;
  pointsAwarded: number;
  doneAt: Date;
  note: string | null;
  status: TaskLogStatus;
}

export interface TaskLogFilter {
  status?: TaskLogStatus;
  doneByMemberId?: string;
}

export interface TaskLogReview {
  status: Exclude<TaskLogStatus, 'pending'>;
  reviewedByMemberId: string;
  reviewedAt: Date;
}

/** Comprobación con el registro ya bloqueado. Lanza un error para cancelar la revisión. */
export type TaskLogReviewGuard = (log: { doneByMemberId: string; status: TaskLogStatus }) => void;

export abstract class TaskLogsRepository {
  abstract findMember(familyId: string, memberId: string): Promise<{ active: boolean } | null>;
  abstract findTask(
    familyId: string,
    taskId: string,
  ): Promise<{ points: number; active: boolean } | null>;
  abstract create(familyId: string, log: NewTaskLog): Promise<TaskLogRecord>;
  /** Del más reciente al más antiguo (`doneAt` y, a igualdad, `id`), después de `after`. */
  abstract list(
    familyId: string,
    filter: TaskLogFilter,
    after: TaskLogCursor | null,
    limit: number,
  ): Promise<TaskLogRecord[]>;
  /**
   * Revisa el registro de forma atómica: lo bloquea, ejecuta `guard` con su estado actual y
   * guarda la decisión. Así dos adultos no revisan a la vez el mismo registro. Devuelve `null`
   * si el registro no es de la familia.
   */
  abstract review(
    familyId: string,
    logId: string,
    guard: TaskLogReviewGuard,
    review: TaskLogReview,
  ): Promise<TaskLogRecord | null>;
}

export interface ProgressMember extends MemberTargetInput {
  role: MemberRole;
  createdAt: Date;
}

export interface PeriodPoints {
  /** Miembros activos de la familia. */
  members: ProgressMember[];
  /** Registros aprobados y ajustes del periodo. */
  earned: PointEntry[];
  /** Registros pendientes del periodo. */
  pending: PointEntry[];
}

export abstract class PeriodPointsReader {
  abstract load(familyId: string, period: PeriodBounds): Promise<PeriodPoints>;
}
