import type { DialogueActorAnchor, DialoguePresentation } from '../../../core/dialogue-map/dialogueMap.types';
import { DIALOGUE_PRESENTATION_LABELS } from '../../../core/dialogue-map/dialoguePresentation';

export const dialogueAnchorLabels = {
  'interaction-target': '本次交互的角色', player: '玩家', entity: '指定实体',
} as const satisfies Record<DialogueActorAnchor['kind'], string>;

export function DialoguePresentationEditor({ presentation, onChange }: {
  presentation?: DialoguePresentation; onChange(presentation?: DialoguePresentation): void;
}) {
  const anchor = presentation?.kind === 'actor-bubble' ? presentation.anchor : undefined;
  return <>
    <label className="field"><span>对白布局</span>
      <select value={presentation?.kind ?? ''} onChange={event => {
        const kind = event.currentTarget.value as DialoguePresentation['kind'] | '';
        if (!kind) onChange();
        else if (kind === 'actor-bubble') onChange({ kind, anchor: { kind: 'interaction-target' } });
        else onChange({ kind });
      }}>
        <option value="">沿用预设</option>
        {Object.entries(DIALOGUE_PRESENTATION_LABELS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
      </select>
    </label>
    {anchor ? <label className="field"><span>气泡锚点</span>
      <select value={anchor.kind} onChange={event => {
        const kind = event.currentTarget.value as DialogueActorAnchor['kind'];
        onChange({ kind: 'actor-bubble', anchor: kind === 'entity' ? { kind, entityId: '' } : { kind } });
      }}>
        {Object.entries(dialogueAnchorLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
      </select>
    </label> : null}
    {anchor?.kind === 'entity' ? <label className="field"><span>实体 ID</span>
      <input value={anchor.entityId} maxLength={256} onChange={event => {
        onChange({ kind: 'actor-bubble', anchor: { kind: 'entity', entityId: event.currentTarget.value } });
      }} />
    </label> : null}
  </>;
}
