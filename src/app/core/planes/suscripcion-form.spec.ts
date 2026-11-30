import { describe, it, expect } from 'vitest';
import type { Suscripcion } from './catalogo';
import { formDesdeSuscripcion, suscripcionDesdeForm } from './suscripcion-form';

describe('suscripcionDesdeForm', () => {
  it('sin plan elegido no escribe suscripcion (empresa legada)', () => {
    expect(suscripcionDesdeForm({ plan: '', estado: 'activa', periodoFin: '', complementos: [] })).toBeUndefined();
  });

  it('construye la suscripcion manual', () => {
    const s = suscripcionDesdeForm({ plan: 'equipo', estado: 'activa', periodoFin: '', complementos: ['tesoreria'] })!;
    expect(s).toEqual({ plan: 'equipo', estado: 'activa', complementos: ['tesoreria'], origen: 'manual' });
    expect('periodoFin' in s).toBe(false);
  });

  it('periodoFin llega como Date al final del día (UTC)', () => {
    const s = suscripcionDesdeForm({ plan: 'esencial', estado: 'prueba', periodoFin: '2026-10-23', complementos: [] })!;
    expect(s.periodoFin).toEqual(new Date('2026-10-23T23:59:59Z'));
  });

  it('conserva ajustes y origen previos (p. ej. stripe)', () => {
    const previa: Suscripcion = {
      plan: 'equipo', estado: 'activa', complementos: [], origen: 'stripe', ajustes: { limites: { usuarios: 20 } },
    };
    const s = suscripcionDesdeForm({ plan: 'equipo', estado: 'activa', periodoFin: '', complementos: [] }, previa)!;
    expect(s.ajustes).toEqual({ limites: { usuarios: 20 } });
    expect(s.origen).toBe('stripe');
  });

  it('conserva planAnterior (lo guarda el backfill para poder revertir la migración)', () => {
    const previa: Suscripcion = { plan: 'equipo', estado: 'activa', complementos: [], origen: 'manual', planAnterior: 'pro' };
    const s = suscripcionDesdeForm({ plan: 'firma', estado: 'activa', periodoFin: '', complementos: [] }, previa)!;
    expect(s.planAnterior).toBe('pro');
    const sinAnterior = suscripcionDesdeForm({ plan: 'firma', estado: 'activa', periodoFin: '', complementos: [] })!;
    expect('planAnterior' in sinAnterior).toBe(false);
  });
});

describe('formDesdeSuscripcion', () => {
  it('sin suscripcion: plan vacío', () => {
    expect(formDesdeSuscripcion(undefined)).toEqual({ plan: '', estado: 'activa', periodoFin: '', complementos: [] });
  });
  it('lee Timestamp y lo pasa a yyyy-mm-dd', () => {
    const f = formDesdeSuscripcion({
      plan: 'esencial', estado: 'prueba', complementos: ['tesoreria'], origen: 'autoservicio',
      periodoFin: { toDate: () => new Date('2026-10-23T23:59:59Z') },
    });
    expect(f).toEqual({ plan: 'esencial', estado: 'prueba', periodoFin: '2026-10-23', complementos: ['tesoreria'] });
  });
});
