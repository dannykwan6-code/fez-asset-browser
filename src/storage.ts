/**
 * Persistence:
 *  - Catalog metadata (entries, favorites, tags, identity) → localStorage.
 *  - Imported file blobs → IndexedDB, so imported models/textures survive
 *    a page reload on the same browser/profile.
 * Both are per-browser; exporting the catalog JSON is the portable backup
 * (blobs are re-attached by sha256/filename — see README).
 */
import type { AssetEntry } from './types';

const LS_KEY = 'fez-asset-browser-catalog-v1';
const DB_NAME = 'fez-asset-browser';
const STORE = 'blobs';

export function saveCatalog(entries: AssetEntry[]): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(entries));
  } catch (err) {
    console.warn('catalog save failed', err);
  }
}

export function loadCatalog(): AssetEntry[] | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AssetEntry[]) : null;
  } catch {
    return null;
  }
}

export function clearCatalogStorage(): void {
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    /* ignore */
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => reject(tx.error);
  });
}

export async function putBlob(id: string, blob: Blob): Promise<void> {
  await withStore('readwrite', (s) => s.put(blob, id));
}

export async function getBlob(id: string): Promise<Blob | null> {
  try {
    const result = await withStore<Blob | undefined>('readonly', (s) => s.get(id));
    return result ?? null;
  } catch {
    return null;
  }
}

export async function deleteBlob(id: string): Promise<void> {
  try {
    await withStore('readwrite', (s) => s.delete(id));
  } catch {
    /* ignore */
  }
}

export async function listBlobIds(): Promise<string[]> {
  try {
    const keys = await withStore<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
    return keys.map(String);
  } catch {
    return [];
  }
}
