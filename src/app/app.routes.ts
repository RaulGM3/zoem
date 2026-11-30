import { Routes } from '@angular/router';
import { authGuard } from './auth/auth.guard';
import { superUserGuard } from './auth/superuser.guard';
import { requiereDespachoGuard, sinDespachoGuard } from './auth/despacho.guard';
import { permissionGuard } from './auth/permission.guard';
import { rutaConPlan } from './core/planes/plan.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./auth/login/login').then((m) => m.LoginComponent),
  },
  {
    // Asistente de alta en autoservicio: solo para quien aún no pertenece a ningún despacho.
    path: 'bienvenida',
    canActivate: [authGuard, sinDespachoGuard],
    loadComponent: () =>
      import('./components/bienvenida/bienvenida').then((m) => m.BienvenidaComponent),
  },
  {
    path: '',
    canActivate: [authGuard, requiereDespachoGuard],
    loadComponent: () =>
      import('./components/demo-layout/demo-layout').then(
        (m) => m.DemoLayoutComponent
      ),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./components/dashboard/dashboard').then((m) => m.DashboardComponent),
      },
      {
        path: 'sin-acceso/:modulo',
        loadComponent: () =>
          import('./components/sin-acceso/sin-acceso').then((m) => m.SinAccesoComponent),
      },
      {
        path: 'proyectos',
        loadComponent: () =>
          import('./components/proyectos/proyectos').then((m) => m.ProyectosComponent),
      },
      {
        path: 'proyectos/:id',
        loadComponent: () =>
          import('./components/proyecto-detail/proyecto-detail').then((m) => m.ProyectoDetailComponent),
      },
      {
        path: 'contactos',
        canActivate: [permissionGuard('Contactos')],
        loadComponent: () =>
          import('./components/contactos/contactos').then((m) => m.ContactosComponent),
      },
      {
        path: 'contactos/:id',
        canActivate: [permissionGuard('Contactos')],
        loadComponent: () =>
          import('./components/contacto-detail/contacto-detail').then((m) => m.ContactoDetailComponent),
      },
      ...rutaConPlan(
        {
          path: 'recepcion-ia',
          canActivate: [permissionGuard('RecepciónIA')],
          loadComponent: () =>
            import('./components/recepcion-ia/recepcion-ia').then(
              (m) => m.RecepcionIAComponent
            ),
        },
        'recepcionIA', 'RecepciónIA',
      ),
      ...rutaConPlan(
        {
          path: 'facturacion',
          canActivate: [permissionGuard('Facturación')],
          loadComponent: () =>
            import('./components/facturacion/facturacion').then(
              (m) => m.FacturacionComponent
            ),
        },
        'facturacion', 'Facturación',
      ),
      {
        path: 'calendario',
        canActivate: [permissionGuard('Calendario')],
        loadComponent: () =>
          import('./components/calendario/calendario').then(
            (m) => m.CalendarioComponent
          ),
      },
      {
        path: 'eventos',
        loadComponent: () =>
          import('./components/eventos/eventos').then((m) => m.EventosComponent),
      },
      {
        path: 'documentos',
        canActivate: [permissionGuard('Documentos')],
        loadComponent: () =>
          import('./components/documentos/documentos').then(
            (m) => m.DocumentosComponent
          ),
      },
      {
        path: 'documentos/:id',
        canActivate: [permissionGuard('Documentos')],
        loadComponent: () =>
          import('./components/doc-template-detail/doc-template-detail').then(
            (m) => m.DocTemplateDetailComponent
          ),
      },
      ...rutaConPlan(
        {
          path: 'tesoreria',
          canActivate: [permissionGuard('Tesorería')],
          loadComponent: () =>
            import('./components/tesoreria/tesoreria').then((m) => m.TesoreriaComponent),
        },
        'tesoreria', 'Tesorería',
      ),
      {
        path: 'comunicaciones',
        loadComponent: () =>
          import('./components/comunicaciones/comunicaciones').then((m) => m.ComunicacionesComponent),
      },
      ...rutaConPlan(
        {
          path: 'informes',
          loadComponent: () =>
            import('./components/informes/informes').then((m) => m.InformesComponent),
        },
        'informes',
      ),
      ...rutaConPlan(
        {
          path: 'agente-ia',
          loadComponent: () =>
            import('./components/agente-ia/agente-ia').then((m) => m.AgenteIAComponent),
        },
        'agenteIA',
      ),
      {
        path: 'vertey-studio',
        loadComponent: () =>
          import('./components/vertey-studio/vertey-studio').then((m) => m.VerteyStudioComponent),
      },
      { path: 'usuarios', pathMatch: 'full', redirectTo: 'configuracion/usuarios' },
      {
        path: 'configuracion',
        canActivate: [permissionGuard('Configuración')],
        canActivateChild: [permissionGuard('Configuración')],
        loadComponent: () =>
          import('./components/configuracion/configuracion').then((m) => m.ConfiguracionComponent),
        loadChildren: () =>
          import('./components/configuracion/configuracion.routes').then((m) => m.CONFIGURACION_ROUTES),
      },
      {
        path: 'acciones',
        canActivate: [permissionGuard('Configuración')],
        loadComponent: () =>
          import('./components/acciones/acciones').then((m) => m.AccionesComponent),
      },
      {
        path: 'perfil',
        loadComponent: () =>
          import('./components/perfil/perfil').then((m) => m.PerfilComponent),
      },
      {
        path: 'casos',
        canActivate: [permissionGuard('Casos')],
        loadComponent: () =>
          import('./components/casos/casos').then((m) => m.CasosComponent),
      },
      {
        path: 'casos/:id',
        canActivate: [permissionGuard('Casos')],
        loadComponent: () =>
          import('./components/caso-detail/caso-detail').then((m) => m.CasoDetailComponent),
      },
      {
        path: 'plantillas',
        canActivate: [permissionGuard('Configuración')],
        loadComponent: () =>
          import('./components/plantillas/plantillas').then((m) => m.PlantillasComponent),
      },
      {
        path: 'plantillas/:id',
        canActivate: [permissionGuard('Configuración')],
        loadComponent: () =>
          import('./components/plantilla-detail/plantilla-detail').then((m) => m.PlantillaDetailComponent),
      },
      // Sin guard: la página filtra cada guía por los permisos del usuario.
      // `ayuda` redirige para que todo pase por UNA ruta: así Angular reutiliza el
      // componente al cambiar de guía y el foco puede saltar al título nuevo.
      { path: 'ayuda', pathMatch: 'full', redirectTo: 'ayuda/general' },
      {
        path: 'ayuda/:guia',
        loadComponent: () => import('./components/ayuda/ayuda').then((m) => m.AyudaComponent),
      },
      ...rutaConPlan(
        {
          path: 'llamadas',
          loadComponent: () =>
            import('./components/llamadas/llamadas.component').then((m) => m.LlamadasComponent),
        },
        'recepcionIA',
      ),
    ],
  },
  {
    path: 'superuser',
    canActivate: [superUserGuard],
    loadComponent: () =>
      import('./components/superuser/superuser-layout/superuser-layout').then(
        (m) => m.SuperuserLayoutComponent
      ),
    children: [
      { path: '', redirectTo: 'companies', pathMatch: 'full' },
      {
        path: 'companies',
        loadComponent: () =>
          import('./components/superuser/companies/companies').then(
            (m) => m.CompaniesComponent
          ),
      },
      {
        path: 'users',
        loadComponent: () =>
          import('./components/superuser/users/users').then((m) => m.UsersComponent),
      },
      {
        path: 'agents',
        loadComponent: () =>
          import('./components/superuser/agents/agents').then((m) => m.AgentsComponent),
      },
      {
        path: 'solicitudes',
        loadComponent: () =>
          import('./components/superuser/solicitudes/solicitudes').then((m) => m.SolicitudesComponent),
      },
      {
        path: 'errors',
        loadComponent: () =>
          import('./components/superuser/errors/errors').then((m) => m.ErrorsComponent),
      },
      {
        path: 'demo',
        loadComponent: () =>
          import('./components/superuser/demo/demo').then((m) => m.DemoComponent),
      },
    ],
  },
  {
    path: 'invite/:token',
    loadComponent: () =>
      import('./components/invite/invite').then((m) => m.InviteComponent),
  },
  { path: '**', redirectTo: '' },
];
