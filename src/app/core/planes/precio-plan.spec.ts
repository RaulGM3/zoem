import { describe, expect, it } from 'vitest';
import { precioPlan } from './precio-plan';

/** Intl separa con espacios duros; se comparan como espacios normales. */
const plano = (s: string) => s.replace(/[  ]/g, ' ');

describe('precioPlan', () => {
  it('España: euros y sin IVA incluido', () => {
    expect(plano(precioPlan('esencial', 'ES').importe)).toBe('49,99 €');
    expect(plano(precioPlan('equipo', 'ES').importe)).toBe('149,99 €');
    expect(plano(precioPlan('firma', 'ES').importe)).toBe('399,99 €');
    expect(precioPlan('equipo', 'ES').detalle).toBe('al mes + IVA');
  });
  it('resto de países: dólares, el mismo número, con el formato del país', () => {
    expect(plano(precioPlan('equipo', 'CO').importe)).toBe('US$ 149,99');
    expect(plano(precioPlan('equipo', 'CL').importe)).toBe('US$149,99');
    expect(plano(precioPlan('equipo', 'MX').importe)).toBe('USD 149.99');
    for (const pais of ['CO', 'CL', 'MX'] as const) expect(precioPlan('equipo', pais).detalle).toBe('al mes');
  });
});
