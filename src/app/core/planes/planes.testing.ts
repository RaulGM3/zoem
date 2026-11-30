import type { AjustesDerechos } from './catalogo';

/**
 * Solo para specs. Ningún plan bloquea funciones y los cupos reales son altos, así que los tests de
 * bloqueo usan ajustes manuales del superuser (siguen pudiendo quitar funciones y fijar cupos).
 */
export const AJUSTES_RESTRINGIDOS: AjustesDerechos = {
  funciones: {
    facturacion: false, tesoreria: false, recepcionIA: false, informes: false,
    agenteIA: false, usuariosMultiples: false, rolesPersonalizados: false,
  },
  limites: { usuarios: 1, plantillas: 5, accionesMes: 15, iaMensajesMes: 30, documentosMB: 500, casosActivos: 50 },
};
