import { storage } from '@/core/storage';
import { bus } from '@/core/event-bus';
import { createId } from '@/core/utils';
import type { InventoryItem } from '@/core/types';

export interface InventoryDraft {
  kind: string;
  title: string;
  description: string;
  assetId: string | null;
}

/**
 * 库存领域服务：管理已拾取并持有的物品。
 * 同一类别（kind）在一生中只持有一件，重复拾取不重复入库；
 * 所有变更经持久化层落库并通过事件总线广播。
 */
class InventoryStore {
  private cache: InventoryItem[] = [];
  private loaded = false;

  async list(): Promise<InventoryItem[]> {
    await this.ensureLoaded();
    return this.cache;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    this.cache = await storage.listInventory();
    this.loaded = true;
  }

  /** 是否已经持有某类物品 */
  async hasKind(kind: string): Promise<boolean> {
    const items = await this.list();
    return items.some((item) => item.kind === kind);
  }

  /**
   * 加入一件物品；同类已持有则直接返回既有条目，不重复入库。
   * 返回最终持有的条目。
   */
  async add(draft: InventoryDraft): Promise<{ item: InventoryItem; duplicated: boolean }> {
    const existing = await this.cache.find((item) => item.kind === draft.kind);
    if (existing) {
      return { item: existing, duplicated: true };
    }

    const item: InventoryItem = {
      id: createId(),
      kind: draft.kind,
      title: draft.title,
      description: draft.description,
      assetId: draft.assetId,
      collectedAt: Date.now()
    };
    await storage.putInventoryItem(item);
    this.cache.unshift(item);
    bus.emit('inventory:changed', { items: [...this.cache] });
    return { item, duplicated: false };
  }

  async remove(id: string): Promise<void> {
    const existing = this.cache.find((item) => item.id === id);
    if (!existing) return;
    await storage.deleteInventoryItem(id);
    this.cache = this.cache.filter((item) => item.id !== id);
    bus.emit('inventory:changed', { items: [...this.cache] });
  }

  /** 清空本地缓存（开启新的一生时调用，持久层已由 storage 清空） */
  reset(): void {
    this.cache = [];
    this.loaded = false;
    bus.emit('inventory:changed', { items: [] });
  }
}

export const inventoryStore = new InventoryStore();
