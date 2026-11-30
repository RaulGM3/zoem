/**
 * Las llamadas de Recepción IA se guardan en la colección raíz `llamadas/{conversationId}` con su
 * `agentId`, sin `companyId`: la empresa sale de `agentMappings/{agentId}.companyId`.
 */
type Datos = Record<string, unknown> | undefined;

/** Empresa dueña de una llamada, o null si no se puede saber (sin agentId, sin mapping o mapping roto). */
export async function empresaDeLlamada(
  llamada: Datos,
  mappingDe: (agentId: string) => Promise<Datos>,
): Promise<string | null> {
  const agentId = llamada?.['agentId'];
  if (typeof agentId !== 'string' || !agentId) return null;
  const companyId = (await mappingDe(agentId))?.['companyId'];
  return typeof companyId === 'string' && companyId ? companyId : null;
}

/** Lo ya contado de una llamada: `companies/{cid}/uso_llamadas/{conversationId}` (solo Admin SDK). */
export interface LlamadaContada {
  segundos: number;
  /** Mes (`yyyy-mm` en la zona de la empresa) en que se contó la primera vez; los ajustes posteriores van al mismo. */
  periodo: string;
}

/**
 * Qué sumar al contador mensual para que cada llamada cuente UNA sola vez, o null si no hay nada que sumar.
 * Los triggers de Firestore pueden entregar el mismo evento más de una vez y el webhook puede reescribir la
 * llamada, así que se suma solo la diferencia con lo ya contado. Lo contado nunca baja: una reescritura sin
 * duración (falta el span) no descuenta segundos ya facturables.
 */
export function ajusteLlamada(
  contada: LlamadaContada | undefined,
  segundos: number,
  periodoAhora: string,
): { delta: number; registro: LlamadaContada } | null {
  const ya = typeof contada?.segundos === 'number' && contada.segundos > 0 ? contada.segundos : 0;
  if (segundos <= ya) return null;
  const periodo = typeof contada?.periodo === 'string' && contada.periodo ? contada.periodo : periodoAhora;
  return { delta: segundos - ya, registro: { segundos, periodo } };
}

/** Tope de reintentos de un evento que no se pudo contar: pasado este tiempo se descarta y se registra. */
export const REINTENTAR_DURANTE_MS = 6 * 3_600_000;

export function eventoCaducado(cuando: Date, ahora: Date): boolean {
  return ahora.getTime() - cuando.getTime() > REINTENTAR_DURANTE_MS;
}
