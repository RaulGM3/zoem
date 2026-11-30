import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Building2,
  Database,
  Inbox,
  LucideAngularModule,
  Shield,
  Users,
} from 'lucide-angular';
import { SolicitudPlanService } from '../../../core/planes/solicitud-plan.service';
import { CompanyService } from '../../../core/services/company.service';

@Component({
  selector: 'app-superuser-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule],
  templateUrl: './superuser-layout.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuperuserLayoutComponent implements OnInit {
  readonly ShieldIcon = Shield;
  readonly Building2Icon = Building2;
  readonly UsersIcon = Users;
  readonly BotIcon = Bot;
  readonly ArrowLeftIcon = ArrowLeft;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly DatabaseIcon = Database;
  readonly InboxIcon = Inbox;

  private readonly companyService = inject(CompanyService);
  private readonly solicitudes = inject(SolicitudPlanService);

  /** Solicitudes de plan sin atender (contador de la pestaña). */
  readonly solicitudesPendientes = this.solicitudes.pendientes;

  readonly companies = this.companyService.allCompanies;
  readonly activeCompany = this.companyService.activeCompany;

  async ngOnInit(): Promise<void> {
    // El contador no debe bloquear ni romper el panel si falla.
    void this.solicitudes.cargar().catch((e) => console.error('[superuser] no se pudo cargar el contador de solicitudes', e));
    await this.companyService.loadAllCompanies();
  }

  selectCompany(event: Event): void {
    const id = (event.target as HTMLSelectElement).value;
    if (!id) return;
    this.companyService.entrarComoSuperuser(id);
  }
}
