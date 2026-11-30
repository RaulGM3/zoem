import { computed, inject, Injectable, signal } from '@angular/core';
import { CompanyService } from '../services/company.service';
import type { Funcion, Limite, PlanId } from './catalogo';
import {
  demoVencida, derechosEfectivos, diasRestantes, enPruebaVigente, limiteDe, normalizarPlan, soloLectura, suscripcionLegada,
  tieneFuncion,
} from './derechos';

/**
 * Envoltorio con signals de la lógica pura de `derechos.ts`.
 * Lee la suscripción de la empresa activa; sin ella aplica la regla legada (equipo).
 * Mientras no hay empresa activa (cargando) no bloquea nada para evitar parpadeos de candado.
 */
@Injectable({ providedIn: 'root' })
export class PlanService {
  private readonly company = inject(CompanyService);

  /** Reloj inyectable (los tests lo fijan). Se lee una vez; la prueba cambia por días, no por segundos. */
  readonly ahora = signal(new Date());

  readonly suscripcion = computed(() => {
    const c = this.company.activeCompany();
    return c ? (c.suscripcion ?? suscripcionLegada(c.plan)) : null;
  });

  readonly derechos = computed(() => derechosEfectivos(this.suscripcion(), this.ahora()));

  /** Plan vigente: los valores antiguos guardados (pro, enterprise, free) se traducen. */
  readonly plan = computed<PlanId>(() => normalizarPlan(this.suscripcion()?.plan));

  readonly enPrueba = computed(() => enPruebaVigente(this.suscripcion(), this.ahora()));

  readonly diasPruebaRestantes = computed(() =>
    this.enPrueba() ? diasRestantes(this.suscripcion()?.periodoFin, this.ahora()) : 0,
  );

  /** Despacho de ejemplo cuyos 14 días terminaron: datos conservados, solo lectura (también en rules). */
  readonly demoVencida = computed(() => demoVencida(this.suscripcion(), this.ahora()));

  readonly soloLectura = computed(() => soloLectura(this.suscripcion(), this.ahora()));

  readonly diasDemoRestantes = computed(() => {
    const s = this.suscripcion();
    return s?.plan === 'demo' && !this.demoVencida() ? diasRestantes(s.periodoFin, this.ahora()) : 0;
  });

  /** Chip del toolbar: en prueba o en solo lectura por suscripción caducada (la demo tiene su propia pantalla). */
  readonly mostrarMejora = computed(() => this.enPrueba() || (this.soloLectura() && !this.demoVencida()));

  tiene(f: Funcion): boolean {
    return tieneFuncion(this.derechos(), f);
  }

  limite(l: Limite): number {
    return limiteDe(this.derechos(), l);
  }
}
