import { createLabEvent } from '../../../kit/labCommunication.types.ts';

export const dialogueQuestAcceptedEvent = createLabEvent<{ questId: string }>('dialogue.quest.accepted', 1, {
  label: '接受任务',
  description: '玩家从对话选项接受了指定任务。',
  fields: [{ name: 'questId', type: 'string', required: true }],
});

export const dialogueRewardEvent = createLabEvent<{ itemId: string; count: number; lucky: boolean }>('dialogue.reward.granted', 1, {
  label: '奖励到账',
  description: '奖励写入成功后通知，不重复发放。',
  fields: [
    { name: 'itemId', type: 'string', required: true },
    { name: 'count', type: 'number', required: true },
    { name: 'lucky', type: 'boolean', required: true },
  ],
});
