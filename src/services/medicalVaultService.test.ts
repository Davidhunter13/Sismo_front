// Nota de Transparencia: Código generado/refactorizado con asistencia de IA Generativa (Claude Code) bajo la Política ODTI012 del CCS. Requiere supervisión y validación humana permanente.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MedicalInfo } from '../types';

const native = vi.hoisted(() => ({
  on: false,
  failDecrypt: false,
  encryptText: vi.fn(async ({ text }: { text: string }) => ({ data: 'N:' + Buffer.from(text).toString('base64') })),
  decryptText: vi.fn(async ({ data }: { data: string }) => {
    if (native.failDecrypt || !data.startsWith('N:')) throw new Error('No se pudo descifrar');
    return { text: Buffer.from(data.slice(2), 'base64').toString() };
  }),
}));
vi.mock('./nativeBridge', () => ({
  isNative: () => native.on,
  SismoNative: { encryptText: native.encryptText, decryptText: native.decryptText },
}));

const FICHA: MedicalInfo = { bloodType: 'O+', allergies: 'Penicilina', medications: '', conditions: 'Asma', notes: '', showOnAlert: true };
const KEY = 'sismo:v1:medical';

let store: Map<string, string>;
function stubLocalStorage() {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
}

/** IndexedDB mínimo en memoria (solo lo que usa el servicio: open, get y put). */
function stubIndexedDb() {
  const data = new Map<string, unknown>();
  const request = <T>(fn: () => T) => {
    const req: { result?: T; error?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
    queueMicrotask(() => {
      req.result = fn();
      req.onsuccess?.();
    });
    return req;
  };
  const db = {
    createObjectStore: () => undefined,
    close: () => undefined,
    transaction: () => ({
      objectStore: () => ({ get: (k: string) => request(() => data.get(k)), put: (v: unknown, k: string) => request(() => data.set(k, v)) }),
    }),
  };
  vi.stubGlobal('indexedDB', {
    open: () => {
      const req: { result?: unknown; onupgradeneeded?: () => void; onsuccess?: () => void } = {};
      queueMicrotask(() => {
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  });
}

async function vault() {
  vi.resetModules();
  return import('./medicalVaultService');
}

beforeEach(() => {
  stubLocalStorage();
  native.on = false;
  native.failDecrypt = false;
});
afterEach(() => vi.unstubAllGlobals());

describe('medicalVaultService en Android (Keystore)', () => {
  beforeEach(() => {
    native.on = true;
  });

  it('guarda cifrado con el plugin y lo devuelve igual', async () => {
    const v = await vault();
    await v.saveMedical(FICHA);
    expect(native.encryptText).toHaveBeenCalled();
    expect(store.get(KEY)).not.toContain('Penicilina');
    expect(await v.loadMedical()).toEqual(FICHA);
  });

  it('null borra la ficha guardada', async () => {
    const v = await vault();
    await v.saveMedical(FICHA);
    await v.saveMedical(null);
    expect(store.has(KEY)).toBe(false);
    expect(await v.loadMedical()).toBeNull();
  });

  it('si no se puede descifrar (llave perdida o dato alterado) devuelve null y descarta el dato', async () => {
    const v = await vault();
    await v.saveMedical(FICHA);
    native.failDecrypt = true;
    expect(await v.loadMedical()).toBeNull();
    expect(store.has(KEY)).toBe(false);
  });

  it('las escrituras seguidas quedan en orden: gana la última', async () => {
    const v = await vault();
    void v.saveMedical(FICHA);
    await v.saveMedical({ ...FICHA, allergies: 'Ninguna' });
    expect((await v.loadMedical())?.allergies).toBe('Ninguna');
  });
});

describe('medicalVaultService en la web (Web Crypto)', () => {
  it('cifra con AES-GCM: el texto no aparece y se recupera igual', async () => {
    stubIndexedDb();
    const v = await vault();
    await v.saveMedical(FICHA);
    const raw = store.get(KEY) ?? '';
    expect(raw).not.toContain('Penicilina');
    expect(raw).not.toContain('Asma');
    expect(await v.loadMedical()).toEqual(FICHA);
  });

  it('un dato alterado no se descifra', async () => {
    stubIndexedDb();
    const v = await vault();
    await v.saveMedical(FICHA);
    const stored = JSON.parse(store.get(KEY) ?? '{}') as { v: number; data: string };
    const bytes = Buffer.from(stored.data, 'base64');
    bytes[bytes.length - 1] ^= 1;
    store.set(KEY, JSON.stringify({ ...stored, data: bytes.toString('base64') }));
    expect(await v.loadMedical()).toBeNull();
  });

  it('sin forma de cifrar no guarda la ficha en texto plano', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const v = await vault();
    await v.saveMedical(FICHA);
    expect(store.has(KEY)).toBe(false);
  });
});
