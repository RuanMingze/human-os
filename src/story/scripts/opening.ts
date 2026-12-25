import type { StoryNode } from '@/core/types';

/**
 * 开篇章节：出生到第一次进入桌面。
 * 节点图：awake -> body / room -> desktop（开放节点）。
 */
export const openingScript: StoryNode[] = [
  {
    id: 'opening-awake',
    title: '第一次睁开眼睛',
    narration: [
      '没有开机画面，没有自检提示音。光线先于意识抵达，世界在视野里慢慢对焦。',
      '你意识到这具身体属于自己：呼吸有节律，心跳在胸腔里起落，五种感官各自接通。',
      '桌面上只有一样东西——一个黑色的终端。它等待你发出第一条指令。'
    ],
    choices: [
      {
        label: '先审视这具身体',
        next: 'opening-body',
        effects: [
          {
            vitalDelta: { energy: -4, mood: 3 },
            appendMemory: {
              title: '第一次感知身体',
              content: '你把注意力放回自身，确认呼吸、心跳与四肢都在正常运作。这是关于“自我”的第一条记录。',
              priority: 3,
              emotionalWeight: 55,
              tags: ['自我感知']
            }
          }
        ]
      },
      {
        label: '先环顾四周',
        next: 'opening-room',
        effects: [
          {
            appendMemory: {
              title: '第一眼所见的环境',
              content: '你把视线投向外界：光线、轮廓与距离感共同构成了最初的空间印象。',
              priority: 2,
              emotionalWeight: 40,
              tags: ['环境']
            }
          }
        ]
      }
    ]
  },
  {
    id: 'opening-body',
    title: '关于这具身体',
    narration: [
      '体征是一组持续波动的读数：精力、情绪、饥饿、社交需求与健康。它们不会一直停在理想值。',
      '睡眠可以恢复精力，进食可以缓解饥饿，独处会累积社交需求；长期透支会侵蚀健康。',
      '身体的所有状态，都可以通过那个终端读取与调整。'
    ],
    choices: [
      {
        label: '回到最初的感知',
        next: 'opening-desktop'
      }
    ]
  },
  {
    id: 'opening-room',
    title: '最初的空间',
    narration: [
      '视野里的物体受重力支配，落在地面上；视线稳定时，轮廓清晰，疲惫时，画面会轻微摇晃。',
      '外界不会静止等待：时间按自己的节律流动，选择会把你带向不同的记忆与处境。',
      '那个终端仍在桌面中央，等待你键入指令。'
    ],
    choices: [
      {
        label: '回到最初的感知',
        next: 'opening-desktop'
      }
    ]
  },
  {
    id: 'opening-desktop',
    title: '桌面',
    narration: [
      '现在你停留在自己的桌面上。壁纸就是眼前这片视野，终端是唯一的入口。',
      '键入 help 查看可用指令；记忆管理器可以回看、修改与整理所有过往。'
    ],
    choices: [],
    terminal: true,
    resumeNext: 'care-intro',
    resumeLabel: '继续感受身体发出的信号'
  }
];
