import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Firestore } from '@angular/fire/firestore';
import { Functions } from '@angular/fire/functions';
import { CompanyService, type Company } from '../services/company.service';
import { SolicitudPlanService } from './solicitud-plan.service';

const m = vi.hoisted(() => ({ httpsCallable: vi.fn(), llamada: vi.fn(), getDocs: vi.fn(), updateDoc: vi.fn() }));
vi.mock('@angular/fire/functions', () => ({
  Functions: class MockFunctions {},
  httpsCallable: (...a: unknown[]) => {
    m.httpsCallable(...a);
    return m.llamada;
  },
}));
vi.mock('@angular/fire/firestore', () => ({
  Firestore: class MockFirestore {},
  collection: (_db: unknown, ruta: string) => ({ ruta }),
  doc: (_db: unknown, ...partes: string[]) => ({ ruta: partes.join('/') }),
  query: (c: unknown) => c,
  orderBy: () => null,
  limit: () => null,
  serverTimestamp: () => 'AHORA',
  getDocs: (...a: unknown[]) => m.getDocs(...a),
  updateDoc: (...a: unknown[]) => m.updateDoc(...a),
}));

describe('SolicitudPlanService', () => {
  const activeCompany = signal<Company | null>(null);
  let svc: SolicitudPlanService;

  beforeEach(() => {
    Object.values(m).forEach((f) => f.mockReset());
    activeCompany.set({ id: 'c1', name: 'García' } as Company);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: Functions, useValue: {} },
        { provide: Firestore, useValue: {} },
        { provide: CompanyService, useValue: { activeCompany } },
      ],
    });
    svc = TestBed.inject(SolicitudPlanService);
  });

  it('solicitar: llama a solicitarPlan con el despacho activo, el plan y el teléfono', async () => {
    m.llamada.mockResolvedValue({ data: { ok: true } });
    await svc.solicitar('equipo', '+34 600 11 22 33');
    expect(m.httpsCallable.mock.calls[0][1]).toBe('solicitarPlan');
    expect(m.llamada).toHaveBeenCalledWith({ companyId: 'c1', plan: 'equipo', telefono: '+34 600 11 22 33' });
  });

  it('solicitar sin teléfono no envía el campo; un fallo del servidor se propaga', async () => {
    m.llamada.mockResolvedValueOnce({ data: { ok: true } });
    await svc.solicitar('firma', null);
    expect(m.llamada).toHaveBeenCalledWith({ companyId: 'c1', plan: 'firma' });
    m.llamada.mockRejectedValueOnce(new Error('caído'));
    await expect(svc.solicitar('firma')).rejects.toThrow('caído');
  });

  it('sin despacho activo no llama al servidor y lanza', async () => {
    activeCompany.set(null);
    await expect(svc.solicitar('equipo')).rejects.toThrow();
    expect(m.llamada).not.toHaveBeenCalled();
  });

  it('cargar: deja las solicitudes con su id y cuenta las pendientes; marcarAtendida la actualiza', async () => {
    m.getDocs.mockResolvedValue({
      docs: [
        { id: 'c1', data: () => ({ empresa: 'García', plan: 'equipo', estado: 'pendiente' }) },
        { id: 'c2', data: () => ({ empresa: 'Pérez', plan: 'firma', estado: 'atendida' }) },
      ],
    });
    await svc.cargar();
    expect(svc.solicitudes().map((s) => s.id)).toEqual(['c1', 'c2']);
    expect(svc.pendientes()).toBe(1);
    m.updateDoc.mockResolvedValue(undefined);
    await svc.marcarAtendida('c1');
    expect(m.updateDoc).toHaveBeenCalledWith({ ruta: 'solicitudesPlan/c1' }, { estado: 'atendida', atendidaEn: 'AHORA' });
    expect(svc.pendientes()).toBe(0);
  });
});
