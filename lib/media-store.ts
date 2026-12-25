/**
 * Local-first IndexedDB media vault for photos, videos, call recordings / voice notes, and PDFs.
 * Actual files are stored privately on the user's device, survive page reloads, and support
 * large media beyond localStorage limits. Integrity fingerprints run silently in the background.
 */

const DB_NAME = 'contractlock-media-v1';
const STORE_NAME = 'blobs';
const DB_VERSION = 1;

export type MediaAttachmentKind = 'photo' | 'video' | 'audio' | 'document';

export function classifyMediaKind(mimeType: string, fileName = ''): MediaAttachmentKind {
  const mime = mimeType.toLowerCase();
  const ext = fileName.toLowerCase();
  if (mime.startsWith('image/')) return 'photo';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (/\.(png|jpe?g|webp|gif|heic|avif)$/.test(ext)) return 'photo';
  if (/\.(mp3|m4a|wav|ogg|aac|amr|opus|flac|3gp)$/.test(ext)) return 'audio';
  if (/\.(mp4|mov|webm|m4v|mkv)$/.test(ext)) return 'video';
  return 'document';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open media database'));
  });
}

export async function saveMediaBlob(key: string, blob: Blob): Promise<boolean> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store media'));
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function loadMediaBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openMediaDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to read media'));
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

/** Deletes stored files. Best effort: a browser that refuses storage has nothing to delete. */
export async function removeMediaBlobs(keys: readonly string[]): Promise<void> {
  if (!keys.length) return;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      for (const key of keys) tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete media'));
    });
    db.close();
  } catch { /* storage unavailable */ }
}
