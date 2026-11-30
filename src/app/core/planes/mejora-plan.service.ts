import { Injectable, signal } from '@angular/core';
import type { Funcion, PlanPago } from './catalogo';
import type { MotivoBloqueo } from './bloqueo';

/**
 * Estado del modal de mejora de plan. Un único modal montado en el layout;
 * cualquier pantalla (chip, página bloqueada, cupo) lo abre con `abrir()`.
 * Si lo abre un bloqueo concreto (cupo agotado, función de pago, demo terminada) llega el `motivo`
 * y el modal explica la causa. Al elegir un plan (`elegir`) el mismo modal pasa al paso de solicitud.
 * Fase 4: aquí colgará la telemetría de avisos y clics en "Mejorar".
 */
@Injectable({ providedIn: 'root' })
export class MejoraPlanService {
  readonly abierto = signal(false);
  /** Función que motivó el aviso (null = apertura genérica). */
  readonly funcion = signal<Funcion | null>(null);
  /** Causa concreta del bloqueo (null = apertura genérica o por función desde el menú). */
  readonly motivo = signal<MotivoBloqueo | null>(null);
  /** Plan elegido en la comparación (null = se está comparando): con él se muestra el paso de solicitud. */
  readonly planElegido = signal<PlanPago | null>(null);

  abrir(funcion?: Funcion): void {
    this.planElegido.set(null);
    this.motivo.set(null);
    this.funcion.set(funcion ?? null);
    this.abierto.set(true);
  }

  abrirPorBloqueo(motivo: MotivoBloqueo): void {
    this.planElegido.set(null);
    this.motivo.set(motivo);
    this.funcion.set(motivo.tipo === 'funcion' ? (motivo.recurso as Funcion) : null);
    this.abierto.set(true);
  }

  /** Pasa de la comparación al paso de solicitud de ese plan; `null` vuelve a la comparación. */
  elegir(plan: PlanPago | null): void {
    this.planElegido.set(plan);
  }

  cerrar(): void {
    this.abierto.set(false);
    this.motivo.set(null);
    this.planElegido.set(null);
  }
}
