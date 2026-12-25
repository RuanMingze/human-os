import { el } from '@/ui/components';
import { bus } from '@/core/event-bus';
import { lifecycle } from '@/core/lifecycle';
import { memoryStore } from '@/apps/memory-store';
import { storyEngine } from '@/story/engine';
import type { RandomEvent, StoryChoice, StoryNode } from '@/core/types';

/**
 * 剧情面板：在桌面右下呈现当前节点的旁白与分支选项。
 * 分支可用性由剧情引擎结合记忆与体征校验；不可用选项禁用并说明原因。
 */
export class StoryPanel {
  private readonly container: HTMLElement;
  private root: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private errorNode: HTMLElement | null = null;
  private renderToken = 0;
  private unsubscribe: Array<() => void> = [];

  constructor(container: HTMLElement) {
    this.container = container;
  }

  mount(): void {
    const root = el('aside', { className: 'story-panel' });
    const titleBar = el('div', { className: 'story-panel-titlebar' });
    const title = el('span', { className: 'story-panel-title', text: '当下' });
    const collapseButton = el('button', {
      className: 'window-close',
      text: '–',
      attrs: { 'aria-label': '折叠剧情面板' },
      onClick: () => this.toggleCollapsed()
    });
    titleBar.append(title, collapseButton);

    const body = el('div', { className: 'story-panel-body' });
    const actionList = el('div', { className: 'story-choices' });
    const errorNode = el('p', { className: 'dialog-error', text: '' });
    body.append(actionList, errorNode);

    root.append(titleBar, body);
    this.container.appendChild(root);

    this.root = root;
    this.body = body;
    this.errorNode = errorNode;

    this.unsubscribe.push(bus.on('story:advanced', ({ node }) => void this.render(node)));
    this.unsubscribe.push(bus.on('event:triggered', ({ event }) => void this.renderEvent(event)));

    const current = storyEngine.current;
    if (current) void this.render(current);
  }

  private async render(node: StoryNode): Promise<void> {
    if (!this.body) return;
    const token = ++this.renderToken;

    this.body.innerHTML = '';
    const actionList = el('div', { className: 'story-choices' });
    const errorNode = el('p', { className: 'dialog-error', text: '' });
    this.errorNode = errorNode;

    const heading = el('h3', { className: 'story-node-title', text: node.title });
    this.body.appendChild(heading);
    for (const paragraph of node.narration) {
      this.body.appendChild(el('p', { className: 'story-narration', text: paragraph }));
    }
    this.body.append(actionList, errorNode);

    const choices: StoryChoice[] = [...node.choices];
    if (node.resumeNext) {
      const resumeChoice: StoryChoice = {
        label: node.resumeLabel ?? '继续生活',
        next: node.resumeNext
      };
      if (node.resumeCondition) resumeChoice.conditions = [node.resumeCondition];
      choices.push(resumeChoice);
    }

    if (choices.length === 0) {
      const hint = el('p', { className: 'story-hint', text: '当前没有分支可选。通过终端调整身体状态，或继续经历新的事件。' });
      actionList.appendChild(hint);
      return;
    }

    const profile = lifecycle.snapshot();
    if (!profile) return;
    const memories = await memoryStore.list();
    if (token !== this.renderToken) return;

    for (const choice of choices) {
      const button = el('button', {
        className: 'button button--ghost story-choice',
        text: choice.label
      });
      const reason = el('span', { className: 'story-choice-reason', text: '' });
      const wrapper = el('div', { className: 'story-choice-wrapper' });

      const validate = storyEngine.validateChoice(choice, memories, profile.vitals);
      if (!validate.allowed) {
        button.disabled = true;
        reason.textContent = validate.reason ?? '';
      }
      button.addEventListener('click', () => void this.choose(choice, button, reason));
      wrapper.append(button, reason);
      actionList.appendChild(wrapper);
    }
  }

  private async renderEvent(event: RandomEvent): Promise<void> {
    if (!this.body) return;
    const token = ++this.renderToken;

    this.body.innerHTML = '';
    const heading = el('h3', { className: 'story-node-title', text: event.title });
    this.body.appendChild(heading);
    for (const paragraph of event.narration) {
      this.body.appendChild(el('p', { className: 'story-narration', text: paragraph }));
    }
    const actionList = el('div', { className: 'story-choices' });
    const hint = el('p', { className: 'story-hint', text: '该事件已记入记忆，体征与库存随之更新。' });
    actionList.appendChild(hint);
    this.body.appendChild(actionList);
    if (token !== this.renderToken) return;
  }

  private async choose(choice: StoryChoice, button: HTMLButtonElement, reason: HTMLElement): Promise<void> {
    if (!this.errorNode) return;
    button.disabled = true;
    reason.textContent = '';
    try {
      await storyEngine.choose(choice);
      this.errorNode.textContent = '';
    } catch (error) {
      button.disabled = false;
      reason.textContent = error instanceof Error ? error.message : '选择失败';
    }
  }

  private toggleCollapsed(): void {
    this.root?.classList.toggle('story-panel--collapsed');
  }

  dispose(): void {
    for (const off of this.unsubscribe) off();
    this.unsubscribe.length = 0;
    this.root?.remove();
    this.root = null;
  }
}
