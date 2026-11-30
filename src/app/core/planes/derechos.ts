import type { Modulo } from '../permissions/permissions';
import {
  CATALOGO, COMPLEMENTOS, FUNCIONES, LIMITES,
  type Derechos, type FechaFlexible, type Funcion, type Limite, type PlanId, type Suscripcion,
} from './catalogo';

/**
 * Lógica PURA de derechos — sin Angular ni DI. Recibe `ahora` explícito
 * (nada de `new Date()` escondido) para que los specs sean deterministas.
 */

const MS_DIA = 86_400_000;

export type EstadoCupo = 'ok' | 'aviso' | 'agotado';

export function aFecha(valor: FechaFlexible | undefined): Date | null {
  if (!valor) return null;
  if (valor instanceof Date) return valor;
  if (typeof valor === 'string') {
    const d = new Date(valor);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return typeof valor.toDate === 'function' ? valor.toDate() : null;
}

/** Valores guardados antes de los planes por tamaño de equipo (los migra scripts/backfill-plan-tier). */
const PLAN_ANTIGUO: Readonly<Record<string, PlanId>> = { pro: 'equipo', enterprise: 'firma' };

/** Plan guardado -> plan vigente. Traduce valores antiguos; lo desconocido (incluido `free`) cae a `equipo`. */
export function normalizarPlan(plan: string | null | undefined): PlanId {
  if (!plan) return 'equipo';
  if (Object.hasOwn(CATALOGO, plan)) return plan as PlanId;
  return Object.hasOwn(PLAN_ANTIGUO, plan) ? PLAN_ANTIGUO[plan] : 'equipo';
}

/**
 * Empresas SIN `suscripcion` (anteriores a este sistema).
 * El campo `plan` legado nunca se aplicó y el alta de superuser lo dejaba en 'free'
 * por defecto, así que NO es fiable: quien ya pagaba no debe perder nada.
 * Regla: todo es 'equipo', salvo 'enterprise'/'firma', que pasan a 'firma'.
 */
export function suscripcionLegada(planLegado?: string | null): Suscripcion {
  return {
    plan: planLegado === 'enterprise' || planLegado === 'firma' ? 'firma' : 'equipo',
    complementos: [],
    estado: 'activa',
    origen: 'manual',
  };
}

export function diasRestantes(periodoFin: FechaFlexible | undefined, ahora: Date): number {
  const fin = aFecha(periodoFin);
  if (!fin) return 0;
  return Math.max(0, Math.ceil((fin.getTime() - ahora.getTime()) / MS_DIA));
}

/** ¿Está en prueba inversa vigente? (estado 'prueba' y periodoFin futuro) */
export function enPruebaVigente(s: Suscripcion | null | undefined, ahora: Date): boolean {
  if (!s || s.estado !== 'prueba') return false;
  const fin = aFecha(s.periodoFin);
  return !!fin && fin.getTime() > ahora.getTime();
}

/** Demo con `periodoFin` alcanzado. Sin fecha (demos anteriores a la fase 3) no caduca. */
export function demoVencida(s: Suscripcion | null | undefined, ahora: Date): boolean {
  if (s?.plan !== 'demo') return false;
  const fin = aFecha(s.periodoFin);
  return !!fin && fin.getTime() <= ahora.getTime();
}

/** Vencida o cancelada (la demo caduca solo por su `periodoFin`). */
function caducada(s: Suscripcion): boolean {
  return s.plan !== 'demo' && (s.estado === 'vencida' || s.estado === 'cancelada');
}

/**
 * Solo lectura: los datos se conservan y se leen, pero no se escribe. Así acaba toda
 * suscripción que no está al día (nunca se baja de plan ni se ocultan datos):
 * prueba vencida (o sin fecha), vencida, cancelada y demo con `periodoFin` alcanzado.
 */
export function soloLectura(s: Suscripcion | null | undefined, ahora: Date): boolean {
  if (!s) return false;
  if (s.plan === 'demo') return demoVencida(s, ahora);
  if (caducada(s)) return true;
  return s.estado === 'prueba' && !enPruebaVigente(s, ahora);
}

function clonar(d: Derechos): Derechos {
  return { funciones: { ...d.funciones }, limites: { ...d.limites } };
}

/**
 * Derechos efectivos = plan ∪ complementos ∪ ajustes manuales (los ajustes mandan).
 * La prueba da los derechos del plan elegido al alta; al caducar se conserva el plan
 * (lo que cambia es `soloLectura`). `ahora` se mantiene en la firma por estabilidad del contrato.
 */
export function derechosEfectivos(s: Suscripcion | null | undefined, _ahora: Date): Derechos {
  const sus = s ?? suscripcionLegada();
  const base = clonar(CATALOGO[normalizarPlan(sus.plan)]);

  if (!caducada(sus)) {
    for (const id of sus.complementos ?? []) {
      const c = COMPLEMENTOS[id];
      if (!c) continue;
      for (const f of FUNCIONES) if (c.funciones?.[f]) base.funciones[f] = true;
      for (const l of LIMITES) {
        const extra = c.limitesExtra?.[l];
        if (extra) base.limites[l] += extra; // Infinity + n = Infinity
      }
    }
  }

  const aj = sus.ajustes;
  if (aj?.funciones) {
    for (const f of FUNCIONES) if (aj.funciones[f] !== undefined) base.funciones[f] = aj.funciones[f]!;
  }
  if (aj?.limites) {
    for (const l of LIMITES) {
      const v = aj.limites[l];
      if (v === null) base.limites[l] = Infinity;
      else if (v !== undefined) base.limites[l] = v;
    }
  }
  return base;
}

export function tieneFuncion(d: Derechos, f: Funcion): boolean {
  return d.funciones[f] === true;
}

export function limiteDe(d: Derechos, l: Limite): number {
  return d.limites[l];
}

/** ok < 80 % ≤ aviso < 100 % ≤ agotado. Ilimitado siempre ok; cupo 0 siempre agotado. */
export function estadoCupo(usado: number, limite: number): EstadoCupo {
  if (limite === Infinity) return 'ok';
  if (limite <= 0 || usado >= limite) return 'agotado';
  return usado / limite >= 0.8 ? 'aviso' : 'ok';
}

const FUNCION_DE_MODULO: Partial<Record<Modulo, Funcion>> = {
  Facturación: 'facturacion',
  Tesorería: 'tesoreria',
  RecepciónIA: 'recepcionIA',
  Informes: 'informes',
};

export function funcionDeModulo(modulo: Modulo): Funcion | null {
  return FUNCION_DE_MODULO[modulo] ?? null;
}

/** Rutas de pago que no tienen módulo de permisos. */
const FUNCION_DE_RUTA: Record<string, Funcion> = {
  '/agente-ia': 'agenteIA',
  '/llamadas': 'recepcionIA',
  '/informes': 'informes',
  '/facturacion': 'facturacion',
  '/tesoreria': 'tesoreria',
  '/recepcion-ia': 'recepcionIA',
};

export function funcionDeRuta(href: string): Funcion | null {
  return FUNCION_DE_RUTA[href] ?? null;
}
