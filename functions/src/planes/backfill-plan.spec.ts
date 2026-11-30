import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs de scripts/ sin tipos
import { parchePlan, PLANES_VIGENTES } from '../../../scripts/backfill-plan-tier.lib.mjs';
import { CATALOGO } from './catalogo';
import { normalizarPlan, suscripcionLegada } from './derechos';

const sus = (p: Record<string, unknown>) => ({ plan: 'equipo', complementos: [], estado: 'activa', origen: 'manual', ...p });

describe('backfill de planes (pro/enterprise -> equipo/firma)', () => {
  it('pro => equipo y enterprise => firma, guardando planAnterior', () => {
    expect(parchePlan({ suscripcion: sus({ plan: 'pro' }) })).toEqual({ 'suscripcion.plan': 'equipo', 'suscripcion.planAnterior': 'pro' });
    expect(parchePlan({ suscripcion: sus({ plan: 'enterprise' }) })).toEqual({ 'suscripcion.plan': 'firma', 'suscripcion.planAnterior': 'enterprise' });
  });

  it('free (u otro valor desconocido) => equipo, igual que normalizarPlan', () => {
    expect(parchePlan({ suscripcion: sus({ plan: 'free' }) })).toEqual({ 'suscripcion.plan': 'equipo', 'suscripcion.planAnterior': 'free' });
    for (const plan of ['pro', 'enterprise', 'free', 'basic']) {
      expect(parchePlan({ suscripcion: sus({ plan }) })['suscripcion.plan']).toBe(normalizarPlan(plan));
    }
  });

  it("origen 'free' => 'autoservicio'", () => {
    expect(parchePlan({ suscripcion: sus({ origen: 'free' }) })).toEqual({ 'suscripcion.origen': 'autoservicio' });
  });

  it('sin suscripcion => la crea activa como la regla legada (equipo; enterprise => firma) con planAnterior', () => {
    expect(parchePlan({ plan: 'free' })).toEqual({
      suscripcion: { plan: 'equipo', complementos: [], estado: 'activa', origen: 'manual', planAnterior: 'free' },
    });
    expect(parchePlan({ plan: 'enterprise' })).toMatchObject({ suscripcion: { plan: 'firma', planAnterior: 'enterprise' } });
    expect(parchePlan({})).toEqual({
      suscripcion: { plan: 'equipo', complementos: [], estado: 'activa', origen: 'manual', planAnterior: null },
    });
    for (const plan of [undefined, 'free', 'pro', 'enterprise', 'firma']) {
      expect(parchePlan({ plan }).suscripcion.plan).toBe(suscripcionLegada(plan).plan);
    }
  });

  it('PLANES_VIGENTES es exactamente el catálogo (un plan nuevo no se reescribiría a equipo)', () => {
    expect([...PLANES_VIGENTES].sort()).toEqual(Object.keys(CATALOGO).sort());
  });

  it('una suscripcion que no es un mapa (array o texto) se reemplaza entera, guardando el valor previo', () => {
    expect(parchePlan({ suscripcion: ['x'] })).toEqual({
      suscripcion: { plan: 'equipo', complementos: [], estado: 'activa', origen: 'manual', planAnterior: '["x"]' },
    });
    expect(parchePlan({ suscripcion: 'pro' })).toMatchObject({ suscripcion: { plan: 'equipo', planAnterior: '"pro"' } });
  });

  it("free + activa + origen 'free' (prueba ya vencida del modelo anterior) => vencida, no un Equipo escribible", () => {
    expect(parchePlan({ suscripcion: sus({ plan: 'free', estado: 'activa', origen: 'free' }) })).toEqual({
      'suscripcion.plan': 'equipo', 'suscripcion.planAnterior': 'free',
      'suscripcion.origen': 'autoservicio', 'suscripcion.estado': 'vencida',
    });
  });

  it('free puesto a mano, o con la prueba todavía abierta, conserva su estado', () => {
    expect(parchePlan({ suscripcion: sus({ plan: 'free', estado: 'activa', origen: 'manual' }) })).not.toHaveProperty(['suscripcion.estado']);
    expect(parchePlan({ suscripcion: sus({ plan: 'free', estado: 'prueba', origen: 'free' }) })).not.toHaveProperty(['suscripcion.estado']);
  });

  it('una prueba vencida ya migrada no vuelve a cambiar', () => {
    expect(parchePlan({ suscripcion: sus({ plan: 'equipo', estado: 'vencida', origen: 'autoservicio', planAnterior: 'free' }) })).toEqual({});
  });

  it('es idempotente: un plan vigente o ya migrado no cambia', () => {
    for (const plan of ['demo', 'esencial', 'equipo', 'firma']) expect(parchePlan({ suscripcion: sus({ plan }) })).toEqual({});
    const migrada = { suscripcion: sus({ plan: 'equipo', planAnterior: 'pro' }) };
    expect(parchePlan(migrada)).toEqual({});
  });

  it('fuera de ese caso nunca toca estado, periodoFin, complementos ni ajustes', () => {
    const p = parchePlan({ suscripcion: sus({ plan: 'pro', estado: 'prueba', periodoFin: new Date(), complementos: ['tesoreria'], ajustes: { limites: {} } }) });
    expect(Object.keys(p).sort()).toEqual(['suscripcion.plan', 'suscripcion.planAnterior']);
  });
});
