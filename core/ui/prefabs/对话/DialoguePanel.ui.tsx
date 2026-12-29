import type { CSSProperties, PropsWithChildren } from 'react';
import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import { dialogueUiMetadata } from '../metadata';

const sharpMetalProps = {
  fill: 'rgba(10, 12, 16, 0.85)',
  stroke: '#ffffff',
  strokeWidth: 1.5,
  cornerRadius: 0,
  textColor: '#ffffff',
  padding: 0,
};

export default function DialoguePanel({ node, children }: PropsWithChildren<UiReactComponentProps>) {
  const p = { ...sharpMetalProps, ...node.props };
  const padding = typeof p.padding === 'number' && Number.isFinite(p.padding) ? Math.max(0, p.padding) : 0;

  const panelStyle: CSSProperties = {
    position: 'relative',
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    padding,
    borderRadius: Number(p.cornerRadius ?? 0),
    background: String(p.fill || sharpMetalProps.fill),
    border: `${Number(p.strokeWidth ?? 1.5)}px solid ${String(p.stroke || sharpMetalProps.stroke)}`,
    color: String(p.textColor || sharpMetalProps.textColor),
  };

  return (
    <div data-ui-part="root" aria-label="对话面板" style={panelStyle}>
      {children}
    </div>
  );
}

const metadata = dialogueUiMetadata('dialogue-panel', '对话面板', { width: 820, height: 240 }, sharpMetalProps);

// eslint-disable-next-line react-refresh/only-export-components
export const ui = {
  ...metadata,
  normalizeProps(raw: unknown) {
    const value = raw as { padding?: unknown } | null;
    const padding = value?.padding;
    return {
      ...metadata.normalizeProps(raw),
      padding: typeof padding === 'number' && Number.isFinite(padding) ? Math.max(0, padding) : 0,
    };
  },
  fields: [
    ...metadata.fields,
    { path: 'padding', label: '内边距', control: 'number' as const, group: '布局', min: 0 },
  ],
};
