import type { Family, FamilyMember } from '../../../contracts/index.js';
import { compareMembers } from '../../../domain/index.js';
import type { FamilyWithMembers, MemberRecord } from './ports.js';

/** Conversión de los registros a las respuestas de la API, vistas por el usuario `userId`. */

export function toFamily(family: FamilyWithMembers, userId: string): Family {
  return {
    id: family.id,
    name: family.name,
    timezone: family.timezone,
    weekStartsOn: family.weekStartsOn,
    periodType: family.periodType,
    targetPoints: family.targetPoints,
    settings: {
      childLogsRequireApproval: family.settings.childLogsRequireApproval,
      adultsCanManageCatalog: family.settings.adultsCanManageCatalog,
    },
    pendingChange: family.pendingChange && {
      ...family.pendingChange,
      effectiveFrom: family.pendingChange.effectiveFrom.toISOString(),
    },
    createdAt: family.createdAt.toISOString(),
    members: family.members.toSorted(compareMembers).map((member) => toMember(member, userId)),
  };
}

export function toMember(member: MemberRecord, userId: string): FamilyMember {
  return {
    id: member.id,
    displayName: member.displayName,
    role: member.role,
    capacityPercent: member.capacityPercent,
    targetPoints: member.targetPoints,
    color: member.color,
    avatarUrl: member.avatarUrl,
    // Nunca se expone el userId: basta con saber si tiene cuenta y si es el de la sesión.
    hasAccount: member.userId !== null,
    isMe: member.userId === userId,
    active: member.active,
  };
}
