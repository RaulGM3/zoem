// Lógica PURA de las solicitudes de plan (cierre asistido): validación de la petición y forma del documento
// `solicitudesPlan/{companyId}`. Los valores de servidor (fechas) los añade el callable.
import { PLANES_PAGO, TAMANOS_EQUIPO, type PlanPago, type TamanoEquipo } from '../planes/catalogo';
import type { Validacion } from './validar';

export interface SolicitudPlan {
  companyId: string;
  plan: PlanPago;
  telefono?: string;
}

const COMPANY_ID_MAX = 128;
const TELEFONO_DIGITOS_MIN = 7;
const TELEFONO_DIGITOS_MAX = 15;
const TELEFONO_MAX = 32;
const NOMBRE_MAX = 200;

function registro(data: unknown): Record<string, unknown> {
  return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
}

/** Teléfono tal y como se escribe a mano: dígitos, espacios, `+ ( ) - .`; entre 7 y 15 dígitos (E.164), 32 caracteres como mucho. */
function telefonoValido(valor: string): boolean {
  if (valor.length > TELEFONO_MAX || !/^[+\d\s().-]+$/.test(valor)) return false;
  const digitos = valor.replace(/\D/g, '').length;
  return digitos >= TELEFONO_DIGITOS_MIN && digitos <= TELEFONO_DIGITOS_MAX;
}

export function validarSolicitudPlan(data: unknown): Validacion<SolicitudPlan> {
  const d = registro(data);
  const campos: string[] = [];

  const companyId = d['companyId'];
  if (typeof companyId !== 'string' || !companyId || companyId.length > COMPANY_ID_MAX || companyId.includes('/')) {
    campos.push('companyId');
  }
  if (!PLANES_PAGO.includes(d['plan'] as PlanPago)) campos.push('plan');

  let telefono: string | undefined;
  const t = d['telefono'];
  if (t !== undefined && t !== null && t !== '') {
    if (typeof t === 'string' && telefonoValido(t.trim())) telefono = t.trim();
    else campos.push('telefono');
  }

  if (campos.length > 0) return { ok: false, campos };
  return { ok: true, valor: { companyId: companyId as string, plan: d['plan'] as PlanPago, ...(telefono ? { telefono } : {}) } };
}

export interface ContextoSolicitud {
  uid: string;
  email: string;
  nombre?: string | null;
  /** Rol del miembro en el despacho desde el que pide el plan. */
  rol?: string | null;
  /** Documento de la empresa a la que se apunta la solicitud. */
  empresa: Record<string, unknown> | undefined;
  /** Se pidió desde el despacho de ejemplo. */
  desdeDemo: boolean;
  /** Solicitud anterior del mismo despacho, si la hay. */
  previa: Record<string, unknown> | undefined;
}

const texto = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/**
 * Una solicitud por despacho: volver a pedir actualiza la misma, suma una vez más y la devuelve a `pendiente`.
 * Guarda lo que ventas necesita para decidir a quién llamar sin abrir la empresa.
 */
export function solicitudPlanDoc(s: SolicitudPlan, ctx: ContextoSolicitud): Record<string, unknown> {
  const empresa = ctx.empresa ?? {};
  const suscripcion = registro(empresa['suscripcion']);
  const veces = ctx.previa?.['veces'];
  return {
    companyId: s.companyId,
    empresa: texto(empresa['name']) ?? '',
    plan: s.plan,
    planActual: texto(suscripcion['plan']),
    estadoSuscripcion: texto(suscripcion['estado']),
    periodoFin: suscripcion['periodoFin'] ?? null,
    // El despacho puede editar su documento: solo se copian los tres tamaños conocidos.
    personas: TAMANOS_EQUIPO.includes(empresa['personas'] as TamanoEquipo) ? (empresa['personas'] as TamanoEquipo) : null,
    pais: texto(empresa['pais']),
    moneda: texto(empresa['moneda']),
    uid: ctx.uid,
    email: ctx.email,
    nombre: texto(ctx.nombre)?.slice(0, NOMBRE_MAX) ?? null,
    rol: texto(ctx.rol),
    // Un teléfono dado antes por la MISMA persona no se pierde si esta vez no lo escribe; el de otra persona
    // no se le atribuye.
    telefono: s.telefono ?? (ctx.previa?.['uid'] === ctx.uid ? texto(ctx.previa?.['telefono']) : null),
    desdeDemo: ctx.desdeDemo,
    estado: 'pendiente',
    veces: (typeof veces === 'number' && Number.isFinite(veces) && veces > 0 ? veces : 0) + 1,
    atendidaEn: null,
  };
}

/**
 * ¿Hay que avisar a ventas? Solo cuando la solicitud es nueva o vuelve tras haber sido atendida. Mientras sigue
 * pendiente ya está en su lista, y repetir la petición (cualquier miembro puede) no debe generar más avisos.
 */
export function debeAvisar(previa: Record<string, unknown> | undefined): boolean {
  return previa?.['estado'] !== 'pendiente';
}
