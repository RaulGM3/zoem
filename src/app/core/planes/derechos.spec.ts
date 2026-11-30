import { describe, it, expect } from 'vitest';
import {
  demoVencida,
  derechosEfectivos,
  diasRestantes,
  estadoCupo,
  funcionDeModulo,
  funcionDeRuta,
  limiteDe,
  normalizarPlan,
  soloLectura,
  suscripcionLegada,
  tieneFuncion,
} from './derechos';
import { FUNCIONES, type Suscripcion } from './catalogo';

const AHORA = new Date('2026-10-09T12:00:00Z');
const manana = new Date('2026-10-10T12:00:00Z');
const ayer = new Date('2026-10-08T12:00:00Z');

const sus = (parcial: Partial<Suscripcion>): Suscripcion => ({
  plan: 'equipo',
  complementos: [],
  estado: 'activa',
  origen: 'manual',
  ...parcial,
});

describe('derechosEfectivos', () => {
  it('los tres planes de pago incluyen todas las funciones', () => {
    for (const plan of ['esencial', 'equipo', 'firma'] as const) {
      const d = derechosEfectivos(sus({ plan }), AHORA);
      for (const f of FUNCIONES) expect(tieneFuncion(d, f)).toBe(true);
    }
  });

  it('cupos ocultos de uso justo: almacenamiento y mensajes de IA; el resto ilimitado', () => {
    const esperado = {
      esencial: { documentosMB: 102_400, iaMensajesMes: 500 },
      equipo: { documentosMB: 512_000, iaMensajesMes: 1500 },
      firma: { documentosMB: 1_048_576, iaMensajesMes: 4000 },
    } as const;
    for (const plan of ['esencial', 'equipo', 'firma'] as const) {
      const d = derechosEfectivos(sus({ plan }), AHORA);
      expect(d.limites).toEqual({
        usuarios: Infinity, plantillas: Infinity, accionesMes: Infinity, casosActivos: Infinity, contactos: Infinity,
        ...esperado[plan],
      });
    }
  });

  it('demo vigente: todas las funciones pero cupos de uso bajos', () => {
    const d = derechosEfectivos(sus({ plan: 'demo', periodoFin: manana }), AHORA);
    for (const f of FUNCIONES) expect(tieneFuncion(d, f)).toBe(true);
    expect(d.limites).toMatchObject({
      usuarios: 1, plantillas: 3, casosActivos: 10, contactos: 10, accionesMes: 5, iaMensajesMes: 10, documentosMB: 50,
    });
  });

  it('un complemento suma cupos al plan (ilimitado sigue ilimitado)', () => {
    const d = derechosEfectivos(sus({ plan: 'demo', complementos: ['usuariosExtra5'] }), AHORA);
    expect(limiteDe(d, 'usuarios')).toBe(6);
    expect(limiteDe(derechosEfectivos(sus({ plan: 'firma', complementos: ['usuariosExtra5'] }), AHORA), 'usuarios')).toBe(Infinity);
  });

  it('la tarifa plana de Recepción IA no cambia derechos (solo se factura)', () => {
    const con = derechosEfectivos(sus({ plan: 'equipo', complementos: ['recepcionIATarifaPlana'] }), AHORA);
    expect(con).toEqual(derechosEfectivos(sus({ plan: 'equipo' }), AHORA));
  });

  it('ignora complementos desconocidos', () => {
    const s = sus({ complementos: ['inexistente' as never] });
    expect(() => derechosEfectivos(s, AHORA)).not.toThrow();
  });

  it('los ajustes manuales prevalecen (null = ilimitado)', () => {
    const d = derechosEfectivos(
      sus({ plan: 'esencial', ajustes: { funciones: { informes: false }, limites: { documentosMB: null, usuarios: 3 } } }),
      AHORA,
    );
    expect(tieneFuncion(d, 'informes')).toBe(false);
    expect(limiteDe(d, 'documentosMB')).toBe(Infinity);
    expect(limiteDe(d, 'usuarios')).toBe(3);
  });

  describe('prueba inversa', () => {
    it('en prueba vigente da los derechos del plan elegido al alta', () => {
      const d = derechosEfectivos(sus({ plan: 'esencial', estado: 'prueba', periodoFin: manana }), AHORA);
      expect(d).toEqual(derechosEfectivos(sus({ plan: 'esencial' }), AHORA));
    });
    it('prueba vencida conserva el mismo plan (nunca baja de plan)', () => {
      const d = derechosEfectivos(sus({ plan: 'firma', estado: 'prueba', periodoFin: ayer }), AHORA);
      expect(d).toEqual(derechosEfectivos(sus({ plan: 'firma' }), AHORA));
    });
  });

  describe('estado de la suscripción', () => {
    it('vencida o cancelada conserva el plan y pierde complementos', () => {
      for (const estado of ['vencida', 'cancelada'] as const) {
        const d = derechosEfectivos(sus({ plan: 'equipo', estado, complementos: ['usuariosExtra5'] }), AHORA);
        expect(d).toEqual(derechosEfectivos(sus({ plan: 'equipo' }), AHORA));
      }
    });
    it('demo con periodoFin pasado conserva los derechos de la demo', () => {
      const d = derechosEfectivos(sus({ plan: 'demo', periodoFin: ayer }), AHORA);
      expect(d).toEqual(derechosEfectivos(sus({ plan: 'demo', periodoFin: manana }), AHORA));
    });
  });

  describe('planes guardados con valores antiguos o desconocidos', () => {
    it('pro => equipo, enterprise => firma, free y desconocidos => equipo', () => {
      const de = (plan: string) => derechosEfectivos(sus({ plan: plan as never }), AHORA);
      expect(de('pro')).toEqual(de('equipo'));
      expect(de('enterprise')).toEqual(de('firma'));
      expect(de('free')).toEqual(de('equipo'));
      expect(de('toString')).toEqual(de('equipo'));
    });
  });
});

describe('normalizarPlan', () => {
  it('conserva los planes vigentes', () => {
    for (const p of ['demo', 'esencial', 'equipo', 'firma'] as const) expect(normalizarPlan(p)).toBe(p);
  });
  it('traduce los valores antiguos y cae a equipo ante lo desconocido', () => {
    expect(normalizarPlan('pro')).toBe('equipo');
    expect(normalizarPlan('enterprise')).toBe('firma');
    expect(normalizarPlan('free')).toBe('equipo');
    expect(normalizarPlan('constructor')).toBe('equipo');
    expect(normalizarPlan(undefined)).toBe('equipo');
    expect(normalizarPlan(null)).toBe('equipo');
  });
});

describe('demoVencida', () => {
  it('demo con periodoFin <= ahora está vencida', () => {
    expect(demoVencida(sus({ plan: 'demo', periodoFin: ayer }), AHORA)).toBe(true);
    expect(demoVencida(sus({ plan: 'demo', periodoFin: AHORA }), AHORA)).toBe(true);
  });
  it('demo vigente, sin fecha o de otro plan no está vencida', () => {
    expect(demoVencida(sus({ plan: 'demo', periodoFin: manana }), AHORA)).toBe(false);
    expect(demoVencida(sus({ plan: 'demo' }), AHORA)).toBe(false);
    expect(demoVencida(sus({ plan: 'equipo', periodoFin: ayer }), AHORA)).toBe(false);
    expect(demoVencida(null, AHORA)).toBe(false);
  });
});

describe('soloLectura', () => {
  it('suscripción activa o prueba vigente: se puede escribir', () => {
    expect(soloLectura(sus({ plan: 'equipo' }), AHORA)).toBe(false);
    expect(soloLectura(sus({ plan: 'esencial', estado: 'prueba', periodoFin: manana }), AHORA)).toBe(false);
    expect(soloLectura(null, AHORA)).toBe(false);
  });
  it('una suscripción activa nunca es de solo lectura, tenga la fecha que tenga', () => {
    for (const plan of ['esencial', 'equipo', 'firma', 'pro'] as Suscripcion['plan'][]) {
      for (const periodoFin of [undefined, ayer, manana]) expect(soloLectura(sus({ plan, periodoFin }), AHORA)).toBe(false);
    }
  });
  it('prueba vencida o sin fecha: solo lectura', () => {
    expect(soloLectura(sus({ plan: 'esencial', estado: 'prueba', periodoFin: ayer }), AHORA)).toBe(true);
    expect(soloLectura(sus({ plan: 'esencial', estado: 'prueba', periodoFin: AHORA }), AHORA)).toBe(true);
    expect(soloLectura(sus({ plan: 'esencial', estado: 'prueba' }), AHORA)).toBe(true);
  });
  it('vencida o cancelada: solo lectura', () => {
    expect(soloLectura(sus({ plan: 'firma', estado: 'vencida' }), AHORA)).toBe(true);
    expect(soloLectura(sus({ plan: 'firma', estado: 'cancelada' }), AHORA)).toBe(true);
  });
  it('demo: solo cuando su periodoFin pasó (sin fecha no caduca, aunque diga vencida)', () => {
    expect(soloLectura(sus({ plan: 'demo', periodoFin: ayer }), AHORA)).toBe(true);
    expect(soloLectura(sus({ plan: 'demo', periodoFin: manana }), AHORA)).toBe(false);
    expect(soloLectura(sus({ plan: 'demo', estado: 'vencida' }), AHORA)).toBe(false);
  });
});

describe('empresas legadas (sin suscripcion)', () => {
  it('sin suscripcion => equipo, con todas las funciones', () => {
    for (const s of [null, undefined]) {
      const d = derechosEfectivos(s, AHORA);
      expect(d).toEqual(derechosEfectivos(sus({ plan: 'equipo' }), AHORA));
    }
  });
  it('suscripcionLegada: enterprise o firma => firma; el resto => equipo', () => {
    expect(suscripcionLegada(undefined).plan).toBe('equipo');
    expect(suscripcionLegada('enterprise').plan).toBe('firma');
    expect(suscripcionLegada('firma').plan).toBe('firma');
    expect(suscripcionLegada('pro').plan).toBe('equipo');
    expect(suscripcionLegada('free').plan).toBe('equipo');
    expect(suscripcionLegada('esencial').plan).toBe('equipo');
    expect(suscripcionLegada('basic').plan).toBe('equipo');
  });
});

describe('estadoCupo', () => {
  it('ok por debajo del 80 %', () => {
    expect(estadoCupo(3, 5)).toBe('ok');
  });
  it('aviso desde el 80 %', () => {
    expect(estadoCupo(4, 5)).toBe('aviso');
  });
  it('agotado al 100 % o más', () => {
    expect(estadoCupo(5, 5)).toBe('agotado');
    expect(estadoCupo(9, 5)).toBe('agotado');
  });
  it('ilimitado siempre ok', () => {
    expect(estadoCupo(1_000_000, Infinity)).toBe('ok');
  });
  it('cupo 0 con cualquier uso está agotado', () => {
    expect(estadoCupo(0, 0)).toBe('agotado');
  });
});

describe('diasRestantes', () => {
  it('redondea hacia arriba', () => {
    expect(diasRestantes(manana, AHORA)).toBe(1);
    expect(diasRestantes(new Date('2026-10-23T11:00:00Z'), AHORA)).toBe(14);
  });
  it('0 si venció o no hay fecha', () => {
    expect(diasRestantes(ayer, AHORA)).toBe(0);
    expect(diasRestantes(null, AHORA)).toBe(0);
  });
});

describe('funcionDeModulo / funcionDeRuta', () => {
  it('mapea módulos de pago', () => {
    expect(funcionDeModulo('Facturación')).toBe('facturacion');
    expect(funcionDeModulo('Tesorería')).toBe('tesoreria');
    expect(funcionDeModulo('RecepciónIA')).toBe('recepcionIA');
    expect(funcionDeModulo('Informes')).toBe('informes');
  });
  it('módulos sin función propia no se gatean', () => {
    expect(funcionDeModulo('Casos')).toBeNull();
    expect(funcionDeModulo('Configuración')).toBeNull();
  });
  it('mapea rutas sin módulo', () => {
    expect(funcionDeRuta('/agente-ia')).toBe('agenteIA');
    expect(funcionDeRuta('/llamadas')).toBe('recepcionIA');
    expect(funcionDeRuta('/informes')).toBe('informes');
    expect(funcionDeRuta('/casos')).toBeNull();
  });
});
