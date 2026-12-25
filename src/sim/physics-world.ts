import RAPIER from '@dimforge/rapier3d-compat';
import { PLAYER, WORLD_BOUNDS } from '@/config/constants';

export interface DynamicBody {
  rigidBody: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  /** 稳定标识，供渲染层匹配网格 */
  key: string;
}

/**
 * Rapier 物理世界封装。
 * 负责 WASM 初始化、重力场景、地面、动态道具与玩家胶囊刚体的创建和步进；
 * 渲染层只读取刚体位姿，不直接操作物理句柄。
 */
class PhysicsWorld {
  private world: RAPIER.World | null = null;
  private readonly dynamicBodies = new Map<string, DynamicBody>();
  private player: DynamicBody | null = null;
  private readonly walkVelocity = { x: 0, z: 0 };
  private initialized = false;

  /** 初始化 WASM 与物理场景；重复调用安全 */
  async init(): Promise<void> {
    if (this.initialized) return;
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.buildGround();
    this.initialized = true;
  }

  private buildGround(): void {
    if (!this.world) return;
    const groundBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(24, 0.1, 24).setFriction(0.7),
      groundBody
    );
  }

  /** 生成一个动态立方体，返回句柄 */
  spawnDynamicCube(key: string, position: { x: number; y: number; z: number }, size: number): DynamicBody {
    if (!this.world) throw new Error('物理世界尚未初始化');
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic().setTranslation(position.x, position.y, position.z);
    const rigidBody = this.world.createRigidBody(bodyDesc);
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(size / 2, size / 2, size / 2).setRestitution(0.35),
      rigidBody
    );
    const entry: DynamicBody = { rigidBody, collider, key };
    this.dynamicBodies.set(key, entry);
    return entry;
  }

  /** 生成固定道具刚体：可拾取物件不被玩家推动，位姿保持在出生位置 */
  spawnStaticProp(key: string, position: { x: number; y: number; z: number }, size: number): DynamicBody {
    if (!this.world) throw new Error('物理世界尚未初始化');
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(position.x, position.y, position.z);
    const rigidBody = this.world.createRigidBody(bodyDesc);
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(size / 2, size / 2, size / 2),
      rigidBody
    );
    const entry: DynamicBody = { rigidBody, collider, key };
    this.dynamicBodies.set(key, entry);
    return entry;
  }

  /** 创建玩家胶囊刚体；位置运动学驱动，水平位移由控制器按速度积分，不再受接触约束与摩擦衰减 */
  createPlayer(): DynamicBody {
    if (!this.world) throw new Error('物理世界尚未初始化');
    if (this.player) return this.player;

    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(PLAYER.SPAWN.x, PLAYER.SPAWN.y, PLAYER.SPAWN.z);
    const rigidBody = this.world.createRigidBody(bodyDesc);
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(PLAYER.HEIGHT, PLAYER.RADIUS).setFriction(0),
      rigidBody
    );
    this.player = { rigidBody, collider, key: 'player' };
    return this.player;
  }

  /**
   * 记录玩家水平步行速度；竖直位置保持站立高度。
   * 实际位移在 step 内按运动学刚体步进，避免动态刚体接触约束削减主动速度。
   */
  setPlayerWalkVelocity(velocity: { x: number; z: number }): void {
    this.walkVelocity.x = velocity.x;
    this.walkVelocity.z = velocity.z;
  }

  getPlayer(): DynamicBody | null {
    return this.player;
  }

  /** 读取玩家当前世界坐标；未创建返回出生点 */
  playerTranslation(): { x: number; y: number; z: number } {
    if (!this.player) return { ...PLAYER.SPAWN };
    const t = this.player.rigidBody.translation();
    return { x: t.x, y: t.y, z: t.z };
  }

  /** 把玩家钳制在可行走边界内；越界时回拉并清零水平步行速度 */
  private clampPlayerToBounds(): void {
    if (!this.player) return;
    const t = this.player.rigidBody.translation();
    const clampedX = Math.min(WORLD_BOUNDS.MAX_X, Math.max(WORLD_BOUNDS.MIN_X, t.x));
    const clampedZ = Math.min(WORLD_BOUNDS.MAX_Z, Math.max(WORLD_BOUNDS.MIN_Z, t.z));
    if (clampedX !== t.x || clampedZ !== t.z) {
      this.player.rigidBody.setTranslation({ x: clampedX, y: t.y, z: clampedZ }, true);
      this.walkVelocity.x = 0;
      this.walkVelocity.z = 0;
    }
  }

  /** 推进物理模拟；delta 为秒，物理步长封顶，玩家按真实帧间隔运动学步进 */
  step(deltaSeconds: number): void {
    if (!this.world) return;
    const clamped = Math.min(deltaSeconds, 1 / 20);
    this.world.timestep = clamped;
    this.integratePlayer(deltaSeconds);
    this.world.step();
    this.clampPlayerToBounds();
  }

  /** 运动学刚体按水平速度推进到下一位置；竖直位置保持不变 */
  private integratePlayer(delta: number): void {
    if (!this.player) return;
    const current = this.player.rigidBody.translation();
    const next = {
      x: current.x + this.walkVelocity.x * delta,
      y: current.y,
      z: current.z + this.walkVelocity.z * delta
    };
    this.player.rigidBody.setNextKinematicTranslation(next);
  }

  listDynamicBodies(): ReadonlyMap<string, DynamicBody> {
    return this.dynamicBodies;
  }

  get isReady(): boolean {
    return this.initialized && this.world !== null;
  }
}

export const physicsWorld = new PhysicsWorld();
