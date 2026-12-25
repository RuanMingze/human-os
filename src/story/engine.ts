import { lifecycle } from '@/core/lifecycle';
import { bus } from '@/core/event-bus';
import type {
  MemoryEntry,
  RandomEvent,
  StoryChoice,
  StoryCondition,
  StoryEffect,
  StoryNode,
  Vitals
} from '@/core/types';
import { memoryStore } from '@/apps/memory-store';
import { inventoryStore } from '@/apps/inventory-store';
import { toast } from '@/ui/toast';

export interface ChoiceValidation {
  choice: StoryChoice;
  allowed: boolean;
  reason: string | null;
}

/**
 * 剧情引擎：加载脚本节点图、校验分支条件、生效节点/选择效果，并推进当前章节。
 * 引擎不直接渲染 UI，只通过事件总线广播节点与事件变更。
 */
class StoryEngine {
  private readonly nodes = new Map<string, StoryNode>();
  private currentNode: StoryNode | null = null;

  loadScript(nodes: StoryNode[]): void {
    this.nodes.clear();
    for (const node of nodes) {
      this.nodes.set(node.id, node);
    }
  }

  get current(): StoryNode | null {
    return this.currentNode;
  }

  hasNode(id: string): boolean {
    return this.nodes.has(id);
  }

  /** 进入指定节点，应用入场效果并广播 */
  async enter(nodeId: string): Promise<StoryNode> {
    const node = this.nodes.get(nodeId);
    if (!node) throw new Error(`剧情节点不存在：${nodeId}`);
    this.currentNode = node;
    if (node.enterEffects) {
      await this.applyEffects(node.enterEffects);
    }
    await lifecycle.setChapter(node.id);
    bus.emit('story:advanced', { node });
    return node;
  }

  /** 校验某个分支是否可用 */
  validateChoice(choice: StoryChoice, memories: MemoryEntry[], vitals: Vitals): ChoiceValidation {
    if (!choice.conditions || choice.conditions.length === 0) {
      return { choice, allowed: true, reason: null };
    }
    for (const condition of choice.conditions) {
      const reason = this.evaluateCondition(condition, memories, vitals);
      if (reason !== null) {
        return { choice, allowed: false, reason: reason ?? choice.lockedHint ?? '条件未满足' };
      }
    }
    return { choice, allowed: true, reason: null };
  }

  /** 校验一组条件是否全部满足；返回首个不满足原因，全部满足返回 null */
  evaluateConditions(conditions: StoryCondition[], memories: MemoryEntry[], vitals: Vitals): string | null {
    for (const condition of conditions) {
      const reason = this.evaluateCondition(condition, memories, vitals);
      if (reason !== null) return reason;
    }
    return null;
  }

  private evaluateCondition(condition: StoryCondition, memories: MemoryEntry[], vitals: Vitals): string | null {
    if (condition.memoryTag !== undefined) {
      const found = memories.some((memory) => memory.tags.includes(condition.memoryTag as string));
      if (!found) return `需要先拥有与「${condition.memoryTag}」相关的记忆`;
    }
    if (condition.memoryCountAtLeast !== undefined) {
      if (memories.length < condition.memoryCountAtLeast) {
        return `需要至少沉淀 ${condition.memoryCountAtLeast} 条记忆（当前 ${memories.length} 条）`;
      }
    }
    if (condition.vitalFloor) {
      const { key, value } = condition.vitalFloor;
      if (vitals[key] < value) return `${this.vitalLabel(key)}需不低于 ${value}`;
    }
    if (condition.vitalCeiling) {
      const { key, value } = condition.vitalCeiling;
      if (vitals[key] > value) return `${this.vitalLabel(key)}需不高于 ${value}`;
    }
    return null;
  }

  private vitalLabel(key: keyof Vitals): string {
    switch (key) {
      case 'energy':
        return '精力';
      case 'mood':
        return '情绪';
      case 'hunger':
        return '饥饿';
      case 'social':
        return '社交需求';
      case 'health':
        return '健康';
    }
  }

  /** 执行一组效果：体征增量、写入记忆、调整既有记忆优先级、奖励物品 */
  private async applyEffects(effects: StoryEffect[]): Promise<void> {
    for (const effect of effects) {
      if (effect.vitalDelta) {
        await lifecycle.applyVitalDelta(effect.vitalDelta);
      }
      if (effect.appendMemory) {
        await memoryStore.create({
          title: effect.appendMemory.title,
          content: effect.appendMemory.content,
          priority: effect.appendMemory.priority,
          emotionalWeight: effect.appendMemory.emotionalWeight,
          tags: effect.appendMemory.tags,
          source: 'story',
          linkedChapter: this.currentNode?.id ?? null
        });
      }
      if (effect.adjustMemoryPriority) {
        const memories = await memoryStore.list();
        const target = memories.find((memory) => memory.tags.includes(effect.adjustMemoryPriority!.memoryTag));
        if (target) {
          await memoryStore.setPriority(target.id, effect.adjustMemoryPriority.priority);
        }
      }
      if (effect.grantItem) {
        const { item, duplicated } = await inventoryStore.add({
          kind: effect.grantItem.kind,
          title: effect.grantItem.title,
          description: effect.grantItem.description,
          assetId: effect.grantItem.assetId
        });
        if (!duplicated) {
          toast(`获得物品：${item.title}`, 'success');
        }
      }
    }
  }

  /** 触发一个随机世界事件：校验条件后生效全部效果，并广播事件 */
  async triggerEvent(event: RandomEvent): Promise<void> {
    const memories = await memoryStore.list();
    const profile = lifecycle.snapshot();
    if (!profile) return;

    if (event.conditions) {
      const blocked = this.evaluateConditions(event.conditions, memories, profile.vitals);
      if (blocked) return;
    }

    await this.applyEffects(event.effects);
    if (event.grantItem) {
      const { item, duplicated } = await inventoryStore.add({
        kind: event.grantItem.kind,
        title: event.grantItem.title,
        description: event.grantItem.description,
        assetId: event.grantItem.assetId
      });
      if (!duplicated) {
        toast(`获得物品：${item.title}`, 'success');
      }
    }
    bus.emit('event:triggered', { event });
  }

  /** 选择分支：校验通过后生效效果并进入下一节点 */
  async choose(choice: StoryChoice): Promise<StoryNode> {
    const memories = await memoryStore.list();
    const profile = lifecycle.snapshot();
    if (!profile) throw new Error('生命档案尚未建立');
    const validation = this.validateChoice(choice, memories, profile.vitals);
    if (!validation.allowed) {
      throw new Error(validation.reason ?? '该选择暂不可用');
    }
    if (choice.effects) {
      await this.applyEffects(choice.effects);
    }
    return this.enter(choice.next);
  }
}

export const storyEngine = new StoryEngine();
