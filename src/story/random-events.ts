import type { RandomEvent } from '@/core/types';

/**
 * 随机世界事件池。
 * 事件在清醒状态下按间隔与概率抽取；条件不满足时不进入候选，once 事件一生只触发一次。
 * 效果与物品奖励由剧情引擎统一生效，事件本身不直接写库。
 */
export const randomEvents: RandomEvent[] = [
  {
    id: 'event-stranger-greeting',
    title: '偶遇熟人',
    narration: ['路上遇见一个打过照面的人，点头寒暄了几句。几句对话就让社交的空缺轻了一些。'],
    conditions: [{ vitalFloor: { key: 'social', value: 30 } }],
    effects: [
      {
        vitalDelta: { social: -14, mood: 6 },
        appendMemory: {
          title: '一次简短的寒暄',
          content: '与熟人在路上点头交谈，短暂的接触让情绪平稳下来。',
          priority: 2,
          emotionalWeight: 38,
          tags: ['社交', '偶遇']
        }
      }
    ],
    weight: 10,
    once: false
  },
  {
    id: 'event-tired-drift',
    title: '疲惫走神',
    narration: ['注意力开始涣散，眼前的轮廓偶尔发虚。精力透支时，连维持清醒都要额外费力。'],
    conditions: [{ vitalCeiling: { key: 'energy', value: 45 } }],
    effects: [
      {
        vitalDelta: { energy: -6, mood: -4 },
        appendMemory: {
          title: '疲惫时的走神',
          content: '精力不足时难以集中，画面与念头都变得松散。',
          priority: 2,
          emotionalWeight: 44,
          tags: ['疲惫', '状态']
        }
      }
    ],
    weight: 8,
    once: false
  },
  {
    id: 'event-hunger-pang',
    title: '饥饿感上涌',
    narration: ['空腹感变得明显，注意力被饥饿牵走。长时间不进食会慢慢侵蚀健康。'],
    conditions: [{ vitalFloor: { key: 'hunger', value: 55 } }],
    effects: [
      {
        vitalDelta: { health: -4, mood: -3 },
        appendMemory: {
          title: '难以忽视的饥饿',
          content: '饥饿持续累积，身体给出了需要进食的信号。',
          priority: 2,
          emotionalWeight: 46,
          tags: ['饥饿', '状态']
        }
      }
    ],
    weight: 7,
    once: false
  },
  {
    id: 'event-old-flashback',
    title: '记忆闪回',
    narration: ['一个无关的瞬间勾出了早前的记忆，旧日的情绪又浮现了片刻。'],
    effects: [
      {
        vitalDelta: { mood: 2 },
        appendMemory: {
          title: '一段闪回',
          content: '旧事被当下的某个细节重新勾起，情绪随回忆起伏。',
          priority: 2,
          emotionalWeight: 50,
          tags: ['回忆', '情绪']
        }
      }
    ],
    weight: 6,
    once: false
  },
  {
    id: 'event-bright-air',
    title: '天色转亮',
    narration: ['光线柔和下来，空气显得清爽。外在环境的变化悄悄抬高了情绪。'],
    effects: [
      {
        vitalDelta: { mood: 8, energy: 3 },
        appendMemory: {
          title: '一个舒服的时刻',
          content: '环境宜人，心情随之舒展，短暂地觉得轻松。',
          priority: 2,
          emotionalWeight: 40,
          tags: ['环境', '情绪']
        }
      }
    ],
    weight: 7,
    once: false
  },
  {
    id: 'event-quiet-evening',
    title: '安静独处',
    narration: ['四周安静下来，思绪慢慢收拢。独处并非全然的孤独，也是整理自己的时间。'],
    conditions: [{ vitalFloor: { key: 'social', value: 20 } }],
    effects: [
      {
        vitalDelta: { social: 8, mood: 3, energy: 5 },
        appendMemory: {
          title: '一段独处时间',
          content: '在安静里和自己相处，情绪得到短暂梳理。',
          priority: 2,
          emotionalWeight: 41,
          tags: ['独处', '休息']
        }
      }
    ],
    weight: 6,
    once: false
  },
  {
    id: 'event-find-flower',
    title: '捡到一朵压干的花',
    narration: ['角落里躺着一朵压平的小花，颜色褪得很淡，却还保留着花瓣的形状。你把它收了起来。'],
    effects: [],
    grantItem: {
      kind: 'pressed-flower',
      title: '压干的花',
      description: '夹在书页里压平的一朵小花，花瓣褪成浅紫。',
      assetId: null
    },
    weight: 4,
    once: true
  },
  {
    id: 'event-find-stone',
    title: '摸到一颗圆滑的石子',
    narration: ['水边有一颗被磨去棱角的石子，握在手里很稳。你顺手放进了口袋。'],
    effects: [],
    grantItem: {
      kind: 'smooth-stone',
      title: '圆滑的石子',
      description: '被水磨去棱角的灰白石子，握在手里很稳。',
      assetId: null
    },
    weight: 4,
    once: true
  }
];
