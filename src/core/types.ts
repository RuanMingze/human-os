/**
 * 人类OS 核心领域类型定义。
 * 类型即契约：持久化层、生命周期、剧情引擎、UI 层均以此为准。
 */

/** 生命状态机流转：born（出生流程中） -> active（清醒运行） -> sleeping（睡眠） -> dead（终局） */
export type LifeStatus = 'born' | 'active' | 'sleeping' | 'dead';

/** 身体体征：全部位于 [0, 100] 闭区间 */
export interface Vitals {
  /** 精力：过低会导致情绪与健康下降 */
  energy: number;
  /** 情绪：对外界刺激的反应基调 */
  mood: number;
  /** 饥饿：数值越高越需要进食 */
  hunger: number;
  /** 社交需求：长期独处会压低情绪 */
  social: number;
  /** 健康：归零即触发终局 */
  health: number;
}

/** 记忆条目 */
export interface MemoryEntry {
  /** 全局唯一标识 */
  id: string;
  /** 记忆标题（摘要） */
  title: string;
  /** 记忆正文 */
  content: string;
  /** 事件发生时刻（时间戳） */
  occurredAt: number;
  /** 入库时刻（时间戳） */
  createdAt: number;
  /** 优先级 1-5，见 MEMORY_PRIORITY */
  priority: number;
  /** 情绪权重：剧情写入的情绪强度，影响召回概率 */
  emotionalWeight: number;
  /** 标签：便于按主题归类 */
  tags: string[];
  /** 来源：剧情节点 / 世界事件 / 手动记录 */
  source: 'story' | 'event' | 'manual';
  /** 关联剧情节点标识，无关联为 null */
  linkedChapter: string | null;
}

/** 终局记录 */
export interface DeathRecord {
  diedAt: number;
  /** 终局原因（如健康归零、主动关机） */
  cause: string;
  /** 墓志铭 */
  epitaph: string;
  /** 一生总结摘要 */
  summary: string;
}

/** 已拾取并持有的物品 */
export interface InventoryItem {
  /** 全局唯一标识 */
  id: string;
  /** 物品类别标识（与场景道具配置对应） */
  kind: string;
  /** 物品标题 */
  title: string;
  /** 物品描述 */
  description: string;
  /** 关联的合规模型登记标识；无模型为 null */
  assetId: string | null;
  /** 拾取时刻 */
  collectedAt: number;
}

/** 生命档案：一生仅一份，出生时建立，不可二次出生覆盖在未确认情况下 */
export interface LifeProfile {
  id: string;
  status: LifeStatus;
  bornAt: number;
  updatedAt: number;
  /** 当前剧情节点标识 */
  currentChapter: string;
  /** 已经过的游戏日数 */
  playDays: number;
  /** 内部时钟：累计游戏内秒数 */
  internalClockSeconds: number;
  vitals: Vitals;
  death: DeathRecord | null;
}

/** 剧情分支条件：在选择前校验是否满足 */
export interface StoryCondition {
  /** 要求存在某条标题或标签匹配的记忆 */
  memoryTag?: string;
  /** 要求记忆总数不少于该数量 */
  memoryCountAtLeast?: number;
  /** 要求体征下限 */
  vitalFloor?: { key: keyof Vitals; value: number };
  /** 要求体征上限 */
  vitalCeiling?: { key: keyof Vitals; value: number };
}

/** 剧情生效效果：选择或进入节点后写入状态 */
export interface StoryEffect {
  /** 体征加减量（可正可负） */
  vitalDelta?: Partial<Vitals>;
  /** 追加一条记忆 */
  appendMemory?: {
    title: string;
    content: string;
    priority: number;
    emotionalWeight: number;
    tags: string[];
  };
  /** 调整已有记忆的优先级 */
  adjustMemoryPriority?: { memoryTag: string; priority: number };
  /** 奖励一件物品进入库存 */
  grantItem?: {
    kind: string;
    title: string;
    description: string;
    assetId: string | null;
  };
}

/** 剧情分支选项 */
export interface StoryChoice {
  label: string;
  next: string;
  conditions?: StoryCondition[];
  effects?: StoryEffect[];
  /** 条件不满足时的禁用说明 */
  lockedHint?: string;
}

/** 剧情节点 */
export interface StoryNode {
  id: string;
  title: string;
  /** 旁白段落，按顺序呈现 */
  narration: string[];
  choices: StoryChoice[];
  /** 进入节点即生效的效果 */
  enterEffects?: StoryEffect[];
  /** 终点节点：无后续分支 */
  terminal?: boolean;
  /** 终点节点之后可主动接续的下一节点；用于章节间流转 */
  resumeNext?: string;
  /** 接续分支的按钮文案 */
  resumeLabel?: string;
  /** 接续分支的前置条件 */
  resumeCondition?: StoryCondition;
}

/** 随机世界事件：满足条件并按权重在清醒状态下被抽中触发一次 */
export interface RandomEvent {
  id: string;
  title: string;
  narration: string[];
  /** 触发前置条件（全部满足才会进入抽取池） */
  conditions?: StoryCondition[];
  /** 事件生效效果 */
  effects: StoryEffect[];
  /** 抽取权重，数值越大越容易被抽中 */
  weight: number;
  /** 一生是否只触发一次 */
  once: boolean;
  /** 关联的物品奖励；拾取后进入库存 */
  grantItem?: {
    kind: string;
    title: string;
    description: string;
    assetId: string | null;
  };
}

/** 应用内事件总线载荷 */
export type AppEventMap = {
  'lifecycle:change': { status: LifeStatus; previous: LifeStatus };
  'vitals:changed': { vitals: Vitals };
  'memory:created': { memory: MemoryEntry };
  'memory:updated': { memory: MemoryEntry };
  'memory:deleted': { memoryId: string };
  'story:advanced': { node: StoryNode };
  'event:triggered': { event: RandomEvent };
  'inventory:changed': { items: InventoryItem[] };
  'toast:show': { message: string; kind: ToastKind };
  'sleep:enter': Record<string, never>;
  'sleep:exit': Record<string, never>;
  'death:occurred': { record: DeathRecord };
};

/** 提示条类别：信息 / 成功 / 警示 / 风险 */
export type ToastKind = 'info' | 'success' | 'warn' | 'danger';
