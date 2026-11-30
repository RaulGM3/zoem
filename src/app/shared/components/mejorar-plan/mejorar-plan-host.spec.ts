import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MejoraPlanService } from '../../../core/planes/mejora-plan.service';
import { PlanService } from '../../../core/planes/plan.service';
import { SolicitudPlanService } from '../../../core/planes/solicitud-plan.service';
import { CompanyService } from '../../../core/services/company.service';
import { MejorarPlanHostComponent } from './mejorar-plan-host';

describe('MejorarPlanHostComponent · cierre asistido', () => {
  const solicitar = vi.fn();
  let fixture: ComponentFixture<MejorarPlanHostComponent>;
  let mejora: MejoraPlanService;
  const el = () => fixture.nativeElement as HTMLElement;
  const estable = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(() => {
    solicitar.mockReset();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MejorarPlanHostComponent],
      providers: [
        {
          provide: PlanService,
          useValue: { plan: () => 'esencial', enPrueba: () => true, soloLectura: () => false, ahora: signal(new Date('2026-12-01T12:00:00Z')) },
        },
        { provide: CompanyService, useValue: { activeCompany: () => ({ id: 'c1', name: 'García', pais: 'ES', zonaHoraria: 'Europe/Madrid' }) } },
        { provide: SolicitudPlanService, useValue: { solicitar } },
      ],
    });
    mejora = TestBed.inject(MejoraPlanService);
    fixture = TestBed.createComponent(MejorarPlanHostComponent);
    mejora.abrir();
    fixture.detectChanges();
  });

  const elegirEquipo = () => {
    el().querySelector<HTMLButtonElement>('button[data-solicitar="equipo"]')!.click();
    fixture.detectChanges();
  };
  const enviarForm = () => {
    el().querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };

  it('elegir un plan abre el paso de solicitud de ese plan; no pide nada al servidor todavía', () => {
    elegirEquipo();
    expect(el().querySelector('app-solicitar-plan')).not.toBeNull();
    expect(el().querySelector('app-mejorar-plan-modal')).toBeNull();
    expect(el().textContent).toContain('Activar el plan Equipo');
    expect(solicitar).not.toHaveBeenCalled();
  });

  it('enviar guarda la solicitud con el plan y el teléfono, y confirma', async () => {
    solicitar.mockResolvedValue(undefined);
    elegirEquipo();
    const input = el().querySelector<HTMLInputElement>('#solicitud-telefono')!;
    input.value = '+34 600 11 22 33';
    input.dispatchEvent(new Event('input'));
    enviarForm();
    await estable();
    expect(solicitar).toHaveBeenCalledTimes(1);
    expect(solicitar).toHaveBeenCalledWith('equipo', '+34 600 11 22 33');
    expect(el().querySelector('[data-testid="solicitud-enviada"]')).not.toBeNull();
  });

  it('si el servidor falla, muestra el error y un segundo intento vuelve a enviar', async () => {
    solicitar.mockRejectedValueOnce(new Error('caído')).mockResolvedValueOnce(undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    elegirEquipo();
    enviarForm();
    await estable();
    expect(el().querySelector('[data-testid="solicitud-error"]')).not.toBeNull();
    enviarForm();
    await estable();
    expect(solicitar).toHaveBeenCalledTimes(2);
    expect(el().querySelector('[data-testid="solicitud-enviada"]')).not.toBeNull();
  });

  it('mientras se envía no se puede volver a la comparación (no se confirma un plan que no se pidió)', async () => {
    let resolver!: () => void;
    solicitar.mockReturnValueOnce(new Promise<void>((r) => (resolver = r)));
    elegirEquipo();
    enviarForm();
    expect(el().querySelector<HTMLButtonElement>('[data-accion="volver"]')!.disabled).toBe(true);
    resolver();
    await estable();
    expect(el().textContent).toContain('activar el plan Equipo');
  });

  it('una respuesta que llega tras cerrar y elegir otro plan no confirma ese otro plan', async () => {
    let resolver!: () => void;
    solicitar.mockReturnValueOnce(new Promise<void>((r) => (resolver = r)));
    elegirEquipo();
    enviarForm();
    mejora.cerrar();
    mejora.abrir();
    fixture.detectChanges();
    el().querySelector<HTMLButtonElement>('button[data-solicitar="firma"]')!.click();
    fixture.detectChanges();
    resolver();
    await estable();
    expect(el().querySelector('[data-testid="solicitud-enviada"]')).toBeNull();
    expect(el().textContent).toContain('Activar el plan Firma');
    expect(el().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
  });

  it('"Ver otros planes" vuelve a la comparación y cerrar deja el modal limpio para la próxima vez', () => {
    elegirEquipo();
    el().querySelector<HTMLButtonElement>('[data-accion="volver"]')!.click();
    fixture.detectChanges();
    expect(el().querySelector('app-mejorar-plan-modal')).not.toBeNull();
    elegirEquipo();
    mejora.cerrar();
    mejora.abrir();
    fixture.detectChanges();
    expect(el().querySelector('app-mejorar-plan-modal')).not.toBeNull();
    expect(el().querySelector('app-solicitar-plan')).toBeNull();
  });
});
