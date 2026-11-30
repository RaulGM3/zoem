import { describe, expect, it } from 'vitest';
import { ajusteLlamada, empresaDeLlamada, eventoCaducado, type LlamadaContada } from './llamadas';

const mappings: Record<string, Record<string, unknown>> = {
  ag1: { agentId: 'ag1', companyId: 'c1' },
  roto: { agentId: 'roto', companyId: 42 },
};
const leer = async (agentId: string) => mappings[agentId];

describe('empresaDeLlamada', () => {
  it('resuelve la empresa por agentMappings/{agentId}.companyId', async () => {
    expect(await empresaDeLlamada({ agentId: 'ag1', duracionSegundos: 30 }, leer)).toBe('c1');
  });
  it('sin agentId, sin mapping o con companyId inválido => null (se registra y se omite)', async () => {
    expect(await empresaDeLlamada({ duracionSegundos: 30 }, leer)).toBeNull();
    expect(await empresaDeLlamada({ agentId: 'otro' }, leer)).toBeNull();
    expect(await empresaDeLlamada({ agentId: 'roto' }, leer)).toBeNull();
    expect(await empresaDeLlamada({ agentId: '' }, leer)).toBeNull();
    expect(await empresaDeLlamada(undefined, leer)).toBeNull();
  });
  it('si la lectura del mapping falla, rechaza: no se confunde con "sin mapping"', async () => {
    const falla = async () => {
      throw new Error('UNAVAILABLE');
    };
    await expect(empresaDeLlamada({ agentId: 'ag1' }, falla)).rejects.toThrow('UNAVAILABLE');
  });
});

describe('ajusteLlamada', () => {
  it('la primera vez suma toda la duración en el mes actual', () => {
    expect(ajusteLlamada(undefined, 600, '2026-12')).toEqual({ delta: 600, registro: { segundos: 600, periodo: '2026-12' } });
  });
  it('un evento repetido (misma duración ya contada) no suma nada', () => {
    expect(ajusteLlamada({ segundos: 600, periodo: '2026-12' }, 600, '2026-12')).toBeNull();
  });
  it('una llamada creada sin duración no registra nada, y se cuenta cuando la duración llega', () => {
    expect(ajusteLlamada(undefined, 0, '2026-12')).toBeNull();
    expect(ajusteLlamada(undefined, 540, '2026-12')).toEqual({ delta: 540, registro: { segundos: 540, periodo: '2026-12' } });
  });
  it('si la duración crece suma solo la diferencia, en el mes en que se contó la primera vez', () => {
    expect(ajusteLlamada({ segundos: 100, periodo: '2026-11' }, 160, '2026-12')).toEqual({
      delta: 60, registro: { segundos: 160, periodo: '2026-11' },
    });
  });
  it('lo contado nunca baja (una reescritura sin duración no descuenta)', () => {
    expect(ajusteLlamada({ segundos: 540, periodo: '2026-12' }, 0, '2026-12')).toBeNull();
    expect(ajusteLlamada({ segundos: 540, periodo: '2026-12' }, 300, '2026-12')).toBeNull();
  });
  it('un registro corrupto cuenta como no contado', () => {
    const corrupto = { segundos: 'x', periodo: 7 } as unknown as LlamadaContada;
    expect(ajusteLlamada(corrupto, 90, '2026-12')).toEqual({ delta: 90, registro: { segundos: 90, periodo: '2026-12' } });
  });
});

describe('eventoCaducado', () => {
  const ahora = new Date('2026-12-01T12:00:00Z');
  it('un evento reciente se sigue reintentando; uno de más de 6 horas se descarta', () => {
    expect(eventoCaducado(new Date('2026-12-01T11:59:00Z'), ahora)).toBe(false);
    expect(eventoCaducado(new Date('2026-12-01T06:00:00Z'), ahora)).toBe(false);
    expect(eventoCaducado(new Date('2026-12-01T05:59:59Z'), ahora)).toBe(true);
  });
});
