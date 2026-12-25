import { DB_SCHEMA } from '@/config/constants';
import type { DeathRecord, InventoryItem, LifeProfile, MemoryEntry } from './types';

const PROFILE_KEY = 'current-life';

/**
 * IndexedDB 持久化层。
 * 四个仓库：生命档案（单例）、记忆条目、持有物品、终局存档。
 * 所有读写均在显式事务内完成，异常向上抛出由调用方决定降级策略。
 */
class Storage {
  private dbPromise: Promise<IDBDatabase> | null = null;
  /** 写入串行链：所有 readwrite 事务按顺序排队，避免同连接并发写导致事务失活 */
  private writeChain: Promise<unknown> = Promise.resolve();

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_SCHEMA.NAME, DB_SCHEMA.VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(DB_SCHEMA.STORES.PROFILE)) {
          db.createObjectStore(DB_SCHEMA.STORES.PROFILE, { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains(DB_SCHEMA.STORES.MEMORIES)) {
          const memoryStore = db.createObjectStore(DB_SCHEMA.STORES.MEMORIES, { keyPath: 'id' });
          memoryStore.createIndex('occurredAt', 'occurredAt', { unique: false });
          memoryStore.createIndex('priority', 'priority', { unique: false });
        }

        if (!db.objectStoreNames.contains(DB_SCHEMA.STORES.DEATH_ARCHIVE)) {
          db.createObjectStore(DB_SCHEMA.STORES.DEATH_ARCHIVE, { keyPath: 'archivedAt' });
        }

        if (!db.objectStoreNames.contains(DB_SCHEMA.STORES.INVENTORY)) {
          const inventoryStore = db.createObjectStore(DB_SCHEMA.STORES.INVENTORY, { keyPath: 'id' });
          inventoryStore.createIndex('collectedAt', 'collectedAt', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB 打开失败'));
      request.onblocked = () => reject(new Error('IndexedDB 被其他连接阻塞'));
    });

    return this.dbPromise;
  }

  private runTransaction<T>(
    db: IDBDatabase,
    storeName: string,
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const request = work(store);

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB 操作失败'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 事务中止'));
    });
  }

  private transaction<T>(
    storeName: string,
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<T> {
    const ready = this.open();
    if (mode === 'readonly') {
      return ready.then((db) => this.runTransaction(db, storeName, mode, work));
    }
    const queued = this.writeChain.then(async () => {
      const db = await ready;
      return this.runTransaction(db, storeName, mode, work);
    });
    this.writeChain = queued.catch(() => undefined);
    return queued;
  }

  /** 读取当前生命档案；不存在返回 null */
  async getProfile(): Promise<LifeProfile | null> {
    const result = await this.transaction<LifeProfile | undefined>(
      DB_SCHEMA.STORES.PROFILE,
      'readonly',
      (store) => store.get(PROFILE_KEY)
    );
    return result ?? null;
  }

  /** 写入（新建或覆盖）生命档案 */
  async putProfile(profile: LifeProfile): Promise<void> {
    await this.transaction<IDBValidKey>(DB_SCHEMA.STORES.PROFILE, 'readwrite', (store) =>
      store.put(profile)
    );
  }

  /** 列出全部记忆，按发生时刻倒序 */
  async listMemories(): Promise<MemoryEntry[]> {
    const all = await this.transaction<MemoryEntry[]>(
      DB_SCHEMA.STORES.MEMORIES,
      'readonly',
      (store) => store.getAll()
    );
    return all.sort((a, b) => b.occurredAt - a.occurredAt);
  }

  async getMemory(id: string): Promise<MemoryEntry | null> {
    const result = await this.transaction<MemoryEntry | undefined>(
      DB_SCHEMA.STORES.MEMORIES,
      'readonly',
      (store) => store.get(id)
    );
    return result ?? null;
  }

  async putMemory(memory: MemoryEntry): Promise<void> {
    await this.transaction<IDBValidKey>(DB_SCHEMA.STORES.MEMORIES, 'readwrite', (store) =>
      store.put(memory)
    );
  }

  async deleteMemory(id: string): Promise<void> {
    await this.transaction<undefined>(DB_SCHEMA.STORES.MEMORIES, 'readwrite', (store) =>
      store.delete(id)
    );
  }

  /** 列出全部库存物品，按拾取时刻倒序 */
  async listInventory(): Promise<InventoryItem[]> {
    const all = await this.transaction<InventoryItem[]>(
      DB_SCHEMA.STORES.INVENTORY,
      'readonly',
      (store) => store.getAll()
    );
    return all.sort((a, b) => b.collectedAt - a.collectedAt);
  }

  async putInventoryItem(item: InventoryItem): Promise<void> {
    await this.transaction<IDBValidKey>(DB_SCHEMA.STORES.INVENTORY, 'readwrite', (store) =>
      store.put(item)
    );
  }

  async deleteInventoryItem(id: string): Promise<void> {
    await this.transaction<undefined>(DB_SCHEMA.STORES.INVENTORY, 'readwrite', (store) =>
      store.delete(id)
    );
  }

  /** 终局后把档案归档，保留一生记录 */
  async archiveDeath(profile: LifeProfile, record: DeathRecord): Promise<void> {
    const archived = {
      archivedAt: record.diedAt,
      profile,
      record
    };
    await this.transaction<IDBValidKey>(DB_SCHEMA.STORES.DEATH_ARCHIVE, 'readwrite', (store) =>
      store.put(archived)
    );
  }

  async listDeathArchive(): Promise<Array<{ archivedAt: number; profile: LifeProfile; record: DeathRecord }>> {
    return this.transaction(DB_SCHEMA.STORES.DEATH_ARCHIVE, 'readonly', (store) => store.getAll());
  }

  /** 清空当前生命档案与记忆（仅在“开启新的一生”经确认后调用） */
  async resetCurrentLife(): Promise<void> {
    const queued = this.writeChain.then(async () => {
      const db = await this.open();
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction(
          [DB_SCHEMA.STORES.PROFILE, DB_SCHEMA.STORES.MEMORIES, DB_SCHEMA.STORES.INVENTORY],
          'readwrite'
        );
        tx.objectStore(DB_SCHEMA.STORES.PROFILE).delete(PROFILE_KEY);
        tx.objectStore(DB_SCHEMA.STORES.MEMORIES).clear();
        tx.objectStore(DB_SCHEMA.STORES.INVENTORY).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('重置生命失败'));
        tx.onabort = () => reject(tx.error ?? new Error('重置事务中止'));
      });
    });
    this.writeChain = queued.catch(() => undefined);
    return queued;
  }
}

export const storage = new Storage();
