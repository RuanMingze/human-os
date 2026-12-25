import { el } from '@/ui/components';
import { confirmDialog, openDialog, promptDialog } from '@/ui/dialog';
import { memoryStore } from './memory-store';
import { bus } from '@/core/event-bus';
import { MEMORY_PRIORITY } from '@/config/constants';
import type { MemoryEntry } from '@/core/types';

interface ManagerHooks {
  onClose: () => void;
}

/**
 * 记忆管理器：浏览、检索、新建、修改、删除记忆，并调整记忆优先级。
 * 支持关键词检索与同标签联想召回；所有变更经领域服务写入持久化层，界面通过事件总线同步。
 */
export class MemoryManagerApp {
  private readonly hooks: ManagerHooks;
  private root: HTMLElement | null = null;
  private list: HTMLElement | null = null;
  private searchInput: HTMLInputElement | null = null;
  private countNode: HTMLElement | null = null;
  private readonly unsubscribe: Array<() => void> = [];

  constructor(hooks: ManagerHooks) {
    this.hooks = hooks;
  }

  mount(container: HTMLElement): void {
    const root = el('div', { className: 'window memory-window' });
    const titleBar = el('div', { className: 'window-titlebar' });
    const title = el('span', { className: 'window-title', text: '记忆管理器' });
    const closeButton = el('button', {
      className: 'window-close',
      text: '×',
      attrs: { 'aria-label': '关闭记忆管理器' },
      onClick: () => this.hooks.onClose()
    });
    titleBar.append(title, closeButton);

    const toolbar = el('div', { className: 'memory-toolbar' });
    const searchField = el('label', { className: 'memory-search' });
    const searchInput = el('input', {
      className: 'dialog-input memory-search-input',
      attrs: { type: 'text', placeholder: '检索标题、内容或标签…', autocomplete: 'off' },
      onInput: () => void this.refresh()
    }) as HTMLInputElement;
    searchField.appendChild(searchInput);

    const countNode = el('span', { className: 'memory-count', text: '' });
    const newButton = el('button', {
      className: 'button button--primary',
      text: '记录新记忆',
      onClick: () => this.createMemory()
    });
    toolbar.append(searchField, countNode, newButton);

    const list = el('div', { className: 'memory-list' });
    root.append(titleBar, toolbar, list);
    container.appendChild(root);

    this.root = root;
    this.list = list;
    this.searchInput = searchInput;
    this.countNode = countNode;

    this.unsubscribe.push(bus.on('memory:created', () => void this.refresh()));
    this.unsubscribe.push(bus.on('memory:updated', () => void this.refresh()));
    this.unsubscribe.push(bus.on('memory:deleted', () => void this.refresh()));

    void this.refresh();
  }

  async refresh(): Promise<void> {
    if (!this.list) return;
    const query = this.searchInput?.value ?? '';
    const memories = await memoryStore.search(query);
    if (this.countNode) this.countNode.textContent = `${memories.length} 条记忆`;

    this.list.innerHTML = '';
    if (memories.length === 0) {
      const empty = el('div', {
        className: 'memory-empty',
        text: query.trim().length === 0 ? '还没有记忆。经历过的事情会在这里沉淀。' : '没有匹配的记忆。'
      });
      this.list.appendChild(empty);
      return;
    }

    for (const memory of memories) {
      this.list.appendChild(this.renderCard(memory));
    }
  }

  private renderCard(memory: MemoryEntry): HTMLElement {
    const card = el('article', { className: 'memory-card', dataset: { id: memory.id } });

    const header = el('div', { className: 'memory-card-header' });
    const title = el('h3', { className: 'memory-card-title', text: memory.title });
    const badge = el('span', {
      className: `memory-priority memory-priority--${memory.priority}`,
      text: `${this.priorityLabel(memory.priority)} · ${memory.priority}`
    });
    header.append(title, badge);

    const meta = el('div', { className: 'memory-card-meta' });
    const time = el('span', { className: 'memory-time', text: this.formatTime(memory.occurredAt) });
    const weight = el('span', {
      className: 'memory-weight',
      text: `情绪权重 ${Math.round(memory.emotionalWeight)}`
    });
    meta.append(time, weight);

    const excerpt = el('p', { className: 'memory-card-excerpt', text: memory.content });

    const tags = el('div', { className: 'memory-tags' });
    for (const tag of memory.tags) {
      tags.appendChild(el('span', { className: 'memory-tag', text: tag }));
    }

    const actions = el('div', { className: 'memory-card-actions' });
    const viewButton = el('button', {
      className: 'button button--ghost',
      text: '查看',
      onClick: () => this.viewMemory(memory)
    });
    const editButton = el('button', {
      className: 'button button--ghost',
      text: '修改',
      onClick: () => this.editMemory(memory)
    });
    const raiseButton = el('button', {
      className: 'button button--ghost',
      text: '优先级 +',
      onClick: () => this.adjustPriority(memory, 1)
    });
    const lowerButton = el('button', {
      className: 'button button--ghost',
      text: '优先级 −',
      onClick: () => this.adjustPriority(memory, -1)
    });
    const deleteButton = el('button', {
      className: 'button button--danger',
      text: '删除',
      onClick: () => this.deleteMemory(memory)
    });
    actions.append(viewButton, editButton, raiseButton, lowerButton, deleteButton);

    card.append(header, meta, excerpt, tags, actions);
    return card;
  }

  private priorityLabel(level: number): string {
    const found = MEMORY_PRIORITY.LEVELS.find((entry) => entry.level === level);
    return found?.label ?? '常忆';
  }

  private formatTime(timestamp: number): string {
    return new Date(timestamp).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  private async viewMemory(memory: MemoryEntry): Promise<void> {
    const content = el('div', { className: 'memory-detail' });
    content.appendChild(el('p', { className: 'dialog-message', text: memory.content }));
    content.appendChild(
      el('p', {
        className: 'memory-detail-meta',
        text: `记录于 ${this.formatTime(memory.occurredAt)} · 来源 ${this.sourceLabel(memory.source)} · 情绪权重 ${Math.round(memory.emotionalWeight)}`
      })
    );
    const tagRow = el('div', { className: 'memory-tags' });
    for (const tag of memory.tags) {
      tagRow.appendChild(el('span', { className: 'memory-tag', text: tag }));
    }
    content.appendChild(tagRow);

    const associationSection = el('div', { className: 'memory-associations' });
    associationSection.appendChild(el('h4', { className: 'memory-associations-title', text: '相关记忆' }));
    const associationList = el('div', { className: 'memory-association-list' });
    associationSection.appendChild(associationList);
    content.appendChild(associationSection);

    const associations = await memoryStore.findAssociations(memory);
    if (associations.length === 0) {
      associationList.appendChild(el('p', { className: 'memory-detail-meta', text: '暂无共享标签的其他记忆。' }));
    }
    for (const related of associations) {
      const item = el('button', {
        className: 'memory-association-item',
        text: `${related.title}（${this.priorityLabel(related.priority)}）`,
        onClick: () => this.viewMemory(related)
      });
      associationList.appendChild(item);
    }

    openDialog({
      title: memory.title,
      content,
      actions: [{ label: '关闭', kind: 'ghost' }]
    });
  }

  private sourceLabel(source: MemoryEntry['source']): string {
    switch (source) {
      case 'story':
        return '剧情';
      case 'event':
        return '事件';
      case 'manual':
        return '手动';
    }
  }

  private async createMemory(): Promise<void> {
    const titleResult = await promptDialog({
      title: '记录新记忆',
      label: '标题',
      placeholder: '用一句话概括这条记忆',
      validate: (value) => (value.trim().length === 0 ? '标题不能为空' : null)
    });
    if (!titleResult.ok) return;

    const contentResult = await promptDialog({
      title: '记录新记忆',
      label: '内容',
      multiline: true,
      placeholder: '写下当时的感受与经过',
      validate: (value) => (value.trim().length === 0 ? '内容不能为空' : null)
    });
    if (!contentResult.ok) return;

    await memoryStore.create({
      title: titleResult.value,
      content: contentResult.value,
      priority: 3,
      emotionalWeight: 50,
      tags: ['手动记录'],
      source: 'manual',
      linkedChapter: null
    });
  }

  private editMemory(memory: MemoryEntry): void {
    const form = el('div', { className: 'memory-edit-form' });

    const titleField = el('label', { className: 'dialog-field' });
    titleField.appendChild(el('span', { className: 'dialog-field-label', text: '标题' }));
    const titleInput = el('input', {
      className: 'dialog-input',
      attrs: { type: 'text', value: memory.title }
    }) as HTMLInputElement;
    titleField.appendChild(titleInput);

    const contentField = el('label', { className: 'dialog-field' });
    contentField.appendChild(el('span', { className: 'dialog-field-label', text: '内容' }));
    const contentArea = el('textarea', {
      className: 'dialog-input dialog-input--area',
      attrs: { rows: '5' },
      text: memory.content
    }) as HTMLTextAreaElement;
    contentField.appendChild(contentArea);

    const priorityField = el('label', { className: 'dialog-field' });
    priorityField.appendChild(el('span', { className: 'dialog-field-label', text: '优先级' }));
    const prioritySelect = el('select', { className: 'dialog-input' }) as HTMLSelectElement;
    for (const level of MEMORY_PRIORITY.LEVELS) {
      const option = el('option', {
        attrs: { value: String(level.level) },
        text: `${level.level} · ${level.label}（${level.description}）`
      });
      if (level.level === memory.priority) option.setAttribute('selected', 'selected');
      prioritySelect.appendChild(option);
    }
    priorityField.appendChild(prioritySelect);

    const tagsField = el('label', { className: 'dialog-field' });
    tagsField.appendChild(el('span', { className: 'dialog-field-label', text: '标签（逗号分隔）' }));
    const tagsInput = el('input', {
      className: 'dialog-input',
      attrs: { type: 'text', value: memory.tags.join(', ') }
    }) as HTMLInputElement;
    tagsField.appendChild(tagsInput);

    const errorNode = el('p', { className: 'dialog-error', text: '' });
    form.append(titleField, contentField, priorityField, tagsField, errorNode);

    openDialog({
      title: '修改记忆',
      content: form,
      actions: [
        {
          label: '保存修改',
          kind: 'primary',
          onClick: () => {
            const title = titleInput.value.trim();
            const content = contentArea.value.trim();
            if (title.length === 0 || content.length === 0) {
              errorNode.textContent = '标题与内容不能为空';
              return;
            }
            void memoryStore.update(memory.id, {
              title,
              content,
              priority: Number(prioritySelect.value),
              tags: tagsInput.value.split(',').map((tag) => tag.trim())
            });
          }
        },
        { label: '取消', kind: 'ghost' }
      ]
    });
  }

  private async adjustPriority(memory: MemoryEntry, delta: number): Promise<void> {
    const next = memory.priority + delta;
    if (next < MEMORY_PRIORITY.MIN || next > MEMORY_PRIORITY.MAX) return;
    await memoryStore.setPriority(memory.id, next);
  }

  private async deleteMemory(memory: MemoryEntry): Promise<void> {
    const confirmed = await confirmDialog({
      title: '删除记忆',
      message: `确定删除「${memory.title}」吗？删除后无法恢复。`,
      confirmLabel: '删除',
      cancelLabel: '保留',
      danger: true
    });
    if (!confirmed) return;
    await memoryStore.remove(memory.id);
  }

  dispose(): void {
    for (const off of this.unsubscribe) off();
    this.unsubscribe.length = 0;
    this.root?.remove();
    this.root = null;
    this.list = null;
    this.searchInput = null;
    this.countNode = null;
  }
}
