import { RANDOM_EVENTS } from '@/config/constants';
import { lifecycle } from '@/core/lifecycle';
import { storyEngine } from './engine';
import { memoryStore } from '@/apps/memory-store';
import { randomEvents } from './random-events';
import type { RandomEvent } from '@/core/types';

/**
 * 随机事件调度器：在清醒运行状态下按间隔与概率从事件池抽取候选事件。
 * 加权随机保证高频事件更易出现；once 事件触发后从候选中移除。
 */
class EventScheduler {
  private lastTriggeredClock = -Infinity;
  private readonly onceFired = new Set<string>();
  private checkAccumulator = 0;

  /** 主循环每帧调用；delta 为现实秒 */
  async update(deltaSeconds: number): Promise<void> {
    const profile = lifecycle.snapshot();
    if (!profile || profile.status !== 'active') return;

    this.checkAccumulator += deltaSeconds;
    if (this.checkAccumulator < RANDOM_EVENTS.CHECK_INTERVAL_SECONDS) return;
    this.checkAccumulator = 0;

    if (profile.internalClockSeconds - this.lastTriggeredClock < RANDOM_EVENTS.MIN_GAP_SECONDS) {
      return;
    }

    if (Math.random() >= RANDOM_EVENTS.TRIGGER_PROBABILITY) return;

    const memories = await memoryStore.list();
    const candidates = randomEvents.filter((event) => {
      if (event.once && this.onceFired.has(event.id)) return false;
      if (!event.conditions) return true;
      return storyEngine.evaluateConditions(event.conditions, memories, profile.vitals) === null;
    });

    if (candidates.length === 0) return;

    const selected = this.weightedPick(candidates);
    this.lastTriggeredClock = profile.internalClockSeconds;
    if (selected.once) this.onceFired.add(selected.id);
    await storyEngine.triggerEvent(selected);
  }

  private weightedPick(events: RandomEvent[]): RandomEvent {
    const totalWeight = events.reduce((sum, event) => sum + event.weight, 0);
    let roll = Math.random() * totalWeight;
    for (const event of events) {
      roll -= event.weight;
      if (roll <= 0) return event;
    }
    return events[events.length - 1];
  }

  /** 开启新的一生时重置触发记录 */
  reset(): void {
    this.onceFired.clear();
    this.lastTriggeredClock = -Infinity;
    this.checkAccumulator = 0;
  }
}

export const eventScheduler = new EventScheduler();
