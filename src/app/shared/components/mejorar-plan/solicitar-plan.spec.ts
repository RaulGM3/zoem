import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { SolicitarPlanComponent, type EstadoSolicitud } from './solicitar-plan';
import type { EnlacesContacto } from '../../../core/planes/contacto-ventas';

const SIN_CONTACTO: EnlacesContacto = { whatsapp: null, email: null };

function montar(estado: EstadoSolicitud = 'confirmar', contacto: EnlacesContacto = SIN_CONTACTO) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ imports: [SolicitarPlanComponent] });
  const f = TestBed.createComponent(SolicitarPlanComponent);
  f.componentRef.setInput('open', true);
  f.componentRef.setInput('plan', 'equipo');
  f.componentRef.setInput('pais', 'ES');
  f.componentRef.setInput('estado', estado);
  f.componentRef.setInput('contacto', contacto);
  f.detectChanges();
  return f;
}
const el = (f: ReturnType<typeof montar>) => f.nativeElement as HTMLElement;
const texto = (f: ReturnType<typeof montar>) => (el(f).textContent ?? '').replace(/[  ]/g, ' ');
function escribirTelefono(f: ReturnType<typeof montar>, valor: string) {
  const input = el(f).querySelector<HTMLInputElement>('#solicitud-telefono')!;
  input.value = valor;
  input.dispatchEvent(new Event('input'));
  f.detectChanges();
}
const enviarForm = (f: ReturnType<typeof montar>) => {
  el(f).querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
  f.detectChanges();
};

describe('SolicitarPlanComponent', () => {
  it('muestra el plan elegido con su precio y avisa de que no se cobra nada ahora', () => {
    const f = montar();
    expect(texto(f)).toContain('Activar el plan Equipo');
    expect(texto(f)).toContain('149,99 €');
    expect(texto(f)).toContain('al mes + IVA');
    expect(texto(f)).toContain('No se cobra nada ahora');
  });

  it('envía la solicitud sin teléfono (es opcional)', () => {
    const f = montar();
    const enviados: (string | null)[] = [];
    f.componentInstance.enviar.subscribe((t) => enviados.push(t));
    enviarForm(f);
    expect(enviados).toEqual([null]);
  });

  it('envía el teléfono recortado cuando es válido', () => {
    const f = montar();
    const enviados: (string | null)[] = [];
    f.componentInstance.enviar.subscribe((t) => enviados.push(t));
    escribirTelefono(f, '  +34 600 11 22 33 ');
    enviarForm(f);
    expect(enviados).toEqual(['+34 600 11 22 33']);
  });

  it('con un teléfono no válido no envía: marca el campo y explica el error', () => {
    const f = montar();
    const enviados: (string | null)[] = [];
    f.componentInstance.enviar.subscribe((t) => enviados.push(t));
    escribirTelefono(f, 'llámame');
    enviarForm(f);
    expect(enviados).toEqual([]);
    const input = el(f).querySelector<HTMLInputElement>('#solicitud-telefono')!;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('solicitud-telefono-error');
    expect(el(f).querySelector('#solicitud-telefono-error')?.getAttribute('role')).toBe('alert');
    // Al corregirlo, el error desaparece.
    escribirTelefono(f, '600112233');
    expect(el(f).querySelector('#solicitud-telefono-error')).toBeNull();
  });

  it('mientras envía, el botón queda desactivado y lo dice', () => {
    const f = montar('enviando');
    const boton = el(f).querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(boton.disabled).toBe(true);
    expect(boton.textContent).toContain('Enviando');
  });

  it('si falla, lo anuncia y deja reintentar', () => {
    const f = montar('error');
    expect(el(f).querySelector('[data-testid="solicitud-error"]')?.getAttribute('role')).toBe('alert');
    expect(el(f).querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
  });

  it('"Ver otros planes" vuelve a la comparación', () => {
    const f = montar();
    let volvio = 0;
    f.componentInstance.volver.subscribe(() => volvio++);
    el(f).querySelector<HTMLButtonElement>('[data-accion="volver"]')!.click();
    expect(volvio).toBe(1);
  });

  it('enviada: confirma con role="status", sin formulario; sin canales configurados no hay botones de contacto', () => {
    const f = montar('enviada');
    expect(el(f).querySelector('[data-testid="solicitud-enviada"]')?.getAttribute('role')).toBe('status');
    expect(texto(f)).toContain('Solicitud recibida');
    expect(el(f).querySelector('form')).toBeNull();
    expect(el(f).querySelectorAll('a[data-contacto]').length).toBe(0);
  });

  it('enviada con canales: ofrece WhatsApp (pestaña nueva, sin opener) y correo', () => {
    const f = montar('enviada', { whatsapp: 'https://wa.me/34600112233?text=Hola', email: 'mailto:ventas@ejemplo.com?subject=x' });
    const wa = el(f).querySelector<HTMLAnchorElement>('a[data-contacto="whatsapp"]')!;
    expect(wa.getAttribute('href')).toBe('https://wa.me/34600112233?text=Hola');
    expect(wa.getAttribute('target')).toBe('_blank');
    expect(wa.getAttribute('rel')).toContain('noopener');
    expect(el(f).querySelector<HTMLAnchorElement>('a[data-contacto="email"]')!.getAttribute('href')).toBe('mailto:ventas@ejemplo.com?subject=x');
  });
});
