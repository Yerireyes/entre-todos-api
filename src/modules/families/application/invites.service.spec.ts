import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { FamilyNotFoundError } from '../../../application/errors.js';
import { INVITE_TTL_MS } from '../../../domain/index.js';
import { hashOpaqueToken } from '../../../infrastructure/security/opaque-token.js';
import { Clock } from '../../../infrastructure/time/clock.js';
import {
  AlreadyMemberError,
  InviteAlreadyUsedError,
  InviteExpiredError,
  InviteNotFoundError,
  MemberHasAccountError,
  MemberInactiveError,
  MemberNotFoundError,
  NotFamilyAdminError,
} from './families.errors.js';
import { FamiliesService } from './families.service.js';
import { InvitesService } from './invites.service.js';
import { InMemoryAccounts, InMemoryFamilies, InMemoryInvites } from './testing/in-memory.js';

class FixedClock extends Clock {
  current = new Date('2026-12-15T12:00:00Z');
  now() {
    return new Date(this.current);
  }
  advance(ms: number) {
    this.current = new Date(this.current.getTime() + ms);
  }
}

let families: InMemoryFamilies;
let invites: InMemoryInvites;
let clock: FixedClock;
let service: InvitesService;
let familyId: string;
let mateoId: string;
const ana = randomUUID();
const beto = randomUUID();
const carla = randomUUID();

beforeEach(async () => {
  families = new InMemoryFamilies();
  invites = new InMemoryInvites(families);
  clock = new FixedClock();
  const accounts = new InMemoryAccounts();
  for (const [id, name] of [
    [ana, 'Ana'],
    [beto, 'Beto'],
    [carla, 'Carla'],
  ] as const) {
    accounts.names.set(id, name);
  }
  const familiesService = new FamiliesService(families, accounts);
  service = new InvitesService(invites, families, accounts, clock);

  const family = await familiesService.create(ana, {
    name: 'Casa Reyes',
    timezone: 'America/Lima',
    weekStartsOn: 1,
    periodType: 'weekly',
    targetPoints: null,
  });
  familyId = family.id;
  const mateo = await familiesService.addMember(ana, familyId, {
    displayName: 'Mateo',
    role: 'child',
    targetPoints: null,
  });
  mateoId = mateo.id;
});

function memberRow(id: string) {
  return families.rows[0]!.members.find((m) => m.id === id)!;
}

describe('InvitesService', () => {
  describe('crear', () => {
    it('devuelve un token de un solo uso que caduca a los 7 días y solo guarda su hash', async () => {
      const invite = await service.create(ana, familyId, mateoId);

      expect(invite.memberId).toBe(mateoId);
      expect(invite.token).toMatch(/^[\w-]{43}$/);
      expect(new Date(invite.expiresAt).getTime()).toBe(clock.current.getTime() + INVITE_TTL_MS);
      expect(invites.rows).toHaveLength(1);
      expect(invites.rows[0]!.tokenHash).toBe(hashOpaqueToken(invite.token));
      expect(JSON.stringify(invites.rows)).not.toContain(invite.token);
    });

    it('una invitación nueva anula la anterior del mismo miembro', async () => {
      const first = await service.create(ana, familyId, mateoId);
      const second = await service.create(ana, familyId, mateoId);

      await expect(service.preview(first.token)).rejects.toBeInstanceOf(InviteNotFoundError);
      await expect(service.preview(second.token)).resolves.toMatchObject({
        memberDisplayName: 'Mateo',
      });
    });

    it('solo un admin invita: 404 si no soy miembro, 403 si no soy admin', async () => {
      await expect(service.create(beto, familyId, mateoId)).rejects.toBeInstanceOf(
        FamilyNotFoundError,
      );
      families.rows[0]!.members.push(
        families.member({ displayName: 'Beto', role: 'adult', userId: beto }),
      );
      await expect(service.create(beto, familyId, mateoId)).rejects.toBeInstanceOf(
        NotFamilyAdminError,
      );
    });

    it('solo a un miembro activo sin cuenta de esta familia', async () => {
      const anaMember = families.rows[0]!.members.find((m) => m.userId === ana)!;
      await expect(service.create(ana, familyId, anaMember.id)).rejects.toBeInstanceOf(
        MemberHasAccountError,
      );
      await expect(service.create(ana, familyId, randomUUID())).rejects.toBeInstanceOf(
        MemberNotFoundError,
      );
      memberRow(mateoId).active = false;
      await expect(service.create(ana, familyId, mateoId)).rejects.toBeInstanceOf(
        MemberInactiveError,
      );
    });
  });

  describe('ver y aceptar', () => {
    it('muestra a qué familia y perfil invita', async () => {
      const { token, expiresAt } = await service.create(ana, familyId, mateoId);

      expect(await service.preview(token)).toEqual({
        familyName: 'Casa Reyes',
        memberDisplayName: 'Mateo',
        expiresAt,
      });
    });

    it('aceptar enlaza la cuenta al mismo miembro y devuelve la familia', async () => {
      const { token } = await service.create(ana, familyId, mateoId);

      const family = await service.accept(beto, token);

      expect(family.id).toBe(familyId);
      expect(family.members.find((m) => m.isMe)).toMatchObject({
        id: mateoId,
        displayName: 'Mateo',
        hasAccount: true,
      });
      expect(memberRow(mateoId).userId).toBe(beto);
      expect(invites.rows[0]).toMatchObject({ acceptedAt: clock.current, acceptedByUserId: beto });
    });

    it('sirve una sola vez', async () => {
      const { token } = await service.create(ana, familyId, mateoId);
      await service.accept(beto, token);

      await expect(service.accept(carla, token)).rejects.toBeInstanceOf(InviteAlreadyUsedError);
      await expect(service.preview(token)).rejects.toBeInstanceOf(InviteAlreadyUsedError);
    });

    it('caduca a los 7 días', async () => {
      const { token } = await service.create(ana, familyId, mateoId);
      clock.advance(INVITE_TTL_MS);

      await expect(service.preview(token)).rejects.toBeInstanceOf(InviteExpiredError);
      await expect(service.accept(beto, token)).rejects.toBeInstanceOf(InviteExpiredError);
    });

    it('un token desconocido no revela nada', async () => {
      await expect(service.preview('x'.repeat(43))).rejects.toBeInstanceOf(InviteNotFoundError);
    });

    it('deja de servir si el miembro se da de baja', async () => {
      const { token } = await service.create(ana, familyId, mateoId);
      memberRow(mateoId).active = false;

      await expect(service.accept(beto, token)).rejects.toBeInstanceOf(InviteNotFoundError);
    });

    it('no se acepta con una cuenta que ya está en la familia', async () => {
      const { token } = await service.create(ana, familyId, mateoId);

      await expect(service.accept(ana, token)).rejects.toBeInstanceOf(AlreadyMemberError);
      expect(memberRow(mateoId).userId).toBeNull();
    });

    it('la comprobación se repite con el estado bloqueado (aceptación simultánea)', async () => {
      const { token } = await service.create(ana, familyId, mateoId);
      const original = invites.accept.bind(invites);
      // Entre la validación inicial y el bloqueo, otra persona acepta la misma invitación.
      invites.accept = async (...args) => {
        memberRow(mateoId).userId = carla;
        invites.rows[0]!.acceptedAt = clock.now();
        return original(...args);
      };

      await expect(service.accept(beto, token)).rejects.toBeInstanceOf(InviteAlreadyUsedError);
      expect(memberRow(mateoId).userId).toBe(carla);
    });
  });
});
