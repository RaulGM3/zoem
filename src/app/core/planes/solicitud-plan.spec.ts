import { describe, expect, it } from 'vitest';
import { telefonoValido } from './solicitud-plan';

describe('telefonoValido (misma regla que el callable solicitarPlan)', () => {
  it('acepta teléfonos escritos a mano con prefijo, espacios, guiones o paréntesis', () => {
    for (const t of ['+34 600 11 22 33', '600112233', '(+57) 300-111-2233', '+52.55.1234.5678']) expect(telefonoValido(t)).toBe(true);
  });
  it('rechaza letras, menos de 7 dígitos o más de 15', () => {
    for (const t of ['llámame', '12345', '+34 600 11 22 33 44 55 66 77', '', `+34 6${' '.repeat(100)}00 11 22 33`]) expect(telefonoValido(t)).toBe(false);
  });
});
