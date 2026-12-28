import type { CSSProperties } from 'react';
import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import { dialogueUiMetadata } from '../metadata';

export default function DialogueActions({ node, runtime, onAction }: UiReactComponentProps) {
  const bound = (key: string, fallback: unknown) => runtime.resolveBinding(node.bindings?.[key]?.source ?? '', node.bindings?.[key]?.fallback ?? fallback);
  let choices: { id: string; text: string }[] = [];
  try {
    const value = JSON.parse(String(bound('choices', '[]')));
    if (Array.isArray(value)) choices = value.filter(item => item && typeof item.id === 'string' && typeof item.text === 'string');
  } catch { /* Malformed preview data leaves the choice list empty. */ }
  const p = node.props;
  const button: CSSProperties = {
    padding: '12px 18px',
    borderRadius: 0,
    background: 'rgba(10, 12, 16, 0.85)',
    border: `${p.strokeWidth ?? 1.5}px solid #ffffff`,
    color: '#ffffff',
    font: `500 ${p.fontSize}px "Microsoft YaHei", sans-serif`,
    cursor: 'pointer',
    textAlign: 'left',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  };
  
  
  
  const footerButton: CSSProperties = { ...button, padding: `${p.buttonPaddingY}px 18px`, lineHeight: 1.25 };
  const choicesAbove = Number(p.choicesAbove);
  const separated = choicesAbove !== 0;
  const choicesOffset = choicesAbove < 0 ? { top: -choicesAbove } : { bottom: choicesAbove };
  const choiceButtons = choices.map((choice, index) => <button data-ui-part="choice" data-ui-key={choice.id} key={choice.id} type="button" data-dialogue-choice={choice.id} style={button}
      onClick={event => { event.stopPropagation(); onAction?.(`dialogue.choose:${encodeURIComponent(choice.id)}`); }}>{index + 1}. {choice.text}</button>);
  return <div data-ui-part="root" aria-label="对话操作" style={{ position: 'relative', width: '100%', height: '100%', display: 'flex',
    flexDirection: 'column', justifyContent: 'flex-end', gap: 10, overflowY: separated ? 'visible' : 'auto' }}>
    {separated ? (choices.length > 0 && <div data-ui-part="choices" style={{ position: 'absolute', ...choicesOffset, right: 0, width: '100%',
      display: 'grid', gap: 8, maxHeight: 'min(360px, 45vh)', overflowY: 'auto' }}>{choiceButtons}</div>) : choiceButtons}
    <div data-ui-part="footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
      <button data-ui-part="cancel" type="button" data-dialogue-cancel="" style={{ ...footerButton, opacity: .8 }} onClick={event => { event.stopPropagation(); onAction?.('dialogue.cancel'); }}>结束对话</button>
      {Number(bound('canAdvance', 1)) > 0 && <button data-ui-part="advance" type="button" data-dialogue-next="" style={footerButton}
        onClick={event => { event.stopPropagation(); onAction?.('dialogue.next'); }}>{String(bound('text', p.content) || '继续')} →</button>}
    </div>
  </div>;
}
const metadata = dialogueUiMetadata('dialogue-actions', '对话操作与选项', { width: 560, height: 250 },
  { content: '继续', fontSize: 24, cornerRadius: 12, choicesAbove: 0, buttonPaddingY: 12 });
// eslint-disable-next-line react-refresh/only-export-components
export const ui = {
  ...metadata,
  normalizeProps(raw: unknown) {
    const value = raw as { choicesAbove?: unknown; buttonPaddingY?: unknown } | null;
    const { choicesAbove, buttonPaddingY } = value ?? {};
    return { ...metadata.normalizeProps(raw),
      choicesAbove: typeof choicesAbove === 'number' && Number.isFinite(choicesAbove) ? choicesAbove : 0,
      buttonPaddingY: typeof buttonPaddingY === 'number' && Number.isFinite(buttonPaddingY) ? Math.max(0, buttonPaddingY) : 12 };
  },
  fields: [...metadata.fields,
    { path: 'choicesAbove', label: '选项偏移（上正下负，像素）', control: 'number' as const, group: '布局' },
    { path: 'buttonPaddingY', label: '操作按钮垂直内边距', control: 'number' as const, group: '布局', min: 0 },
  ],
  bindableFields: [
    { key: 'text', label: '继续按钮文字', propertyPath: 'content', valueType: 'string' as const },
    { key: 'choices', label: '选项列表（JSON）', propertyPath: 'content', valueType: 'string' as const },
    { key: 'canAdvance', label: '允许继续（0/1）', propertyPath: 'content', valueType: 'number' as const },
  ],
};
