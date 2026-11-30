import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import type { CodigoPais } from '../../../core/paises/catalogo-paises';
import type { PlanPago } from '../../../core/planes/catalogo';
import type { EnlacesContacto } from '../../../core/planes/contacto-ventas';
import { precioPlan } from '../../../core/planes/precio-plan';
import { telefonoValido } from '../../../core/planes/solicitud-plan';
import { PLANES_INFO } from '../../../core/planes/textos-mejora';
import { OverlayShellComponent } from '../overlay-shell/overlay-shell';

export type EstadoSolicitud = 'confirmar' | 'enviando' | 'enviada' | 'error';

/**
 * Paso de solicitud de un plan (cierre asistido): confirma el plan y su precio, pide un teléfono opcional y,
 * una vez enviada, ofrece los canales de contacto. Presentacional: el contenedor envía la solicitud.
 */
@Component({
  selector: 'app-solicitar-plan',
  imports: [OverlayShellComponent, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-overlay-shell [open]="open()" variant="modal" size="md" [title]="'Activar el plan ' + info().nombre"
      [subtitle]="info().resumen" (closed)="closed.emit()">
      <div class="flex flex-col gap-4 px-5 py-4 text-sm" style="color:var(--text-body)">
        <p style="color:var(--text-strong)">
          <span class="text-2xl font-semibold" style="font-family:var(--font-display)">{{ precio().importe }}</span>
          {{ precio().detalle }}
        </p>

        @if (estado() === 'enviada') {
          <div role="status" data-testid="solicitud-enviada" class="flex flex-col gap-1">
            <h3 #titular tabindex="-1" class="text-lg font-semibold outline-none"
              style="color:var(--text-strong);font-family:var(--font-display)">Solicitud recibida</h3>
            <p>Te contactaremos para activar el plan {{ info().nombre }}. Mientras tanto, tus datos se conservan.</p>
          </div>
          @if (contacto().whatsapp || contacto().email) {
            <div class="flex flex-col gap-2">
              <p>Si prefieres escribirnos tú:</p>
              <div class="flex flex-wrap gap-2">
                @if (contacto().whatsapp; as enlace) {
                  <a [href]="enlace" target="_blank" rel="noopener noreferrer" data-contacto="whatsapp"
                    class="tap-target inline-flex min-h-11 items-center rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--brand-hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2">
                    Escribir por WhatsApp<span class="sr-only"> (se abre en una pestaña nueva)</span>
                  </a>
                }
                @if (contacto().email; as enlace) {
                  <a [href]="enlace" data-contacto="email"
                    class="tap-target inline-flex min-h-11 items-center rounded-xl px-4 py-2 text-sm font-medium transition hover:bg-[var(--surface-2)] focus:outline-none focus-visible:ring-2"
                    style="color:var(--text-strong);border:1px solid var(--border)">
                    Enviar un correo
                  </a>
                }
              </div>
            </div>
          }
          <div>
            <button type="button" (click)="closed.emit()"
              class="tap-target min-h-11 rounded-xl px-4 py-2 text-sm font-medium transition hover:bg-[var(--surface-2)] focus:outline-none focus-visible:ring-2"
              style="color:var(--text-body);border:1px solid var(--border)">
              Cerrar
            </button>
          </div>
        } @else {
          <p>Envíanos la solicitud y te contactamos para activarlo. No se cobra nada ahora y tus datos se conservan.</p>
          <form [formGroup]="form" (ngSubmit)="enviarSolicitud()" class="flex flex-col gap-3" novalidate>
            <div class="flex flex-col gap-1">
              <label for="solicitud-telefono" class="font-medium" style="color:var(--text-strong)">
                Teléfono de contacto (opcional)
              </label>
              <input id="solicitud-telefono" type="tel" formControlName="telefono" autocomplete="tel" inputmode="tel"
                (input)="telefonoIncorrecto.set(false)"
                [attr.aria-invalid]="telefonoIncorrecto() ? 'true' : null"
                [attr.aria-describedby]="telefonoIncorrecto() ? 'solicitud-telefono-error' : 'solicitud-telefono-ayuda'"
                class="min-h-11 rounded-xl px-3 py-2 text-sm focus:outline-none focus-visible:ring-2"
                style="border:1px solid var(--border);background:var(--surface);color:var(--text-strong)" />
              @if (telefonoIncorrecto()) {
                <p id="solicitud-telefono-error" role="alert" class="text-xs" style="color:var(--danger)">
                  Escribe un teléfono válido, con prefijo de país, o deja el campo vacío.
                </p>
              } @else {
                <p id="solicitud-telefono-ayuda" class="text-xs" style="color:var(--text-muted)">
                  Con prefijo de país, por ejemplo +34 600 000 000.
                </p>
              }
            </div>
            @if (estado() === 'error') {
              <p role="alert" data-testid="solicitud-error" style="color:var(--danger)">
                No se pudo enviar la solicitud. Comprueba la conexión e inténtalo de nuevo.
              </p>
            }
            <div class="flex flex-wrap gap-2">
              <button type="submit" [disabled]="estado() === 'enviando'"
                class="tap-target min-h-11 rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--brand-hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-60">
                {{ estado() === 'enviando' ? 'Enviando…' : 'Solicitar activación' }}
              </button>
              <button type="button" data-accion="volver" (click)="volver.emit()" [disabled]="estado() === 'enviando'"
                class="tap-target min-h-11 rounded-xl px-4 py-2 text-sm font-medium transition hover:bg-[var(--surface-2)] focus:outline-none focus-visible:ring-2 disabled:opacity-60"
                style="color:var(--text-body);border:1px solid var(--border)">
                Ver otros planes
              </button>
            </div>
          </form>
        }
      </div>
    </app-overlay-shell>
  `,
})
export class SolicitarPlanComponent {
  readonly open = input.required<boolean>();
  readonly plan = input.required<PlanPago>();
  readonly pais = input.required<CodigoPais>();
  readonly estado = input.required<EstadoSolicitud>();
  /** Enlaces de contacto ya construidos; `null` en un canal = sin botón. */
  readonly contacto = input.required<EnlacesContacto>();

  /** Teléfono escrito (recortado) o `null` si se dejó vacío. */
  readonly enviar = output<string | null>();
  readonly volver = output<void>();
  readonly closed = output<void>();

  protected readonly form = new FormGroup({ telefono: new FormControl('', { nonNullable: true }) });
  protected readonly telefonoIncorrecto = signal(false);
  private readonly titular = viewChild<ElementRef<HTMLElement>>('titular');

  protected readonly info = computed(() => PLANES_INFO.find((p) => p.id === this.plan()) ?? PLANES_INFO[0]);
  protected readonly precio = computed(() => precioPlan(this.plan(), this.pais()));

  constructor() {
    // Al confirmarse, el formulario (y el botón con el foco) desaparece: el foco pasa al titular del resultado.
    effect(() => this.titular()?.nativeElement.focus());
  }

  protected enviarSolicitud(): void {
    const telefono = this.form.controls.telefono.value.trim();
    if (telefono && !telefonoValido(telefono)) {
      this.telefonoIncorrecto.set(true);
      return;
    }
    this.enviar.emit(telefono || null);
  }
}
