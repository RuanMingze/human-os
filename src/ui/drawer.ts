import { el } from './components';

export interface DrawerOptions {
  title: string;
  content: Node;
  /** 抽屉宽度（CSS 长度），默认 340px */
  width?: string;
  onClose?: () => void;
}

export interface DrawerHandle {
  close: () => void;
}

let activeDrawer: DrawerHandle | null = null;

/**
 * 侧边抽屉面板：用于库存、备份等次级信息面板。
 * 抽屉从右侧滑入，点击遮罩或 Esc 关闭；与模态对话框相互独立。
 */
export function openDrawer(options: DrawerOptions): DrawerHandle {
  closeActiveDrawer();

  let settled = false;

  const backdrop = el('div', { className: 'drawer-backdrop' });
  const panel = el('aside', {
    className: 'drawer-panel',
    attrs: { role: 'dialog', 'aria-modal': 'false', 'aria-label': options.title }
  });
  panel.style.width = options.width ?? '340px';

  const header = el('div', { className: 'drawer-header' });
  const titleNode = el('h2', { className: 'drawer-title', text: options.title });
  const closeButton = el('button', {
    className: 'dialog-close',
    text: '×',
    attrs: { 'aria-label': '关闭抽屉' },
    onClick: () => handleClose()
  });
  header.append(titleNode, closeButton);

  const body = el('div', { className: 'drawer-body' });
  body.appendChild(options.content);

  panel.append(header, body);
  backdrop.appendChild(panel);
  document.body.appendChild(backdrop);

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') handleClose();
  };
  window.addEventListener('keydown', onKeyDown);
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop) handleClose();
  });

  function handleClose(): void {
    if (settled) return;
    settled = true;
    window.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    activeDrawer = null;
    options.onClose?.();
  }

  activeDrawer = { close: handleClose };
  return activeDrawer;
}

function closeActiveDrawer(): void {
  activeDrawer?.close();
  activeDrawer = null;
}
