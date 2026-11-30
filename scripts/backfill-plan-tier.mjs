#!/usr/bin/env node
/**
 * Backfill one-shot e idempotente de los planes por tamaño de equipo:
 *   pro => equipo, enterprise => firma, empresas sin `suscripcion` => equipo (enterprise legado => firma).
 * Guarda el valor previo en `suscripcion.planAnterior`.
 *
 * Las pruebas de autoservicio que ya vencieron con el modelo anterior (free + activa + origen 'free') pasan
 * a 'vencida' (solo lectura).
 *
 * ORDEN DE DESPLIEGUE: 1) Functions y rules, 2) este backfill, 3) el cliente (hosting).
 * - Después de las Functions: al cambiar `suscripcion`, `sincronizarDerechos` recalcula `derechos` (las rules
 *   los aplican) y la versión anterior no conoce esencial/equipo/firma.
 * - Antes del cliente: el cliente nuevo calcula los derechos con los planes nuevos, pero las rules leen el
 *   `derechos` GUARDADO, que solo se reescribe cuando cambia la empresa. Hasta que corre el backfill, una
 *   empresa free/pro/enterprise vería funciones que las rules le siguen negando.
 * En las empresas legadas (sin `suscripcion`) eso activa por primera vez los cupos del plan; los cupos solo
 * bloquean subidas y altas NUEVAS, nunca la lectura. Si falla a medias (p. ej. se borra una empresa durante
 * la ejecución), volver a lanzarlo es seguro: es idempotente.
 *
 * Uso:
 *   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccount.json node scripts/backfill-plan-tier.mjs [--dry-run]
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldPath } from 'firebase-admin/firestore';
import { parchePlan } from './backfill-plan-tier.lib.mjs';

const DRY_RUN = process.argv.includes('--dry-run');
const BATCH_SIZE = 400;

initializeApp({ credential: applicationDefault() });
const db = getFirestore();

const cambios = {};
let updated = 0;
let last = null;
for (;;) {
  let q = db.collection('companies').orderBy(FieldPath.documentId()).limit(BATCH_SIZE);
  if (last) q = q.startAfter(last);
  const snap = await q.get();
  if (snap.empty) break;
  last = snap.docs[snap.docs.length - 1];

  const batch = db.batch();
  let inBatch = 0;
  for (const docSnap of snap.docs) {
    const data = docSnap.data();
    const patch = parchePlan(data);
    if (Object.keys(patch).length === 0) continue;
    const nuevo = patch['suscripcion.plan'] ?? patch.suscripcion?.plan ?? data.suscripcion?.plan;
    const antes = patch.suscripcion
      ? `(sin suscripcion válida, plan=${data.plan ?? '-'})`
      : `${data.suscripcion.plan ?? '(sin plan)'}${patch['suscripcion.origen'] ? ', origen free' : ''}`;
    const clave = `${antes} -> ${nuevo}${patch['suscripcion.estado'] ? ` (${patch['suscripcion.estado']}: solo lectura)` : ''}`;
    cambios[clave] = (cambios[clave] ?? 0) + 1;
    if (DRY_RUN) console.log(`  ${docSnap.id}: ${JSON.stringify(patch)}`);
    else batch.update(docSnap.ref, patch);
    inBatch++;
  }
  if (inBatch > 0 && !DRY_RUN) await batch.commit();
  updated += inBatch;
  if (snap.size < BATCH_SIZE) break;
}

for (const [clave, n] of Object.entries(cambios)) console.log(`  ${clave}: ${n}`);
console.log(`companies: ${updated} empresas ${DRY_RUN ? 'necesitan backfill (dry-run)' : 'actualizadas'}`);
