import { VITAL_RANGE } from '@/config/constants';

/** 生成全局唯一标识；优先使用 crypto.randomUUID，环境不具备时回退到时间戳+随机串 */
export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `${stamp}-${rand}`;
}

/** 把数值约束在体征闭区间内 */
export function clampVital(value: number): number {
  if (Number.isNaN(value)) return VITAL_RANGE.MIN;
  return Math.min(VITAL_RANGE.MAX, Math.max(VITAL_RANGE.MIN, value));
}

/** 两位补零，用于时钟显示 */
export function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

/** 把游戏内秒数格式化为 HH:MM */
export function formatClock(internalSeconds: number): string {
  const totalMinutes = Math.floor(internalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  return `${pad2(hours)}:${pad2(minutes)}`;
}
