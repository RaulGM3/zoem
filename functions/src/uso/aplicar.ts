import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import { esEmpresaDemo } from '../autoservicio/suscripcion';
import { ajusteLlamada, type LlamadaContada } from './llamadas';
import { zonaDeEmpresa } from './periodo';
import { CAMPO_DE, deltaUso, docUsoDe, esMensual, sumarUso, type TipoUso, type UsoDb } from './uso';

const dbReal: UsoDb = {
  async sumar(path, campo, delta) {
    await admin.firestore().doc(path).set({ [campo]: FieldValue.increment(delta) }, { merge: true });
  },
};

type Datos = Record<string, unknown> | undefined;

/** Solo hace falta saber si es demo cuando el id parece del seed (`demo-…`): evita una lectura por evento. */
async function esDemoSiHaceFalta(cid: string, id: string, tipo: TipoUso): Promise<boolean> {
  if (tipo === 'miembro' || !id.startsWith('demo-')) return false;
  const snap = await admin.firestore().doc(`companies/${cid}`).get();
  return esEmpresaDemo(snap.data());
}

/**
 * Aplica el efecto de un write sobre el contador que le toca. Nunca lanza: un fallo de
 * contabilidad no debe romper otros efectos del mismo trigger (p. ej. las notificaciones).
 */
export async function contarUso(
  tipo: TipoUso,
  cid: string,
  id: string,
  antes: Datos,
  despues: Datos,
  cuando: Date = new Date(),
): Promise<void> {
  try {
    const delta = deltaUso(tipo, id, antes, despues, await esDemoSiHaceFalta(cid, id, tipo));
    // La zona solo hace falta para los contadores mensuales (una lectura extra por acción o llamada).
    const zona = esMensual(tipo) ? zonaDeEmpresa((await admin.firestore().doc(`companies/${cid}`).get()).data()) : '';
    const doc = docUsoDe(tipo, cuando, zona);
    await sumarUso(dbReal, cid, doc, CAMPO_DE[tipo], delta);
  } catch (e) {
    logger.error('contarUso falló', { tipo, cid, id, error: (e as Error).message });
  }
}

/**
 * Cuenta los segundos de una llamada de Recepción IA en `uso/{yyyy-mm}.recepcionIASegundos`, una sola vez por
 * llamada: en la misma transacción anota lo contado en `uso_llamadas/{conversationId}` y suma solo la diferencia.
 * A diferencia de `contarUso`, LANZA si falla: es un contador de facturación y el trigger reintenta el evento.
 */
export async function contarLlamada(cid: string, conversationId: string, llamada: Datos, cuando: Date): Promise<void> {
  const db = admin.firestore();
  const empresa = (await db.doc(`companies/${cid}`).get()).data();
  const segundos = deltaUso('llamada', conversationId, undefined, llamada, esEmpresaDemo(empresa));
  const periodoAhora = docUsoDe('llamada', cuando, zonaDeEmpresa(empresa));
  const contadaRef = db.doc(`companies/${cid}/uso_llamadas/${conversationId}`);
  await db.runTransaction(async (tx) => {
    const contada = (await tx.get(contadaRef)).data() as LlamadaContada | undefined;
    const ajuste = ajusteLlamada(contada, segundos, periodoAhora);
    if (!ajuste) return;
    tx.set(contadaRef, ajuste.registro);
    tx.set(
      db.doc(`companies/${cid}/uso/${ajuste.registro.periodo}`),
      { [CAMPO_DE.llamada]: FieldValue.increment(ajuste.delta) },
      { merge: true },
    );
  });
}
