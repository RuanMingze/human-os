import './ui/styles.css';
import { lifecycle } from '@/core/lifecycle';
import { Desktop } from '@/ui/desktop';
import { BootSequence } from '@/ui/boot';
import { storyEngine } from '@/story/engine';
import { mainStory } from '@/story/scripts/main-story';
import { eventScheduler } from '@/story/event-scheduler';
import { storage } from '@/core/storage';
import { memoryStore } from '@/apps/memory-store';
import { inventoryStore } from '@/apps/inventory-store';
import { physicsWorld } from '@/sim/physics-world';
import { confirmDialog, openDialog } from '@/ui/dialog';
import { bus } from '@/core/event-bus';

const BOOT_LINES: string[] = [
  'HumanOS BIOS v0.1 — 身体硬件自检',
  '[ OK ] 感知通道接入：视觉 / 听觉 / 触觉 / 嗅觉 / 味觉',
  '[ OK ] 循环系统标定：静息心率 72 bpm',
  '[ OK ] 神经系统链路：反射延迟 24 ms',
  '[ OK ] 记忆存储分区：可读写',
  '[ OK ] 生命档案：未发现历史记录',
  '初始化完成。此启动过程，一生只有一次。'
];

class AppController {
  private readonly root: HTMLElement;
  private desktop: Desktop | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  async start(): Promise<void> {
    await lifecycle.init();
    storyEngine.loadScript(mainStory);

    const profile = lifecycle.snapshot();

    if (!profile) {
      await this.runBirthFlow();
      return;
    }

    if (profile.status === 'dead') {
      await this.mountDesktop();
      await this.replayLatestDeath();
      return;
    }

    const boot = new BootSequence(this.root);
    await boot.runResume('恢复运行中……');
    await this.mountDesktop();
    if (storyEngine.hasNode(profile.currentChapter)) {
      await storyEngine.enter(profile.currentChapter);
    }
  }

  private async runBirthFlow(): Promise<void> {
    const boot = new BootSequence(this.root);
    await boot.run(BOOT_LINES, 180);
    await lifecycle.beginLife('opening-awake');
    await storyEngine.enter('opening-awake');
    await this.mountDesktop();
  }

  private async mountDesktop(): Promise<void> {
    this.desktop = new Desktop(this.root, { onRebirth: () => void this.rebirth() });
    await this.desktop.mount();
    this.desktop.startLoop();
  }

  private async replayLatestDeath(): Promise<void> {
    const archive = await storage.listDeathArchive();
    const sorted = archive.sort((a, b) => b.archivedAt - a.archivedAt);
    const latest = sorted[0];
    if (latest) {
      bus.emit('death:occurred', { record: latest.record });
    }
  }

  private async rebirth(): Promise<void> {
    this.desktop?.dispose();
    this.desktop = null;
    inventoryStore.reset();
    eventScheduler.reset();
    await this.runBirthFlow();
  }
}

function bootstrap(): void {
  const root = document.getElementById('app');
  if (!root) throw new Error('缺少 #app 根节点');
  const controller = new AppController(root);
  void controller.start();
}

if (import.meta.env.DEV) {
  (window as unknown as { __humanOS: unknown }).__humanOS = {
    storyEngine,
    lifecycle,
    memoryStore,
    physicsWorld,
    dialog: { confirmDialog, openDialog }
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
