import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import { UiDialogueComponent } from '../../../ui-document/react/UiDialogueComponents';
import { dialogueUiMetadata } from '../metadata';
export default function DialogueBox(props: UiReactComponentProps) { return <UiDialogueComponent {...props} />; }
const metadata = dialogueUiMetadata(
  'dialogue-box',
  '对话框',
  { width: 760, height: 190 },
  {
    fill: 'transparent',
    stroke: '#ffffff',
    strokeWidth: 0,
    cornerRadius: 0,
    textColor: '#ffffff',
    fontSize: 27,
    verticalAlign: 'top',
  },
);
// eslint-disable-next-line react-refresh/only-export-components
export const ui = {
  ...metadata,
  normalizeProps(raw: unknown) {
    const value = (raw as { verticalAlign?: unknown } | null)?.verticalAlign;
    return { ...metadata.normalizeProps(raw), verticalAlign: value === 'bottom' ? 'bottom' : 'top' };
  },
  fields: [...metadata.fields, { path: 'verticalAlign', label: '正文垂直对齐', control: 'select' as const, group: '布局',
    options: [{ value: 'top', label: '靠上' }, { value: 'bottom', label: '靠下' }] }],
};
