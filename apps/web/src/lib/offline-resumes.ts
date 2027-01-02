import type { ResumeSummary } from './resumes-api';

/**
 * Copies of the resumes of the signed-in user, kept in this browser so that they can be read
 * without a connection. They are removed on sign-out.
 */

export interface OfflineResume {
  id: string;
  title: string;
  updated_at: string;
  html: string;
}

export interface OfflineLibrary {
  savedAt: string;
  resumes: OfflineResume[];
}

const DATABASE = 'tailor-offline';
const STORE = 'library';
const KEY = 'resumes';

// Changes on sign-out, so that a list which was still loading is not stored afterwards.
let generation = 0;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error(DATABASE));
    };
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => {
        resolve(request.result);
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error(DATABASE));
      };
    });
  } finally {
    database.close();
  }
}

/** Call before loading the list, and pass the result on to `saveOfflineResumes`. */
export function offlineGeneration(): number {
  return generation;
}

/** Replaces the saved resumes with the current list. Failing must not disturb the page. */
export async function saveOfflineResumes(items: ResumeSummary[], loadedIn: number): Promise<void> {
  if (loadedIn !== generation || typeof indexedDB === 'undefined') return;
  const resumes = items.flatMap(({ id, title, updated_at, preview_html }) =>
    preview_html ? [{ id, title, updated_at, html: preview_html }] : [],
  );
  const library: OfflineLibrary = { savedAt: new Date().toISOString(), resumes };
  await run('readwrite', (store) => store.put(library, KEY)).catch(() => undefined);
}

export async function readOfflineResumes(): Promise<OfflineLibrary | null> {
  if (typeof indexedDB === 'undefined') return null;
  const library = await run<unknown>('readonly', (store) => store.get(KEY)).catch(() => null);
  return (library as OfflineLibrary | undefined) ?? null;
}

export async function clearOfflineResumes(): Promise<void> {
  generation += 1;
  if (typeof indexedDB === 'undefined') return;
  await run('readwrite', (store) => store.delete(KEY)).catch(() => undefined);
}
