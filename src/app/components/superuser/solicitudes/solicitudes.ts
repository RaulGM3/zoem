import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Inbox, LucideAngularModule, RefreshCw } from 'lucide-angular';
import type { SolicitudPlan } from '../../../core/planes/solicitud-plan';
import { SolicitudPlanService } from '../../../core/planes/solicitud-plan.service';
import { PLANES_INFO } from '../../../core/planes/textos-mejora';

/** Solicitudes de plan del cierre asistido: a quién contactar para activar un plan (se activa en Empresas). */
@Component({
  selector: 'app-solicitudes',
  imports: [LucideAngularModule],
  templateUrl: './solicitudes.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SolicitudesComponent implements OnInit {
  readonly InboxIcon = Inbox;
  readonly RefreshIcon = RefreshCw;

  private readonly servicio = inject(SolicitudPlanService);

  readonly solicitudes = this.servicio.solicitudes;
  readonly pendientes = this.servicio.pendientes;
  readonly cargando = signal(false);
  readonly error = signal(false);
  /** Despacho cuya solicitud se está marcando (evita dobles clics). */
  readonly atendiendo = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    await this.cargar();
  }

  async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(false);
    try {
      await this.servicio.cargar();
    } catch (e) {
      console.error('[superuser] no se pudieron cargar las solicitudes de plan', e);
      this.error.set(true);
    } finally {
      this.cargando.set(false);
    }
  }

  async atender(id: string): Promise<void> {
    this.atendiendo.set(id);
    try {
      await this.servicio.marcarAtendida(id);
    } catch (e) {
      console.error('[superuser] no se pudo marcar la solicitud como atendida', e);
      this.error.set(true);
    } finally {
      this.atendiendo.set(null);
    }
  }

  nombrePlan(plan: string | null): string {
    return PLANES_INFO.find((p) => p.id === plan)?.nombre ?? plan ?? '—';
  }

  /** `tel:` sin espacios ni signos, conservando el `+`. */
  enlaceTelefono(telefono: string): string {
    return `tel:${telefono.replace(/[^\d+]/g, '')}`;
  }

  fecha(ts: SolicitudPlan['actualizadaEn']): string {
    if (!ts) return '—';
    return ts.toDate().toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
}
