import type { Derechos, Funcion, Limite, Suscripcion } from './catalogo';
import { demoVencida, soloLectura } from './derechos';

/**
 * Clasificador PURO: ¿este error de escritura se debe al plan? Un `permission-denied` solo es ambiguo
 * (rol, cupo, función quitada, solo lectura), así que se decide mirando el estado ya cargado en el
 * cliente (derechos, contadores, demo). Si no es cosa del plan devuelve `null` y el error se muestra como siempre.
 */
export type RecursoBloqueo = Limite | Funcion | 'demo' | 'suscripcion';

export interface MotivoBloqueo {
  tipo: 'cupo' | 'funcion' | 'demoTerminada' | 'soloLectura';
  recurso: RecursoBloqueo;
  usado?: number;
  limite?: number;
  /** Texto concreto de la causa (p. ej. "te quedan 2 MB y el archivo ocupa 5 MB"); el modal lo muestra tal cual. */
  detalle?: string;
}

/** Lo que el llamador sabe de la escritura que ha fallado (qué cupo consume / qué función exige). */
export interface ContextoBloqueo {
  limite?: Limite;
  funcion?: Funcion;
}

export interface EstadoPlanBloqueo {
  derechos: Derechos;
  suscripcion: Suscripcion | null;
}

const CODIGOS_PERMISO = new Set(['permission-denied', 'unauthorized']);

/** Motivo de un bloqueo por solo lectura: la demo terminada tiene su propio texto; el resto es la suscripción. */
export function motivoSoloLectura(s: Suscripcion | null, ahora: Date): MotivoBloqueo {
  return demoVencida(s, ahora) ? { tipo: 'demoTerminada', recurso: 'demo' } : { tipo: 'soloLectura', recurso: 'suscripcion' };
}

function codigo(error: unknown): string | null {
  const raw = (error as { code?: unknown } | null)?.code;
  if (typeof raw !== 'string' || raw.length === 0) return null;
  return raw.slice(raw.lastIndexOf('/') + 1);
}

function cupo(recurso: Limite, derechos: Derechos, uso: (l: Limite) => number): MotivoBloqueo {
  return { tipo: 'cupo', recurso, usado: uso(recurso), limite: derechos.limites[recurso] };
}

export function motivoBloqueoPlan(
  error: unknown,
  contexto: ContextoBloqueo,
  plan: EstadoPlanBloqueo,
  uso: (limite: Limite) => number,
  ahora: Date,
): MotivoBloqueo | null {
  if (!error || typeof error !== 'object') return null;
  const code = codigo(error);

  // Errores propios que ya SON de cupo (no ambiguos).
  if (code === 'cupo-almacenamiento') {
    const detalle = (error as { message?: unknown }).message;
    return { ...cupo('documentosMB', plan.derechos, uso), ...(typeof detalle === 'string' && detalle ? { detalle } : {}) };
  }
  if ((error as { name?: unknown }).name === 'CupoIaAgotadoError') return cupo('iaMensajesMes', plan.derechos, uso);
  if ((error as { name?: unknown }).name === 'SoloLecturaIaError') return motivoSoloLectura(plan.suscripcion, ahora);
  if (code === 'resource-exhausted') {
    return contexto.limite === 'iaMensajesMes' ? cupo('iaMensajesMes', plan.derechos, uso) : null;
  }

  if (code === null || !CODIGOS_PERMISO.has(code)) return null;

  if (soloLectura(plan.suscripcion, ahora)) return motivoSoloLectura(plan.suscripcion, ahora);

  if (contexto.funcion && plan.derechos.funciones[contexto.funcion] !== true) {
    return { tipo: 'funcion', recurso: contexto.funcion };
  }

  if (contexto.limite) {
    const limite = plan.derechos.limites[contexto.limite];
    const usado = uso(contexto.limite);
    if (Number.isFinite(limite) && usado >= limite) return { tipo: 'cupo', recurso: contexto.limite, usado, limite };
  }
  return null;
}
