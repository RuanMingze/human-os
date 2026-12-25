import { MEMORY_PRIORITY, MEMORY_SEARCH } from '@/config/constants';
import { storage } from '@/core/storage';
import type { MemoryEntry } from '@/core/types';
import { createId } from '@/core/utils';
import { bus } from '@/core/event-bus';

export interface MemoryDraft {
  title: string;
  content: string;
  priority: number;
  emotionalWeight: number;
  tags: string[];
  source: MemoryEntry['source'];
  linkedChapter: string | null;
}

/**
 * 记忆管理领域服务：在持久化层之上做业务校验、优先级约束与事件广播。
 * 删除为硬删除，操作前由 UI 层通过确认对话框二次确认。
 */
class MemoryStore {
  async list(): Promise<MemoryEntry[]> {
    return storage.listMemories();
  }

  /**
   * 按关键词检索记忆：标题、正文、标签分别命中，按优先级、情绪强度、新近度综合打分排序。
   * 空查询退化为按发生时刻倒序的全量列表。
   */
  async search(query: string): Promise<MemoryEntry[]> {
    const memories = await storage.listMemories();
    const normalized = query.trim().toLowerCase();
    if (normalized.length === 0) return memories;

    const terms = normalized.split(/\s+/).filter((term) => term.length > 0);
    const scored = memories.map((memory) => ({
      memory,
      ...this.score(memory, terms, null)
    }));

    scored.sort((a, b) => b.score - a.score);
    return scored
      .filter((entry) => entry.hit)
      .slice(0, MEMORY_SEARCH.MAX_RESULTS)
      .map((entry) => entry.memory);
  }

  /** 召回与给定记忆共享标签的其他记忆，作为联想关联展示 */
  async findAssociations(memory: MemoryEntry, limit = 4): Promise<MemoryEntry[]> {
    const memories = await storage.listMemories();
    const related = memories.filter(
      (candidate) =>
        candidate.id !== memory.id &&
        candidate.tags.some((tag) => memory.tags.includes(tag))
    );
    related.sort(
      (a, b) =>
        this.score(b, [], memory.tags).score - this.score(a, [], memory.tags).score
    );
    return related.slice(0, limit);
  }

  /** 综合打分：hit 表示是否存在关键词或标签命中；基础分仅用于同命中条目的排序 */
  private score(
    memory: MemoryEntry,
    terms: string[],
    associationTags: string[] | null
  ): { hit: boolean; score: number } {
    const title = memory.title.toLowerCase();
    const content = memory.content.toLowerCase();
    const tags = memory.tags.map((tag) => tag.toLowerCase());

    let keywordHits = 0;
    for (const term of terms) {
      if (title.includes(term)) keywordHits += 3;
      if (content.includes(term)) keywordHits += 1;
      if (tags.includes(term)) keywordHits += 4;
    }

    let associationBonus = 0;
    let associationHit = false;
    if (associationTags) {
      associationHit = memory.tags.some((tag) => associationTags.includes(tag));
      associationBonus = associationHit ? MEMORY_SEARCH.ASSOCIATION_BONUS : 0;
    }

    const recency = Math.max(0, Date.now() - memory.occurredAt);
    const base =
      memory.priority * MEMORY_SEARCH.PRIORITY_WEIGHT +
      memory.emotionalWeight * MEMORY_SEARCH.EMOTION_WEIGHT +
      recency * MEMORY_SEARCH.RECENCY_WEIGHT;

    return {
      hit: keywordHits > 0 || associationHit,
      score: base + keywordHits * 10 + associationBonus
    };
  }

  async get(id: string): Promise<MemoryEntry | null> {
    return storage.getMemory(id);
  }

  private validate(draft: MemoryDraft): void {
    const title = draft.title.trim();
    const content = draft.content.trim();
    if (title.length === 0) throw new Error('记忆标题不能为空');
    if (content.length === 0) throw new Error('记忆内容不能为空');
    if (draft.priority < MEMORY_PRIORITY.MIN || draft.priority > MEMORY_PRIORITY.MAX) {
      throw new Error('记忆优先级超出合法区间');
    }
    if (draft.emotionalWeight < 0 || draft.emotionalWeight > 100) {
      throw new Error('情绪权重必须位于 0 到 100 之间');
    }
  }

  async create(draft: MemoryDraft): Promise<MemoryEntry> {
    this.validate(draft);
    const now = Date.now();
    const memory: MemoryEntry = {
      id: createId(),
      title: draft.title.trim(),
      content: draft.content.trim(),
      occurredAt: now,
      createdAt: now,
      priority: draft.priority,
      emotionalWeight: draft.emotionalWeight,
      tags: Array.from(new Set(draft.tags.map((tag) => tag.trim()).filter(Boolean))),
      source: draft.source,
      linkedChapter: draft.linkedChapter
    };
    await storage.putMemory(memory);
    bus.emit('memory:created', { memory });
    return memory;
  }

  async update(id: string, patch: Partial<Omit<MemoryEntry, 'id' | 'createdAt' | 'occurredAt'>>): Promise<MemoryEntry> {
    const existing = await storage.getMemory(id);
    if (!existing) throw new Error('目标记忆不存在或已被删除');

    const next: MemoryEntry = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      occurredAt: existing.occurredAt,
      title: patch.title?.trim() ?? existing.title,
      content: patch.content?.trim() ?? existing.content,
      tags: patch.tags
        ? Array.from(new Set(patch.tags.map((tag) => tag.trim()).filter(Boolean)))
        : existing.tags
    };
    this.validate(next);
    await storage.putMemory(next);
    bus.emit('memory:updated', { memory: next });
    return next;
  }

  async setPriority(id: string, priority: number): Promise<MemoryEntry> {
    if (priority < MEMORY_PRIORITY.MIN || priority > MEMORY_PRIORITY.MAX) {
      throw new Error('记忆优先级超出合法区间');
    }
    return this.update(id, { priority });
  }

  async remove(id: string): Promise<void> {
    const existing = await storage.getMemory(id);
    if (!existing) return;
    await storage.deleteMemory(id);
    bus.emit('memory:deleted', { memoryId: id });
  }

  /** 睡眠时的记忆整理：低优先级记忆情绪权重自然衰减，高优先级保留 */
  async consolidate(): Promise<number> {
    const memories = await storage.listMemories();
    let changed = 0;
    for (const memory of memories) {
      const decay = (MEMORY_PRIORITY.MAX - memory.priority + 1) * 0.6;
      const nextWeight = Math.max(0, memory.emotionalWeight - decay);
      if (nextWeight !== memory.emotionalWeight) {
        await this.update(memory.id, { emotionalWeight: nextWeight });
        changed += 1;
      }
    }
    return changed;
  }
}

export const memoryStore = new MemoryStore();
