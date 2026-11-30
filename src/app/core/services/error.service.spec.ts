import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Firestore } from '@angular/fire/firestore';
import { Auth } from '@angular/fire/auth';
import { ErrorService } from './error.service';
import { CompanyService } from './company.service';

const { addDocMock } = vi.hoisted(() => ({ addDocMock: vi.fn() }));

vi.mock('@angular/fire/firestore', () => ({
  Firestore: class MockFirestore {},
  serverTimestamp: () => '__serverTimestamp__',
  collection: (_fs: unknown, ...segs: string[]) => ({ path: segs.join('/') }),
  query: (...args: unknown[]) => ({ query: args }),
  orderBy: (...args: unknown[]) => ({ orderBy: args }),
  limit: (...args: unknown[]) => ({ limit: args }),
  getDocs: vi.fn(),
  addDoc: (...args: unknown[]) => addDocMock(...args),
}));

function offlineError(): Error {
  const err = new Error('client offline / write timed out') as Error & { code: string };
  err.name = 'FirebaseError';
  err.code = 'unavailable';
  return err;
}

describe('ErrorService.log · repeated errors', () => {
  let service: ErrorService;

  beforeEach(() => {
    vi.useFakeTimers();
    addDocMock.mockReset();
    addDocMock.mockResolvedValue({ id: 'e1' });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        ErrorService,
        { provide: Firestore, useValue: {} },
        { provide: Auth, useValue: { currentUser: { uid: 'u1', email: 'u1@test.dev' } } },
        { provide: CompanyService, useValue: { activeCompany: signal({ id: 'co1', name: 'Co' }) } },
      ],
    });
    service = TestBed.inject(ErrorService);
  });

  afterEach(() => vi.useRealTimers());

  it('stores the same error only once within one minute', async () => {
    for (let i = 0; i < 13; i++) await service.log(offlineError());

    expect(addDocMock).toHaveBeenCalledTimes(1);
  });

  it('stores the same error again after one minute', async () => {
    await service.log(offlineError());
    vi.advanceTimersByTime(60_000);
    await service.log(offlineError());

    expect(addDocMock).toHaveBeenCalledTimes(2);
  });

  it('stores different errors in the same minute', async () => {
    await service.log(offlineError());
    await service.log(new Error('boom'));

    expect(addDocMock).toHaveBeenCalledTimes(2);
  });

  it('stores the same error again when it comes from another operation', async () => {
    await service.log(offlineError(), { serviceName: 'CasosService', methodName: 'updateCaso' });
    await service.log(offlineError(), { serviceName: 'GestoriaService', methodName: 'addMovimiento' });

    expect(addDocMock).toHaveBeenCalledTimes(2);
  });
});
