import type { StoryNode } from '@/core/types';
import { openingScript } from './opening';
import { chapterCare } from './chapter-care';
import { chapterMeaning } from './chapter-meaning';

/**
 * 主线脚本汇总：开篇感知、自我照料、回望取向三章节点图。
 * 剧情引擎一次性加载全部节点，按条件与分支在章节间流转。
 */
export const mainStory: StoryNode[] = [
  ...openingScript,
  ...chapterCare,
  ...chapterMeaning
];
