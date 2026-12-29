import {reader,textRows} from '../../../../config/uiPreviewPresets/scripts/shared/fields.logic';
import type { CSSProperties } from 'react';
import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import { basicUiMetadata } from '../metadata';


const sharpMetalMessageProps = {
  fill: 'rgba(10, 12, 16, 0.85)',
  stroke: '#ffffff',
  strokeWidth: 1.5,
  accent: '#ffffff',
  cornerRadius: 0,
  textColor: '#ffffff',
  fontSize: 15,
};

export default function MessageList({ node, runtime }: UiReactComponentProps) {
  const messages = textRows(reader({node,runtime})("items","[]"));
  const p = { ...sharpMetalMessageProps, ...node.props };
  const strokeWidth = Number(p.strokeWidth ?? 1.5);
  const stroke = String(p.stroke || sharpMetalMessageProps.stroke);
  const accent = String(p.accent || stroke);

  const itemStyle: CSSProperties = {
    boxSizing: 'border-box',
    padding: '7px 14px',
    borderTop: `${strokeWidth}px solid ${stroke}`,
    borderRight: `${strokeWidth}px solid ${stroke}`,
    borderBottom: `${strokeWidth}px solid ${stroke}`,
    borderLeft: `4px solid ${accent}`,
    borderRadius: Number(p.cornerRadius ?? 0),
    background: String(p.fill || sharpMetalMessageProps.fill),
    color: String(p.textColor || sharpMetalMessageProps.textColor),
    fontSize: Number(p.fontSize ?? 15),
    fontWeight: 500,
    letterSpacing: '0.03em',
    lineHeight: 1.45,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    maxWidth: '100%',
  };

  return (
    <div data-ui-part="root"
      role="log"
      aria-label="消息栏"
      className="lab-message-bar"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 8,
        width: 'max-content',
        maxWidth: '100%',
        pointerEvents: 'none',
      }}
    >
      {messages.map((message) => (
        <div data-ui-part="message" data-ui-key={message.id} key={message.id} className="lab-message-bar-item" style={itemStyle}>
          {message.text}
        </div>
      ))}
    </div>
  );
}

const base = basicUiMetadata('label', true);
// eslint-disable-next-line react-refresh/only-export-components
export const ui = {
  ...base,
  type: 'message-list',
  label: '消息列表',
  defaultSize: { width: 360, height: 260 },
  normalizeProps(raw: unknown) {
    const rawObj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    return {
      ...base.normalizeProps({ ...sharpMetalMessageProps, ...rawObj }),
    };
  },
  fields: base.fields.filter((field) => field.group === '外观'),
  bindableFields: [{ key: 'items', label: '消息列表（JSON）', propertyPath: 'content', valueType: 'string' as const }],
};
