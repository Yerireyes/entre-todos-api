import { describe, expect, it } from 'vitest';
import {
  createFamilySchema,
  createMemberSchema,
  createPenaltyRuleSchema,
  createPointAdjustmentSchema,
  createTaskLogSchema,
  decodePageCursor,
  encodePageCursor,
  registerBodySchema,
  updateMemberSchema,
  updateTaskSchema,
} from './index.js';

/** Cuerpo de registro válido salvo, quizá, el nombre. */
const registerBody = (name: string) => ({
  email: 'ana@example.com',
  name,
  password: crypto.randomUUID(),
});

describe('contratos', () => {
  it('aplica valores por defecto al crear una familia', () => {
    const family = createFamilySchema.parse({ name: 'Los Pérez', timezone: 'America/Lima' });
    expect(family).toMatchObject({ weekStartsOn: 1, periodType: 'weekly', targetPoints: null });
  });

  it('rechaza zonas horarias inválidas', () => {
    expect(createFamilySchema.safeParse({ name: 'X Y', timezone: 'Lima' }).success).toBe(false);
  });

  it('una regla por ventana necesita una ventana suficiente', () => {
    const result = createPenaltyRuleSchema.safeParse({
      name: 'Tres de cuatro',
      mode: 'window',
      missesRequired: 3,
      windowPeriods: 2,
    });
    expect(result.success).toBe(false);
  });

  it('no permite registrar tareas en el futuro', () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    const result = createTaskLogSchema.safeParse({
      taskId: '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4d',
      doneAt: tomorrow,
    });
    expect(result.success).toBe(false);
  });

  it('editar una tarea no rellena los campos que no se envían', () => {
    expect(updateTaskSchema.parse({ active: false })).toEqual({ active: false });
    expect(updateTaskSchema.safeParse({}).success).toBe(false);
  });

  it('el nombre de un miembro tiene al menos 2 caracteres, sin contar espacios', () => {
    expect(createMemberSchema.safeParse({ displayName: ' A ' }).success).toBe(false);
    expect(updateMemberSchema.safeParse({ displayName: 'A' }).success).toBe(false);
    expect(createMemberSchema.parse({ displayName: ' Bo ' }).displayName).toBe('Bo');
  });

  it('el nombre de una cuenta sigue las mismas reglas que el de un miembro (2 a 40)', () => {
    expect(registerBodySchema.safeParse(registerBody(' A ')).success).toBe(false);
    expect(registerBodySchema.safeParse(registerBody('a'.repeat(41))).success).toBe(false);
    expect(registerBodySchema.parse(registerBody(' Bo ')).name).toBe('Bo');
    expect(registerBodySchema.safeParse(registerBody('a'.repeat(40))).success).toBe(true);
  });

  it('el cursor de página ida y vuelta, y rechaza los que no emitió la API', () => {
    const cursor = {
      at: new Date('2026-12-15T10:00:00.123Z'),
      id: '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4d',
    };
    const encoded = encodePageCursor(cursor);
    expect(encoded).toMatch(/^[\w-]+$/);
    expect(decodePageCursor(encoded)).toEqual(cursor);
    for (const invalid of ['nope', btoa('2026-12-15|no-uuid'), btoa('x|y|z'), '%%%']) {
      expect(decodePageCursor(invalid)).toBeNull();
    }
  });

  it('un ajuste de puntos es un bono o un descuento, nunca 0, con un motivo', () => {
    const memberId = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4d';
    const valid = (points: number, reason = 'Ayudó sin que se lo pidieran') =>
      createPointAdjustmentSchema.safeParse({ memberId, points, reason }).success;
    expect([valid(-100), valid(-5), valid(10), valid(100)]).toEqual([true, true, true, true]);
    expect([valid(0), valid(101), valid(-101), valid(2.5)]).toEqual([false, false, false, false]);
    expect(valid(5, '  ok  ')).toBe(false);
    expect(
      createPointAdjustmentSchema.parse({ memberId, points: 5, reason: ' Bien ' }).reason,
    ).toBe('Bien');
  });
});
