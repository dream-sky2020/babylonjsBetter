import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import { UiDialogueComponent } from '../../../ui-document/react/UiDialogueComponents';
import { dialogueUiMetadata } from '../metadata';

const sharpMetalProps = {
  fill: 'rgba(10, 12, 16, 0.85)',
  stroke: '#ffffff',
  strokeWidth: 1.5,
  cornerRadius: 0,
  textColor: '#ffffff',
};

export default function Nameplate(props: UiReactComponentProps) {
  return <UiDialogueComponent {...props} node={{ ...props.node, props: { ...props.node.props, ...sharpMetalProps } }} />;
}

const metadata = dialogueUiMetadata('nameplate', '姓名牌', { width: 226, height: 68 },
  { ...sharpMetalProps, singleLine: false, hideWhenEmpty: false });
// eslint-disable-next-line react-refresh/only-export-components
export const ui = {
  ...metadata,
  normalizeProps(raw: unknown) {
    const value = raw as { singleLine?: unknown; hideWhenEmpty?: unknown } | null;
    return { ...metadata.normalizeProps(raw), singleLine: value?.singleLine === true, hideWhenEmpty: value?.hideWhenEmpty === true };
  },
  fields: [...metadata.fields,
    { path: 'singleLine', label: '单行显示', control: 'checkbox' as const, group: '内容' },
    { path: 'hideWhenEmpty', label: '无文字时隐藏', control: 'checkbox' as const, group: '内容' },
  ],
};
