// Nota de Transparencia: Código generado/refactorizado con asistencia de IA Generativa (Claude Code) bajo la Política ODTI012 del CCS. Requiere supervisión y validación humana permanente.
import type { MedicalInfo } from '../types';
import { isNative, SismoNative } from './nativeBridge';

/**
 * Ficha médica cifrada en el teléfono (riesgo R-05). Se guarda aparte del estado general (sismo:v1:data, que la
 * guarda siempre como null) con AES-256-GCM:
 *  - Android: llave del Android Keystore (no sale del hardware seguro; SismoNative.encryptText/decryptText).
 *  - Web: llave AES no exportable de Web Crypto guardada en IndexedDB.
 * Si no hay forma de cifrar, la ficha NO se guarda en texto plano: queda solo en memoria y en el servidor (cifrada).
 */
export const MEDICAL_KEY = 'sismo:v1:medical';

interface VaultCipher {
  encrypt(text: string): Promise<string>;
  decrypt(data: string): Promise<string>;
}

interface StoredMedical {
  v: 1;
  data: string;
}

const nativeCipher: VaultCipher = {
  encrypt: async (text) => (await SismoNative.encryptText({ text })).data,
  decrypt: async (data) => (await SismoNative.decryptText({ data })).text,
};

// ---------- Web: llave no exportable en IndexedDB ----------

const DB_NAME = 'sismo-vault';
const STORE = 'keys';
const KEY_ID = 'medical';
const IV_BYTES = 12;

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function openDb(): Promise<IDBDatabase> {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE);
  return idbRequest(req);
}

let webKey: Promise<CryptoKey> | null = null;

/** La llave no se pudo abrir (p. ej. IndexedDB bloqueado): el dato guardado sigue siendo válido. */
class KeyUnavailable extends Error {}

function getWebKey(): Promise<CryptoKey> {
  webKey ??= (async () => {
    const db = await openDb();
    try {
      const found = await idbRequest(db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY_ID));
      if (found) return found as CryptoKey;
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await idbRequest(db.transaction(STORE, 'readwrite').objectStore(STORE).put(key, KEY_ID));
      return key;
    } finally {
      db.close();
    }
  })();
  // Si falla, se reintenta en la próxima llamada.
  const current = webKey.catch((e: unknown) => {
    webKey = null;
    throw new KeyUnavailable(String(e));
  });
  return current;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

const webCipher: VaultCipher = {
  async encrypt(text) {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await getWebKey(), new TextEncoder().encode(text)));
    const out = new Uint8Array(iv.length + ct.length);
    out.set(iv);
    out.set(ct, iv.length);
    return toBase64(out);
  },
  async decrypt(data) {
    const bytes = fromBase64(data);
    if (bytes.length <= IV_BYTES) throw new Error('dato corto');
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, IV_BYTES) }, await getWebKey(), bytes.slice(IV_BYTES));
    return new TextDecoder().decode(plain);
  },
};

function pickCipher(): VaultCipher | null {
  if (isNative()) return nativeCipher;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof indexedDB !== 'undefined') return webCipher;
  return null;
}

// ---------- API ----------

function readRaw(): string | null {
  try {
    return localStorage.getItem(MEDICAL_KEY);
  } catch {
    return null;
  }
}

function writeRaw(value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(MEDICAL_KEY);
    else localStorage.setItem(MEDICAL_KEY, value);
  } catch {
    // Almacenamiento no disponible: la ficha sigue en memoria.
  }
}

/** Lee y descifra la ficha. null si no hay, si el dato está dañado o si la llave ya no existe (se descarta). */
export async function loadMedical(): Promise<MedicalInfo | null> {
  const raw = readRaw();
  if (!raw) return null;
  const cipher = pickCipher();
  if (!cipher) return null;
  try {
    const stored = JSON.parse(raw) as StoredMedical;
    if (stored?.v !== 1 || typeof stored.data !== 'string') throw new Error('formato');
    return JSON.parse(await cipher.decrypt(stored.data)) as MedicalInfo;
  } catch (e) {
    if (e instanceof KeyUnavailable) return null; // se reintenta al abrir otra vez la app
    // Ilegible (alterado o llave perdida): sin la llave no sirve de nada conservarlo. La copia del servidor sigue.
    writeRaw(null);
    return null;
  }
}

// Las escrituras van en orden: si la persona edita dos veces seguidas, gana la última.
let queue: Promise<void> = Promise.resolve();

/** Cifra y guarda la ficha (null la borra). Nunca escribe la ficha en texto plano. */
export function saveMedical(medical: MedicalInfo | null): Promise<void> {
  queue = queue.then(async () => {
    if (medical === null) {
      writeRaw(null);
      return;
    }
    const cipher = pickCipher();
    if (!cipher) {
      writeRaw(null);
      return;
    }
    try {
      const stored: StoredMedical = { v: 1, data: await cipher.encrypt(JSON.stringify(medical)) };
      writeRaw(JSON.stringify(stored));
    } catch {
      // No se pudo cifrar: se borra la copia anterior en vez de dejar una ficha desactualizada.
      writeRaw(null);
    }
  });
  return queue;
}

/** Borra la ficha guardada (eliminar cuenta o reiniciar la app). */
export function clearMedical(): Promise<void> {
  return saveMedical(null);
}
