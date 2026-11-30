import { describe, expect, it } from 'vitest';
import {
  DIAS_DEMO, DIAS_PRUEBA, debeExpirar, demoExpirada, esEmpresaDemo, expirar, planPorPersonas, suscripcionDemo, suscripcionInicial,
} from './suscripcion';
import { derechosEfectivos, soloLectura } from '../planes/derechos';
import { derechosParaDoc } from '../planes/derechosDoc';
import type { Suscripcion } from '../planes/catalogo';

const ahora = new Date('2026-10-09T12:00:00Z');

describe('suscripcionInicial', () => {
  it('es una prueba de 14 días del plan indicado, de origen autoservicio', () => {
    const s = suscripcionInicial(ahora, 'esencial');
    expect(s).toMatchObject({ plan: 'esencial', estado: 'prueba', complementos: [], origen: 'autoservicio' });
    expect(s.periodoFin.toISOString()).toBe('2026-10-23T12:00:00.000Z');
    expect(DIAS_PRUEBA).toBe(14);
  });
});

describe('planPorPersonas', () => {
  it('1-3 => esencial, 4-10 => equipo, 11+ => firma; sin dato => equipo', () => {
    expect(planPorPersonas('1-3')).toBe('esencial');
    expect(planPorPersonas('4-10')).toBe('equipo');
    expect(planPorPersonas('11+')).toBe('firma');
    expect(planPorPersonas(undefined)).toBe('equipo');
  });
});

describe('suscripcionDemo', () => {
  it('es demo activa de origen manual y dura 14 días desde la creación', () => {
    const s = suscripcionDemo(ahora);
    expect(s).toMatchObject({ plan: 'demo', estado: 'activa', complementos: [], origen: 'manual' });
    expect(s.periodoFin.toISOString()).toBe('2026-10-23T12:00:00.000Z');
    expect(DIAS_DEMO).toBe(14);
  });
});

describe('esEmpresaDemo', () => {
  it('detecta esDemo y plan demo', () => {
    expect(esEmpresaDemo({ esDemo: true })).toBe(true);
    expect(esEmpresaDemo({ suscripcion: { plan: 'demo' } })).toBe(true);
  });
  it('false para el resto o null', () => {
    expect(esEmpresaDemo({ suscripcion: { plan: 'esencial' } })).toBe(false);
    expect(esEmpresaDemo({})).toBe(false);
    expect(esEmpresaDemo(null)).toBe(false);
    expect(esEmpresaDemo(undefined)).toBe(false);
  });
});

describe('debeExpirar', () => {
  const base = { suscripcion: { plan: 'esencial', estado: 'prueba', periodoFin: new Date('2026-10-09T11:59:00Z') } };
  it('expira una prueba cuyo periodoFin ya pasó (acepta Date y Timestamp)', () => {
    expect(debeExpirar(base, ahora)).toBe(true);
    expect(debeExpirar({ suscripcion: { ...base.suscripcion, periodoFin: { toDate: () => new Date('2026-10-01') } } }, ahora)).toBe(true);
  });
  it('expira exactamente en periodoFin (<=)', () => {
    expect(debeExpirar({ suscripcion: { ...base.suscripcion, periodoFin: ahora } }, ahora)).toBe(true);
  });
  it('no expira si aún queda tiempo, sin fecha, o no es prueba', () => {
    expect(debeExpirar({ suscripcion: { ...base.suscripcion, periodoFin: new Date('2026-10-20') } }, ahora)).toBe(false);
    expect(debeExpirar({ suscripcion: { plan: 'esencial', estado: 'prueba' } }, ahora)).toBe(false);
    expect(debeExpirar({ suscripcion: { ...base.suscripcion, estado: 'activa' } }, ahora)).toBe(false);
    expect(debeExpirar({}, ahora)).toBe(false);
  });
  it('nunca expira una demo', () => {
    expect(debeExpirar({ esDemo: true, suscripcion: base.suscripcion }, ahora)).toBe(false);
    expect(debeExpirar({ suscripcion: { ...base.suscripcion, plan: 'demo' } }, ahora)).toBe(false);
  });
});

describe('expirar', () => {
  it('pasa a vencida conservando el plan y periodoFin (queda en solo lectura, nunca se baja de plan)', () => {
    expect(expirar({ plan: 'equipo', estado: 'prueba', complementos: [], origen: 'autoservicio' })).toEqual({
      'suscripcion.estado': 'vencida',
    });
  });
  it('una prueba del alta, cerrada por el scheduler, sigue en solo lectura (también en las rules)', () => {
    const s = suscripcionInicial(ahora, 'equipo') as Suscripcion;
    const despues = new Date(new Date(s.periodoFin as Date).getTime() + 1000);
    const cerrada = { ...s, estado: expirar(s)['suscripcion.estado'] } as Suscripcion;
    expect(soloLectura(cerrada, despues)).toBe(true);
    expect(derechosParaDoc(cerrada, despues)!.soloLectura).toBe(true);
    expect(derechosEfectivos(cerrada, despues)).toEqual(derechosEfectivos({ ...s, estado: 'activa' } as Suscripcion, despues));
  });
});

describe('demoExpirada', () => {
  const demo = (periodoFin?: Date) => ({ esDemo: true, suscripcion: { plan: 'demo', estado: 'activa', periodoFin } });
  it('true cuando periodoFin <= ahora (acepta Timestamp)', () => {
    expect(demoExpirada(demo(new Date('2026-10-09T11:00:00Z')), ahora)).toBe(true);
    expect(demoExpirada(demo(ahora), ahora)).toBe(true);
    expect(demoExpirada({ suscripcion: { plan: 'demo', estado: 'activa', periodoFin: { toDate: () => new Date('2026-10-01') } } }, ahora)).toBe(true);
  });
  it('false si queda tiempo, no hay fecha (demo antigua) o no es demo', () => {
    expect(demoExpirada(demo(new Date('2026-10-20')), ahora)).toBe(false);
    expect(demoExpirada(demo(), ahora)).toBe(false);
    expect(demoExpirada({ suscripcion: { plan: 'esencial', estado: 'activa', periodoFin: new Date('2026-10-01') } }, ahora)).toBe(false);
    expect(demoExpirada(null, ahora)).toBe(false);
  });
});
