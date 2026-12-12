import type { TicketMediaItem } from '../types/ticket';

const DB_NAME = 'ticketspec_media_db';
const STORE_NAME = 'ticket_media';
const DB_VERSION = 1;

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveMediaBatch(
  key: string,
  media: TicketMediaItem[]
): Promise<void> {
  if (media.length === 0) return;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(media, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB errors in restricted/incognito contexts
  }
}

export async function loadAllMediaBatches(): Promise<Record<string, TicketMediaItem[]>> {
  try {
    const db = await openMediaDb();
    const result = await new Promise<Record<string, TicketMediaItem[]>>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const map: Record<string, TicketMediaItem[]> = {};
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          map[String(cursor.key)] = cursor.value as TicketMediaItem[];
          cursor.continue();
        } else {
          resolve(map);
        }
      };
      cursorReq.onerror = () => reject(cursorReq.error);
    });
    db.close();
    return result;
  } catch {
    return {};
  }
}

export async function pruneMediaBatches(activeKeys: Set<string>): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        for (const k of keysReq.result) {
          if (!activeKeys.has(String(k))) {
            store.delete(k);
          }
        }
        resolve();
      };
      keysReq.onerror = () => reject(keysReq.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}
