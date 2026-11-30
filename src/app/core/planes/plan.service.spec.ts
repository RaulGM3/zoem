import { describe, it, expect, beforeEach } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CompanyService, type Company } from '../services/company.service';
import { PlanService } from './plan.service';
import type { Suscripcion } from './catalogo';

const AHORA = new Date('2026-10-09T12:00:00Z');
const activeCompany = signal<Company | null>(null);

const empresa = (extra: Partial<Company>): Company => ({ id: 'c1', name: 'X', slug: 'x', isActive: true, ...extra });
const sus = (p: Partial<Suscripcion>): Suscripcion => ({ plan: 'esencial', complementos: [], estado: 'activa', origen: 'manual', ...p });

describe('PlanService', () => {
  let svc: PlanService;

  beforeEach(() => {
    activeCompany.set(null);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: CompanyService, useValue: { activeCompany } }],
    });
    svc = TestBed.inject(PlanService);
    svc.ahora.set(AHORA);
  });

  it('empresa legada sin suscripcion ni plan: todo desbloqueado', () => {
    activeCompany.set(empresa({}));
    expect(svc.plan()).toBe('equipo');
    expect(svc.tiene('tesoreria')).toBe(true);
    expect(svc.mostrarMejora()).toBe(false);
  });

  it("empresa legada con plan 'free' en el doc NO se bloquea", () => {
    activeCompany.set(empresa({ plan: 'free' }));
    expect(svc.tiene('facturacion')).toBe(true);
  });

  it('sin empresa activa no bloquea nada (aún cargando)', () => {
    expect(svc.tiene('tesoreria')).toBe(true);
  });

  it('suscripcion activa: todas las funciones, cupos del plan y sin chip de mejora', () => {
    activeCompany.set(empresa({ suscripcion: sus({ plan: 'esencial' }) }));
    expect(svc.plan()).toBe('esencial');
    expect(svc.tiene('tesoreria')).toBe(true);
    expect(svc.limite('documentosMB')).toBe(102_400);
    expect(svc.mostrarMejora()).toBe(false);
    expect(svc.enPrueba()).toBe(false);
  });

  it('plan guardado con un valor antiguo se traduce (pro => equipo)', () => {
    activeCompany.set(empresa({ suscripcion: sus({ plan: 'pro' as never }) }));
    expect(svc.plan()).toBe('equipo');
    expect(svc.limite('documentosMB')).toBe(512_000);
  });

  it('suscripción caducada: solo lectura con el mismo plan y chip de mejora', () => {
    activeCompany.set(empresa({ suscripcion: sus({ plan: 'firma', estado: 'vencida' }) }));
    expect(svc.plan()).toBe('firma');
    expect(svc.soloLectura()).toBe(true);
    expect(svc.tiene('tesoreria')).toBe(true);
    expect(svc.mostrarMejora()).toBe(true);
  });

  it('prueba vigente: plan elegido, enPrueba y días restantes', () => {
    activeCompany.set(
      empresa({ suscripcion: sus({ estado: 'prueba', periodoFin: new Date('2026-10-23T11:00:00Z') }) }),
    );
    expect(svc.enPrueba()).toBe(true);
    expect(svc.diasPruebaRestantes()).toBe(14);
    expect(svc.tiene('tesoreria')).toBe(true);
    expect(svc.mostrarMejora()).toBe(true);
  });

  it('plan demo no muestra mejora', () => {
    activeCompany.set(empresa({ suscripcion: sus({ plan: 'demo' }) }));
    expect(svc.mostrarMejora()).toBe(false);
  });

  it('reacciona al cambiar de empresa', () => {
    activeCompany.set(empresa({ suscripcion: sus({ plan: 'esencial' }) }));
    expect(svc.limite('iaMensajesMes')).toBe(500);
    activeCompany.set(empresa({ suscripcion: sus({ plan: 'firma' }) }));
    expect(svc.limite('iaMensajesMes')).toBe(4000);
  });

  describe('demo (14 días)', () => {
    const manana = new Date('2026-10-10T12:00:00Z');
    const ayer = new Date('2026-10-08T12:00:00Z');

    it('vigente: no está terminada y cuenta los días que quedan', () => {
      activeCompany.set(empresa({ suscripcion: sus({ plan: 'demo', periodoFin: manana }) }));
      expect(svc.demoVencida()).toBe(false);
      expect(svc.soloLectura()).toBe(false);
      expect(svc.diasDemoRestantes()).toBe(1);
    });
    it('terminada: solo lectura, sin días', () => {
      activeCompany.set(empresa({ suscripcion: sus({ plan: 'demo', periodoFin: ayer }) }));
      expect(svc.demoVencida()).toBe(true);
      expect(svc.soloLectura()).toBe(true);
      expect(svc.diasDemoRestantes()).toBe(0);
    });
    it('terminada: no muestra el chip de mejora (tiene su propia pantalla)', () => {
      activeCompany.set(empresa({ suscripcion: sus({ plan: 'demo', periodoFin: ayer }) }));
      expect(svc.mostrarMejora()).toBe(false);
    });
    it('una empresa activa que no es demo no está en solo lectura', () => {
      activeCompany.set(empresa({ suscripcion: sus({ plan: 'equipo' }) }));
      expect(svc.demoVencida()).toBe(false);
      expect(svc.soloLectura()).toBe(false);
    });
  });
});
