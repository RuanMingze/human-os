import { el } from './components';

export type DialogActionKind = 'primary' | 'danger' | 'ghost';

export interface DialogAction {
  label: string;
  kind: DialogActionKind;
  onClick?: () => void;
}

export interface OpenDialogOptions {
  title: string;
  content: Node;
  actions: DialogAction[];
  /** 是否允许点击遮罩或 Esc 关闭，默认 true */
  dismissible?: boolean;
  /** 对话框被关闭（含遮罩/Esc/×）时回调 */
  onClose?: () => void;
}

export interface DialogHandle {
  close: () => void;
}

let activeDialog: DialogHandle | null = null;

/**
 * 自绘模态对话框系统。
 * 全项目禁止使用浏览器原生 alert / confirm / prompt，所有阻断式交互统一走这里。
 */
export function openDialog(options: OpenDialogOptions): DialogHandle {
  closeActiveDialog();

  const dismissible = options.dismissible ?? true;
  let settled = false;

  const backdrop = el('div', { className: 'dialog-backdrop' });
  const panel = el('div', { className: 'dialog-panel', attrs: { role: 'dialog', 'aria-modal': 'true' } });
  const header = el('div', { className: 'dialog-header' });
  const titleNode = el('h2', { className: 'dialog-title', text: options.title });
  const closeButton = el('button', {
    className: 'dialog-close',
    text: '×',
    attrs: { 'aria-label': '关闭对话框' },
    onClick: () => handleClose()
  });
  header.append(titleNode, closeButton);

  const body = el('div', { className: 'dialog-body' });
  body.appendChild(options.content);

  const footer = el('div', { className: 'dialog-footer' });
  const actionButtons = options.actions.map((action) => {
    const button = el('button', {
      className: `dialog-action dialog-action--${action.kind}`,
      text: action.label,
      onClick: () => {
        action.onClick?.();
        handleClose();
      }
    });
    footer.appendChild(button);
    return button;
  });

  panel.append(header, body, footer);
  backdrop.appendChild(panel);
  document.body.appendChild(backdrop);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && dismissible) handleClose();
  };
  backdrop.addEventListener('keydown', onKeyDown);
  backdrop.addEventListener('mousedown', (event) => {
    if (dismissible && event.target === backdrop) handleClose();
  });

  function handleClose(): void {
    if (settled) return;
    settled = true;
    backdrop.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    activeDialog = null;
    options.onClose?.();
  }

  activeDialog = { close: handleClose };
  /** 延迟到当前按键事件循环之外再聚焦，避免上一次提交按键被聚焦按钮的 Enter 激活重复触发 */
  window.setTimeout(() => {
    if (!settled) actionButtons[0]?.focus();
  }, 0);
  return activeDialog;
}

function closeActiveDialog(): void {
  activeDialog?.close();
  activeDialog = null;
}

/** 确认对话框：解析为 boolean */
export function confirmDialog(options: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    const content = el('p', { className: 'dialog-message', text: options.message });
    openDialog({
      title: options.title,
      content,
      dismissible: true,
      onClose: () => resolve(false),
      actions: [
        {
          label: options.confirmLabel ?? '确认',
          kind: options.danger ? 'danger' : 'primary',
          onClick: () => resolve(true)
        },
        {
          label: options.cancelLabel ?? '取消',
          kind: 'ghost',
          onClick: () => resolve(false)
        }
      ]
    });
  });
}

export interface PromptResult {
  ok: boolean;
  value: string;
}

/** 文本输入对话框：支持校验；取消或关闭时 ok=false */
export function promptDialog(options: {
  title: string;
  label: string;
  initialValue?: string;
  placeholder?: string;
  multiline?: boolean;
  validate?: (value: string) => string | null;
  confirmLabel?: string;
}): Promise<PromptResult> {
  return new Promise((resolve) => {
    const field = el('label', { className: 'dialog-field' });
    const fieldLabel = el('span', { className: 'dialog-field-label', text: options.label });
    const input = options.multiline
      ? el('textarea', {
          className: 'dialog-input dialog-input--area',
          attrs: { rows: '5', placeholder: options.placeholder ?? '' },
          text: options.initialValue ?? ''
        })
      : el('input', {
          className: 'dialog-input',
          attrs: { type: 'text', placeholder: options.placeholder ?? '', value: options.initialValue ?? '' }
        });
    const errorNode = el('p', { className: 'dialog-error', text: '' });
    field.append(fieldLabel, input, errorNode);

    const submit = () => {
      const value = input instanceof HTMLTextAreaElement ? input.value : (input as HTMLInputElement).value;
      const validationError = options.validate ? options.validate(value) : null;
      if (validationError) {
        errorNode.textContent = validationError;
        return;
      }
      resolve({ ok: true, value });
      dialog.close();
    };

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && !(input instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        submit();
      }
    };
    input.addEventListener('keydown', handleKey as EventListener);

    const dialog = openDialog({
      title: options.title,
      content: field,
      dismissible: true,
      onClose: () => resolve({ ok: false, value: '' }),
      actions: [
        { label: options.confirmLabel ?? '保存', kind: 'primary', onClick: submit },
        { label: '取消', kind: 'ghost', onClick: () => resolve({ ok: false, value: '' }) }
      ]
    });

    input.focus();
  });
}
