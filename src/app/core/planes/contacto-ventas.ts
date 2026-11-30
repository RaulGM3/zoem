import { construirUrlCanal, normalizarTelefono } from '../acciones/url-canal';

export interface ContactoVentas {
  /** Número de WhatsApp de ventas con prefijo de país, por ejemplo '+34 600 000 000'. */
  whatsapp: string;
  /** Correo de ventas. */
  email: string;
}

/**
 * Canales para hablar con ventas tras pedir un plan. Con un canal vacío, su botón no se muestra.
 * No son secretos: viven en el código para que el cambio pase por revisión.
 */
export const CONTACTO_VENTAS: ContactoVentas = { whatsapp: '+34 669 531 715', email: 'info@vertey.com' };

export interface EnlacesContacto {
  whatsapp: string | null;
  email: string | null;
}

/** Enlaces con el mensaje ya escrito; `null` en el canal que no está configurado o está mal escrito. */
export function enlacesContacto(c: ContactoVentas, datos: { plan: string; despacho: string }): EnlacesContacto {
  const asunto = `Activar el plan ${datos.plan}`;
  const cuerpo = `Hola, quiero activar el plan ${datos.plan} para ${datos.despacho}.`;
  // Solo números internacionales: sin `+` no se sabe el país y el enlace abriría el chat equivocado.
  const telefono = c.whatsapp.trim().startsWith('+') ? normalizarTelefono(c.whatsapp) : null;
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim()) ? c.email.trim() : null;
  return {
    whatsapp: telefono ? construirUrlCanal('whatsapp', { to: [], asunto: '', cuerpo, telefono }) : null,
    email: email ? construirUrlCanal('mail', { to: [email], asunto, cuerpo }) : null,
  };
}
