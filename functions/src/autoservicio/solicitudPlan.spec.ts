import { describe, expect, it } from 'vitest';
import { debeAvisar, solicitudPlanDoc, validarSolicitudPlan } from './solicitudPlan';

describe('validarSolicitudPlan', () => {
  it('acepta empresa y plan de pago; el teléfono es opcional y se recorta', () => {
    expect(validarSolicitudPlan({ companyId: 'c1', plan: 'equipo' })).toEqual({ ok: true, valor: { companyId: 'c1', plan: 'equipo' } });
    expect(validarSolicitudPlan({ companyId: 'c1', plan: 'esencial', telefono: '  +34 600 11 22 33 ' })).toEqual({
      ok: true, valor: { companyId: 'c1', plan: 'esencial', telefono: '+34 600 11 22 33' },
    });
    expect(validarSolicitudPlan({ companyId: 'c1', plan: 'firma', telefono: '' })).toEqual({ ok: true, valor: { companyId: 'c1', plan: 'firma' } });
  });
  it('rechaza un plan que no se vende (demo, free, desconocido) y una empresa no válida', () => {
    for (const plan of ['demo', 'free', 'pro', '', undefined, 7]) {
      expect(validarSolicitudPlan({ companyId: 'c1', plan })).toEqual({ ok: false, campos: ['plan'] });
    }
    for (const companyId of ['', undefined, 7, 'a/b', 'x'.repeat(129)]) {
      expect(validarSolicitudPlan({ companyId, plan: 'equipo' })).toEqual({ ok: false, campos: ['companyId'] });
    }
    expect(validarSolicitudPlan(null)).toEqual({ ok: false, campos: ['companyId', 'plan'] });
  });
  it('rechaza un teléfono con letras, demasiado corto o demasiado largo', () => {
    const relleno = `+34 6${' '.repeat(100)}00 11 22 33`; // 9 dígitos válidos, pero más de 32 caracteres
    for (const telefono of ['llámame', '12345', '+34 600 11 22 33 44 55 66 77', 600112233, '<script>', relleno]) {
      expect(validarSolicitudPlan({ companyId: 'c1', plan: 'equipo', telefono })).toEqual({ ok: false, campos: ['telefono'] });
    }
  });
});

describe('solicitudPlanDoc', () => {
  const fin = new Date('2026-12-14T00:00:00Z');
  const empresa = {
    name: 'García Abogados', pais: 'CO', moneda: 'COP', personas: '4-10',
    suscripcion: { plan: 'equipo', estado: 'prueba', periodoFin: fin },
  };
  const quien = { uid: 'u1', email: 'ana@garcia.co', nombre: 'Ana García', rol: 'Admin' };

  it('primera solicitud: guarda despacho, plan pedido, suscripción actual, tamaño, país y quién la pide', () => {
    expect(solicitudPlanDoc({ companyId: 'c1', plan: 'equipo', telefono: '+57 300 1112233' }, { ...quien, empresa, desdeDemo: false, previa: undefined }))
      .toEqual({
        companyId: 'c1', empresa: 'García Abogados', plan: 'equipo',
        planActual: 'equipo', estadoSuscripcion: 'prueba', periodoFin: fin,
        personas: '4-10', pais: 'CO', moneda: 'COP',
        uid: 'u1', email: 'ana@garcia.co', nombre: 'Ana García', rol: 'Admin', telefono: '+57 300 1112233',
        desdeDemo: false, estado: 'pendiente', veces: 1, atendidaEn: null,
      });
  });
  it('empresa legada sin suscripción, sin tamaño y sin nombre de usuario: los huecos quedan en null', () => {
    const d = solicitudPlanDoc({ companyId: 'c1', plan: 'firma' }, { uid: 'u1', email: 'a@b.es', empresa: { name: 'D' }, desdeDemo: true, previa: undefined });
    expect(d).toMatchObject({
      planActual: null, estadoSuscripcion: null, periodoFin: null, personas: null, pais: null, moneda: null,
      nombre: null, rol: null, telefono: null, desdeDemo: true,
    });
  });
  it('volver a pedir: cuenta las veces, vuelve a pendiente y conserva el teléfono dado antes', () => {
    const previa = { veces: 2, estado: 'atendida', telefono: '+34 600 11 22 33', plan: 'esencial', uid: 'u1' };
    const d = solicitudPlanDoc({ companyId: 'c1', plan: 'equipo' }, { ...quien, empresa, desdeDemo: false, previa });
    expect(d).toMatchObject({ plan: 'equipo', veces: 3, estado: 'pendiente', atendidaEn: null, telefono: '+34 600 11 22 33' });
    const conNuevo = solicitudPlanDoc({ companyId: 'c1', plan: 'equipo', telefono: '+34 611 00 00 00' }, { ...quien, empresa, desdeDemo: false, previa });
    expect(conNuevo['telefono']).toBe('+34 611 00 00 00');
  });
  it('el teléfono anterior solo se conserva si lo dio la misma persona', () => {
    const previa = { veces: 1, estado: 'pendiente', telefono: '+34 600 11 22 33', uid: 'otra' };
    expect(solicitudPlanDoc({ companyId: 'c1', plan: 'equipo' }, { ...quien, empresa, desdeDemo: false, previa })['telefono']).toBeNull();
  });
  it('un tamaño de equipo que no es uno de los tres se guarda como null; el nombre se corta a 200', () => {
    const d = solicitudPlanDoc({ companyId: 'c1', plan: 'equipo' }, { ...quien, nombre: 'n'.repeat(500), empresa: { ...empresa, personas: 'muchísimas' }, desdeDemo: false, previa: undefined });
    expect(d['personas']).toBeNull();
    expect((d['nombre'] as string).length).toBe(200);
  });
  it('un contador previo corrupto empieza de nuevo en 1', () => {
    const d = solicitudPlanDoc({ companyId: 'c1', plan: 'equipo' }, { ...quien, empresa, desdeDemo: false, previa: { veces: 'muchas' } });
    expect(d['veces']).toBe(1);
  });
});

describe('debeAvisar', () => {
  it('avisa de una solicitud nueva y de una que vuelve tras haber sido atendida', () => {
    expect(debeAvisar(undefined)).toBe(true);
    expect(debeAvisar({ estado: 'atendida', plan: 'equipo' })).toBe(true);
  });
  it('mientras sigue pendiente no vuelve a avisar: repetir la petición no puede inundar de avisos', () => {
    expect(debeAvisar({ estado: 'pendiente', plan: 'equipo' })).toBe(false);
  });
});
