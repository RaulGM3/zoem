import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory Firestore: enough for `doc().get()`, `runTransaction` (get + set/merge) and FieldValue.increment.
const h = vi.hoisted(() => {
  const store = new Map<string, Record<string, unknown>>();
  const fallos = { mapping: 0, tx: 0 };
  const aplicar = (path: string, data: Record<string, unknown>, merge: boolean) => {
    const previo = merge ? { ...(store.get(path) ?? {}) } : {};
    for (const [k, v] of Object.entries(data)) {
      const operand = (v as { operand?: number } | null)?.operand;
      previo[k] = typeof operand === 'number' ? Number(previo[k] ?? 0) + operand : v;
    }
    store.set(path, previo);
  };
  const ref = (path: string) => ({
    path,
    async get() {
      if (path.startsWith('agentMappings/') && fallos.mapping > 0) {
        fallos.mapping--;
        throw new Error('UNAVAILABLE');
      }
      const d = store.get(path);
      return { exists: d !== undefined, data: () => (d ? { ...d } : undefined) };
    },
  });
  const db = {
    doc: ref,
    async runTransaction(fn: (tx: unknown) => Promise<void>) {
      if (fallos.tx > 0) {
        fallos.tx--;
        throw new Error('ABORTED');
      }
      const pendientes: Array<() => void> = [];
      await fn({
        get: (r: { get(): Promise<unknown> }) => r.get(),
        set: (r: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
          pendientes.push(() => aplicar(r.path, data, opts?.merge === true));
        },
      });
      pendientes.forEach((p) => p());
    },
  };
  return { store, fallos, db };
});

vi.mock('firebase-admin', () => ({ firestore: () => h.db }));

import { onLlamadaUso } from './triggers';

type Datos = Record<string, unknown> | undefined;
const snap = (d: Datos) => ({ data: () => d });
const evento = (id: string, antes: Datos, despues: Datos, cuando: Date) =>
  ({ data: { before: snap(antes), after: snap(despues) }, params: { conversationId: id }, time: cuando.toISOString() }) as never;
const run = (id: string, antes: Datos, despues: Datos, cuando = new Date()) => onLlamadaUso.run(evento(id, antes, despues, cuando));
const uso = (cid: string, mes: string) => h.store.get(`companies/${cid}/uso/${mes}`)?.['recepcionIASegundos'] ?? 0;
const mesDe = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

// "now" in the middle of a month at noon UTC so Europe/Madrid falls in the same month.
const AHORA = new Date();
const HOY = new Date(Date.UTC(AHORA.getUTCFullYear(), AHORA.getUTCMonth(), 15, 12));
const MES = mesDe(HOY);

beforeEach(() => {
  h.store.clear();
  h.fallos.mapping = 0;
  h.fallos.tx = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HOY);
  h.store.set('agentMappings/ag1', { agentId: 'ag1', companyId: 'c1' });
  h.store.set('companies/c1', { name: 'C1' });
  h.store.set('companies/c2', { name: 'C2' });
});

const llamada = (seg: number, extra: Datos = {}) => ({ agentId: 'ag1', duracionSegundos: seg, ...extra });

describe('onLlamadaUso · una llamada cuenta exactamente una vez', () => {
  it('evento de creación entregado 3 veces => 540 una sola vez', async () => {
    for (let i = 0; i < 3; i++) await run('conv1', undefined, llamada(540), HOY);
    expect(uso('c1', MES)).toBe(540);
    expect(h.store.get('companies/c1/uso_llamadas/conv1')).toEqual({ segundos: 540, periodo: MES });
  });

  it('creada con 0 (sin span) y la duración llega después => cuenta 540; reentrega del update no suma', async () => {
    await run('conv1', undefined, llamada(0), HOY);
    expect(uso('c1', MES)).toBe(0);
    expect(h.store.has('companies/c1/uso_llamadas/conv1')).toBe(false);
    await run('conv1', llamada(0), llamada(540), HOY);
    await run('conv1', llamada(0), llamada(540), HOY);
    expect(uso('c1', MES)).toBe(540);
  });

  it('eventos fuera de orden (update antes que create) y reescritura sin span => 540, nunca baja', async () => {
    await run('conv1', llamada(0), llamada(540), HOY);
    await run('conv1', undefined, llamada(0), HOY);
    await run('conv1', llamada(540), llamada(0), HOY);
    await run('conv1', llamada(540), llamada(300), HOY);
    expect(uso('c1', MES)).toBe(540);
  });

  it('la duración crece 100 -> 160 => 160 en total', async () => {
    await run('conv1', undefined, llamada(100), HOY);
    await run('conv1', llamada(100), llamada(160), HOY);
    expect(uso('c1', MES)).toBe(160);
  });

  it('fallo al leer el agentMapping => lanza (se reintenta) y al reintentar cuenta una vez', async () => {
    h.fallos.mapping = 1;
    await expect(run('conv1', undefined, llamada(540), HOY)).rejects.toThrow('UNAVAILABLE');
    expect(uso('c1', MES)).toBe(0);
    await run('conv1', undefined, llamada(540), HOY);
    expect(uso('c1', MES)).toBe(540);
  });

  it('fallo de la transacción => lanza y no deja nada a medias', async () => {
    h.fallos.tx = 1;
    await expect(run('conv1', undefined, llamada(540), HOY)).rejects.toThrow('ABORTED');
    expect(uso('c1', MES)).toBe(0);
    expect(h.store.has('companies/c1/uso_llamadas/conv1')).toBe(false);
  });

  it('sin agentMapping => se omite sin lanzar; evento de más de 6 h => se descarta sin lanzar', async () => {
    await run('conv1', undefined, { agentId: 'desconocido', duracionSegundos: 540 }, HOY);
    await run('conv2', undefined, { duracionSegundos: 540 }, HOY);
    h.fallos.mapping = 5;
    await run('conv3', undefined, llamada(540), new Date(HOY.getTime() - 6 * 3_600_000 - 1000));
    expect(uso('c1', MES)).toBe(0);
  });

  it('borrado de la llamada => no descuenta', async () => {
    await run('conv1', undefined, llamada(540), HOY);
    await run('conv1', llamada(540), undefined, HOY);
    expect(uso('c1', MES)).toBe(540);
  });

  it('llamadas del seed demo (demo-…) en empresa demo => 0', async () => {
    h.store.set('companies/c1', { name: 'Demo', esDemo: true, suscripcion: { plan: 'demo' } });
    await run('demo-c1-llamada-a', undefined, llamada(126), HOY);
    await run('demo-c1-llamada-a', llamada(126), llamada(126, { descartada: true }), HOY);
    expect(uso('c1', MES)).toBe(0);
  });
});

describe('onLlamadaUso · escrituras que NO cambian la duración (el cliente descarta o asocia un contacto)', () => {
  it('llamada ya contada: descartarla no suma', async () => {
    await run('conv1', undefined, llamada(540), HOY);
    await run('conv1', llamada(540), llamada(540, { descartada: true }), HOY);
    expect(uso('c1', MES)).toBe(540);
  });

  // The three cases below are the defect: a write that does not change the duration must never add seconds.
  it('llamada anterior al despliegue (sin registro en uso_llamadas): descartarla meses después NO debe sumar al mes actual', async () => {
    // Created months ago, before this trigger existed: nothing in uso_llamadas. The user discards it today.
    await run('vieja', llamada(900), llamada(900, { descartada: true }), HOY);
    expect(uso('c1', MES)).toBe(0);
  });

  it('llamada creada sin agentMapping (se omitió): al añadir el mapping y asociar un contacto NO debe contarse en ese momento', async () => {
    h.store.delete('agentMappings/ag1');
    await run('conv1', undefined, llamada(540), HOY);
    h.store.set('agentMappings/ag1', { agentId: 'ag1', companyId: 'c1' });
    const masTarde = new Date(HOY.getTime() + 40 * 86_400_000);
    vi.setSystemTime(masTarde);
    await run('conv1', llamada(540), llamada(540, { contactId: 'x' }), masTarde);
    expect(uso('c1', mesDe(masTarde))).toBe(0);
  });

  it('agente reasignado a otra empresa: tocar una llamada ya contada NO debe contarla otra vez en la empresa nueva', async () => {
    await run('conv1', undefined, llamada(540), HOY);
    h.store.set('agentMappings/ag1', { agentId: 'ag1', companyId: 'c2' });
    await run('conv1', llamada(540), llamada(540, { descartada: true }), HOY);
    expect(uso('c1', MES)).toBe(540);
    expect(uso('c2', MES)).toBe(0);
  });
});
