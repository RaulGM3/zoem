import { beforeEach, describe, expect, it, vi } from 'vitest';

// El callable por su interfaz pública (`run`), con un Firestore en memoria: autorización, redirección desde el
// despacho de ejemplo, documento guardado y aviso push.
type Datos = Record<string, unknown>;
const store = new Map<string, Datos>();
const escrituras: string[] = [];
const pushes: Array<{ tokens: string[]; body: string }> = [];
let fallaPush = false;
let fallaTx = false;

function snap(path: string) {
  const d = store.get(path);
  return { exists: d !== undefined, id: path.split('/').pop()!, data: () => d, get: (k: string) => d?.[k] };
}
function ref(path: string) {
  return { path, id: path.split('/').pop()!, get: async () => snap(path), delete: async () => void store.delete(path) };
}
const db = {
  doc: (path: string) => ref(path),
  collection: (path: string) => ({
    where: (campo: string, _op: string, valor: unknown) => ({
      limit: () => ({
        get: async () => ({
          docs: [...store.entries()]
            .filter(([p, d]) => p.startsWith(`${path}/`) && p.split('/').length === 2 && d[campo] === valor)
            .map(([p]) => ({ id: p.split('/')[1] })),
        }),
      }),
    }),
    get: async () => ({
      docs: [...store.keys()].filter((p) => p.startsWith(`${path}/`)).map((p) => ({ id: p.split('/').pop()! })),
    }),
  }),
  runTransaction: async (fn: (tx: unknown) => Promise<void>) => {
    if (fallaTx) throw new Error('ABORTED');
    await fn({
      get: async (r: { path: string }) => snap(r.path),
      set: (r: { path: string }, d: Datos) => {
        store.set(r.path, d);
        escrituras.push(r.path);
      },
    });
  },
};
const messaging = {
  sendEachForMulticast: async (m: { tokens: string[]; notification: { body: string } }) => {
    if (fallaPush) throw new Error('FCM caído');
    pushes.push({ tokens: m.tokens, body: m.notification.body });
    return { responses: m.tokens.map(() => ({ success: true })) };
  },
};
vi.mock('firebase-admin', () => ({ firestore: () => db, messaging: () => messaging, apps: [1], initializeApp: vi.fn() }));

import { solicitarPlan } from './solicitarPlan';

const llamar = (uid: string, data: unknown, token: Datos = {}) =>
  (solicitarPlan as unknown as { run(r: unknown): Promise<unknown> }).run({
    data,
    auth: { uid, token: { email: `${uid}@x.es`, ...token } },
  });

beforeEach(() => {
  store.clear();
  escrituras.length = 0;
  pushes.length = 0;
  fallaPush = false;
  fallaTx = false;
  store.set('users/super', { isSuperUser: true });
  store.set('users/super/deviceTokens/tok1', { token: 'tok1' });
  // F: real firm; D: example firm of `ex`; F2: unrelated firm.
  store.set('companies/F', { name: 'Firma F', pais: 'ES', moneda: 'EUR', personas: '4-10', suscripcion: { plan: 'equipo', estado: 'prueba' } });
  store.set('companies/F2', { name: 'Otra' });
  store.set('companies/D', { name: 'Demo', esDemo: true, suscripcion: { plan: 'demo' } });
  store.set('companies/F/members/ana', { role: 'Usuario', estado: 'activo' });
  store.set('companies/F/members/baja', { role: 'Admin', estado: 'inactivo' });
  store.set('companies/D/members/ex', { role: 'Admin', estado: 'activo' });
});

describe('solicitarPlan', () => {
  it('non-member, inactive member and missing firm: permission-denied, nothing written, no push', async () => {
    await expect(llamar('ajeno', { companyId: 'F', plan: 'equipo' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(llamar('baja', { companyId: 'F', plan: 'equipo' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(llamar('ajeno', { companyId: 'no-existe', plan: 'equipo' })).rejects.toMatchObject({ code: 'permission-denied' });
    expect(escrituras).toEqual([]);
    expect(pushes).toEqual([]);
  });

  it('active member: one document for the firm with server-side data, push once', async () => {
    await expect(llamar('ana', { companyId: 'F', plan: 'firma', telefono: '+34 600 11 22 33', empresa: 'INYECTADO', estado: 'atendida', veces: 99 }, { name: 'Ana' })).resolves.toEqual({ ok: true });
    expect(escrituras).toEqual(['solicitudesPlan/F']);
    expect(store.get('solicitudesPlan/F')).toMatchObject({
      companyId: 'F', empresa: 'Firma F', plan: 'firma', planActual: 'equipo', estadoSuscripcion: 'prueba', personas: '4-10',
      pais: 'ES', moneda: 'EUR', uid: 'ana', email: 'ana@x.es', nombre: 'Ana', rol: 'Usuario', telefono: '+34 600 11 22 33',
      desdeDemo: false, estado: 'pendiente', veces: 1,
    });
    expect(pushes).toHaveLength(1);
    // Asking again while pending: same document, veces 2, no second push.
    await llamar('ana', { companyId: 'F', plan: 'equipo' });
    expect(store.get('solicitudesPlan/F')).toMatchObject({ plan: 'equipo', veces: 2, estado: 'pendiente', telefono: '+34 600 11 22 33' });
    expect(pushes).toHaveLength(1);
  });

  it('from the example firm, an ex-owner removed from firm F cannot write a request on F: it stays on the example firm', async () => {
    // `ex` created F (empresasAutoservicio/ex -> F) but is no longer a member of F.
    store.set('empresasAutoservicio/ex', { companyId: 'F', demoCompanyId: 'D' });
    const previa = { estado: 'atendida', veces: 1, uid: 'ana', email: 'ana@x.es', telefono: '+34 600 11 22 33', plan: 'equipo' };
    store.set('solicitudesPlan/F', previa);
    await expect(llamar('ex', { companyId: 'F', plan: 'firma' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(llamar('ex', { companyId: 'D', plan: 'firma' })).resolves.toEqual({ ok: true });
    expect(escrituras).toEqual(['solicitudesPlan/D']);
    expect(store.get('solicitudesPlan/F')).toEqual(previa);
    expect(store.get('solicitudesPlan/D')).toMatchObject({ companyId: 'D', uid: 'ex', desdeDemo: true });
    // Removed and inactive are the same: an inactive member of F does not reach F either.
    store.set('companies/F/members/ex', { role: 'Admin', estado: 'inactivo' });
    await llamar('ex', { companyId: 'D', plan: 'firma' });
    expect(store.get('solicitudesPlan/F')).toEqual(previa);
  });

  it('from the example firm, an active member of their own firm is recorded on that firm with the role they have there', async () => {
    store.set('empresasAutoservicio/ex', { companyId: 'F', demoCompanyId: 'D' });
    store.set('companies/F/members/ex', { role: 'Gestor', estado: 'activo' });
    await expect(llamar('ex', { companyId: 'D', plan: 'firma' })).resolves.toEqual({ ok: true });
    expect(escrituras).toEqual(['solicitudesPlan/F']);
    expect(store.get('solicitudesPlan/F')).toMatchObject({ companyId: 'F', empresa: 'Firma F', uid: 'ex', rol: 'Gestor', desdeDemo: true });
  });

  it('a phone given by one member is not attributed to another member who asks later', async () => {
    store.set('companies/F/members/luis', { role: 'Admin', estado: 'activo' });
    await llamar('ana', { companyId: 'F', plan: 'equipo', telefono: '+34 600 11 22 33' });
    await llamar('luis', { companyId: 'F', plan: 'equipo' });
    expect(store.get('solicitudesPlan/F')).toMatchObject({ uid: 'luis', telefono: null, veces: 2 });
  });

  it('example firm without an own firm: recorded on the example firm, desdeDemo true', async () => {
    await llamar('ex', { companyId: 'D', plan: 'esencial' });
    expect(escrituras).toEqual(['solicitudesPlan/D']);
    expect(store.get('solicitudesPlan/D')).toMatchObject({ desdeDemo: true, planActual: 'demo', companyId: 'D' });
  });

  it('superuser without a member document and firm without suscripcion: stored with nulls', async () => {
    await expect(llamar('super', { companyId: 'F2', plan: 'esencial' })).resolves.toEqual({ ok: true });
    expect(store.get('solicitudesPlan/F2')).toMatchObject({ rol: null, planActual: null, estadoSuscripcion: null, periodoFin: null, personas: null, nombre: null, telefono: null });
    expect(Object.values(store.get('solicitudesPlan/F2')!).some((v) => v === undefined)).toBe(false);
  });

  it('a failing push never fails the request; a failing transaction writes nothing and sends no push', async () => {
    fallaPush = true;
    await expect(llamar('ana', { companyId: 'F', plan: 'firma' })).resolves.toEqual({ ok: true });
    expect(store.get('solicitudesPlan/F')).toMatchObject({ estado: 'pendiente' });
    store.delete('solicitudesPlan/F');
    fallaPush = false;
    fallaTx = true;
    await expect(llamar('ana', { companyId: 'F', plan: 'firma' })).rejects.toThrow();
    expect(store.has('solicitudesPlan/F')).toBe(false);
    expect(pushes).toEqual([]);
  });

  it('malformed input: invalid-argument naming only field names; no session: unauthenticated', async () => {
    await expect(llamar('ana', { companyId: 'F/../F2', plan: 'firma' })).rejects.toMatchObject({ code: 'invalid-argument', message: 'Datos no válidos: companyId' });
    await expect(llamar('ana', { companyId: 'F', plan: 'demo', telefono: 'x' })).rejects.toMatchObject({ code: 'invalid-argument', message: 'Datos no válidos: plan, telefono' });
    await expect((solicitarPlan as unknown as { run(r: unknown): Promise<unknown> }).run({ data: { companyId: 'F', plan: 'firma' } })).rejects.toMatchObject({ code: 'unauthenticated' });
    expect(escrituras).toEqual([]);
  });

  it('values a firm manager or the caller controls are bounded: unknown team size is dropped and the name is cut', async () => {
    store.set('companies/F', { ...store.get('companies/F'), personas: 'x'.repeat(5000) });
    await llamar('ana', { companyId: 'F', plan: 'firma' }, { name: 'n'.repeat(3000) });
    const d = store.get('solicitudesPlan/F')!;
    expect(d['personas']).toBeNull();
    expect((d['nombre'] as string).length).toBe(200);
  });
});
