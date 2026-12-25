import { INITIAL_VITALS, SLEEP_RECOVERY, VITAL_DECAY, VITAL_RANGE } from '@/config/constants';
import type { Vitals } from '@/core/types';
import { clampVital } from '@/core/utils';

/** 构造初始体征并保证全部落在合法区间 */
export function createInitialVitals(): Vitals {
  return {
    energy: clampVital(INITIAL_VITALS.energy),
    mood: clampVital(INITIAL_VITALS.mood),
    hunger: clampVital(INITIAL_VITALS.hunger),
    social: clampVital(INITIAL_VITALS.social),
    health: clampVital(INITIAL_VITALS.health)
  };
}

/** 体征整体截断到合法区间 */
export function clampVitals(vitals: Vitals): Vitals {
  return {
    energy: clampVital(vitals.energy),
    mood: clampVital(vitals.mood),
    hunger: clampVital(vitals.hunger),
    social: clampVital(vitals.social),
    health: clampVital(vitals.health)
  };
}

/** 应用一组体征增量，返回新对象 */
export function applyVitalDelta(vitals: Vitals, delta: Partial<Vitals>): Vitals {
  const next: Vitals = { ...vitals };
  const keys = Object.keys(delta) as Array<keyof Vitals>;
  for (const key of keys) {
    const amount = delta[key] ?? 0;
    next[key] = clampVital(next[key] + amount);
  }
  return clampVitals(next);
}

/** 清醒状态下随经过秒数自然衰减 */
export function decayVitals(vitals: Vitals, elapsedSeconds: number): Vitals {
  const next: Vitals = { ...vitals };
  next.energy = clampVital(next.energy - VITAL_DECAY.energy * elapsedSeconds);
  next.mood = clampVital(next.mood - VITAL_DECAY.mood * elapsedSeconds);
  next.hunger = clampVital(next.hunger + VITAL_DECAY.hunger * elapsedSeconds);
  next.social = clampVital(next.social + VITAL_DECAY.social * elapsedSeconds);
  next.health = clampVital(next.health - VITAL_DECAY.health * elapsedSeconds);

  /** 精力枯竭会拖累情绪；长期饥饿与独处会侵蚀健康 */
  if (next.energy <= VITAL_RANGE.MIN + 1) {
    next.mood = clampVital(next.mood - 0.4 * elapsedSeconds);
  }
  if (next.hunger >= VITAL_RANGE.MAX - 1) {
    next.health = clampVital(next.health - 0.25 * elapsedSeconds);
  }
  if (next.social >= VITAL_RANGE.MAX - 1) {
    next.health = clampVital(next.health - 0.15 * elapsedSeconds);
  }
  return next;
}

/** 睡眠恢复：按推进小时数计算体征变化 */
export function recoverFromSleep(vitals: Vitals, hours: number): Vitals {
  const next: Vitals = { ...vitals };
  next.energy = clampVital(next.energy + SLEEP_RECOVERY.energy * hours);
  next.mood = clampVital(next.mood + SLEEP_RECOVERY.mood * hours);
  next.hunger = clampVital(next.hunger + SLEEP_RECOVERY.hunger * hours);
  next.social = clampVital(next.social + SLEEP_RECOVERY.social * hours);
  next.health = clampVital(next.health + SLEEP_RECOVERY.health * hours);
  return next;
}
