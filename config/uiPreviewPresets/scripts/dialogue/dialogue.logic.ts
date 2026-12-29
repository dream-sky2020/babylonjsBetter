import { reader, decode, textRows, type ViewProps } from '../shared/fields.logic.ts';
import { isDialoguePortrait } from '../../../../core/dialogue-map/dialoguePortrait.ts';

export function dialogueActions(p: ViewProps) {
  const read = reader(p);
  return {
    choices: textRows(read('choices', '[]')).map((row, i) => ({
      id: row.id,
      label: i + 1 + '. ' + row.text,
      action: 'dialogue.choose:' + encodeURIComponent(row.id),
    })),
    advance: Number(read('canAdvance', 1)) > 0,
    label: String(read('text', p.node.props.content) || '继续'),
    next: 'dialogue.next',
    cancel: 'dialogue.cancel',
  };
}
export function boundPortrait(p: ViewProps) {
  const raw = decode(reader(p)('portrait'));
  return isDialoguePortrait(raw) ? raw : null;
}
export function dialogueText(p: ViewProps) {
  const content = String(reader(p)('text', p.node.props.content) ?? '');
  return {
    content,
    hidden: p.node.type === 'nameplate' && p.node.props.hideWhenEmpty === true && !content.trim(),
  };
}
export type Line = {
  text: string;
  label?: string;
  choices?: { id: string; text: string }[];
  canAdvance?: boolean;
  portrait?: unknown;
};
export function dialogueBindings(state: Line) {
  return {
    'dialogue.label': state.label ?? '',
    'dialogue.speaker': state.label ?? '',
    'dialogue.text': state.text,
    'dialogue.portrait': JSON.stringify(state.portrait ?? null),
    'dialogue.choices': JSON.stringify(state.choices ?? []),
    'dialogue.canAdvance': Number(state.canAdvance ?? true),
  };
}
