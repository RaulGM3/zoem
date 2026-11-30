import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { PlanPago } from '../../../core/planes/catalogo';
import { CONTACTO_VENTAS, enlacesContacto } from '../../../core/planes/contacto-ventas';
import { MejoraPlanService } from '../../../core/planes/mejora-plan.service';
import { paisDeEmpresa } from '../../../core/paises/catalogo-paises';
import { CompanyService } from '../../../core/services/company.service';
import { ZONA_POR_DEFECTO } from '../../../core/planes/periodo';
import { PlanService } from '../../../core/planes/plan.service';
import { SolicitudPlanService } from '../../../core/planes/solicitud-plan.service';
import { PLANES_INFO } from '../../../core/planes/textos-mejora';
import { MejorarPlanModalComponent } from './mejorar-plan-modal';
import { SolicitarPlanComponent, type EstadoSolicitud } from './solicitar-plan';

/**
 * Contenedor único del modal de mejora (se monta una vez en el layout).
 * Cierre asistido: elegir un plan abre el paso de solicitud, que la guarda en el servidor para que ventas
 * contacte y active el plan a mano. Pago online: fase 4.
 */
@Component({
  selector: 'app-mejorar-plan-host',
  imports: [MejorarPlanModalComponent, SolicitarPlanComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (mejora.abierto()) {
      @if (mejora.planElegido(); as elegido) {
        <app-solicitar-plan [open]="true" [plan]="elegido" [pais]="pais()" [estado]="estado()" [contacto]="contacto()"
          (enviar)="enviar(elegido, $event)" (volver)="elegir(null)" (closed)="mejora.cerrar()" />
      } @else {
        <app-mejorar-plan-modal [open]="true" [planActual]="plan.plan()" [funcion]="mejora.funcion()"
          [eligeActual]="plan.enPrueba() || plan.soloLectura()" [pais]="pais()"
          [motivo]="mejora.motivo()" [zona]="zona()" [ahora]="plan.ahora()"
          (closed)="mejora.cerrar()" (solicitar)="elegir($event)" />
      }
    }
  `,
})
export class MejorarPlanHostComponent {
  protected readonly mejora = inject(MejoraPlanService);
  protected readonly plan = inject(PlanService);
  private readonly solicitudes = inject(SolicitudPlanService);
  private readonly company = inject(CompanyService);

  protected readonly estado = signal<EstadoSolicitud>('confirmar');
  /** Envío en curso: una respuesta de un envío anterior (se cerró o se eligió otro plan) se descarta. */
  private envio = 0;
  protected readonly zona = () => this.company.activeCompany()?.zonaHoraria ?? ZONA_POR_DEFECTO;
  protected readonly pais = computed(() => paisDeEmpresa(this.company.activeCompany()));

  protected readonly contacto = computed(() => {
    const elegido = this.mejora.planElegido();
    return enlacesContacto(CONTACTO_VENTAS, {
      plan: PLANES_INFO.find((p) => p.id === elegido)?.nombre ?? '',
      despacho: this.company.activeCompany()?.name ?? 'mi despacho',
    });
  });

  /** Entra al paso de solicitud de un plan, o vuelve a la comparación con `null`. */
  protected elegir(plan: PlanPago | null): void {
    this.envio++;
    this.estado.set('confirmar');
    this.mejora.elegir(plan);
  }

  protected async enviar(plan: PlanPago, telefono: string | null): Promise<void> {
    if (this.estado() === 'enviando') return;
    const envio = ++this.envio;
    this.estado.set('enviando');
    let resultado: EstadoSolicitud = 'enviada';
    try {
      await this.solicitudes.solicitar(plan, telefono);
    } catch (e) {
      console.error('[planes] no se pudo enviar la solicitud de plan', e);
      resultado = 'error';
    }
    // Solo cuenta si sigue siendo este envío y este plan el que está en pantalla.
    if (envio === this.envio && this.mejora.planElegido() === plan) this.estado.set(resultado);
  }
}
