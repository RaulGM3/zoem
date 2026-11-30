import { describe, it, expect } from 'vitest';
import {
  CATALOGO, COMPLEMENTOS, PLANES_PAGO, PRECIO_MENSUAL, PRECIO_MINUTO_RECEPCION_IA, TARIFA_PLANA_RECEPCION_IA,
} from './catalogo';

describe('catálogo de planes', () => {
  it('los planes son demo, esencial, equipo y firma (sin free)', () => {
    expect(Object.keys(CATALOGO).sort()).toEqual(['demo', 'equipo', 'esencial', 'firma']);
    expect(PLANES_PAGO).toEqual(['esencial', 'equipo', 'firma']);
  });

  it('precios mensuales por plan (mismo número en USD y EUR, sin IVA)', () => {
    expect(PRECIO_MENSUAL).toEqual({ esencial: 49.99, equipo: 149.99, firma: 399.99 });
  });

  it('tarifa plana de Recepción IA: precio y minutos por plan; el minuto suelto cuesta 0.14', () => {
    expect(TARIFA_PLANA_RECEPCION_IA).toEqual({
      esencial: { precio: 24.99, minutosMes: 250 },
      equipo: { precio: 74.99, minutosMes: 750 },
      firma: { precio: 199.99, minutosMes: 2000 },
    });
    expect(PRECIO_MINUTO_RECEPCION_IA).toBe(0.14);
    expect(COMPLEMENTOS.recepcionIATarifaPlana.nombre.length).toBeGreaterThan(0);
  });
});
