import { describe, expect, it } from 'vitest';
import { getPeriodContaining, getPreviousPeriod, isValidTimeZone } from './periods.js';

const iso = (bounds: { start: Date; end: Date }) => ({
  start: bounds.start.toISOString(),
  end: bounds.end.toISOString(),
});

describe('getPeriodContaining', () => {
  it('semana de lunes a lunes en la zona horaria de la familia', () => {
    const bounds = getPeriodContaining(new Date('2026-12-16T15:00:00Z'), {
      type: 'weekly',
      timezone: 'America/Mexico_City',
      weekStartsOn: 1,
    });
    expect(iso(bounds)).toEqual({
      start: '2026-12-14T06:00:00.000Z',
      end: '2026-12-21T06:00:00.000Z',
    });
  });

  it('un domingo por la noche en México sigue siendo la semana anterior aunque en UTC ya sea lunes', () => {
    const bounds = getPeriodContaining(new Date('2026-12-21T03:00:00Z'), {
      type: 'weekly',
      timezone: 'America/Mexico_City',
      weekStartsOn: 1,
    });
    expect(bounds.start.toISOString()).toBe('2026-12-14T06:00:00.000Z');
  });

  it('respeta el cambio de horario (semana de 167 horas en Madrid)', () => {
    const bounds = getPeriodContaining(new Date('2026-03-25T12:00:00Z'), {
      type: 'weekly',
      timezone: 'Europe/Madrid',
      weekStartsOn: 1,
    });
    expect(iso(bounds)).toEqual({
      start: '2026-03-22T23:00:00.000Z',
      end: '2026-03-29T22:00:00.000Z',
    });
  });

  it('mes calendario', () => {
    const bounds = getPeriodContaining(new Date('2026-12-14T12:00:00Z'), {
      type: 'monthly',
      timezone: 'America/Bogota',
      weekStartsOn: 1,
    });
    expect(iso(bounds)).toEqual({
      start: '2026-12-01T05:00:00.000Z',
      end: '2027-01-01T05:00:00.000Z',
    });
  });

  it('quincenas alineadas con la fecha ancla', () => {
    const config = {
      type: 'biweekly' as const,
      timezone: 'America/Mexico_City',
      weekStartsOn: 1 as const,
      anchor: new Date('2026-12-07T18:00:00Z'),
    };
    expect(iso(getPeriodContaining(new Date('2026-12-16T12:00:00Z'), config))).toEqual({
      start: '2026-12-07T06:00:00.000Z',
      end: '2026-12-21T06:00:00.000Z',
    });
    expect(getPeriodContaining(new Date('2026-12-22T12:00:00Z'), config).start.toISOString()).toBe(
      '2026-12-21T06:00:00.000Z',
    );
  });
});

describe('getPreviousPeriod', () => {
  it('devuelve el periodo recién terminado', () => {
    const bounds = getPreviousPeriod(new Date('2026-12-14T06:30:00Z'), {
      type: 'weekly',
      timezone: 'America/Mexico_City',
      weekStartsOn: 1,
    });
    expect(iso(bounds)).toEqual({
      start: '2026-12-07T06:00:00.000Z',
      end: '2026-12-14T06:00:00.000Z',
    });
  });
});

describe('validaciones', () => {
  it('rechaza una zona horaria inválida en vez de calcular fechas erróneas', () => {
    expect(() =>
      getPeriodContaining(new Date(), { type: 'weekly', timezone: 'Lima', weekStartsOn: 1 }),
    ).toThrow(RangeError);
  });
});

describe('isValidTimeZone', () => {
  it('acepta zonas IANA y rechaza texto inválido', () => {
    expect(isValidTimeZone('America/Lima')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Marte/Olympus')).toBe(false);
  });
});
