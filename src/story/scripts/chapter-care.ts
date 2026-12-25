import type { StoryNode } from '@/core/types';

/**
 * 第二章：自我照料。
 * 体征发出信号后，玩家选择进食、社交或休整；不同选择写入不同记忆并调整体征。
 */
export const chapterCare: StoryNode[] = [
  {
    id: 'care-intro',
    title: '身体发出信号',
    narration: [
      '体征不再是一串冷读数：胃里空了，念头容易飘远，安静久了反而觉得闷。',
      '这具身体需要被照料。你可以选择先处理哪一项，后续的记忆会记下你的取舍。'
    ],
    choices: [
      {
        label: '先找点东西吃',
        next: 'care-eat',
        effects: [
          {
            appendMemory: {
              title: '填饱肚子',
              content: '你放下手头的念头，先给自己找了点吃的。饥饿感退去后，注意力重新集中起来。',
              priority: 3,
              emotionalWeight: 48,
              tags: ['自我照料', '进食']
            }
          }
        ]
      },
      {
        label: '找人说说话',
        next: 'care-social',
        effects: [
          {
            appendMemory: {
              title: '一段交谈',
              content: '你和旁人聊了一会儿，内容零碎，却把积压的孤独感冲淡了一些。',
              priority: 3,
              emotionalWeight: 52,
              tags: ['自我照料', '社交']
            }
          }
        ]
      },
      {
        label: '先歇一会儿',
        next: 'care-rest',
        effects: [
          {
            appendMemory: {
              title: '短暂休整',
              content: '你停下脚步，让呼吸慢下来。疲惫没有立刻消失，但紧绷的肩膀松了一点。',
              priority: 2,
              emotionalWeight: 42,
              tags: ['自我照料', '休息']
            }
          }
        ]
      }
    ]
  },
  {
    id: 'care-eat',
    title: '进食',
    narration: [
      '食物进入身体，饥饿读数缓缓回落。你意识到照料自己并不是奢侈，而是维持运行的基本工序。'
    ],
    enterEffects: [
      { vitalDelta: { hunger: -32, mood: 6, energy: 5 } }
    ],
    choices: [
      { label: '回到当下', next: 'care-reflection' }
    ]
  },
  {
    id: 'care-social',
    title: '交谈',
    narration: [
      '对话是双向的：你说出自己的处境，也听见别人的。社交需求回落，情绪随之平稳。'
    ],
    enterEffects: [
      { vitalDelta: { social: -30, mood: 10, hunger: 4 } }
    ],
    choices: [
      { label: '回到当下', next: 'care-reflection' }
    ]
  },
  {
    id: 'care-rest',
    title: '休整',
    narration: [
      '安静地坐了一会儿，精力略有回升。你记下：疲惫时硬撑，往往比停下来更耗损。'
    ],
    enterEffects: [
      { vitalDelta: { energy: 16, mood: 4, hunger: 3 } }
    ],
    choices: [
      { label: '回到当下', next: 'care-reflection' }
    ]
  },
  {
    id: 'care-reflection',
    title: '照料之后',
    narration: [
      '身体的状态平稳了一些。你重新看向桌面：记忆里多了一条关于“如何对待自己”的记录。'
    ],
    choices: [],
    terminal: true,
    resumeNext: 'meaning-intro',
    resumeLabel: '回望积累的记忆',
    resumeCondition: { memoryCountAtLeast: 2 }
  }
];
