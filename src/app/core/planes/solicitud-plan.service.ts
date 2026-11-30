import { computed, inject, Injectable, signal } from '@angular/core';
import { collection, doc, Firestore, getDocs, limit, orderBy, query, serverTimestamp, updateDoc } from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { CompanyService } from '../services/company.service';
import type { PlanPago } from './catalogo';
import type { SolicitudPlan } from './solicitud-plan';

/**
 * Solicitudes de plan (cierre asistido). Un miembro pide un plan con `solicitar` (callable: las rules no
 * dejan escribir la colección desde el cliente). El superusuario las lista y las marca como atendidas.
 */
@Injectable({ providedIn: 'root' })
export class SolicitudPlanService {
  private readonly functions = inject(Functions);
  private readonly firestore = inject(Firestore);
  private readonly company = inject(CompanyService);

  /** Solo superusuario: últimas solicitudes, la más reciente primero. */
  readonly solicitudes = signal<SolicitudPlan[]>([]);
  readonly pendientes = computed(() => this.solicitudes().filter((s) => s.estado === 'pendiente').length);

  /** Pide un plan para el despacho activo. Lanza si no hay despacho activo o si falla el servidor. */
  async solicitar(plan: PlanPago, telefono?: string | null): Promise<void> {
    const companyId = this.company.activeCompany()?.id;
    if (!companyId) throw new Error('No hay un despacho activo');
    await httpsCallable<{ companyId: string; plan: PlanPago; telefono?: string }, { ok: true }>(
      this.functions,
      'solicitarPlan',
    )({ companyId, plan, ...(telefono ? { telefono } : {}) });
  }

  async cargar(): Promise<void> {
    const q = query(collection(this.firestore, 'solicitudesPlan'), orderBy('actualizadaEn', 'desc'), limit(200));
    const snap = await getDocs(q);
    this.solicitudes.set(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as SolicitudPlan));
  }

  async marcarAtendida(id: string): Promise<void> {
    await updateDoc(doc(this.firestore, 'solicitudesPlan', id), { estado: 'atendida', atendidaEn: serverTimestamp() });
    this.solicitudes.update((lista) => lista.map((s) => (s.id === id ? { ...s, estado: 'atendida' as const } : s)));
  }
}
