import { el } from '@/ui/components';
import { openDrawer } from '@/ui/drawer';
import { inventoryStore } from './inventory-store';
import { bus } from '@/core/event-bus';
import { toast } from '@/ui/toast';
import type { InventoryItem } from '@/core/types';

/**
 * 库存抽屉：查看当前持有的物品，可丢弃不再需要的物品。
 * 抽屉内容随库存事件刷新；关闭后释放订阅。
 */
export class InventoryPanel {
  private list: HTMLElement | null = null;
  private countNode: HTMLElement | null = null;
  private readonly unsubscribers: Array<() => void> = [];

  async open(): Promise<void> {
    const content = el('div', { className: 'inventory-panel' });
    const countNode = el('span', { className: 'memory-count', text: '' });
    const list = el('div', { className: 'inventory-list' });
    content.append(countNode, list);

    this.list = list;
    this.countNode = countNode;

    this.unsubscribers.push(bus.on('inventory:changed', () => void this.refresh()));

    openDrawer({ title: '持有物品', content, width: '360px', onClose: () => this.dispose() });
    await this.refresh();
  }

  private async refresh(): Promise<void> {
    if (!this.list) return;
    const items = await inventoryStore.list();
    if (this.countNode) this.countNode.textContent = `${items.length} 件物品`;

    this.list.innerHTML = '';
    if (items.length === 0) {
      this.list.appendChild(el('div', { className: 'memory-empty', text: '还没有拾取任何物品。走到场景里靠近物件即可拾取。' }));
      return;
    }

    for (const item of items) {
      this.list.appendChild(this.renderItem(item));
    }
  }

  private renderItem(item: InventoryItem): HTMLElement {
    const card = el('article', { className: 'inventory-item' });
    const header = el('div', { className: 'memory-card-header' });
    const title = el('h3', { className: 'memory-card-title', text: item.title });
    header.appendChild(title);

    const description = el('p', { className: 'memory-card-excerpt', text: item.description });
    const time = el('span', {
      className: 'memory-time',
      text: `拾取于 ${new Date(item.collectedAt).toLocaleString('zh-CN')}`
    });

    const actions = el('div', { className: 'memory-card-actions' });
    const dropButton = el('button', {
      className: 'button button--danger',
      text: '丢弃',
      onClick: () => this.drop(item)
    });
    actions.appendChild(dropButton);

    card.append(header, description, time, actions);
    return card;
  }

  private async drop(item: InventoryItem): Promise<void> {
    await inventoryStore.remove(item.id);
    toast(`已丢弃：${item.title}`, 'info');
  }

  private dispose(): void {
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.list = null;
    this.countNode = null;
  }
}
