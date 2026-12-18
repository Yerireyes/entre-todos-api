/**
 * Puertos del módulo de familias. El servicio depende de estas clases abstractas; Drizzle las
 * implementa y los tests usan dobles en memoria.
 */
import type {
  FamilyPeriodState,
  FamilySettings,
  MemberRole,
  PendingPeriodChange,
  PeriodType,
  WeekStartsOn,
} from '../../../domain/index.js';

export interface MemberRecord {
  id: string;
  /** `null` = miembro sin cuenta. */
  userId: string | null;
  displayName: string;
  role: MemberRole;
  capacityPercent: number;
  targetPoints: number | null;
  color: string | null;
  avatarUrl: string | null;
  active: boolean;
  createdAt: Date;
}

export interface FamilyRecord extends FamilyPeriodState {
  id: string;
  name: string;
  settings: FamilySettings;
}

/** Cambios de una familia; un campo ausente no se toca. */
export interface FamilyPatch {
  name?: string;
  settings?: FamilySettings;
  timezone?: string;
  weekStartsOn?: WeekStartsOn;
  periodType?: PeriodType;
  targetPoints?: number | null;
  periodAnchor?: Date | null;
  periodsSince?: Date | null;
  pendingChange?: PendingPeriodChange | null;
}

export interface FamilyWithMembers extends FamilyRecord {
  members: MemberRecord[];
}

export interface NewFamily {
  name: string;
  timezone: string;
  weekStartsOn: WeekStartsOn;
  periodType: PeriodType;
  targetPoints: number | null;
  createdByUserId: string;
}

/** El primer miembro de una familia: el usuario que la crea. */
export interface NewFounder {
  userId: string;
  displayName: string;
  role: MemberRole;
  capacityPercent: number;
  color: string;
}

/** Un miembro sin cuenta dado de alta por un admin. */
export interface NewMember {
  displayName: string;
  role: MemberRole;
  capacityPercent: number;
  targetPoints: number | null;
  color: string;
}

/** Cambios de un miembro; un campo ausente no se toca. */
export interface MemberPatch {
  displayName?: string;
  role?: MemberRole;
  capacityPercent?: number;
  targetPoints?: number | null;
  color?: string | null;
  active?: boolean;
}

/**
 * Comprobación que se ejecuta con los miembros actuales de la familia antes de aplicar un
 * cambio. Lanza un error para cancelarlo.
 */
export type MembersGuard = (members: readonly MemberRecord[]) => void;

/** Una familia vista desde uno de sus miembros con cuenta. */
export interface MembershipRecord {
  familyId: string;
  familyName: string;
  memberId: string;
  role: MemberRole;
}

export abstract class FamiliesRepository {
  /**
   * Crea la familia, su catálogo base y su primer miembro, todo o nada (en una transacción).
   */
  abstract create(family: NewFamily, founder: NewFounder): Promise<FamilyWithMembers>;
  abstract findWithMembers(familyId: string): Promise<FamilyWithMembers | null>;
  /** Miembros activos del usuario, de la familia más antigua a la más reciente. */
  abstract listMemberships(userId: string): Promise<MembershipRecord[]>;
  abstract addMember(familyId: string, member: NewMember): Promise<MemberRecord>;
  /**
   * Cambia la familia de forma atómica: la bloquea, calcula los cambios con `decide` sobre su
   * estado actual y los guarda. Así dos ediciones simultáneas no se pisan el cambio programado.
   * Devuelve la familia actualizada, o `null` si no existe.
   */
  abstract updateFamily(
    familyId: string,
    decide: (current: FamilyRecord) => FamilyPatch,
  ): Promise<FamilyWithMembers | null>;
  /**
   * Aplica `patch` al miembro de forma atómica: bloquea los miembros de la familia, ejecuta
   * `guard` con su estado actual y solo entonces guarda. Así dos cambios simultáneos no pueden
   * saltarse las reglas (p. ej. dejar la familia sin admin). Devuelve `null` si el miembro no
   * pertenece a la familia.
   */
  abstract updateMember(
    familyId: string,
    memberId: string,
    patch: MemberPatch,
    guard: MembersGuard,
  ): Promise<MemberRecord | null>;
}

/** Lectura de las cuentas, que pertenecen al módulo de autenticación. */
export abstract class AccountsReader {
  /** Nombre de la cuenta, o `null` si ya no existe. */
  abstract findName(userId: string): Promise<string | null>;
}

// ─── Invitaciones ────────────────────────────────────────────────────────────

export interface NewInvite {
  memberId: string;
  /** SHA-256 del token: el token en claro nunca se guarda. */
  tokenHash: string;
  expiresAt: Date;
  createdByMemberId: string;
}

export interface InviteRecord {
  id: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  familyId: string;
  familyName: string;
  member: {
    id: string;
    userId: string | null;
    active: boolean;
    displayName: string;
  };
}

/** Estado de una invitación en el momento de aceptarla, con las filas ya bloqueadas. */
export interface InviteAcceptanceState extends InviteRecord {
  /** La cuenta que acepta ya tiene un miembro (activo o no) en esa familia. */
  userAlreadyInFamily: boolean;
}

/** Comprobación que se ejecuta con el estado bloqueado. Lanza un error para cancelar. */
export type InviteAcceptanceGuard = (state: InviteAcceptanceState) => void;

/** La BD rechazó enlazar la cuenta: ya tiene un miembro en esa familia. */
export class UserAlreadyInFamilyError extends Error {
  constructor() {
    super('La cuenta ya tiene un miembro en esa familia');
  }
}

export abstract class InvitesRepository {
  /** Guarda la invitación y anula las pendientes del mismo miembro: solo vale la última. */
  abstract replacePending(invite: NewInvite): Promise<void>;
  abstract findByTokenHash(tokenHash: string): Promise<InviteRecord | null>;
  /**
   * Acepta la invitación de forma atómica: bloquea la invitación y su miembro, ejecuta `guard`
   * con el estado actual y enlaza la cuenta al miembro. Devuelve `null` si la invitación ya no
   * existe (p. ej. la reemplazó otra más reciente).
   * @throws UserAlreadyInFamilyError si la BD detecta que la cuenta ya está en la familia.
   */
  abstract accept(
    inviteId: string,
    userId: string,
    now: Date,
    guard: InviteAcceptanceGuard,
  ): Promise<{ familyId: string } | null>;
}
