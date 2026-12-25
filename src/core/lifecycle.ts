import { TIME_SCALE } from '@/config/constants';
import { storage } from '@/core/storage';
import type { DeathRecord, LifeProfile, Vitals } from '@/core/types';
import { applyVitalDelta, createInitialVitals, decayVitals, recoverFromSleep } from '@/sim/vitals';
import { createId } from '@/core/utils';
import { bus } from './event-bus';

export interface InitResult {
  profile: LifeProfile;
  /** 是否为本次会话首次出生（播放一次性启动日志） */
  firstBirth: boolean;
}

/**
 * 生命周期服务：掌管生命档案的状态流转。
 * born -> active -> sleeping -> dead，终局后不可回到 active。
 */
class LifecycleService {
  private profile: LifeProfile | null = null;
  private dirty = false;

  get current(): LifeProfile | null {
    return this.profile;
  }

  /** 启动时读取本地档案；无档案则保持空态，等待 beginLife 完成出生流程 */
  async init(): Promise<InitResult | null> {
    const existing = await storage.getProfile();
    if (existing) {
      this.profile = existing;
      bus.emit('lifecycle:change', { status: existing.status, previous: existing.status });
      return { profile: existing, firstBirth: false };
    }
    return null;
  }

  /** 出生：建立唯一生命档案，状态进入 active */
  async beginLife(currentChapter: string): Promise<LifeProfile> {
    const now = Date.now();
    const profile: LifeProfile = {
      id: createId(),
      status: 'active',
      bornAt: now,
      updatedAt: now,
      currentChapter,
      playDays: 1,
      internalClockSeconds: 8 * TIME_SCALE.HOURS_PER_DAY * 60,
      vitals: createInitialVitals(),
      death: null
    };
    this.profile = profile;
    await storage.putProfile(profile);
    bus.emit('lifecycle:change', { status: 'active', previous: 'born' });
    bus.emit('vitals:changed', { vitals: profile.vitals });
    return profile;
  }

  /** 应用体征增量并持久化 */
  async applyVitalDelta(delta: Partial<Vitals>): Promise<Vitals> {
    if (!this.profile) throw new Error('生命档案尚未建立');
    const nextVitals = applyVitalDelta(this.profile.vitals, delta);
    this.profile = {
      ...this.profile,
      vitals: nextVitals,
      updatedAt: Date.now()
    };
    await storage.putProfile(this.profile);
    this.dirty = false;
    bus.emit('vitals:changed', { vitals: nextVitals });
    return nextVitals;
  }

  /** 清醒时钟推进：只更新内存态并标记脏数据，持久化由 flush 按间隔完成 */
  async tick(realDeltaSeconds: number): Promise<void> {
    if (!this.profile || this.profile.status !== 'active') return;

    const gameSeconds = realDeltaSeconds * TIME_SCALE.SECONDS_PER_REAL_SECOND;
    const nextClock = this.profile.internalClockSeconds + gameSeconds;
    const nextVitals = decayVitals(this.profile.vitals, gameSeconds);
    const playDays = Math.floor(nextClock / (TIME_SCALE.HOURS_PER_DAY * 3600)) + 1;

    this.profile = {
      ...this.profile,
      internalClockSeconds: nextClock,
      vitals: nextVitals,
      playDays,
      updatedAt: Date.now()
    };
    this.dirty = true;
    bus.emit('vitals:changed', { vitals: nextVitals });

    if (nextVitals.health <= 0) {
      await this.die('身体机能衰竭：健康长期透支，体征归零');
    }
  }

  /** 把内存态档案写入持久层；无脏数据时跳过 */
  async flush(): Promise<void> {
    if (!this.profile || !this.dirty) return;
    this.dirty = false;
    await storage.putProfile(this.profile);
  }

  /** 进入睡眠；睡眠期间时钟由 exitSleep 统一推进 */
  async enterSleep(): Promise<void> {
    if (!this.profile) throw new Error('生命档案尚未建立');
    const previous = this.profile.status;
    this.profile = { ...this.profile, status: 'sleeping', updatedAt: Date.now() };
    await storage.putProfile(this.profile);
    this.dirty = false;
    bus.emit('lifecycle:change', { status: 'sleeping', previous });
    bus.emit('sleep:enter', {});
  }

  /** 退出睡眠：推进固定时长，恢复体征，回到清醒 */
  async exitSleep(): Promise<void> {
    if (!this.profile || this.profile.status !== 'sleeping') return;

    const advanceSeconds = TIME_SCALE.SLEEP_ADVANCE_HOURS * 3600;
    const nextClock = this.profile.internalClockSeconds + advanceSeconds;
    const recovered = recoverFromSleep(this.profile.vitals, TIME_SCALE.SLEEP_ADVANCE_HOURS);
    const playDays = Math.floor(nextClock / (TIME_SCALE.HOURS_PER_DAY * 3600)) + 1;

    this.profile = {
      ...this.profile,
      status: 'active',
      internalClockSeconds: nextClock,
      vitals: recovered,
      playDays,
      updatedAt: Date.now()
    };
    await storage.putProfile(this.profile);
    this.dirty = false;
    bus.emit('lifecycle:change', { status: 'active', previous: 'sleeping' });
    bus.emit('vitals:changed', { vitals: recovered });
    bus.emit('sleep:exit', {});
  }

  /** 终局：归档一生记录，状态置为 dead；终局不可恢复为清醒 */
  async die(cause: string, epitaph?: string, summary?: string): Promise<DeathRecord> {
    if (!this.profile) throw new Error('生命档案尚未建立');

    const record: DeathRecord = {
      diedAt: Date.now(),
      cause,
      epitaph: epitaph ?? '此间一生，已存入档案。',
      summary:
        summary ??
        `共度过 ${this.profile.playDays} 个游戏日，留下 ${await this.countMemories()} 条记忆。`
    };

    this.profile = {
      ...this.profile,
      status: 'dead',
      death: record,
      updatedAt: Date.now()
    };

    await storage.archiveDeath(this.profile, record);
    await storage.putProfile(this.profile);
    this.dirty = false;
    bus.emit('death:occurred', { record });
    bus.emit('lifecycle:change', { status: 'dead', previous: this.profile.status });
    return record;
  }

  /** 把当前剧情节点写入档案 */
  async setChapter(chapterId: string): Promise<void> {
    if (!this.profile) return;
    this.profile = { ...this.profile, currentChapter: chapterId, updatedAt: Date.now() };
    await storage.putProfile(this.profile);
    this.dirty = false;
  }

  private async countMemories(): Promise<number> {
    const memories = await storage.listMemories();
    return memories.length;
  }

  /** 读取当前状态快照（只读副本） */
  snapshot(): LifeProfile | null {
    return this.profile ? { ...this.profile, vitals: { ...this.profile.vitals } } : null;
  }
}

export const lifecycle = new LifecycleService();
