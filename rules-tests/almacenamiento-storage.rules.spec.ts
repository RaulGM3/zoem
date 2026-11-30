import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { getBytes, ref, uploadBytes } from 'firebase/storage';
import { crearEntorno, storageDe, CID } from './helpers';
import { derechosParaDoc } from '../functions/src/planes/derechosDoc';
import type { Suscripcion } from '../functions/src/planes/catalogo';
import { AJUSTES_RESTRINGIDOS } from '../src/app/core/planes/planes.testing';

/**
 * Cuota de almacenamiento (documentosMB) en las STORAGE rules: el archivo se rechaza ANTES de subirse,
 * así no quedan huérfanos. Lee companies/{cid}.derechos y companies/{cid}/uso/total (firestore.get entre
 * servicios; en producción exige conceder al agente de servicio de Storage acceso a Firestore).
 * La forma de `derechos` sale de la misma función pura que usa la Function sincronizarDerechos.
 */
// OJO: el proyecto DEBE ser el de `emulators:exec --project demo-zoem` (npm run test:rules). El emulador de Storage resuelve
// firestore.get() contra SU proyecto, no contra el del test: con otro id la rule recibe null y todo falla con 'Null value error'.
let env: RulesTestEnvironment;

const MB = 1_048_576;
const DIA = 86_400_000;
const sus = (p: Partial<Suscripcion>): Suscripcion => ({ plan: 'esencial', complementos: [], estado: 'activa', origen: 'manual', ...p });
/** Cupo de 500 MB fijado por ajuste del superuser (los planes tienen cupos de 100 GB o más). */
const restringida = (p: Partial<Suscripcion> = {}): Suscripcion => sus({ ajustes: AJUSTES_RESTRINGIDOS, ...p });
const bytes = (n: number) => new Uint8Array(n).fill(65);
let n = 0;
const rutaCaso = () => `companies/${CID}/casos/k1/docs/root/${++n}_a.pdf`;
const rutaContacto = () => `companies/${CID}/contacts/ct1/root/${++n}_a.pdf`;
const storageDeUid = (uid: string) =>
  uid === 'super' ? env.authenticatedContext('super', { isSuperUser: true }).storage() : storageDe(env, uid);
const subir = (uid: string, ruta: string, tam: number) =>
  uploadBytes(ref(storageDeUid(uid), ruta), bytes(tam), { contentType: 'application/pdf' });

async function empresa(s: Suscripcion | null, usoBytes?: number, ahora = new Date()): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `companies/${CID}`), s ? { name: 'D', suscripcion: s, derechos: derechosParaDoc(s, ahora) } : { name: 'D' });
    if (usoBytes !== undefined) await setDoc(doc(db, `companies/${CID}/uso/total`), { documentosBytes: usoBytes });
  });
}

beforeAll(async () => {
  env = await crearEntorno('demo-zoem');
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users/super'), { isSuperUser: true });
  });
});

describe('storage · cuota de documentos', () => {
  it('empresa legada (sin derechos): sin límite', async () => {
    await empresa(null, 10_000 * MB);
    await assertSucceeds(subir('usuario', rutaCaso(), 100));
    await assertSucceeds(subir('usuario', rutaContacto(), 100));
  });

  it('cupo de 500 MB: cabe justo => sube; un byte de más => rechazado (casos y contactos)', async () => {
    await empresa(restringida(), 500 * MB - 100);
    await assertSucceeds(subir('usuario', rutaCaso(), 100));
    await assertFails(subir('usuario', rutaCaso(), 101));
    await assertSucceeds(subir('usuario', rutaContacto(), 100));
    await assertFails(subir('usuario', rutaContacto(), 101));
  });

  it('sin doc de uso cuenta como 0', async () => {
    await empresa(restringida());
    await assertSucceeds(subir('usuario', rutaCaso(), 1000));
  });

  it('con el cupo ya agotado no sube nada, ni 1 byte', async () => {
    await empresa(restringida(), 500 * MB);
    await assertFails(subir('admin', rutaCaso(), 1));
    await assertFails(subir('gestor', rutaContacto(), 1));
  });

  it('cupo ilimitado (ajuste null): sube aunque el contador sea enorme', async () => {
    await empresa(sus({ plan: 'firma', ajustes: { limites: { documentosMB: null } } }), 5_000_000 * MB);
    await assertSucceeds(subir('usuario', rutaCaso(), 100));
  });

  it('la prueba vigente tiene el cupo de su plan; caducada no sube nada (solo lectura)', async () => {
    await empresa(sus({ plan: 'esencial', estado: 'prueba', periodoFin: new Date(Date.now() + 3 * DIA) }), 1000 * MB);
    await assertSucceeds(subir('usuario', rutaCaso(), 100)); // esencial: 100 GB
    await empresa(sus({ plan: 'esencial', estado: 'prueba', periodoFin: new Date(Date.now() - 6 * DIA) }), 0, new Date(Date.now() - 20 * DIA));
    await assertFails(subir('usuario', rutaCaso(), 100)); // solo lectura aunque haya espacio
  });

  it('demo terminada (solo lectura): no se sube nada a documentos', async () => {
    await empresa(sus({ plan: 'demo', periodoFin: new Date(Date.now() - 6 * DIA) }), 0, new Date(Date.now() - 20 * DIA));
    await assertFails(subir('admin', rutaCaso(), 10));
  });

  it('el superusuario no está sujeto al cupo', async () => {
    await empresa(restringida(), 500 * MB);
    await assertSucceeds(subir('super', rutaCaso(), 100));
  });

  it('se siguen exigiendo rol y tenant: Viewer y ajenos no suben ni con cupo', async () => {
    await empresa(restringida(), 0);
    await assertFails(subir('viewer', rutaCaso(), 10));
    await assertFails(subir('ajeno', rutaCaso(), 10));
  });

  it('el tope defensivo de 50 MB por archivo sigue vigente', async () => {
    await empresa(sus({ plan: 'firma' }), 0);
    await assertFails(subir('usuario', rutaCaso(), 50 * MB + 1));
  });

  it('plantillas HTML y facturas generadas (invoices) no consumen la cuota (derivados del sistema / texto)', async () => {
    await empresa(restringida(), 500 * MB);
    await assertSucceeds(subir('usuario', `companies/${CID}/docTemplates/t1/template.html`, 10));
    await assertSucceeds(subir('usuario', `companies/${CID}/invoices/i1.pdf`, 10));
  });

  it('facturas recibidas (adjuntos) SÍ consumen la cuota de documentos', async () => {
    await empresa(sus({ plan: 'esencial' }), 102_400 * MB - 100);
    const f = () => `companies/${CID}/facturas_recibidas/${++n}_f.pdf`;
    await assertSucceeds(subir('gestor', f(), 100));
    await assertFails(subir('gestor', f(), 101));
    await empresa(restringida(), 500 * MB);
    await assertFails(subir('admin', f(), 1));
    await empresa(sus({ plan: 'firma' }), 9_999 * MB);
    await assertSucceeds(subir('admin', f(), 100));
  });

  it('archivo fuente de plantilla de documento (docTemplates/*/source) SÍ consume la cuota', async () => {
    const r = () => `companies/${CID}/docTemplates/t1/source/${++n}_p.docx`;
    await empresa(restringida(), 500 * MB - 100);
    await assertSucceeds(subir('usuario', r(), 100));
    await assertFails(subir('usuario', r(), 101));
    await assertSucceeds(subir('super', r(), 101));
  });

  it('no se puede almacenar en rutas arbitrarias de la empresa para esquivar la cuota', async () => {
    await empresa(restringida(), 500 * MB);
    for (const ruta of ['varios/x.bin', 'casos/k1/otra/x.bin', 'casos/k1/x.bin', 'documentos/x.bin', 'uploads/a/b.bin']) {
      await assertFails(subir('usuario', `companies/${CID}/${ruta}`, 10));
      await assertFails(subir('admin', `companies/${CID}/${ruta}`, 10));
    }
  });

  it('no se puede esquivar el cupo subiendo a otra ruta equivalente del bloque genérico', async () => {
    await empresa(restringida(), 500 * MB);
    // mayúsculas / segmentos extra siguen dentro de casos/*/docs/ o contacts/
    await assertFails(subir('usuario', `companies/${CID}/casos/k1/docs/a/b/c/x.pdf`, 10));
    await assertFails(subir('usuario', `companies/${CID}/contacts/ct1/x.pdf`, 10));
  });
});

describe('storage · empresa en solo lectura (prueba o suscripción terminada): no se escribe en ninguna ruta', () => {
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const activa = () => empresa(sus({ plan: 'esencial' }), 0);
  const vencida = () => empresa(sus({ plan: 'esencial', estado: 'vencida' }), 0);
  const subirTipo = (uid: string, ruta: string, contentType: string) =>
    uploadBytes(ref(storageDeUid(uid), ruta), bytes(10), { contentType });

  it('bloque genérico: facturas generadas (invoices) y HTML de plantilla', async () => {
    await vencida();
    await assertFails(subir('usuario', `companies/${CID}/invoices/${++n}.pdf`, 10));
    await assertFails(subir('usuario', `companies/${CID}/docTemplates/t1/template.html`, 10));
    await activa();
    await assertSucceeds(subir('usuario', `companies/${CID}/invoices/${++n}.pdf`, 10));
  });

  it('adjunto de factura recibida: ni se crea ni se reemplaza uno existente', async () => {
    await activa();
    const ruta = `companies/${CID}/facturas_recibidas/${++n}_f.pdf`;
    await assertSucceeds(subir('gestor', ruta, 10));
    await vencida();
    await assertFails(subir('gestor', ruta, 10));
    await assertFails(subir('gestor', `companies/${CID}/facturas_recibidas/${++n}_f.pdf`, 10));
  });

  it('logo: el Admin no lo cambia en solo lectura, y lo ya subido se sigue leyendo', async () => {
    const logo = `companies/${CID}/branding/logo`;
    await activa();
    await assertSucceeds(subirTipo('admin', logo, 'image/png'));
    await vencida();
    await assertFails(subirTipo('admin', logo, 'image/png'));
    await assertSucceeds(getBytes(ref(storageDeUid('admin'), logo)));
  });

  it('adjunto de una acción (acciones_envios)', async () => {
    await vencida();
    await assertFails(subirTipo('usuario', `companies/${CID}/acciones_envios/r${++n}.docx`, DOCX));
    await activa();
    await assertSucceeds(subirTipo('usuario', `companies/${CID}/acciones_envios/r${++n}.docx`, DOCX));
  });

  it('el superusuario sigue pudiendo escribir en una empresa en solo lectura', async () => {
    await vencida();
    await assertSucceeds(subir('super', `companies/${CID}/invoices/${++n}.pdf`, 10));
    await assertSucceeds(subirTipo('super', `companies/${CID}/branding/logo`, 'image/png'));
  });
});

describe('storage · bajada de plan con la empresa por encima del cupo (nada se oculta ni se bloquea al leer)', () => {
  it('con uso > límite se LEEN los archivos existentes (casos, contactos, facturas) y solo se deniegan subidas nuevas', async () => {
    await empresa(restringida(), 800 * MB); // bajada de cupo: 800 MB usados de 500 MB
    const caso = rutaCaso();
    const contacto = rutaContacto();
    const factura = `companies/${CID}/facturas_recibidas/ya.pdf`;
    await env.withSecurityRulesDisabled(async (ctx) => {
      for (const r of [caso, contacto, factura]) await uploadBytes(ref(ctx.storage(), r), bytes(10), { contentType: 'application/pdf' });
    });
    for (const uid of ['usuario', 'viewer', 'admin']) {
      await assertSucceeds(getBytes(ref(storageDeUid(uid), caso)));
      await assertSucceeds(getBytes(ref(storageDeUid(uid), contacto)));
    }
    await assertSucceeds(getBytes(ref(storageDeUid('gestor'), factura)));
    await assertSucceeds(getBytes(ref(storageDeUid('super'), caso)));
    await assertFails(subir('usuario', rutaCaso(), 1));
    await assertFails(subir('usuario', rutaContacto(), 1));
  });

  it('el superusuario sigue pudiendo leer y subir', async () => {
    await empresa(restringida(), 800 * MB);
    await assertSucceeds(subir('super', rutaCaso(), 10));
  });
});
