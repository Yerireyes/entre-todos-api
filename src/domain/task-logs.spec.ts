import { describe, expect, it } from 'vitest';
import type { Actor } from './permissions.js';
import { checkTaskLog, checkTaskLogReview, type TaskLogAttempt } from './task-logs.js';

const adult: Actor = { memberId: 'adult', role: 'adult' };
const child: Actor = { memberId: 'child', role: 'child' };

const week = { start: new Date('2026-12-14T05:00:00Z'), end: new Date('2026-12-21T05:00:00Z') };
const attempt = (overrides: Partial<TaskLogAttempt> = {}): TaskLogAttempt => ({
  doneByMemberId: 'child',
  doneBy: { active: true },
  task: { active: true },
  doneAt: new Date('2026-12-15T12:00:00Z'),
  currentPeriod: week,
  ...overrides,
});

describe('checkTaskLog', () => {
  it('cualquiera registra lo suyo; un adulto, también lo de otros', () => {
    expect(checkTaskLog(child, attempt())).toBeNull();
    expect(checkTaskLog(adult, attempt())).toBeNull();
  });

  it('un niño no registra tareas de otro miembro', () => {
    expect(checkTaskLog(child, attempt({ doneByMemberId: 'adult' }))).toBe('cannot_log_for_member');
  });

  it('quien la hizo tiene que ser un miembro activo de la familia', () => {
    expect(checkTaskLog(adult, attempt({ doneBy: null }))).toBe('member_not_found');
    expect(checkTaskLog(adult, attempt({ doneBy: { active: false } }))).toBe('member_not_found');
  });

  it('la tarea tiene que ser del catálogo de la familia y estar activa', () => {
    expect(checkTaskLog(adult, attempt({ task: null }))).toBe('task_not_found');
    expect(checkTaskLog(adult, attempt({ task: { active: false } }))).toBe('task_inactive');
  });

  it('solo dentro del periodo en curso: [inicio, fin)', () => {
    expect(checkTaskLog(adult, attempt({ doneAt: week.start }))).toBeNull();
    const before = new Date(week.start.getTime() - 1);
    expect(checkTaskLog(adult, attempt({ doneAt: before }))).toBe('log_outside_period');
    expect(checkTaskLog(adult, attempt({ doneAt: week.end }))).toBe('log_outside_period');
  });
});

describe('checkTaskLogReview', () => {
  it('un adulto revisa los pendientes de otro miembro', () => {
    expect(checkTaskLogReview(adult, { doneByMemberId: 'child', status: 'pending' })).toBeNull();
  });

  it('nadie revisa lo propio, y un niño no revisa', () => {
    expect(checkTaskLogReview(adult, { doneByMemberId: 'adult', status: 'pending' })).toBe(
      'cannot_review_task_log',
    );
    expect(checkTaskLogReview(child, { doneByMemberId: 'adult', status: 'pending' })).toBe(
      'cannot_review_task_log',
    );
  });

  it('un registro ya aprobado o rechazado no se vuelve a revisar', () => {
    for (const status of ['approved', 'rejected'] as const) {
      expect(checkTaskLogReview(adult, { doneByMemberId: 'child', status })).toBe(
        'task_log_already_reviewed',
      );
    }
  });
});
