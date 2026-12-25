import type { WalkIntent } from '@/sim/player-controller';

/**
 * 触控输入层：为第一人称视野提供「浮动摇杆」。
 *
 * 设计约束：
 * 1. 只在粗指针设备（触摸屏）上启用，鼠标点击画面不应产生位移，保持桌面端原有手感。
 * 2. 摇杆不是固定在某个角落，而是以按下的落点为圆心浮起，左拇指落在哪就从哪开始推，
 *    这样单手、双手、横握竖握都不需要先去对准一个固定按钮。
 * 3. 输出的是「方向 + 幅度」的意图向量，幅度决定步速，幅度小于死区视为站立不动，
 *    避免手指微抖导致人物小幅漂移。
 * 4. 与键盘共用同一套控制器输入通道，触控层不直接接触物理世界。
 */

export interface TouchControlsOptions {
  /** 接收指针事件的元素，通常是没有 UI 覆盖的视野容器 */
  surface: HTMLElement;
  /** 意图变化回调；手指离开或进入死区时回传 null 表示站立 */
  onIntent: (intent: WalkIntent | null) => void;
}

/** 摇杆底盘半径（像素），与 styles.css 的 .touch-stick 尺寸保持一致 */
const BASE_RADIUS = 74;
/** 摇杆头最大行程（像素），约为底盘半径的七成，留出边缘余量 */
const MAX_TRAVEL = 52;
/** 死区比例：低于该幅度视为站立，避免手指静止时的抖动被当成行走 */
const DEAD_ZONE = 0.2;
/** 松手后摇杆淡出延时（毫秒），与 CSS 过渡时间对齐 */
const RELEASE_HIDE_DELAY = 160;

export class TouchControls {
  private readonly surface: HTMLElement;
  private readonly onIntent: (intent: WalkIntent | null) => void;
  private readonly stick: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly hint: HTMLElement;
  private activePointerId: number | null = null;
  private originX = 0;
  private originY = 0;
  private lastIntent: WalkIntent | null = null;
  private hintDismissed = false;
  private hideTimer = 0;
  private attached = false;

  constructor(options: TouchControlsOptions) {
    this.surface = options.surface;
    this.onIntent = options.onIntent;

    this.stick = document.createElement('div');
    this.stick.className = 'touch-stick';
    this.stick.setAttribute('aria-hidden', 'true');

    const ring = document.createElement('div');
    ring.className = 'touch-stick-ring';
    this.knob = document.createElement('div');
    this.knob.className = 'touch-stick-knob';
    this.stick.append(ring, this.knob);

    this.hint = document.createElement('div');
    this.hint.className = 'touch-hint';
    this.hint.textContent = '按住画面任意位置拖动即可移动';
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    document.body.append(this.stick, this.hint);
    // pointerdown 必须是非 passive 才能阻止 iOS 的默认滚动与长按选择
    this.surface.addEventListener('pointerdown', this.handlePointerDown, { passive: false });
    window.addEventListener('pointermove', this.handlePointerMove, { passive: false });
    window.addEventListener('pointerup', this.handlePointerEnd);
    window.addEventListener('pointercancel', this.handlePointerEnd);
    window.addEventListener('blur', this.handleBlur);
    requestAnimationFrame(() => this.hint.classList.add('touch-hint--visible'));
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    this.surface.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerEnd);
    window.removeEventListener('pointercancel', this.handlePointerEnd);
    window.removeEventListener('blur', this.handleBlur);
    if (this.hideTimer !== 0) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = 0;
    }
    this.stick.remove();
    this.hint.remove();
    this.emit(null);
  }

  private handlePointerDown = (event: PointerEvent): void => {
    // 鼠标左键点击画面不接管：桌面端仍然只用键盘移动
    if (event.pointerType === 'mouse') return;
    if (this.activePointerId !== null) return;

    event.preventDefault();
    this.activePointerId = event.pointerId;
    this.originX = event.clientX;
    this.originY = event.clientY;

    if (this.hideTimer !== 0) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = 0;
    }
    this.stick.style.left = `${this.originX}px`;
    this.stick.style.top = `${this.originY}px`;
    this.stick.classList.add('touch-stick--active');
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.dismissHint();
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (this.activePointerId === null || event.pointerId !== this.activePointerId) return;
    event.preventDefault();

    const deltaX = event.clientX - this.originX;
    const deltaY = event.clientY - this.originY;
    const distance = Math.hypot(deltaX, deltaY);

    if (distance < 12) {
      // 手指刚按下还没成形时不产生位移，防止起手抖动
      this.knob.style.transform = 'translate(-50%, -50%)';
      this.emit(null);
      return;
    }

    const travel = Math.min(distance, MAX_TRAVEL);
    const directionX = deltaX / distance;
    const directionY = deltaY / distance;
    this.knob.style.transform =
      `translate(calc(-50% + ${directionX * travel}px), calc(-50% + ${directionY * travel}px))`;

    const magnitude = travel / MAX_TRAVEL;
    if (magnitude < DEAD_ZONE) {
      this.emit(null);
      return;
    }

    // 屏幕坐标 y 向下为正，前进对应屏幕上方，因此取反
    this.emit({
      forward: -directionY * magnitude,
      strafe: directionX * magnitude
    });
  };

  private handlePointerEnd = (event: PointerEvent): void => {
    if (this.activePointerId === null || event.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.stick.classList.remove('touch-stick--active');
    this.emit(null);
    if (this.hideTimer !== 0) window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => {
      this.hideTimer = 0;
      // 底盘在手指离开后已经淡出，这里清掉定位，避免下次按下时先闪一下旧位置
      this.stick.style.left = '-999px';
      this.stick.style.top = '-999px';
    }, RELEASE_HIDE_DELAY);
  };

  private handleBlur = (): void => {
    if (this.activePointerId === null) return;
    this.activePointerId = null;
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.stick.classList.remove('touch-stick--active');
    this.emit(null);
  };

  private dismissHint(): void {
    if (this.hintDismissed) return;
    this.hintDismissed = true;
    this.hint.classList.remove('touch-hint--visible');
    window.setTimeout(() => this.hint.remove(), 600);
  }

  /** 只在意图真正变化时回调，减少每帧无意义的物理写入 */
  private emit(intent: WalkIntent | null): void {
    if (intent === null && this.lastIntent === null) return;
    if (
      intent !== null &&
      this.lastIntent !== null &&
      Math.abs(intent.forward - this.lastIntent.forward) < 0.001 &&
      Math.abs(intent.strafe - this.lastIntent.strafe) < 0.001
    ) {
      return;
    }
    this.lastIntent = intent;
    this.onIntent(intent);
  }
}

/** 底盘半径导出给布局自检脚本使用，保证样式与逻辑的尺寸口径一致 */
export const TOUCH_STICK_BASE_RADIUS = BASE_RADIUS;
