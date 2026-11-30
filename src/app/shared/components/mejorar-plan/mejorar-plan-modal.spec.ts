import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MejorarPlanModalComponent } from './mejorar-plan-modal';
import type { PlanId } from '../../../core/planes/catalogo';

async function montar(plan: PlanId = 'esencial', funcion: 'tesoreria' | null = 'tesoreria') {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ imports: [MejorarPlanModalComponent] });
  const fixture = TestBed.createComponent(MejorarPlanModalComponent);
  fixture.componentRef.setInput('open', true);
  fixture.componentRef.setInput('planActual', plan);
  fixture.componentRef.setInput('funcion', funcion);
  fixture.detectChanges();
  return fixture;
}

describe('MejorarPlanModalComponent', () => {
  it('lista esencial, equipo y firma', async () => {
    const f = await montar();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Esencial');
    expect(el.textContent).toContain('Equipo');
    expect(el.textContent).toContain('Firma');
  });

  it('marca el plan actual y no ofrece mejorar a él', async () => {
    const f = await montar('esencial');
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Tu plan actual');
    expect(el.querySelectorAll('button[data-solicitar]').length).toBe(2);
  });

  it('en prueba o en solo lectura (eligeActual) el plan del despacho también se puede elegir', async () => {
    const f = await montar('esencial');
    f.componentRef.setInput('eligeActual', true);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('Tu plan actual');
    expect(el.querySelectorAll('button[data-solicitar]').length).toBe(3);
    const elegidos: string[] = [];
    f.componentInstance.solicitar.subscribe((p) => elegidos.push(p));
    el.querySelector<HTMLButtonElement>('button[data-solicitar="esencial"]')!.click();
    expect(elegidos).toEqual(['esencial']);
  });

  it('con eligeActual, el botón principal del bloqueo pide el plan del despacho, no el siguiente', async () => {
    const f = await montar('esencial', null);
    f.componentRef.setInput('eligeActual', true);
    f.componentRef.setInput('motivo', { tipo: 'soloLectura', recurso: 'suscripcion' });
    f.detectChanges();
    const elegidos: string[] = [];
    f.componentInstance.solicitar.subscribe((p) => elegidos.push(p));
    (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="causa-bloqueo"] button')!.click();
    expect(elegidos).toEqual(['esencial']);
  });

  it('una demo (sin tarjeta propia) sigue proponiendo Equipo aunque esté terminada', async () => {
    const f = await montar('demo', null);
    f.componentRef.setInput('eligeActual', true);
    f.componentRef.setInput('motivo', { tipo: 'demoTerminada', recurso: 'demo' });
    f.detectChanges();
    const elegidos: string[] = [];
    f.componentInstance.solicitar.subscribe((p) => elegidos.push(p));
    (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="causa-bloqueo"] button')!.click();
    expect(elegidos).toEqual(['equipo']);
  });

  it('enseña el precio mensual de cada plan: euros + IVA en España, dólares en el resto', async () => {
    const plano = (s: string | null | undefined) => (s ?? '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
    const f = await montar('esencial');
    const precio = (id: string) => plano((f.nativeElement as HTMLElement).querySelector(`[data-precio="${id}"]`)?.textContent);
    expect(precio('esencial')).toBe('49,99 € al mes + IVA');
    expect(precio('equipo')).toBe('149,99 € al mes + IVA');
    expect(precio('firma')).toBe('399,99 € al mes + IVA');
    f.componentRef.setInput('pais', 'CO');
    f.detectChanges();
    expect(precio('equipo')).toBe('US$ 149,99 al mes');
  });

  it('menciona la función que motivó el aviso', async () => {
    const f = await montar('esencial', 'tesoreria');
    expect((f.nativeElement as HTMLElement).textContent).toContain('Tesorería');
  });

  it('emite el plan elegido', async () => {
    const f = await montar('esencial');
    const elegidos: string[] = [];
    f.componentInstance.solicitar.subscribe((p) => elegidos.push(p));
    (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[data-solicitar="firma"]')!.click();
    expect(elegidos).toEqual(['firma']);
  });

  it('emite closed al cerrar', async () => {
    const f = await montar();
    let c = 0;
    f.componentInstance.closed.subscribe(() => c++);
    (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[aria-label="Cerrar"]')!.click();
    expect(c).toBe(1);
  });

  describe('con motivo de bloqueo', () => {
    async function conMotivo(motivo: unknown) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [MejorarPlanModalComponent] });
      const f = TestBed.createComponent(MejorarPlanModalComponent);
      f.componentRef.setInput('open', true);
      f.componentRef.setInput('planActual', 'esencial');
      f.componentRef.setInput('motivo', motivo);
      f.componentRef.setInput('zona', 'Europe/Madrid');
      f.componentRef.setInput('ahora', new Date('2026-10-09T12:00:00Z'));
      f.detectChanges();
      await f.whenStable();
      return f;
    }
    const cupo = { tipo: 'cupo', recurso: 'casosActivos', usado: 50, limite: 50 };

    it('muestra el titular de la causa, el medidor, "Elegir plan" y "Ahora no"', async () => {
      const f = await conMotivo(cupo);
      const el = f.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="titular-bloqueo"]')?.textContent).toContain('Has usado tus 50 casos del plan Esencial');
      expect(el.querySelector('app-cupo')).not.toBeNull();
      const botones = Array.from(el.querySelectorAll('button')).map((b) => b.textContent?.trim());
      expect(botones).toContain('Elegir plan');
      expect(botones).toContain('Ahora no');
    });
    it('el titular es enfocable (tabindex -1) y recibe el foco', async () => {
      const f = await conMotivo(cupo);
      const h = (f.nativeElement as HTMLElement).querySelector('[data-testid="titular-bloqueo"]') as HTMLElement;
      expect(h.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).toBe(h);
    });
    it('"Elegir plan" emite solicitar(siguiente plan) y "Ahora no" cierra', async () => {
      const f = await conMotivo(cupo);
      const el = f.nativeElement as HTMLElement;
      const eventos: string[] = [];
      f.componentInstance.solicitar.subscribe((p) => eventos.push(`solicitar:${p}`));
      f.componentInstance.closed.subscribe(() => eventos.push('closed'));
      (Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Elegir plan') as HTMLButtonElement).click();
      (Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Ahora no') as HTMLButtonElement).click();
      expect(eventos).toEqual(['solicitar:equipo', 'closed']);
    });
    it('función y demo terminada: sin medidor', async () => {
      const a = await conMotivo({ tipo: 'funcion', recurso: 'tesoreria' });
      expect((a.nativeElement as HTMLElement).querySelector('[data-testid="titular-bloqueo"]')?.textContent).toContain('Esta función no está incluida en tu plan');
      expect((a.nativeElement as HTMLElement).querySelector('app-cupo')).toBeNull();
      const b = await conMotivo({ tipo: 'demoTerminada', recurso: 'demo' });
      expect((b.nativeElement as HTMLElement).querySelector('[data-testid="titular-bloqueo"]')?.textContent).toContain('Tu despacho de ejemplo terminó');
    });
  });
});
