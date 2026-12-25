import { PLAYER } from '@/config/constants';
import { physicsWorld } from './physics-world';

/**
 * 外部输入意图：由触控摇杆或其它输入设备给出。
 * forward 前进为正、strafe 右移为正，取值范围 [-1, 1]，绝对值同时表示步速比例。
 */
export interface WalkIntent {
  forward: number;
  strafe: number;
}

export interface ControllerState {
  /** 玩家世界坐标 */
  position: { x: number; y: number; z: number };
  /** 当前朝向偏航角（弧度） */
  yaw: number;
  /** 本帧是否处于移动状态 */
  moving: boolean;
}

/** 可拦截按键的输入控件类型；焦点位于其中时控制器不接管按键 */
const TYPING_SELECTOR = 'input, textarea, select, [contenteditable="true"]';

/**
 * 玩家步行控制器：把键盘输入换算为世界坐标系下的水平速度，
 * 交给 Rapier 玩家胶囊刚体执行；竖直运动与碰撞由物理世界负责。
 * 视角偏航平滑跟随移动方向，避免移动方向与第一人称视野脱节。
 */
export class PlayerController {
  private readonly keys = new Set<string>();
  /** 初始朝向世界 -z（场景道具所在方向），与视野基准一致 */
  private yaw = Math.PI;
  /** 触控摇杆等外部输入给出的意图；为 null 表示没有外部输入 */
  private virtualAxes: WalkIntent | null = null;
  private attached = false;

  /** 绑定全局键盘事件；重复绑定安全 */
  attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  /**
   * 写入外部输入意图。键盘有输入时键盘优先，避免外接键盘与摇杆互相打架；
   * 没有键盘输入时按摇杆幅度决定步速（推一半就走一半速度）。
   */
  setVirtualAxes(axes: WalkIntent | null): void {
    this.virtualAxes = axes;
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.keys.clear();
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (this.isTypingTarget(event.target)) return;
    if (this.isMovementKey(event.code)) {
      event.preventDefault();
      this.keys.add(event.code);
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
  };

  private isMovementKey(code: string): boolean {
    return (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    );
  }

  private isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return target.closest(TYPING_SELECTOR) !== null;
  }

  /** 每帧更新：计算期望速度并写入物理世界，返回相机跟随所需状态 */
  update(deltaSeconds: number): ControllerState {
    const keyboardForward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const keyboardStrafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const keyboardMoving = keyboardForward !== 0 || keyboardStrafe !== 0;

    let forward = keyboardForward;
    let strafe = keyboardStrafe;
    let magnitude = keyboardMoving ? 1 : 0;

    if (!keyboardMoving && this.virtualAxes) {
      forward = this.virtualAxes.forward;
      strafe = this.virtualAxes.strafe;
      magnitude = Math.min(1, Math.hypot(strafe, forward));
    }

    let velocityX = 0;
    let velocityZ = 0;
    const moving = magnitude > 0;

    if (moving) {
      // 首版视野基准朝向为世界 -z；右向为世界 +x
      const length = Math.hypot(strafe, forward);
      velocityX = (strafe / length) * PLAYER.WALK_SPEED * magnitude;
      velocityZ = (-forward / length) * PLAYER.WALK_SPEED * magnitude;

      const targetYaw = Math.atan2(velocityX, velocityZ);
      this.yaw = this.smoothAngle(this.yaw, targetYaw, PLAYER.TURN_DAMPING, deltaSeconds);
    }

    physicsWorld.setPlayerWalkVelocity({ x: velocityX, z: velocityZ });

    const position = physicsWorld.playerTranslation();
    return { position, yaw: this.yaw, moving };
  }

  /** 角度插值，处理 π 到 -π 的环绕跳变 */
  private smoothAngle(current: number, target: number, damping: number, delta: number): number {
    let deltaAngle = target - current;
    while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
    while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
    const factor = Math.min(1, damping * delta);
    return current + deltaAngle * factor;
  }
}
