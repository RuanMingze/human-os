/**
 * 人类OS 全局常量配置。
 * 所有生理上下限、时间换算、优先级分级集中在此处，避免散落在业务代码中。
 */

/** 体征数值闭区间 */
export const VITAL_RANGE = Object.freeze({
  MIN: 0,
  MAX: 100
} as const);

/** 记忆优先级分级：数值越大越不容易被自然淡化 */
export const MEMORY_PRIORITY = Object.freeze({
  MIN: 1,
  MAX: 5,
  LEVELS: [
    { level: 1, label: '浮光', description: '一闪而过，最容易被时间淡化' },
    { level: 2, label: '浅印', description: '印象不深，日常不易想起' },
    { level: 3, label: '常忆', description: '会定期回想起来' },
    { level: 4, label: '深痕', description: '深刻影响情绪与判断' },
    { level: 5, label: '铭心', description: '至关重要，几乎不会褪色' }
  ]
} as const);

/** 内部时间换算 */
export const TIME_SCALE = Object.freeze({
  /** 现实 1 秒折算的游戏内秒数（清醒状态） */
  SECONDS_PER_REAL_SECOND: 1,
  /** 一次睡眠推进的游戏内小时数 */
  SLEEP_ADVANCE_HOURS: 8,
  /** 一个游戏日包含的小时数 */
  HOURS_PER_DAY: 24
} as const);

/** 体征随清醒时间的衰减速率（每游戏内秒） */
export const VITAL_DECAY = Object.freeze({
  energy: 0.018,
  mood: 0.010,
  hunger: 0.022,
  social: 0.012,
  health: 0.006
} as const);

/** 睡眠期间体征变化速率（每游戏内小时） */
export const SLEEP_RECOVERY = Object.freeze({
  energy: 9.0,
  mood: 2.5,
  hunger: 4.0,
  social: -1.5,
  health: 2.0
} as const);

/** IndexedDB 数据库与仓库名 */
export const DB_SCHEMA = Object.freeze({
  NAME: 'human-os-db',
  VERSION: 2,
  STORES: {
    PROFILE: 'life-profile',
    MEMORIES: 'memories',
    INVENTORY: 'inventory',
    DEATH_ARCHIVE: 'death-archive'
  }
} as const);

/** 出生时的初始体征 */
export const INITIAL_VITALS = Object.freeze({
  energy: 82,
  mood: 64,
  hunger: 30,
  social: 40,
  health: 95
} as const);

/** 角色（第一人称身体）移动与物理参数 */
export const PLAYER = Object.freeze({
  /** 胶囊碰撞半径（米） */
  RADIUS: 0.35,
  /** 胶囊半高（米），整体身高为 RADIUS*2 + HEIGHT*2 */
  HEIGHT: 0.85,
  /** 步行水平速度（米/秒） */
  WALK_SPEED: 3.2,
  /** 转向跟随阻尼，越大转向越利落 */
  TURN_DAMPING: 12,
  /** 相机相对刚体质心的高度偏移（米） */
  EYE_HEIGHT: 1.55,
  /** 出生位置（质心站立高度，胶囊半高为 HEIGHT+RADIUS） */
  SPAWN: { x: 0, y: 1.2, z: 4 }
} as const);

/** 可行走平面边界（米，方形）；超出即被钳制回边界内 */
export const WORLD_BOUNDS = Object.freeze({
  MIN_X: -11,
  MAX_X: 11,
  MIN_Z: -11,
  MAX_Z: 11
} as const);

/** 记忆检索召回权重：优先级、情绪强度、新近度的打分系数 */
export const MEMORY_SEARCH = Object.freeze({
  PRIORITY_WEIGHT: 12,
  EMOTION_WEIGHT: 0.45,
  RECENCY_WEIGHT: 0.0000009,
  /** 同标签联想召回的额外权重 */
  ASSOCIATION_BONUS: 18,
  /** 检索结果默认上限 */
  MAX_RESULTS: 50
} as const);

/** 随机事件触发节奏 */
export const RANDOM_EVENTS = Object.freeze({
  /** 每次主循环抽取判定的现实间隔（秒） */
  CHECK_INTERVAL_SECONDS: 14,
  /** 单次判定触发概率 */
  TRIGGER_PROBABILITY: 0.35,
  /** 两个事件之间最少间隔（游戏内秒） */
  MIN_GAP_SECONDS: 180
} as const);

/** 场景可拾取道具配置；assetId 对应合规登记册，null 表示使用程序化占位 */
export const PICKABLE_PROPS = Object.freeze([
  {
    kind: 'notebook',
    title: '随身笔记本',
    description: '封面磨毛的旧本子，里面夹着几张空白纸页。',
    assetId: 'model-binder-notebook',
    position: { x: -1.55, y: 0.26, z: -2.35 },
    color: '#7a9bb5',
    visualSize: 0.62
  },
  {
    kind: 'storage-box',
    title: '旧纸箱',
    description: '压扁的运输纸箱，搬过家后留下的空壳。',
    assetId: 'model-cardboard-box',
    position: { x: 1.25, y: 0.26, z: -2.75 },
    color: '#b58a7a',
    visualSize: 0.8
  },
  {
    kind: 'pressed-flower',
    title: '一朵小花',
    description: '夹在书页里压平的一朵小花，花瓣褪成浅紫。',
    assetId: 'model-flower-gazania',
    position: { x: -0.15, y: 0.26, z: -2.05 },
    color: '#a39bc7',
    visualSize: 0.62
  },
  {
    kind: 'smooth-stone',
    title: '圆滑的石子',
    description: '被水磨去棱角的灰白石子，握在手里很稳。',
    assetId: 'model-smooth-stone',
    position: { x: -2.45, y: 0.26, z: -2.9 },
    color: '#8ab58a',
    visualSize: 0.5
  },
  {
    kind: 'glass-bottle',
    title: '旧酒瓶',
    description: '瓶身还留着一圈旧酒标的残胶，空的，瓶口有灰。',
    assetId: 'model-wine-bottles',
    position: { x: 2.35, y: 0.26, z: -2.6 },
    color: '#c7b47a',
    visualSize: 0.9
  }
] as const);
