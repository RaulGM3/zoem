import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { SolicitudPlan } from '../../../core/planes/solicitud-plan';
import { SolicitudPlanService } from '../../../core/planes/solicitud-plan.service';
import { SolicitudesComponent } from './solicitudes';

const fecha = (iso: string) => ({ toDate: () => new Date(iso) }) as unknown as SolicitudPlan['actualizadaEn'];
const solicitud = (p: Partial<SolicitudPlan>): SolicitudPlan => ({
  id: 'c1', companyId: 'c1', empresa: 'García Abogados', plan: 'equipo', planActual: 'equipo', estadoSuscripcion: 'prueba',
  periodoFin: null, personas: '4-10', pais: 'CO', moneda: 'COP', uid: 'u1', email: 'ana@garcia.co', nombre: 'Ana García',
  rol: 'Admin', telefono: '+57 300 1112233', desdeDemo: false, estado: 'pendiente', veces: 2,
  creadaEn: fecha('2026-11-28T10:00:00Z'), actualizadaEn: fecha('2026-11-30T10:00:00Z'), atendidaEn: null, ...p,
});

describe('SolicitudesComponent (superusuario)', () => {
  const solicitudes = signal<SolicitudPlan[]>([]);
  const cargar = vi.fn();
  const marcarAtendida = vi.fn();
  let fixture: ComponentFixture<SolicitudesComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  async function montar(lista: SolicitudPlan[]) {
    solicitudes.set(lista);
    cargar.mockReset().mockResolvedValue(undefined);
    marcarAtendida.mockReset().mockResolvedValue(undefined);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [SolicitudesComponent],
      providers: [
        {
          provide: SolicitudPlanService,
          useValue: { solicitudes, pendientes: computed(() => solicitudes().filter((s) => s.estado === 'pendiente').length), cargar, marcarAtendida },
        },
      ],
    });
    fixture = TestBed.createComponent(SolicitudesComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => solicitudes.set([]));

  it('carga las solicitudes al entrar y enseña lo que ventas necesita para contactar', async () => {
    await montar([solicitud({})]);
    expect(cargar).toHaveBeenCalledTimes(1);
    const fila = el().querySelector('tbody tr')!.textContent ?? '';
    for (const dato of ['García Abogados', 'Equipo', 'Ana García', 'Admin', '4-10', 'CO', 'prueba', '2']) expect(fila).toContain(dato);
    expect(el().querySelector<HTMLAnchorElement>('a[href="mailto:ana@garcia.co"]')).not.toBeNull();
    expect(el().querySelector<HTMLAnchorElement>('a[href="tel:+573001112233"]')).not.toBeNull();
    expect(el().textContent).toContain('1 pendiente');
  });

  it('"Marcar atendida" llama al servicio con el despacho; una atendida ya no ofrece el botón', async () => {
    await montar([solicitud({}), solicitud({ id: 'c2', companyId: 'c2', empresa: 'Pérez', estado: 'atendida' })]);
    const botones = el().querySelectorAll<HTMLButtonElement>('button[data-atender]');
    expect(botones.length).toBe(1);
    botones[0].click();
    expect(marcarAtendida).toHaveBeenCalledWith('c1');
  });

  it('sin teléfono ni nombre no inventa enlaces; marca las que vienen del despacho de ejemplo', async () => {
    await montar([solicitud({ telefono: null, nombre: null, desdeDemo: true })]);
    expect(el().querySelector('a[href^="tel:"]')).toBeNull();
    expect(el().textContent).toContain('Desde la demo');
  });

  it('sin solicitudes lo dice', async () => {
    await montar([]);
    expect(el().textContent).toContain('No hay solicitudes de plan');
    expect(el().querySelector('table')).toBeNull();
  });
});
