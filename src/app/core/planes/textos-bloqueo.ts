import type { PlanId } from './catalogo';
import type { MotivoBloqueo } from './bloqueo';
import { periodoMensual } from './periodo';
import { textosMejora } from './textos-mejora';

export interface TextoBloqueo {
  titulo: string;
  descripcion: string;
  cta: string;
  ctaSecundaria: string;
}

export interface ContextoTextoBloqueo {
  plan: PlanId;
  ahora: Date;
  /** Zona horaria IANA de la empresa (para decir cuándo se renuevan los cupos mensuales). */
  zona: string;
}

const NOMBRE_PLAN: Record<PlanId, string> = { esencial: 'Esencial', equipo: 'Equipo', firma: 'Firma', demo: 'Demo' };

/** "1 de noviembre": primer día del mes siguiente en la zona de la empresa. */
function renovacion(ahora: Date, zona: string): string {
  const fin = periodoMensual(ahora, zona).fin;
  return new Intl.DateTimeFormat('es', { timeZone: zona, day: 'numeric', month: 'long' }).format(fin);
}

const UN_DECIMAL = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });

/**
 * MB binarios (como el catálogo): 1024 MB = 1 GB, 1024 GB = 1 TB. Un límite puesto a mano que no es múltiplo
 * exacto se redondea a un decimal ("19,5 GB") en vez de enseñar los MB crudos.
 */
function almacenamiento(mb: number): string {
  if (mb >= 1_048_576) return `${UN_DECIMAL.format(mb / 1_048_576)} TB`;
  return mb >= 1024 ? `${UN_DECIMAL.format(mb / 1024)} GB` : `${mb} MB`;
}

const CTA = 'Elegir plan';
const CTA_SECUNDARIA = 'Ahora no';

/** Copy del modal de mejora según la causa del bloqueo. */
export function textosBloqueo(m: MotivoBloqueo, c: ContextoTextoBloqueo): TextoBloqueo {
  const plan = NOMBRE_PLAN[c.plan];
  const n = m.limite ?? 0;
  const mensual = (cosa: string) =>
    `Se acabaron tus ${n} ${cosa} de este mes (se renuevan el ${renovacion(c.ahora, c.zona)} según tu zona horaria)`;
  const usado = (cosa: string) => `Has usado tus ${n} ${cosa} del plan ${plan}`;
  const base = { cta: CTA, ctaSecundaria: CTA_SECUNDARIA };

  if (m.tipo === 'demoTerminada') {
    return {
      ...base,
      titulo: 'Tu despacho de ejemplo terminó',
      descripcion: 'Tus datos de ejemplo se conservan en solo lectura. Crea o mejora tu despacho para seguir trabajando.',
    };
  }
  if (m.tipo === 'soloLectura') {
    return {
      ...base,
      titulo: 'Tu despacho está en solo lectura',
      descripcion: 'Tu prueba o tu suscripción terminó. Tus datos se conservan y puedes consultarlos; elige un plan para volver a editar.',
    };
  }
  if (m.tipo === 'funcion') {
    return {
      ...base,
      titulo: 'Esta función no está incluida en tu plan',
      descripcion: textosMejora(m.recurso as Parameters<typeof textosMejora>[0]).descripcion,
    };
  }

  const descripcionCupo = 'Mejora tu plan para seguir sin límites. Tus datos se conservan.';
  switch (m.recurso) {
    case 'casosActivos': return { ...base, titulo: usado('casos'), descripcion: descripcionCupo };
    case 'contactos': return { ...base, titulo: usado('contactos'), descripcion: descripcionCupo };
    case 'plantillas': return { ...base, titulo: usado('plantillas'), descripcion: descripcionCupo };
    case 'usuarios':
      return { ...base, titulo: n === 1 ? `Tu plan ${plan} incluye 1 usuario` : usado('usuarios'), descripcion: 'Mejora tu plan para invitar a tu equipo.' };
    case 'accionesMes': return { ...base, titulo: mensual('acciones'), descripcion: 'Mejora tu plan para tener más acciones cada mes.' };
    case 'iaMensajesMes': return { ...base, titulo: mensual('mensajes de IA'), descripcion: 'Mejora tu plan para tener más IA cada mes.' };
    case 'documentosMB':
      return m.detalle
        ? { ...base, titulo: `Este archivo no cabe en tus ${almacenamiento(n)} del plan ${plan}`, descripcion: `${m.detalle} Tus documentos actuales se conservan. Mejora tu plan para subir más.` }
        : { ...base, titulo: `Has llenado tus ${almacenamiento(n)} de documentos del plan ${plan}`, descripcion: 'Tus documentos actuales se conservan y siguen accesibles. Mejora tu plan para subir más.' };
    default: return { ...base, titulo: usado(String(m.recurso)), descripcion: descripcionCupo };
  }
}
