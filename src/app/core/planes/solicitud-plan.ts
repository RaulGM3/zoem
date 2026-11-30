import type { Timestamp } from '@angular/fire/firestore';
import type { PlanPago } from './catalogo';

/** Documento `solicitudesPlan/{companyId}` (lo escribe el callable `solicitarPlan`; ver functions/src/autoservicio/solicitudPlan.ts). */
export interface SolicitudPlan {
  id: string;
  companyId: string;
  empresa: string;
  plan: PlanPago;
  planActual: string | null;
  estadoSuscripcion: string | null;
  periodoFin: Timestamp | null;
  personas: string | null;
  pais: string | null;
  moneda: string | null;
  uid: string;
  email: string;
  nombre: string | null;
  rol: string | null;
  telefono: string | null;
  /** Se pidió desde el despacho de ejemplo. */
  desdeDemo: boolean;
  estado: 'pendiente' | 'atendida';
  /** Veces que el despacho ha pedido un plan. */
  veces: number;
  creadaEn: Timestamp | null;
  actualizadaEn: Timestamp | null;
  atendidaEn: Timestamp | null;
}

/** Misma regla que el servidor: dígitos, espacios y `+ ( ) - .`, con entre 7 y 15 dígitos y 32 caracteres como mucho. */
export function telefonoValido(valor: string): boolean {
  if (valor.length > 32 || !/^[+\d\s().-]+$/.test(valor)) return false;
  const digitos = valor.replace(/\D/g, '').length;
  return digitos >= 7 && digitos <= 15;
}
