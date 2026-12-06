import { QueuedAnalysisRequest, TriageResultData } from '../types';

const DB_NAME = 'adAstraOfflineDB';
const DB_VERSION = 1;
const QUEUE_STORE = 'analysisQueue';
const RESULTS_STORE = 'analysisResults';
const FALLBACK_QUEUE_KEY = 'analysisQueue';
const FALLBACK_RESULTS_KEY = 'analysisResults';

const hasIndexedDB = (): boolean =>
  typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';

const openDB = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.createObjectStore(QUEUE_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(RESULTS_STORE)) {
        db.createObjectStore(RESULTS_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export async function addQueuedRequest(item: QueuedAnalysisRequest): Promise<boolean> {
  if (!hasIndexedDB()) {
    try {
      const list = JSON.parse(localStorage.getItem(FALLBACK_QUEUE_KEY) || '[]') as QueuedAnalysisRequest[];
      list.push(item);
      localStorage.setItem(FALLBACK_QUEUE_KEY, JSON.stringify(list.slice(-3)));
      return true;
    } catch {
      return false;
    }
  }

  try {
    const db = await openDB();
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, 'readwrite');
      tx.objectStore(QUEUE_STORE).put(item);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}

export async function getQueuedRequests(): Promise<QueuedAnalysisRequest[]> {
  if (!hasIndexedDB()) {
    try {
      return JSON.parse(localStorage.getItem(FALLBACK_QUEUE_KEY) || '[]');
    } catch {
      return [];
    }
  }
  try {
    const db = await openDB();
    return await new Promise<QueuedAnalysisRequest[]>((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, 'readonly');
      const req = tx.objectStore(QUEUE_STORE).getAll();
      req.onsuccess = () => resolve((req.result as QueuedAnalysisRequest[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removeQueuedRequest(id: string): Promise<void> {
  if (!hasIndexedDB()) {
    try {
      const list = JSON.parse(localStorage.getItem(FALLBACK_QUEUE_KEY) || '[]') as QueuedAnalysisRequest[];
      localStorage.setItem(
        FALLBACK_QUEUE_KEY,
        JSON.stringify(list.filter((r) => r.id !== id))
      );
    } catch {
      // ignore
    }
    return;
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, 'readwrite');
      tx.objectStore(QUEUE_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function getOfflineResults(): Promise<TriageResultData[]> {
  if (!hasIndexedDB()) {
    try {
      return JSON.parse(localStorage.getItem(FALLBACK_RESULTS_KEY) || '[]');
    } catch {
      return [];
    }
  }
  try {
    const db = await openDB();
    const rows = await new Promise<Array<{ id: string; result: TriageResultData }>>((resolve, reject) => {
      const tx = db.transaction(RESULTS_STORE, 'readonly');
      const req = tx.objectStore(RESULTS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as any[]) || []);
      req.onerror = () => reject(req.error);
    });
    return rows.map((r) => r.result);
  } catch {
    return [];
  }
}

export async function setOfflineResults(results: TriageResultData[]): Promise<void> {
  if (!hasIndexedDB()) {
    try {
      if (results.length === 0) localStorage.removeItem(FALLBACK_RESULTS_KEY);
      else localStorage.setItem(FALLBACK_RESULTS_KEY, JSON.stringify(results));
    } catch {
      // ignore
    }
    return;
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RESULTS_STORE, 'readwrite');
      const store = tx.objectStore(RESULTS_STORE);
      store.clear();
      results.forEach((result, idx) => {
        store.put({ id: `res_${Date.now()}_${idx}`, result });
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}
