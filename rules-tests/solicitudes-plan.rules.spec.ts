import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { crearEntorno, firestoreDe, CID } from './helpers';

/**
 * `solicitudesPlan/{companyId}`: peticiones de plan (cierre asistido). Las crea el callable `solicitarPlan`
 * con Admin SDK; desde el cliente solo el superusuario las lee y las marca como atendidas.
 */
let env: RulesTestEnvironment;
const SOLICITUD = `solicitudesPlan/${CID}`;

beforeAll(async () => {
  env = await crearEntorno('demo-zoem-solicitudes');
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), SOLICITUD), { companyId: CID, plan: 'equipo', estado: 'pendiente', email: 'a@b.es', telefono: '+34 600' });
  });
});

describe('solicitudesPlan', () => {
  it('ningún miembro (ni el Admin del despacho) la lee, la crea, la cambia ni la borra', async () => {
    for (const uid of ['admin', 'gestor', 'usuario', 'viewer', 'ajeno']) {
      const db = firestoreDe(env, uid);
      await assertFails(getDoc(doc(db, SOLICITUD)));
      await assertFails(getDocs(collection(db, 'solicitudesPlan')));
      await assertFails(setDoc(doc(db, 'solicitudesPlan/otra'), { companyId: 'otra', plan: 'firma' }));
      await assertFails(updateDoc(doc(db, SOLICITUD), { estado: 'atendida' }));
      await assertFails(deleteDoc(doc(db, SOLICITUD)));
    }
  });
  it('sin sesión no se lee', async () => {
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), SOLICITUD)));
  });
  it('el superusuario las lista y las marca como atendidas; no las crea ni las borra desde el cliente', async () => {
    const db = firestoreDe(env, 'super');
    await assertSucceeds(getDocs(collection(db, 'solicitudesPlan')));
    await assertSucceeds(updateDoc(doc(db, SOLICITUD), { estado: 'atendida' }));
    await assertFails(setDoc(doc(db, 'solicitudesPlan/otra'), { companyId: 'otra', plan: 'firma' }));
    await assertFails(deleteDoc(doc(db, SOLICITUD)));
  });
});
