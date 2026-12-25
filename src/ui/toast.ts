import { el } from './components';
import { bus } from '@/core/event-bus';
import type { ToastKind } from '@/core/types';

const TOAST_DURATION_MS = 3200;
const MAX_TOASTS = 5;

/**
 * 非阻断提示条：用于拾取、事件、备份等轻量反馈，不抢占焦点、不阻断主循环。
 * 通过事件总线统一投递，宿主组件负责挂载与自动回收。
 */
export function toast(message: string, kind: ToastKind = 'info'): void {
  bus.emit('toast:show', { message, kind });
}

export class ToastHost {
  private container: HTMLElement | null = null;
  private readonly unsubscribers: Array<() => void> = [];

  mount(): void {
    this.container = el('div', { className: 'toast-host', attrs: { 'aria-live': 'polite' } });
    document.body.appendChild(this.container);
    this.unsubscribers.push(
      bus.on('toast:show', ({ message, kind }) => this.push(message, kind))
    );
  }

  private push(message: string, kind: ToastKind): void {
    if (!this.container) return;

    while (this.container.children.length >= MAX_TOASTS) {
      this.container.removeChild(this.container.firstElementChild as Node);
    }

    const node = el('div', { className: `toast toast--${kind}`, dataset: { kind } });
    const icon = el('span', { className: 'toast-icon', text: this.icon(kind) });
    const text = el('span', { className: 'toast-text', text: message });
    node.append(icon, text);
    this.container.appendChild(node);

    window.setTimeout(() => {
      node.classList.add('toast--leaving');
      window.setTimeout(() => node.remove(), 220);
    }, TOAST_DURATION_MS);
  }

  private icon(kind: ToastKind): string {
    switch (kind) {
      case 'success':
        return '✓';
      case 'warn':
        return '!';
      case 'danger':
        return '✕';
      default:
        return '·';
    }
  }

  dispose(): void {
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.container?.remove();
    this.container = null;
  }
}
