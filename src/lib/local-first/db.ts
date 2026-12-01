import type { StudentAnswerValue, SyncStatus, ViolationLog } from '../../types/cbt';

export interface LocalExamSnapshot {
  sessionId: string;
  examId: string;
  studentId: string;
  answers: Record<string, StudentAnswerValue>;
  doubtfulQuestionIds: string[];
  violationCount: number;
  violationLogs: ViolationLog[];
  updatedAt: string;
  dirty: boolean;
}

const DB_NAME = 'cendekia_cbt_local_v1';
const DB_VERSION = 1;
const STORE_NAME = 'exam_snapshots';

function openIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB tidak tersedia'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'sessionId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka IndexedDB'));
  });
}

function lsKey(sessionId: string): string {
  return `cbt_local_snapshot_${sessionId}`;
}

export async function saveLocalSnapshot(snapshot: LocalExamSnapshot): Promise<void> {
  // Always write fast fallback or primary IndexedDB
  try {
    const db = await openIndexedDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(snapshot);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Gagal menulis ke IndexedDB'));
      };
    });
  } catch {
    try {
      window.localStorage.setItem(lsKey(snapshot.sessionId), JSON.stringify(snapshot));
    } catch {
      // Storage quota full fallback ignored safely
    }
  }
}

export async function loadLocalSnapshot(sessionId: string): Promise<LocalExamSnapshot | null> {
  try {
    const db = await openIndexedDB();
    const res = await new Promise<LocalExamSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(sessionId);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as LocalExamSnapshot | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('Gagal membaca IndexedDB'));
      };
    });
    if (res) return res;
  } catch {
    // Fallback below
  }

  try {
    const raw = window.localStorage.getItem(lsKey(sessionId));
    if (!raw) return null;
    return JSON.parse(raw) as LocalExamSnapshot;
  } catch {
    return null;
  }
}

export async function clearLocalSnapshot(sessionId: string): Promise<void> {
  try {
    const db = await openIndexedDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(sessionId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore
  }
  try {
    window.localStorage.removeItem(lsKey(sessionId));
  } catch {
    // ignore
  }
}

export interface AutoSyncCallbacks {
  authToken: string;
  onStatusChange: (status: SyncStatus, lastSyncedAt?: string) => void;
  onServerLocked: () => void;
  onServerUnlocked: () => void;
}

export class AutoSyncEngine {
  private callbacks: AutoSyncCallbacks;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private intervalTimer: ReturnType<typeof setInterval> | null = null;
  private latestSnapshot: LocalExamSnapshot | null = null;
  private isSyncing = false;
  private destroyed = false;

  private handleOnline = () => {
    void this.flushNow();
  };

  private handleOffline = () => {
    this.callbacks.onStatusChange('offline_queued');
  };

  constructor(callbacks: AutoSyncCallbacks) {
    this.callbacks = callbacks;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
    }
    this.intervalTimer = setInterval(() => {
      if (!this.destroyed && this.latestSnapshot?.dirty) {
        void this.flushNow();
      }
    }, 15000);
  }

  public async enqueueLocalFirst(snapshot: LocalExamSnapshot): Promise<void> {
    this.latestSnapshot = { ...snapshot, dirty: true };
    await saveLocalSnapshot(this.latestSnapshot);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.callbacks.onStatusChange('offline_queued');
      return;
    }

    this.callbacks.onStatusChange('saved_local');
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      void this.flushNow();
    }, 800);
  }

  public async flushNow(): Promise<boolean> {
    if (this.destroyed || !this.latestSnapshot) return true;
    if (this.isSyncing) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.callbacks.onStatusChange('offline_queued');
      return false;
    }

    const payloadSnapshot = this.latestSnapshot;
    this.isSyncing = true;
    this.callbacks.onStatusChange('syncing');

    try {
      const res = await fetch('/api/student/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.callbacks.authToken}`,
        },
        body: JSON.stringify({
          answers: payloadSnapshot.answers,
          doubtfulQuestionIds: payloadSnapshot.doubtfulQuestionIds,
          violationCount: payloadSnapshot.violationCount,
          violationLogs: payloadSnapshot.violationLogs,
        }),
      });

      if (!res.ok) {
        this.callbacks.onStatusChange('offline_queued');
        return false;
      }

      const data = (await res.json()) as {
        serverStatus: 'in_progress' | 'locked' | 'submitted';
        session?: { lastSyncedAt?: string; status?: string };
      };

      const syncedSnapshot: LocalExamSnapshot = {
        ...payloadSnapshot,
        dirty: false,
      };
      this.latestSnapshot = syncedSnapshot;
      await saveLocalSnapshot(syncedSnapshot);

      if (data.serverStatus === 'locked') {
        this.callbacks.onServerLocked();
      } else if (data.serverStatus === 'in_progress') {
        this.callbacks.onServerUnlocked();
      }

      this.callbacks.onStatusChange(
        'synced_cloud',
        data.session?.lastSyncedAt ?? new Date().toISOString()
      );
      return true;
    } catch {
      this.callbacks.onStatusChange('offline_queued');
      return false;
    } finally {
      this.isSyncing = false;
    }
  }

  public destroy() {
    this.destroyed = true;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    if (this.intervalTimer) clearInterval(this.intervalTimer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
    }
  }
}
