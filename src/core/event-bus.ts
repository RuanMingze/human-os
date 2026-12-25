import type { AppEventMap } from './types';

type Handler<T> = (payload: T) => void;

/**
 * 类型安全的进程内事件总线。
 * 模块之间通过事件解耦：持久化层、生命周期、UI 面板只订阅自身关心的事件。
 */
export class EventBus {
  private readonly handlers = new Map<keyof AppEventMap, Set<Handler<never>>>();

  on<K extends keyof AppEventMap>(event: K, handler: Handler<AppEventMap[K]>): () => void {
    let bucket = this.handlers.get(event);
    if (!bucket) {
      bucket = new Set();
      this.handlers.set(event, bucket);
    }
    bucket.add(handler as Handler<never>);
    return () => this.off(event, handler);
  }

  once<K extends keyof AppEventMap>(event: K, handler: Handler<AppEventMap[K]>): void {
    const off = this.on(event, (payload) => {
      off();
      handler(payload);
    });
  }

  off<K extends keyof AppEventMap>(event: K, handler: Handler<AppEventMap[K]>): void {
    const bucket = this.handlers.get(event);
    if (!bucket) return;
    bucket.delete(handler as Handler<never>);
    if (bucket.size === 0) {
      this.handlers.delete(event);
    }
  }

  emit<K extends keyof AppEventMap>(event: K, payload: AppEventMap[K]): void {
    const bucket = this.handlers.get(event);
    if (!bucket) return;
    for (const handler of Array.from(bucket)) {
      (handler as Handler<AppEventMap[K]>)(payload);
    }
  }

  clear(): void {
    this.handlers.clear();
  }
}

/** 全局共享事件总线实例 */
export const bus = new EventBus();
