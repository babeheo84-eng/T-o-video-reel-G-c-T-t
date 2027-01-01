import { VideoSource } from '../types/studio';
import { makeId } from './batchParser';

const DB_NAME = 'bich_ngoc_studio_db';
const DB_VERSION = 1;
const STORE_NAME = 'videos';
const DEFAULT_VIDEO_KEY = 'default_user_video';

interface StoredVideoRecord {
  key: string;
  blob: Blob;
  name: string;
  type: string;
  sizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
  savedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt không hỗ trợ lưu video cục bộ (IndexedDB).'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Không thể mở bộ nhớ lưu video trên trình duyệt.'));
  });
}

/**
 * Persists the user's uploaded video Blob locally in IndexedDB so it stays
 * available across page reloads until the user explicitly removes it.
 */
export async function savePersistedVideo(video: VideoSource): Promise<void> {
  // Detach raw bytes from temporary file-input handles before starting the IDB transaction
  const mimeType = video.file.type || 'video/mp4';
  let durableBlob: Blob = video.file;
  try {
    const buffer = await video.file.arrayBuffer();
    durableBlob = new Blob([buffer], { type: mimeType });
  } catch {
    // Fallback to storing File directly if arrayBuffer() is unavailable
    durableBlob = video.file;
  }

  // Ask browser to mark this origin's storage as persistent (prevents auto-eviction)
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      await navigator.storage.persist();
    }
  } catch {
    // Ignore if persist API is unsupported or denied
  }

  const db = await openDatabase();
  const record: StoredVideoRecord = {
    key: DEFAULT_VIDEO_KEY,
    blob: durableBlob,
    name: video.name,
    type: mimeType,
    sizeBytes: video.sizeBytes || durableBlob.size,
    durationSec: video.durationSec,
    width: video.width,
    height: video.height,
    hasAudio: video.hasAudio,
    savedAt: Date.now(),
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(record);

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Không thể lưu video vào bộ nhớ trình duyệt.'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error('Lưu video bị hủy do thiếu dung lượng lưu trữ.'));
    };
  });
}

/**
 * Restores the previously uploaded video from IndexedDB as a live VideoSource
 * (with a fresh object URL). Returns null if no video is saved.
 */
export async function loadPersistedVideo(): Promise<VideoSource | null> {
  try {
    const db = await openDatabase();
    const record = await new Promise<StoredVideoRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(DEFAULT_VIDEO_KEY);
      req.onsuccess = () => resolve(req.result as StoredVideoRecord | undefined);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    });

    if (!record || !record.blob) {
      return null;
    }

    const file =
      record.blob instanceof File
        ? record.blob
        : new File([record.blob], record.name || 'saved-video.mp4', {
            type: record.type || record.blob.type || 'video/mp4',
          });

    return {
      id: makeId('vid'),
      file,
      url: URL.createObjectURL(file),
      name: record.name || file.name,
      sizeBytes: record.sizeBytes || file.size,
      durationSec: record.durationSec || 5,
      width: record.width || 1080,
      height: record.height || 1920,
      // Always allow export to attempt audio capture; older iOS Safari sessions may have persisted a false-negative hasAudio=false.
      hasAudio: true,
    };
  } catch {
    return null;
  }
}

/**
 * Permanently removes the persisted video from IndexedDB when the user clicks remove/delete.
 */
export async function clearPersistedVideo(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(DEFAULT_VIDEO_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore cleanup errors if storage unavailable
  }
}
