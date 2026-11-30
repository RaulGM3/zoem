import { describe, expect, it } from 'vitest';
import { textosBloqueo } from './textos-bloqueo';

const ahora = new Date('2026-10-09T12:00:00Z');
const base = { plan: 'esencial' as const, ahora, zona: 'Europe/Madrid' };

describe('textosBloqueo', () => {
  it('casos: "Has usado tus N casos del plan Esencial"', () => {
    const t = textosBloqueo({ tipo: 'cupo', recurso: 'casosActivos', usado: 50, limite: 50 }, base);
    expect(t.titulo).toBe('Has usado tus 50 casos del plan Esencial');
    expect(t.cta).toBe('Elegir plan');
    expect(t.ctaSecundaria).toBe('Ahora no');
  });
  it('acciones: indica cuándo se renuevan según la zona horaria de la empresa', () => {
    const t = textosBloqueo({ tipo: 'cupo', recurso: 'accionesMes', usado: 15, limite: 15 }, base);
    expect(t.titulo).toBe('Se acabaron tus 15 acciones de este mes (se renuevan el 1 de noviembre según tu zona horaria)');
  });
  it('la fecha de renovación respeta la zona (31/10 23:30 UTC ya es noviembre en Madrid, pero no en Bogotá)', () => {
    const t = textosBloqueo({ tipo: 'cupo', recurso: 'iaMensajesMes', usado: 30, limite: 30 }, { ...base, ahora: new Date('2026-10-31T23:30:00Z') });
    expect(t.titulo).toBe('Se acabaron tus 30 mensajes de IA de este mes (se renuevan el 1 de diciembre según tu zona horaria)');
    const bogota = textosBloqueo({ tipo: 'cupo', recurso: 'iaMensajesMes', usado: 30, limite: 30 }, { ...base, ahora: new Date('2026-10-31T23:30:00Z'), zona: 'America/Bogota' });
    expect(bogota.titulo).toContain('1 de noviembre');
  });
  it('resto de cupos', () => {
    expect(textosBloqueo({ tipo: 'cupo', recurso: 'contactos', usado: 10, limite: 10 }, { ...base, plan: 'demo' }).titulo).toBe('Has usado tus 10 contactos del plan Demo');
    expect(textosBloqueo({ tipo: 'cupo', recurso: 'plantillas', usado: 5, limite: 5 }, base).titulo).toBe('Has usado tus 5 plantillas del plan Esencial');
    expect(textosBloqueo({ tipo: 'cupo', recurso: 'usuarios', usado: 1, limite: 1 }, base).titulo).toBe('Tu plan Esencial incluye 1 usuario');
    expect(textosBloqueo({ tipo: 'cupo', recurso: 'usuarios', usado: 3, limite: 3 }, base).titulo).toBe('Has usado tus 3 usuarios del plan Esencial');
    expect(textosBloqueo({ tipo: 'cupo', recurso: 'documentosMB', usado: 500, limite: 500 }, base).titulo).toBe('Has llenado tus 500 MB de documentos del plan Esencial');
    expect(textosBloqueo({ tipo: 'cupo', recurso: 'documentosMB', usado: 512_000, limite: 512_000 }, { ...base, plan: 'equipo' }).titulo).toBe('Has llenado tus 500 GB de documentos del plan Equipo');
    expect(textosBloqueo({ tipo: 'cupo', recurso: 'documentosMB', usado: 102_400, limite: 102_400 }, base).titulo).toBe('Has llenado tus 100 GB de documentos del plan Esencial');
    expect(textosBloqueo({ tipo: 'cupo', recurso: 'documentosMB', usado: 1_048_576, limite: 1_048_576 }, { ...base, plan: 'firma' }).titulo).toBe('Has llenado tus 1 TB de documentos del plan Firma');
    expect(textosBloqueo({ tipo: 'cupo', recurso: 'documentosMB', usado: 500, limite: 500 }, base).descripcion).toContain('siguen accesibles');
    // Un límite puesto a mano que no es múltiplo binario exacto se enseña en GB/TB con un decimal, no en MB crudos.
    expect(textosBloqueo({ tipo: 'cupo', recurso: 'documentosMB', usado: 20_000, limite: 20_000 }, base).titulo).toBe('Has llenado tus 19,5 GB de documentos del plan Esencial');
    expect(textosBloqueo({ tipo: 'cupo', recurso: 'documentosMB', usado: 1_500_000, limite: 1_500_000 }, base).titulo).toBe('Has llenado tus 1,4 TB de documentos del plan Esencial');
  });
  it('documentos con detalle (el archivo elegido no cabe): lo cuenta con las cifras exactas y conserva lo subido', () => {
    const t = textosBloqueo({ tipo: 'cupo', recurso: 'documentosMB', usado: 498, limite: 500, detalle: 'No queda espacio: te quedan 2 MB y el archivo ocupa 5 MB.' }, base);
    expect(t.titulo).toBe('Este archivo no cabe en tus 500 MB del plan Esencial');
    expect(t.descripcion).toContain('No queda espacio: te quedan 2 MB y el archivo ocupa 5 MB.');
    expect(t.descripcion).toContain('Tus documentos actuales se conservan');
    expect(t.cta).toBe('Elegir plan');
  });
  it('función quitada por ajuste: "Esta función no está incluida en tu plan" con su descripción', () => {
    const t = textosBloqueo({ tipo: 'funcion', recurso: 'tesoreria' }, base);
    expect(t.titulo).toBe('Esta función no está incluida en tu plan');
    expect(t.descripcion).toMatch(/cobros|saldo/i);
  });
  it('suscripción en solo lectura: los datos se conservan y se pueden consultar', () => {
    const t = textosBloqueo({ tipo: 'soloLectura', recurso: 'suscripcion' }, base);
    expect(t.titulo).toBe('Tu despacho está en solo lectura');
    expect(t.descripcion).toMatch(/conserv/i);
    expect(t.cta).toBe('Elegir plan');
  });
  it('demo terminada', () => {
    const t = textosBloqueo({ tipo: 'demoTerminada', recurso: 'demo' }, { ...base, plan: 'demo' });
    expect(t.titulo).toBe('Tu despacho de ejemplo terminó');
    expect(t.descripcion).toMatch(/conserv/i);
  });
});
