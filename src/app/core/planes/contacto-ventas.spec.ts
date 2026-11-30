import { describe, expect, it } from 'vitest';
import { CONTACTO_VENTAS, enlacesContacto } from './contacto-ventas';

const datos = { plan: 'Equipo', despacho: 'García & Asociados' };

describe('enlacesContacto', () => {
  it('sin canales configurados no hay enlaces (los botones no se muestran)', () => {
    expect(enlacesContacto({ whatsapp: '', email: '' }, datos)).toEqual({ whatsapp: null, email: null });
  });
  it('WhatsApp: abre el chat con el número en formato internacional y el mensaje ya escrito', () => {
    const { whatsapp } = enlacesContacto({ whatsapp: '+34 600 11 22 33', email: '' }, datos);
    expect(whatsapp).toMatch(/^https:\/\/wa\.me\/34600112233\?text=/);
    const texto = decodeURIComponent(whatsapp!.split('?text=')[1]);
    expect(texto).toContain('plan Equipo');
    expect(texto).toContain('García & Asociados');
  });
  it('correo: mailto con asunto y cuerpo', () => {
    const { email } = enlacesContacto({ whatsapp: '', email: 'ventas@ejemplo.com' }, datos);
    expect(email).toMatch(/^mailto:ventas@ejemplo\.com\?subject=/);
    expect(decodeURIComponent(email!)).toContain('plan Equipo');
  });
  it('un número o un correo mal escritos se ignoran en vez de dar un enlace roto', () => {
    expect(enlacesContacto({ whatsapp: 'pendiente', email: 'sin-arroba' }, datos)).toEqual({ whatsapp: null, email: null });
  });
});

describe('CONTACTO_VENTAS', () => {
  it('los canales de ventas configurados dan un enlace de WhatsApp y otro de correo', () => {
    const enlaces = enlacesContacto(CONTACTO_VENTAS, datos);
    expect(enlaces.whatsapp).toMatch(/^https:\/\/wa\.me\/34669531715\?text=/);
    expect(enlaces.email).toMatch(/^mailto:info@vertey\.com\?subject=/);
  });
});
