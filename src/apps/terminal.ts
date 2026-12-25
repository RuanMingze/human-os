import { el } from '@/ui/components';
import { confirmDialog } from '@/ui/dialog';
import { lifecycle } from '@/core/lifecycle';
import { memoryStore } from './memory-store';
import { backupService } from './backup';
import { storyEngine } from '@/story/engine';
import { formatClock } from '@/core/utils';
import { toast } from '@/ui/toast';
import type { MemoryEntry } from '@/core/types';

export interface TerminalHooks {
  onOpenMemoryManager: () => void;
  onOpenInventory: () => void;
  onSleepComplete: () => void;
  /** 用户主动收起终端；桌面上可以再从应用图标重新展开 */
  onRequestClose: () => void;
}

type OutputKind = 'stdout' | 'system' | 'error' | 'success' | 'command' | 'muted';

interface TerminalLine {
  kind: OutputKind;
  text: string;
}

/**
 * 超级终端：桌面上唯一的应用，用于读取与管理身体状态、访问记忆管理器、执行睡眠与关机。
 * 指令全部在本地解析，不发起任何外部网络请求。
 */
export class TerminalApp {
  private readonly hooks: TerminalHooks;
  private root: HTMLElement | null = null;
  private output: HTMLElement | null = null;
  private input: HTMLInputElement | null = null;
  private readonly history: string[] = [];
  private historyIndex = -1;
  private busy = false;

  constructor(hooks: TerminalHooks) {
    this.hooks = hooks;
  }

  mount(container: HTMLElement): void {
    const root = el('div', { className: 'terminal' });
    const titleBar = el('div', { className: 'terminal-titlebar' });
    const title = el('span', { className: 'terminal-title', text: '超级终端 — bodyctl' });
    const statusDot = el('span', { className: 'terminal-status-dot', dataset: { state: 'active' } });
    const closeButton = el('button', {
      className: 'terminal-close',
      text: '×',
      attrs: { type: 'button', 'aria-label': '收起终端' },
      onClick: () => this.hooks.onRequestClose()
    });
    titleBar.append(statusDot, title, closeButton);

    const output = el('div', { className: 'terminal-output', attrs: { role: 'log' } });
    const inputRow = el('div', { className: 'terminal-input-row' });
    const prompt = el('span', { className: 'terminal-prompt', text: 'body@human:~$' });
    const input = el('input', {
      className: 'terminal-input',
      attrs: { type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: '键入 help 查看指令' },
      onKeyDown: (event) => this.handleKeyDown(event)
    }) as HTMLInputElement;
    inputRow.append(prompt, input);

    root.append(titleBar, output, inputRow);
    container.appendChild(root);

    this.root = root;
    this.output = output;
    this.input = input;

    this.printBanner();
  }

  /** 展开终端；移动端全屏使用时靠它从图标重新唤出 */
  show(): void {
    if (!this.root) return;
    delete this.root.dataset.hidden;
  }

  /** 收起终端：只隐藏窗口，进程与输出历史都保留 */
  hide(): void {
    if (!this.root) return;
    this.root.dataset.hidden = 'true';
  }

  isHidden(): boolean {
    return this.root?.dataset.hidden === 'true';
  }

  /** 侧栏停靠：记忆管理器等副窗口打开时，终端让出屏幕中区 */
  setDocked(docked: boolean): void {
    if (!this.root) return;
    this.root.classList.toggle('terminal--docked', docked);
  }

  private printBanner(): void {
    this.println('人类OS 身体控制终端已接通。', 'system');
    this.println('输入 help 查看可用指令。', 'muted');
  }

  private println(text: string, kind: OutputKind = 'stdout'): void {
    if (!this.output) return;
    const line = el('div', { className: `terminal-line terminal-line--${kind}`, text: text });
    this.output.appendChild(line);
    this.scrollToEnd();
  }

  private printLines(lines: TerminalLine[]): void {
    for (const line of lines) {
      this.println(line.text, line.kind);
    }
  }

  private scrollToEnd(): void {
    if (this.output) this.output.scrollTop = this.output.scrollHeight;
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (!this.input) return;
    if (event.key === 'Enter') {
      const raw = this.input.value.trim();
      if (raw.length === 0) return;
      this.history.push(raw);
      this.historyIndex = this.history.length;
      this.println(`body@human:~$ ${raw}`, 'command');
      this.input.value = '';
      void this.dispatch(raw);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (this.historyIndex > 0) {
        this.historyIndex -= 1;
        this.input.value = this.history[this.historyIndex] ?? '';
      }
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (this.historyIndex < this.history.length - 1) {
        this.historyIndex += 1;
        this.input.value = this.history[this.historyIndex] ?? '';
      } else {
        this.historyIndex = this.history.length;
        this.input.value = '';
      }
    }
  }

  private async dispatch(raw: string): Promise<void> {
    if (this.busy) {
      this.println('终端正在处理上一条指令，请稍候。', 'error');
      return;
    }
    const [command, ...args] = raw.split(/\s+/);
    const argumentText = args.join(' ');

    try {
      switch (command) {
        case 'help':
          this.printHelp();
          break;
        case 'status':
        case 'vitals':
          this.printVitals();
          break;
        case 'chapter':
          this.printChapter();
          break;
        case 'memories':
        case 'memory':
        case 'open-memories':
          this.hooks.onOpenMemoryManager();
          this.println('记忆管理器已打开。', 'success');
          break;
        case 'inventory':
        case 'items':
          this.hooks.onOpenInventory();
          this.println('库存抽屉已打开。', 'success');
          break;
        case 'record':
          await this.recordMemory(argumentText);
          break;
        case 'backup':
        case 'export':
          await this.exportBackup();
          break;
        case 'import':
          await this.importBackup();
          break;
        case 'sleep':
          await this.runSleep();
          break;
        case 'shutdown':
          await this.runShutdown();
          break;
        case 'clear':
          if (this.output) this.output.innerHTML = '';
          break;
        default:
          this.println(`未识别的指令：${command}。输入 help 查看指令列表。`, 'error');
      }
    } catch (error) {
      this.println(error instanceof Error ? error.message : '指令执行失败', 'error');
    }
  }

  private printHelp(): void {
    const help: TerminalLine[] = [
      { kind: 'system', text: '可用指令：' },
      { kind: 'stdout', text: '  status            读取当前身体体征读数' },
      { kind: 'stdout', text: '  chapter           查看当前剧情节点' },
      { kind: 'stdout', text: '  memories          打开记忆管理器' },
      { kind: 'stdout', text: '  inventory         打开持有物品库存' },
      { kind: 'stdout', text: '  record <内容>     把当前想法记为一条手动记忆' },
      { kind: 'stdout', text: '  backup            导出当前一生档案为 JSON 文件' },
      { kind: 'stdout', text: '  import            从 JSON 备份文件导入档案' },
      { kind: 'stdout', text: '  sleep             进入睡眠，推进时间并整理记忆' },
      { kind: 'stdout', text: '  shutdown          关机（终局，不可恢复）' },
      { kind: 'stdout', text: '  clear             清空终端输出' }
    ];
    this.printLines(help);
  }

  private printVitals(): void {
    const profile = lifecycle.snapshot();
    if (!profile) {
      this.println('生命档案尚未建立。', 'error');
      return;
    }
    const v = profile.vitals;
    const lines: TerminalLine[] = [
      { kind: 'system', text: `体征读数（第 ${profile.playDays} 日，时钟 ${formatClock(profile.internalClockSeconds)}）：` },
      { kind: 'stdout', text: `  精力     ${this.bar(v.energy)} ${Math.round(v.energy)}` },
      { kind: 'stdout', text: `  情绪     ${this.bar(v.mood)} ${Math.round(v.mood)}` },
      { kind: 'stdout', text: `  饥饿     ${this.bar(v.hunger)} ${Math.round(v.hunger)}` },
      { kind: 'stdout', text: `  社交需求 ${this.bar(v.social)} ${Math.round(v.social)}` },
      { kind: 'stdout', text: `  健康     ${this.bar(v.health)} ${Math.round(v.health)}` }
    ];
    this.printLines(lines);
  }

  private bar(value: number): string {
    const filled = Math.round(value / 10);
    return '█'.repeat(filled) + '░'.repeat(10 - filled);
  }

  private printChapter(): void {
    const node = storyEngine.current;
    if (!node) {
      this.println('当前没有进行中的剧情节点。', 'muted');
      return;
    }
    this.println(`当前章节：${node.title}（${node.id}）`, 'system');
    for (const line of node.narration) {
      this.println(line, 'stdout');
    }
  }

  private async recordMemory(text: string): Promise<void> {
    if (text.length === 0) {
      this.println('用法：record <要记录的内容>', 'error');
      return;
    }
    const memory: MemoryEntry = await memoryStore.create({
      title: text.length > 24 ? `${text.slice(0, 24)}…` : text,
      content: text,
      priority: 3,
      emotionalWeight: 50,
      tags: ['手动记录'],
      source: 'manual',
      linkedChapter: storyEngine.current?.id ?? null
    });
    this.println(`已记录：${memory.title}（优先级 ${memory.priority}）`, 'success');
  }

  private async exportBackup(): Promise<void> {
    const summary = await backupService.exportToFile();
    this.println(
      `备份已导出：第 ${summary.playDays} 日 · ${summary.memoryCount} 条记忆 · ${summary.itemCount} 件物品 · ${summary.archivedCount} 条终局归档。`,
      'success'
    );
    toast('备份文件已开始下载', 'success');
  }

  private importBackup(): Promise<void> {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.style.display = 'none';

      const handleChange = (): void => {
        const file = input.files?.[0];
        input.remove();
        if (!file) {
          this.println('未选择备份文件。', 'muted');
          resolve();
          return;
        }
        void (async () => {
          try {
            const summary = await backupService.importFromFile(file);
            this.println(
              `导入完成：第 ${summary.playDays} 日 · ${summary.memoryCount} 条记忆 · ${summary.itemCount} 件物品。即将重新加载以恢复档案。`,
              'success'
            );
            toast('档案已导入，正在重新加载', 'success');
            window.setTimeout(() => window.location.reload(), 900);
          } catch (error) {
            this.println(error instanceof Error ? error.message : '导入失败', 'error');
          } finally {
            resolve();
          }
        })();
      };

      input.addEventListener('change', handleChange);
      document.body.appendChild(input);
      input.click();
    });
  }

  private async runSleep(): Promise<void> {
    const profile = lifecycle.snapshot();
    if (!profile) return;
    if (profile.status !== 'active') {
      this.println('当前状态不允许进入睡眠。', 'error');
      return;
    }
    const confirmed = await confirmDialog({
      title: '进入睡眠',
      message: '睡眠会推进一段时间，恢复精力，并整理低优先级记忆。确定现在入睡吗？',
      confirmLabel: '入睡',
      cancelLabel: '再等等'
    });
    if (!confirmed) {
      this.println('已取消睡眠。', 'muted');
      return;
    }

    this.busy = true;
    this.println('意识逐渐模糊……', 'system');
    await lifecycle.enterSleep();

    const consolidated = await memoryStore.consolidate();
    await lifecycle.exitSleep();

    this.println(`睡眠结束。整理了 ${consolidated} 条记忆的情绪权重。`, 'success');
    this.busy = false;
    this.hooks.onSleepComplete();
    this.printVitals();
  }

  private async runShutdown(): Promise<void> {
    const confirmed = await confirmDialog({
      title: '关机（终局）',
      message: '关机即终局：身体停止运行，当前生命不可恢复。确定要关机吗？',
      confirmLabel: '确认关机',
      cancelLabel: '取消',
      danger: true
    });
    if (!confirmed) {
      this.println('已取消关机。', 'muted');
      return;
    }
    this.busy = true;
    this.println('正在保存一生档案……', 'system');
    await lifecycle.die('主动关机');
    this.busy = false;
  }

  focus(): void {
    this.show();
    this.input?.focus();
  }

  /** 移动端不自动聚焦：软键盘会在打开终端的瞬间盖住整个画面，改为点击输入行再聚焦 */
  focusIfPointerFine(): void {
    this.show();
    if (window.matchMedia('(pointer: fine)').matches) {
      this.input?.focus();
    }
  }
}
