import type { Funcion, PlanPago } from './catalogo';

export interface TextoMejora {
  titulo: string;
  descripcion: string;
  beneficios: readonly string[];
}

const TEXTOS: Partial<Record<Funcion, TextoMejora>> = {
  facturacion: {
    titulo: 'Facturación',
    descripcion: 'Emite facturas conformes a la normativa y envíalas a la AEAT sin salir de Zoem.',
    beneficios: ['Facturas y rectificativas con numeración automática', 'Envío Verifactu a la AEAT', 'Cobros y estados al día en cada caso'],
  },
  tesoreria: {
    titulo: 'Tesorería',
    descripcion: 'Controla cobros, pagos y el saldo real de tu despacho en un solo lugar.',
    beneficios: ['Cierre de caja y conciliación del saldo bancario', 'Facturas recibidas y gastos', 'Visión de lo pendiente de cobro'],
  },
  recepcionIA: {
    titulo: 'Recepción IA y llamadas',
    descripcion: 'Un asistente atiende, clasifica y resume las consultas de tus clientes.',
    beneficios: ['Atención de llamadas y mensajes', 'Resúmenes y clasificación automática', 'Los contactos se crean solos'],
  },
  informes: {
    titulo: 'Informes',
    descripcion: 'Analiza la actividad y la rentabilidad del despacho con informes listos para usar.',
    beneficios: ['Actividad por caso y por persona', 'Rentabilidad y evolución', 'Exportación para tu gestor'],
  },
  agenteIA: {
    titulo: 'Agente IA',
    descripcion: 'Un agente que trabaja con tus casos, documentos y plazos para ahorrarte tareas repetitivas.',
    beneficios: ['Consulta tus casos en lenguaje natural', 'Redacta y revisa documentos', 'Prepara tareas y recordatorios'],
  },
  ia: {
    titulo: 'IA del despacho',
    descripcion: 'Has agotado el cupo mensual de IA de tu plan. Se renueva cada mes.',
    beneficios: ['Más mensajes de IA al mes', 'Planes con más capacidad para equipos más grandes', 'Dictado, extracción de documentos y redacción'],
  },
  documentos: {
    titulo: 'Almacenamiento de documentos',
    descripcion: 'Has llenado el espacio de documentos de tu plan. Mejora el plan para seguir subiendo archivos.',
    beneficios: ['Mucho más espacio para documentos de casos y contactos', 'Tus documentos actuales se conservan', 'Sin cambios en tu forma de trabajar'],
  },
  usuariosMultiples: {
    titulo: 'Más usuarios',
    descripcion: 'Invita a tu equipo para trabajar juntos sobre los mismos casos.',
    beneficios: ['Invitaciones por email', 'Roles y permisos por persona', 'Actividad compartida'],
  },
  rolesPersonalizados: {
    titulo: 'Roles personalizados',
    descripcion: 'Define exactamente qué puede ver y hacer cada miembro del equipo.',
    beneficios: ['Roles a medida', 'Permisos por módulo', 'Excepciones por persona'],
  },
};

const GENERICO: TextoMejora = {
  titulo: 'Función no incluida',
  descripcion: 'Esta función no está incluida en tu plan actual.',
  beneficios: ['Elige un plan que la incluya'],
};

export function textosMejora(f: Funcion): TextoMejora {
  return TEXTOS[f] ?? GENERICO;
}

export interface PlanInfo {
  id: PlanPago;
  nombre: string;
  resumen: string;
  puntos: readonly string[];
}

export const PLANES_INFO: readonly PlanInfo[] = [
  {
    id: 'esencial',
    nombre: 'Esencial',
    resumen: 'Para despachos de 1 a 3 personas',
    puntos: ['Todas las funciones', 'Facturación, tesorería e informes', 'Agente IA'],
  },
  {
    id: 'equipo',
    nombre: 'Equipo',
    resumen: 'Para despachos de 4 a 10 personas',
    puntos: ['Todas las funciones', 'Roles y permisos por persona', 'Más espacio y más IA'],
  },
  {
    id: 'firma',
    nombre: 'Firma',
    resumen: 'Para despachos de 11 personas o más',
    puntos: ['Todas las funciones', 'El mayor espacio para documentos', 'La mayor capacidad de IA'],
  },
];
