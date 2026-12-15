import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FAMILY_SETTINGS,
  canLogTaskFor,
  canManageCatalog,
  canResolvePenalty,
  canReviewTaskLog,
  initialTaskLogStatus,
  type Actor,
} from './permissions.js';

const admin: Actor = { memberId: 'admin', role: 'admin' };
const adult: Actor = { memberId: 'adult', role: 'adult' };
const child: Actor = { memberId: 'child', role: 'child' };

describe('permisos', () => {
  it('un niño registra solo sus tareas; un adulto puede registrar las de otros', () => {
    expect(canLogTaskFor(child, 'child')).toBe(true);
    expect(canLogTaskFor(child, 'adult')).toBe(false);
    expect(canLogTaskFor(adult, 'child')).toBe(true);
  });

  it('los registros de un niño quedan pendientes si la familia lo exige', () => {
    expect(initialTaskLogStatus(child, DEFAULT_FAMILY_SETTINGS)).toBe('pending');
    expect(
      initialTaskLogStatus(child, { ...DEFAULT_FAMILY_SETTINGS, childLogsRequireApproval: false }),
    ).toBe('approved');
    expect(initialTaskLogStatus(adult, DEFAULT_FAMILY_SETTINGS)).toBe('approved');
  });

  it('nadie aprueba sus propios registros', () => {
    expect(canReviewTaskLog(adult, 'adult')).toBe(false);
    expect(canReviewTaskLog(adult, 'child')).toBe(true);
    expect(canReviewTaskLog(child, 'adult')).toBe(false);
  });

  it('el catálogo lo gestionan admins, y adultos si la familia lo permite', () => {
    expect(canManageCatalog(admin, DEFAULT_FAMILY_SETTINGS)).toBe(true);
    expect(canManageCatalog(adult, DEFAULT_FAMILY_SETTINGS)).toBe(false);
    expect(
      canManageCatalog(adult, { ...DEFAULT_FAMILY_SETTINGS, adultsCanManageCatalog: true }),
    ).toBe(true);
  });

  it('solo un admin perdona penitencias', () => {
    expect(canResolvePenalty(adult, 'done')).toBe(true);
    expect(canResolvePenalty(adult, 'forgiven')).toBe(false);
    expect(canResolvePenalty(admin, 'forgiven')).toBe(true);
    expect(canResolvePenalty(child, 'done')).toBe(false);
  });
});
