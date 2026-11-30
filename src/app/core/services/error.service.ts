import { inject, Injectable } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { addDoc, collection, Firestore, getDocs, limit, orderBy, query, serverTimestamp } from '@angular/fire/firestore';
import type { AppError, ErrorContext } from '../../interfaces/app-error.interface';
import { translateFirebaseError } from '../firebase/firebase-error';
import { stripUndefinedDeep } from '../firebase/sanitize';
import { CompanyService } from './company.service';

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value, (_key, val) => {
      if (typeof val === 'function') return '[Function]';
      if (val instanceof Error) return { message: val.message, name: val.name };
      return val;
    });
  } catch {
    return '[unserializable]';
  }
}

/**
 * Ventana en la que un error idéntico (mismo mensaje, código, operación y URL)
 * se registra una sola vez. Evita inundar app_errors cuando una misma acción
 * falla en bucle (reintentos, red inestable).
 */
const DEDUPE_WINDOW_MS = 60_000;

@Injectable({ providedIn: 'root' })
export class ErrorService {
  private readonly firestore = inject(Firestore);
  private readonly auth = inject(Auth);
  private readonly companyService = inject(CompanyService);
  /** Clave del error → instante (ms) en que se registró por última vez. */
  private readonly recent = new Map<string, number>();

  private get errorsCol() {
    return collection(this.firestore, 'app_errors');
  }

  async log(error: unknown, context?: ErrorContext): Promise<void> {
    try {
      const user = this.auth.currentUser;
      if (!user) return;

      const company = this.companyService.activeCompany();
      const info = translateFirebaseError(error);
      const err = error instanceof Error ? error : new Error(String(error));
      const url = typeof window !== 'undefined' ? window.location.pathname : undefined;
      if (this.isRepeated([err.message, info.code, context?.serviceName, context?.methodName, url].join('|'))) {
        return;
      }

      await addDoc(this.errorsCol, stripUndefinedDeep({
        userId: user.uid,
        userEmail: user.email ?? undefined,
        companyId: company?.id ?? undefined,
        companyName: company?.name ?? undefined,
        message: err.message,
        errorCode: info.code !== 'unknown' ? info.code : undefined,
        technicalDetail: info.technicalDetail,
        stack: err.stack ? err.stack.slice(0, 3000) : undefined,
        serviceName: context?.serviceName ?? undefined,
        methodName: context?.methodName ?? undefined,
        params: context?.params !== undefined
          ? safeStringify(context.params).slice(0, 2000)
          : undefined,
        expected: context?.expected ?? false,
        url,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 200) : undefined,
        createdAt: serverTimestamp(),
      }));
    } catch {
      // Nunca lanzar desde el error logger
    }
  }

  /** true si este error ya se registró dentro de la ventana; si no, lo anota. */
  private isRepeated(key: string): boolean {
    const now = Date.now();
    for (const [k, at] of this.recent) {
      if (now - at >= DEDUPE_WINDOW_MS) this.recent.delete(k);
    }
    if (this.recent.has(key)) return true;
    this.recent.set(key, now);
    return false;
  }

  async loadErrors(): Promise<AppError[]> {
    const q = query(this.errorsCol, orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AppError);
  }
}
