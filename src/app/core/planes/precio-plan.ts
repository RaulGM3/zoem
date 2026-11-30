import { formatearImporte } from '../moneda/formatear-importe';
import { paisPorCodigo, type CodigoPais } from '../paises/catalogo-paises';
import { PRECIO_MENSUAL, type PlanPago } from './catalogo';

export interface PrecioPlan {
  /** Importe mensual ya formateado para el país ("149,99 €", "US$ 149,99"). */
  importe: string;
  /** Lo que va detrás del importe ("al mes + IVA"). */
  detalle: string;
}

/**
 * Precio de un plan tal y como se enseña: España paga en euros y el precio no incluye el IVA; el resto de
 * países paga en dólares. El número es el mismo en las dos monedas (ver `PRECIO_MENSUAL`).
 */
export function precioPlan(plan: PlanPago, pais: CodigoPais): PrecioPlan {
  const espana = pais === 'ES';
  return {
    importe: formatearImporte(PRECIO_MENSUAL[plan], {
      moneda: espana ? 'EUR' : 'USD',
      locale: paisPorCodigo(pais).locale,
      decimales: 2,
    }),
    detalle: espana ? 'al mes + IVA' : 'al mes',
  };
}
