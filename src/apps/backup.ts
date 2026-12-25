import { storage } from '@/core/storage';
import type { DeathRecord, InventoryItem, LifeProfile, MemoryEntry } from '@/core/types';

/** 备份文件格式版本；后续结构变更时在此递增并做迁移 */
export const BACKUP_FORMAT_VERSION = 1;
const BACKUP_APP_TAG = 'human-os-backup';

interface BackupPayload {
  app: typeof BACKUP_APP_TAG;
  version: number;
  exportedAt: number;
  profile: LifeProfile | null;
  memories: MemoryEntry[];
  inventory: InventoryItem[];
  deathArchive: Array<{ archivedAt: number; profile: LifeProfile; record: DeathRecord }>;
}

export interface BackupSummary {
  exportedAt: number;
  playDays: number;
  memoryCount: number;
  itemCount: number;
  archivedCount: number;
}

export interface ImportSummary {
  playDays: number;
  memoryCount: number;
  itemCount: number;
  archivedCount: number;
}

/**
 * 本机存档备份服务。
 * 无后端环境下以 JSON 文件形式导出/导入一生档案、记忆、库存与终局归档；
 * 真云同步需要服务端配合，不在本服务范围内。
 */
class BackupService {
  /** 汇总当前全部持久化数据为可序列化载荷 */
  async buildPayload(): Promise<BackupPayload> {
    const profile = await storage.getProfile();
    const memories = await storage.listMemories();
    const inventory = await storage.listInventory();
    const deathArchive = await storage.listDeathArchive();
    return {
      app: BACKUP_APP_TAG,
      version: BACKUP_FORMAT_VERSION,
      exportedAt: Date.now(),
      profile,
      memories,
      inventory,
      deathArchive
    };
  }

  /** 生成备份文件并触发浏览器下载 */
  async exportToFile(): Promise<BackupSummary> {
    const payload = await this.buildPayload();
    const text = JSON.stringify(payload, null, 2);
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const stamp = this.fileStamp(payload.exportedAt);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `human-os-backup-${stamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    return {
      exportedAt: payload.exportedAt,
      playDays: payload.profile?.playDays ?? 0,
      memoryCount: payload.memories.length,
      itemCount: payload.inventory.length,
      archivedCount: payload.deathArchive.length
    };
  }

  /** 解析并校验备份文件；不合法时抛出带说明的错误 */
  private parsePayload(raw: string): BackupPayload {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('备份文件不是合法的 JSON');
    }
    const candidate = parsed as Partial<BackupPayload>;
    if (candidate.app !== BACKUP_APP_TAG) {
      throw new Error('文件标识不匹配，不是人类OS 的备份档案');
    }
    if (typeof candidate.version !== 'number' || candidate.version > BACKUP_FORMAT_VERSION) {
      throw new Error('备份格式版本不受当前版本支持');
    }
    if (!Array.isArray(candidate.memories) || !Array.isArray(candidate.inventory) || !Array.isArray(candidate.deathArchive)) {
      throw new Error('备份数据结构不完整');
    }
    return candidate as BackupPayload;
  }

  /** 从文件导入：覆盖当前档案、记忆与库存，并恢复终局归档 */
  async importFromFile(file: File): Promise<ImportSummary> {
    const text = await file.text();
    const payload = this.parsePayload(text);

    await storage.resetCurrentLife();
    for (const memory of payload.memories) {
      await storage.putMemory(memory);
    }
    for (const item of payload.inventory) {
      await storage.putInventoryItem(item);
    }
    if (payload.profile) {
      await storage.putProfile(payload.profile);
    }
    for (const archived of payload.deathArchive) {
      await storage.archiveDeath(archived.profile, archived.record);
    }

    return {
      playDays: payload.profile?.playDays ?? 0,
      memoryCount: payload.memories.length,
      itemCount: payload.inventory.length,
      archivedCount: payload.deathArchive.length
    };
  }

  private fileStamp(timestamp: number): string {
    const date = new Date(timestamp);
    const pad = (value: number): string => value.toString().padStart(2, '0');
    return (
      `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
      `${pad(date.getHours())}${pad(date.getMinutes())}`
    );
  }
}

export const backupService = new BackupService();
