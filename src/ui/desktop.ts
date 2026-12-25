import { el } from './components';
import { ViewScene } from '@/sim/view-scene';
import { TerminalApp } from '@/apps/terminal';
import { MemoryManagerApp } from '@/apps/memory-manager';
import { StoryPanel } from '@/apps/story-panel';
import { InventoryPanel } from '@/apps/inventory-panel';
import { inventoryStore } from '@/apps/inventory-store';
import { lifecycle } from '@/core/lifecycle';
import { bus } from '@/core/event-bus';
import { storage } from '@/core/storage';
import { confirmDialog, openDialog } from './dialog';
import { ToastHost, toast } from './toast';
import { TouchControls } from './touch-input';
import { eventScheduler } from '@/story/event-scheduler';
import { PICKABLE_PROPS } from '@/config/constants';
import { formatClock } from '@/core/utils';
import type { DeathRecord, Vitals } from '@/core/types';

export interface DesktopHooks {
  onRebirth: () => void;
}

/**
 * 桌面协调层：壁纸视野、顶栏状态、唯一应用入口、窗口层与终局覆盖层。
 * 主循环在此驱动时钟推进与 3D 渲染。
 */
export class Desktop {
  private readonly root: HTMLElement;
  private readonly hooks: DesktopHooks;
  private wallpaper: HTMLElement | null = null;
  private scene: ViewScene | null = null;
  private terminal: TerminalApp | null = null;
  private memoryManager: MemoryManagerApp | null = null;
  private storyPanel: StoryPanel | null = null;
  private inventoryPanel: InventoryPanel | null = null;
  private toastHost: ToastHost | null = null;
  private windowLayer: HTMLElement | null = null;
  private clockNode: HTMLElement | null = null;
  private statusNode: HTMLElement | null = null;
  private vitalStrip: HTMLElement | null = null;
  private deathOverlay: HTMLElement | null = null;
  private touchControls: TouchControls | null = null;
  /** 粗指针设备：触控摇杆、全屏窗口与软键盘策略都以此为准 */
  private readonly pointerCoarse =
    window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  private readonly unsubscribers: Array<() => void> = [];
  private rafId = 0;
  /** 本场景内已入库的道具种类，防止异步落库期间重复拾取 */
  private readonly pickedKinds = new Set<string>();
  private lastTimestamp = 0;
  private uiRefreshAccumulator = 0;
  private flushAccumulator = 0;
  private running = false;

  constructor(root: HTMLElement, hooks: DesktopHooks) {
    this.root = root;
    this.hooks = hooks;
  }

  async mount(): Promise<void> {
    this.buildLayout();

    this.toastHost = new ToastHost();
    this.toastHost.mount();

    this.scene = new ViewScene(this.wallpaper as HTMLElement, {
      onPickup: (kind) => void this.handlePickup(kind)
    });
    await this.scene.init();

    if (this.pointerCoarse) {
      this.touchControls = new TouchControls({
        surface: this.wallpaper as HTMLElement,
        onIntent: (intent) => this.scene?.setWalkIntent(intent)
      });
      this.touchControls.attach();
    }

    if (this.windowLayer) {
      this.storyPanel = new StoryPanel(this.windowLayer);
      this.storyPanel.mount();
    }

    this.unsubscribers.push(bus.on('vitals:changed', ({ vitals }) => this.renderVitals(vitals)));
    this.unsubscribers.push(bus.on('lifecycle:change', ({ status }) => this.renderStatus(status)));
    this.unsubscribers.push(bus.on('death:occurred', ({ record }) => this.showDeath(record)));
    this.unsubscribers.push(bus.on('event:triggered', ({ event }) => {
      toast(event.title, 'info');
    }));

    const profile = lifecycle.snapshot();
    if (profile) {
      this.renderVitals(profile.vitals);
      this.renderStatus(profile.status);
    }
  }

  private buildLayout(): void {
    this.root.classList.add('desktop');
    if (this.pointerCoarse) {
      this.root.classList.add('desktop--touch');
    }

    this.wallpaper = el('div', { className: 'desktop-wallpaper' });
    this.windowLayer = el('div', { className: 'window-layer' });

    const topbar = el('div', { className: 'topbar' });
    this.clockNode = el('div', { className: 'topbar-clock', text: '' });
    this.statusNode = el('div', { className: 'topbar-status', text: '' });
    this.vitalStrip = el('div', { className: 'topbar-vitals' });
    topbar.append(this.clockNode, this.vitalStrip, this.statusNode);

    const iconDock = el('div', { className: 'icon-dock' });
    const terminalIcon = el('button', {
      className: 'app-icon',
      attrs: { type: 'button', 'aria-label': '打开超级终端' },
      onClick: () => this.openTerminal()
    });
    const iconGlyph = el('span', { className: 'app-icon-glyph', text: '>_' });
    const iconLabel = el('span', { className: 'app-icon-label', text: '超级终端' });
    terminalIcon.append(iconGlyph, iconLabel);
    iconDock.appendChild(terminalIcon);

    this.deathOverlay = el('div', { className: 'death-overlay', dataset: { visible: 'false' } });

    this.root.append(this.wallpaper, topbar, iconDock, this.windowLayer, this.deathOverlay);
  }

  private openTerminal(): void {
    if (!this.windowLayer) return;
    if (!this.terminal) {
      this.terminal = new TerminalApp({
        onOpenMemoryManager: () => this.openMemoryManager(),
        onOpenInventory: () => this.openInventory(),
        onSleepComplete: () => this.renderTopbar(),
        onRequestClose: () => this.closeTerminal()
      });
      this.terminal.mount(this.windowLayer);
    }
    // 触控设备不自动聚焦输入框：软键盘会在打开窗口的同一帧弹起，把视野整个盖住
    this.terminal.focusIfPointerFine();
  }

  /** 收起终端窗口：保留实例与输出历史，图标可再次唤出 */
  private closeTerminal(): void {
    this.terminal?.hide();
    this.scene?.setWalkIntent(null);
  }

  private openMemoryManager(): void {
    if (!this.windowLayer) return;
    if (this.memoryManager) {
      this.memoryManager.dispose();
    }
    this.memoryManager = new MemoryManagerApp({
      onClose: () => {
        this.memoryManager?.dispose();
        this.memoryManager = null;
        this.terminal?.setDocked(false);
        this.root.classList.remove('desktop--docked');
      }
    });
    this.terminal?.setDocked(true);
    this.root.classList.add('desktop--docked');
    this.memoryManager.mount(this.windowLayer);
  }

  private openInventory(): void {
    this.inventoryPanel = new InventoryPanel();
    void this.inventoryPanel.open();
  }

  private async handlePickup(kind: string): Promise<void> {
    const config = PICKABLE_PROPS.find((entry) => entry.kind === kind);
    if (!config) return;
    // 同一件道具在一生中只入库一次：场景侧的待拾取窗口是毫秒级的，
    // 落库是异步的，低帧率下两者之间可能跨过若干帧，这里再做一次按 kind 的硬去重
    if (this.pickedKinds.has(kind)) return;
    this.pickedKinds.add(kind);
    const { item, duplicated } = await inventoryStore.add({
      kind: config.kind,
      title: config.title,
      description: config.description,
      assetId: config.assetId
    });
    this.scene?.markCollected(kind);
    if (!duplicated) {
      toast(`获得物品：${item.title}`, 'success');
    }
  }

  private renderVitals(vitals: Vitals): void {
    if (!this.vitalStrip) return;
    this.vitalStrip.innerHTML = '';
    const entries: Array<[string, number]> = [
      ['精力', vitals.energy],
      ['情绪', vitals.mood],
      ['饥饿', vitals.hunger],
      ['社交', vitals.social],
      ['健康', vitals.health]
    ];
    for (const [label, value] of entries) {
      const item = el('div', { className: 'vital-item' });
      const name = el('span', { className: 'vital-name', text: label });
      const track = el('span', { className: 'vital-track' });
      const fill = el('span', {
        className: `vital-fill ${this.vitalTone(value)}`,
        attrs: { style: `width:${Math.round(value)}%` }
      });
      track.appendChild(fill);
      item.append(name, track);
      this.vitalStrip?.appendChild(item);
    }
    this.scene?.applyVitals(vitals);
  }

  private vitalTone(value: number): string {
    if (value <= 25) return 'vital-fill--low';
    if (value <= 55) return 'vital-fill--mid';
    return 'vital-fill--high';
  }

  private renderStatus(status: string): void {
    if (!this.statusNode) return;
    const labelMap: Record<string, string> = {
      born: '出生',
      active: '清醒',
      sleeping: '睡眠中',
      dead: '终局'
    };
    this.statusNode.textContent = labelMap[status] ?? status;
    this.statusNode.dataset.status = status;
  }

  private renderTopbar(): void {
    const profile = lifecycle.snapshot();
    if (!profile || !this.clockNode) return;
    this.clockNode.textContent = `第 ${profile.playDays} 日 · ${formatClock(profile.internalClockSeconds)}`;
  }

  startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = performance.now();
    const loop = (timestamp: number) => {
      if (!this.running) return;
      const delta = Math.min((timestamp - this.lastTimestamp) / 1000, 0.5);
      this.lastTimestamp = timestamp;

      void lifecycle.tick(delta);
      void eventScheduler.update(delta);
      this.scene?.render(delta);

      this.flushAccumulator += delta;
      if (this.flushAccumulator >= 2) {
        this.flushAccumulator = 0;
        void lifecycle.flush();
      }

      this.uiRefreshAccumulator += delta;
      if (this.uiRefreshAccumulator >= 0.5) {
        this.uiRefreshAccumulator = 0;
        this.renderTopbar();
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private showDeath(record: DeathRecord): void {
    if (!this.deathOverlay) return;
    this.deathOverlay.innerHTML = '';

    const panel = el('div', { className: 'death-panel' });
    const heading = el('h2', { className: 'death-heading', text: '系统关机' });
    const cause = el('p', { className: 'death-cause', text: record.cause });
    const summary = el('p', { className: 'death-summary', text: record.summary });
    const epitaph = el('blockquote', { className: 'death-epitaph', text: record.epitaph });

    const actions = el('div', { className: 'death-actions' });
    const archiveButton = el('button', {
      className: 'button button--ghost',
      text: '查看一生档案',
      onClick: () => this.showDeathArchive()
    });
    const rebirthButton = el('button', {
      className: 'button button--primary',
      text: '开启新的一生',
      onClick: () => this.confirmRebirth()
    });
    actions.append(archiveButton, rebirthButton);

    panel.append(heading, cause, summary, epitaph, actions);
    this.deathOverlay.appendChild(panel);
    this.deathOverlay.dataset.visible = 'true';
  }

  private async showDeathArchive(): Promise<void> {
    const archive = await storage.listDeathArchive();
    const content = el('div', { className: 'death-archive' });
    if (archive.length === 0) {
      content.appendChild(el('p', { className: 'dialog-message', text: '暂无归档记录。' }));
    }
    for (const entry of archive) {
      const item = el('div', { className: 'death-archive-item' });
      item.appendChild(
        el('p', {
          className: 'dialog-message',
          text: `${new Date(entry.archivedAt).toLocaleString('zh-CN')} · ${entry.record.cause}`
        })
      );
      item.appendChild(el('p', { className: 'memory-detail-meta', text: entry.record.summary }));
      content.appendChild(item);
    }
    openDialog({ title: '终局档案', content, actions: [{ label: '关闭', kind: 'ghost' }] });
  }

  private async confirmRebirth(): Promise<void> {
    const confirmed = await confirmDialog({
      title: '开启新的一生',
      message: '当前生命档案与记忆将被清空并归档，随后开始新的一生。此操作不可撤销。',
      confirmLabel: '清空并开始',
      cancelLabel: '再看看',
      danger: true
    });
    if (!confirmed) return;
    await storage.resetCurrentLife();
    this.hooks.onRebirth();
  }

  dispose(): void {
    this.running = false;
    this.touchControls?.detach();
    this.touchControls = null;
    cancelAnimationFrame(this.rafId);
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.memoryManager?.dispose();
    this.storyPanel?.dispose();
    this.toastHost?.dispose();
    this.scene?.dispose();
    this.root.innerHTML = '';
  }
}
