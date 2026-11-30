import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { assertCompanyAccess } from '../lib/assertCompanyAccess';
import { enviarPush, type NotifyDb, type NotifyMessaging } from '../notificaciones/notify';
import { debeAvisar, solicitudPlanDoc, validarSolicitudPlan } from './solicitudPlan';
import { esEmpresaDemo } from './suscripcion';

const RUTA_SUPERUSER = '/superuser/solicitudes';
const NOMBRE_PLAN: Record<string, string> = { esencial: 'Esencial', equipo: 'Equipo', firma: 'Firma' };

/** Aviso a los superusuarios. Nunca lanza: un push fallido no debe perder la solicitud ya guardada. */
async function avisarSuperusuarios(empresa: string, plan: string): Promise<void> {
  try {
    const db = admin.firestore();
    const supers = await db.collection('users').where('isSuperUser', '==', true).limit(20).get();
    await Promise.all(
      supers.docs.map((u) =>
        enviarPush(
          db as unknown as NotifyDb,
          admin.messaging() as unknown as NotifyMessaging,
          u.id,
          'Solicitud de plan',
          `${empresa || 'Un despacho'} quiere el plan ${NOMBRE_PLAN[plan] ?? plan}`,
          RUTA_SUPERUSER,
        ),
      ),
    );
  } catch (e) {
    logger.error('solicitarPlan: no se pudo avisar a los superusuarios', { error: (e as Error).message });
  }
}

/**
 * Cierre asistido: un miembro pide un plan y la petición queda en `solicitudesPlan/{companyId}` para que ventas
 * le contacte y active el plan a mano. No cambia la suscripción ni cobra nada.
 *
 * Las rules no dejan escribir esa colección desde el cliente, así que toda la validación está aquí. Una
 * solicitud por despacho (volver a pedir la actualiza), así que repetir la llamada no hace crecer nada.
 * Desde el despacho de ejemplo se apunta al despacho propio del usuario, si lo tiene: es el que va a pagar.
 */
export const solicitarPlan = onCall<unknown, Promise<{ ok: true }>>(
  { enforceAppCheck: true },
  async (request) => {
    const uid = request.auth?.uid;
    const email = (request.auth?.token?.email as string | undefined)?.toLowerCase();
    if (!uid || !email) throw new HttpsError('unauthenticated', 'Debes iniciar sesión');
    const v = validarSolicitudPlan(request.data);
    if (!v.ok) throw new HttpsError('invalid-argument', `Datos no válidos: ${v.campos.join(', ')}`);
    const { companyId } = v.valor;
    await assertCompanyAccess(uid, companyId, ['Admin', 'Gestor', 'Usuario', 'Viewer']);

    const db = admin.firestore();
    const origen = await db.doc(`companies/${companyId}`).get();
    if (!origen.exists) throw new HttpsError('not-found', 'La empresa no existe');
    let rol = (await db.doc(`companies/${companyId}/members/${uid}`).get()).get('role') as string | undefined;

    let destinoId = companyId;
    let empresa = origen.data();
    const desdeDemo = esEmpresaDemo(empresa);
    if (desdeDemo) {
      // `empresasAutoservicio/{uid}` dice quién CREÓ el despacho, no quién sigue en él: la solicitud solo se
      // apunta al despacho propio si el usuario es hoy miembro activo; si no, se queda en el de ejemplo.
      const propiaId = (await db.doc(`empresasAutoservicio/${uid}`).get()).get('companyId') as string | undefined;
      if (propiaId) {
        const [propia, miembro] = await Promise.all([
          db.doc(`companies/${propiaId}`).get(),
          db.doc(`companies/${propiaId}/members/${uid}`).get(),
        ]);
        if (propia.exists && !esEmpresaDemo(propia.data()) && miembro.get('estado') === 'activo') {
          destinoId = propiaId;
          empresa = propia.data();
          rol = miembro.get('role') as string | undefined;
        }
      }
    }

    const ref = db.doc(`solicitudesPlan/${destinoId}`);
    const nombre = (request.auth?.token?.['name'] as string | undefined) ?? null;
    let avisar = false;
    await db.runTransaction(async (tx) => {
      const previa = (await tx.get(ref)).data();
      avisar = debeAvisar(previa);
      tx.set(ref, {
        ...solicitudPlanDoc({ ...v.valor, companyId: destinoId }, { uid, email, nombre, rol, empresa, desdeDemo, previa }),
        creadaEn: previa?.['creadaEn'] ?? FieldValue.serverTimestamp(),
        actualizadaEn: FieldValue.serverTimestamp(),
      });
    });

    logger.info('Solicitud de plan', { uid, companyId: destinoId, plan: v.valor.plan, desdeDemo });
    if (avisar) await avisarSuperusuarios(String(empresa?.['name'] ?? ''), v.valor.plan);
    return { ok: true };
  },
);
