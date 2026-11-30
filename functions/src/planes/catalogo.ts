/**
 * Catálogo de planes y complementos — DATOS puros, sin Angular ni DI.
 * El código nunca pregunta "¿es plan pro?": pregunta por derechos (funciones y cupos).
 * Vender por paquetes o por plugins es editar este archivo, no la app.
 *
 * Ilimitado = `Infinity` aquí (en código). En Firestore (`suscripcion.ajustes`)
 * Infinity no se serializa, por eso allí ilimitado se guarda como `null`.
 */

export type Funcion =
  | 'contactos'
  | 'casos'
  | 'calendario'
  | 'plazos'
  | 'documentos'
  | 'plantillas'
  | 'acciones'
  | 'ia'
  | 'facturacion'
  | 'tesoreria'
  | 'recepcionIA'
  | 'informes'
  | 'agenteIA'
  | 'usuariosMultiples'
  | 'rolesPersonalizados';

export const FUNCIONES: readonly Funcion[] = [
  'contactos', 'casos', 'calendario', 'plazos', 'documentos', 'plantillas', 'acciones', 'ia',
  'facturacion', 'tesoreria', 'recepcionIA', 'informes', 'agenteIA', 'usuariosMultiples', 'rolesPersonalizados',
];

export type Limite =
  | 'usuarios' | 'plantillas' | 'accionesMes' | 'iaMensajesMes' | 'documentosMB' | 'casosActivos' | 'contactos';

export const LIMITES: readonly Limite[] = [
  'usuarios', 'plantillas', 'accionesMes', 'iaMensajesMes', 'documentosMB', 'casosActivos', 'contactos',
];

export interface Derechos {
  funciones: Record<Funcion, boolean>;
  limites: Record<Limite, number>;
}

/**
 * `demo` es el despacho de ejemplo (temporal). Los planes de pago van por tamaño del equipo
 * (1-3, 4-10 y 11+ personas). Valores antiguos guardados (`free`, `pro`, `enterprise`) los traduce
 * `normalizarPlan` en derechos.ts; un valor desconocido cae a `equipo`.
 */
export type PlanId = 'demo' | 'esencial' | 'equipo' | 'firma';
export type PlanPago = Exclude<PlanId, 'demo'>;
export const PLANES_PAGO: readonly PlanPago[] = ['esencial', 'equipo', 'firma'];

/** Respuesta del alta a "¿cuántas personas trabajan en el despacho?": decide el plan de la prueba. */
export type TamanoEquipo = '1-3' | '4-10' | '11+';
export const TAMANOS_EQUIPO: readonly TamanoEquipo[] = ['1-3', '4-10', '11+'];
export const PLAN_POR_TAMANO: Record<TamanoEquipo, PlanPago> = { '1-3': 'esencial', '4-10': 'equipo', '11+': 'firma' };
export type ComplementoId = 'tesoreria' | 'usuariosExtra5' | 'recepcionIATarifaPlana';
export type EstadoSuscripcion = 'prueba' | 'activa' | 'vencida' | 'cancelada';
export type OrigenSuscripcion = 'autoservicio' | 'stripe' | 'manual';

/** Ajustes manuales del superuser. `null` en un límite = ilimitado (serializable). */
export interface AjustesDerechos {
  funciones?: Partial<Record<Funcion, boolean>>;
  limites?: Partial<Record<Limite, number | null>>;
}

/** Fecha tal como llega de Firestore (Timestamp), de código (Date) o serializada. */
export type FechaFlexible = Date | string | { toDate(): Date } | null;

/** Lo que se guarda en `companies/{cid}.suscripcion`. Solo lo escribe superuser o una Function. */
export interface Suscripcion {
  plan: PlanId;
  complementos: ComplementoId[];
  estado: EstadoSuscripcion;
  periodoFin?: FechaFlexible;
  origen: OrigenSuscripcion;
  ajustes?: AjustesDerechos;
  /** Plan guardado antes de la migración a esencial/equipo/firma (lo escribe el backfill para poder revertir). */
  planAnterior?: string | null;
}

const todas = (valor: boolean): Record<Funcion, boolean> =>
  Object.fromEntries(FUNCIONES.map((f) => [f, valor])) as Record<Funcion, boolean>;

/**
 * Todos los planes de pago incluyen todas las funciones. Solo hay cupos ocultos de uso justo
 * (almacenamiento en MB binarios: 100 GB, 500 GB, 1 TB; y mensajes de IA al mes); el resto es ilimitado.
 * Al caducar (prueba vencida, vencida o cancelada) se conserva el plan en solo lectura: nunca se baja de plan.
 */
const plan = (documentosMB: number, iaMensajesMes: number): Derechos => ({
  funciones: todas(true),
  limites: {
    usuarios: Infinity, plantillas: Infinity, accionesMes: Infinity,
    iaMensajesMes, documentosMB, casosActivos: Infinity, contactos: Infinity,
  },
});

export const CATALOGO: Record<PlanId, Derechos> = {
  esencial: plan(102_400, 500),
  equipo: plan(512_000, 1500),
  firma: plan(1_048_576, 4000),
  /**
   * Despacho de ejemplo: TODAS las funciones (para probarlas) pero USO acotado, para que no
   * se use como despacho real gratis. Los cupos de casos/contactos/plantillas cuentan solo lo
   * que crea el usuario: el seed (ids `demo-…`) no cuenta. Dura 14 días (`suscripcion.periodoFin`).
   * Espejo en functions/src/planes/catalogo.ts (lo vigila un spec de sincronía).
   */
  demo: {
    funciones: todas(true),
    limites: { usuarios: 1, plantillas: 3, accionesMes: 5, iaMensajesMes: 10, documentosMB: 50, casosActivos: 10, contactos: 10 },
  },
};

export interface Complemento {
  nombre: string;
  /** Funciones que desbloquea. */
  funciones?: Partial<Record<Funcion, true>>;
  /** Cupos que suma al plan (si el plan es ilimitado, sigue ilimitado). */
  limitesExtra?: Partial<Record<Limite, number>>;
}

export const COMPLEMENTOS: Record<ComplementoId, Complemento> = {
  tesoreria: { nombre: 'Tesorería', funciones: { tesoreria: true } },
  usuariosExtra5: { nombre: '+5 usuarios', funciones: { usuariosMultiples: true }, limitesExtra: { usuarios: 5 } },
  /** Solo se factura (precio y minutos en TARIFA_PLANA_RECEPCION_IA): no cambia derechos. */
  recepcionIATarifaPlana: { nombre: 'Recepción IA · tarifa plana' },
};

/** Precio mensual sin IVA. El mismo número en USD (LatAm) y en EUR (España). */
export const PRECIO_MENSUAL: Record<PlanPago, number> = { esencial: 49.99, equipo: 149.99, firma: 399.99 };

/** Recepción IA por uso: precio por minuto (se cuenta por segundos y se pasa a minutos a fin de mes). */
export const PRECIO_MINUTO_RECEPCION_IA = 0.14;

/** Complemento opcional: minutos incluidos al mes; los que pasen se cobran a PRECIO_MINUTO_RECEPCION_IA. */
export const TARIFA_PLANA_RECEPCION_IA: Record<PlanPago, { precio: number; minutosMes: number }> = {
  esencial: { precio: 24.99, minutosMes: 250 },
  equipo: { precio: 74.99, minutosMes: 750 },
  firma: { precio: 199.99, minutosMes: 2000 },
};
