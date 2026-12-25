import type { StoryNode } from '@/core/types';

/**
 * 第三章：回望与取向。
 * 在积累了一定记忆后，玩家回望一生并选择自己更看重的方向；
 * 不同取向会以高优先级记忆的形式沉淀下来。
 */
export const chapterMeaning: StoryNode[] = [
  {
    id: 'meaning-intro',
    title: '回望积累的记忆',
    narration: [
      '记忆管理器里已经攒下不少条目。翻看它们时，你会发现有些事早已淡化，有些却一直留在显眼处。',
      '这些记录拼出了你对待生活的倾向：更看重关系、经历，还是内心的平静。'
    ],
    choices: [
      {
        label: '看重与人的联结',
        next: 'meaning-relations',
        conditions: [{ memoryTag: '社交' }],
        lockedHint: '需要先拥有一段与社交相关的记忆',
        effects: [
          {
            appendMemory: {
              title: '把关系放在重要位置',
              content: '你确认自己最在意的是与人联结：交谈、陪伴、被人记住，也记住别人。',
              priority: 4,
              emotionalWeight: 66,
              tags: ['价值取向', '关系']
            }
          }
        ]
      },
      {
        label: '看重经历本身',
        next: 'meaning-experiences',
        effects: [
          {
            appendMemory: {
              title: '愿意去经历新的事',
              content: '你更愿意把精力投向新的体验：见过的场面、做过的尝试，都会成为记忆的一部分。',
              priority: 4,
              emotionalWeight: 62,
              tags: ['价值取向', '经历']
            }
          }
        ]
      },
      {
        label: '看重内心的平静',
        next: 'meaning-calm',
        effects: [
          {
            appendMemory: {
              title: '寻求平稳与安宁',
              content: '你更看重内心的安定：少被情绪推着走，在波动里守住自己的节奏。',
              priority: 4,
              emotionalWeight: 60,
              tags: ['价值取向', '平静']
            }
          }
        ]
      }
    ]
  },
  {
    id: 'meaning-relations',
    title: '联结',
    narration: [
      '关系不是随时都在身边，但被人理解的瞬间会反复回来找你。你把这条取向记在了深痕处。'
    ],
    enterEffects: [{ vitalDelta: { social: -12, mood: 8 } }],
    choices: [{ label: '回到当下', next: 'meaning-reflection' }]
  },
  {
    id: 'meaning-experiences',
    title: '经历',
    narration: [
      '新的体验会带来不确定，也会带来新鲜感。你接受这份不确定，把它算作运行的一部分。'
    ],
    enterEffects: [{ vitalDelta: { mood: 6, energy: -6 } }],
    choices: [{ label: '回到当下', next: 'meaning-reflection' }]
  },
  {
    id: 'meaning-calm',
    title: '平静',
    narration: [
      '平稳不是停滞，而是在起伏中不被带走。你给自己留出了缓冲的余地。'
    ],
    enterEffects: [{ vitalDelta: { mood: 10, energy: 4 } }],
    choices: [{ label: '回到当下', next: 'meaning-reflection' }]
  },
  {
    id: 'meaning-reflection',
    title: '沉淀',
    narration: [
      '取向一旦写下，就会影响日后事件被记住的深浅。桌面上的一切仍在继续运行。'
    ],
    choices: [],
    terminal: true
  }
];
