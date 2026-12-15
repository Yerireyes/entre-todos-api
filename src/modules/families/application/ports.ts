/**
 * Puertos del módulo de familias. El servicio depende de estas clases abstractas; Drizzle las
 * implementa y los tests usan dobles en memoria.
 */
import type { FamilySettings, MemberRole, PeriodType } from '../../../domain/index.js';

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

export interface FamilyRecord {
  id: string;
  name: string;
  timezone: string;
  weekStartsOn: number;
  periodType: PeriodType;
  targetPoints: number | null;
  settings: FamilySettings;
  createdAt: Date;
}

export interface FamilyWithMembers extends FamilyRecord {
  members: MemberRecord[];
}

export interface NewFamily {
  name: string;
  timezone: string;
  weekStartsOn: number;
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
}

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
}

/** Lectura de las cuentas, que pertenecen al módulo de autenticación. */
export abstract class AccountsReader {
  /** Nombre de la cuenta, o `null` si ya no existe. */
  abstract findName(userId: string): Promise<string | null>;
}
