import { MAX_SAVED_AUDIO_TRACKS } from '../constants/brand';
import { AudioTrack } from '../types/studio';
import { makeId } from './batchParser';

const AUDIO_DB_NAME = 'bich_ngoc_studio_audio_db';
const AUDIO_DB_VERSION = 1;
const AUDIO_STORE_NAME = 'audios';

interface StoredAudioRecord {
  id: string;
  blob: Blob;
  name: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  savedAt: number;
}

const ACCEPTED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.webm', '.flac'];

function openAudioDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt không hỗ trợ lưu âm thanh cục bộ (IndexedDB).'));
      return;
    }

    const request = indexedDB.open(AUDIO_DB_NAME, AUDIO_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
        db.createObjectStore(AUDIO_STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Không thể mở bộ nhớ lưu âm thanh trên trình duyệt.'));
  });
}

function isSupportedAudioFile(file: File): boolean {
  if (file.type && file.type.startsWith('audio/')) return true;
  const lower = file.name.toLowerCase();
  return ACCEPTED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function guessAudioMimeType(file: File): string {
  if (file.type && file.type.startsWith('audio/')) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4a') || lower.endsWith('.aac')) return 'audio/mp4';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.webm')) return 'audio/webm';
  return 'audio/mpeg';
}

function probeAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    audio.preload = 'metadata';

    let settled = false;
    const finish = (sec: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('error', onErr);
      audio.src = '';
      resolve(sec);
    };

    const onMeta = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      finish(dur);
    };
    const onErr = () => finish(0);
    const timer = setTimeout(() => finish(0), 5000);

    audio.addEventListener('loadedmetadata', onMeta, { once: true });
    audio.addEventListener('error', onErr, { once: true });
    audio.src = url;
    audio.load();
  });
}

/**
 * Validates an uploaded audio file and extracts its metadata & live preview object URL.
 */
export async function loadAudioFile(file: File): Promise<AudioTrack> {
  if (!isSupportedAudioFile(file)) {
    throw new Error('Vui lòng chọn tệp âm thanh hợp lệ (MP3, WAV, M4A, AAC, OGG, FLAC).');
  }

  const mimeType = guessAudioMimeType(file);
  const url = URL.createObjectURL(file);
  const durationSec = await probeAudioDuration(url);

  if (durationSec <= 0) {
    // Fallback check using Web Audio decodeAudioData if HTMLAudioElement couldn't read metadata
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        try {
          const buf = await file.arrayBuffer();
          const decoded = await ctx.decodeAudioData(buf.slice(0));
          return {
            id: makeId('aud'),
            file,
            url,
            name: file.name,
            sizeBytes: file.size,
            durationSec: decoded.duration || 0,
            mimeType,
            savedAt: Date.now(),
          };
        } finally {
          await ctx.close().catch(() => {});
        }
      }
    } catch {
      URL.revokeObjectURL(url);
      throw new Error('Không thể đọc tệp âm thanh này. Vui lòng thử tệp MP3 hoặc M4A khác.');
    }
  }

  return {
    id: makeId('aud'),
    file,
    url,
    name: file.name,
    sizeBytes: file.size,
    durationSec,
    mimeType,
    savedAt: Date.now(),
  };
}

/**
 * Persists an uploaded audio track inside IndexedDB (maximum 3 tracks stored at once).
 */
export async function savePersistedAudio(track: AudioTrack): Promise<void> {
  let durableBlob: Blob = track.file;
  try {
    const buffer = await track.file.arrayBuffer();
    durableBlob = new Blob([buffer], { type: track.mimeType || 'audio/mpeg' });
  } catch {
    durableBlob = track.file;
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      await navigator.storage.persist();
    }
  } catch {
    // Ignore if persist API is unsupported or denied
  }

  const db = await openAudioDatabase();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
    const store = tx.objectStore(AUDIO_STORE_NAME);
    const getAllReq = store.getAllKeys();

    getAllReq.onsuccess = () => {
      const existingKeys = getAllReq.result as string[];
      if (existingKeys.length >= MAX_SAVED_AUDIO_TRACKS && !existingKeys.includes(track.id)) {
        tx.abort();
        reject(
          new Error(
            `Đã lưu tối đa ${MAX_SAVED_AUDIO_TRACKS} âm thanh. Vui lòng xóa bớt 1 bản trước khi thêm mới.`
          )
        );
        return;
      }

      const record: StoredAudioRecord = {
        id: track.id,
        blob: durableBlob,
        name: track.name,
        mimeType: track.mimeType || durableBlob.type || 'audio/mpeg',
        sizeBytes: track.sizeBytes || durableBlob.size,
        durationSec: track.durationSec,
        savedAt: track.savedAt || Date.now(),
      };
      store.put(record);
    };

    getAllReq.onerror = () => {
      reject(getAllReq.error ?? new Error('Không thể kiểm tra danh sách âm thanh đã lưu.'));
    };

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Không thể lưu âm thanh vào bộ nhớ trình duyệt.'));
    };
    tx.onabort = () => {
      db.close();
    };
  });
}

/**
 * Restores all saved audio tracks (up to 3) from IndexedDB, sorted oldest to newest.
 */
export async function loadPersistedAudios(): Promise<AudioTrack[]> {
  try {
    const db = await openAudioDatabase();
    const records = await new Promise<StoredAudioRecord[]>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
      const store = tx.objectStore(AUDIO_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as StoredAudioRecord[]) ?? []);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    });

    return records
      .filter((r) => Boolean(r && r.blob && r.id))
      .sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0))
      .slice(0, MAX_SAVED_AUDIO_TRACKS)
      .map((r) => {
        const mime = r.mimeType || r.blob.type || 'audio/mpeg';
        const file =
          r.blob instanceof File
            ? r.blob
            : new File([r.blob], r.name || 'saved-audio.mp3', { type: mime });
        return {
          id: r.id,
          file,
          url: URL.createObjectURL(file),
          name: r.name || file.name,
          sizeBytes: r.sizeBytes || file.size,
          durationSec: r.durationSec || 0,
          mimeType: mime,
          savedAt: r.savedAt || 0,
        };
      });
  } catch {
    return [];
  }
}

/**
 * Deletes a persisted audio track from IndexedDB by ID.
 */
export async function deletePersistedAudio(id: string): Promise<void> {
  try {
    const db = await openAudioDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUDIO_STORE_NAME);
      store.delete(id);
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
