import { el } from './components';

/**
 * 启动日志序列。出生流程只播放一次；恢复运行时不重复完整自检。
 */
export class BootSequence {
  private readonly root: HTMLElement;
  private container: HTMLElement | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  /** 逐行打印启动日志，返回全部行渲染完成的时机 */
  async run(lines: string[], stepMs: number): Promise<void> {
    const overlay = el('div', { className: 'boot-overlay' });
    this.container = el('div', { className: 'boot-log' });
    overlay.appendChild(this.container);
    this.root.appendChild(overlay);

    for (const line of lines) {
      const row = el('div', { className: 'boot-line', text: line });
      this.container.appendChild(row);
      await new Promise((resolve) => window.setTimeout(resolve, stepMs));
    }
    await new Promise((resolve) => window.setTimeout(resolve, 400));
    overlay.remove();
  }

  /** 恢复运行的简短提示，不重复出生自检 */
  async runResume(message: string): Promise<void> {
    const overlay = el('div', { className: 'boot-overlay boot-overlay--resume' });
    const line = el('div', { className: 'boot-line', text: message });
    overlay.appendChild(line);
    this.root.appendChild(overlay);
    await new Promise((resolve) => window.setTimeout(resolve, 600));
    overlay.remove();
  }
}
