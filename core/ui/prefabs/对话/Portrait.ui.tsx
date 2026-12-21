import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import { DialoguePortraitImage } from '../../../dialogue-preview/DialoguePortraitImage';
import { isDialoguePortrait } from '../../../dialogue-map/dialoguePortrait';
import { UiDialogueComponent } from '../../../ui-document/react/UiDialogueComponents';
import { dialogueUiMetadata } from '../metadata';

const sharpMetalProps = {
  fill: 'rgba(10, 12, 16, 0.85)',
  stroke: '#ffffff',
  strokeWidth: 1.5,
  cornerRadius: 0,
  textColor: '#ffffff',
};

export default function Portrait(props: UiReactComponentProps) {
  const { node, runtime } = props;
  const binding = node.bindings?.portrait;
  if (!binding) {
    return <UiDialogueComponent {...props} node={{ ...node, props: { ...node.props, ...sharpMetalProps } }} />;
  }

  const bound = runtime.resolveBinding(binding.source, binding.fallback);
  let value: unknown = bound;
  if (typeof bound === 'string') {
    try { value = JSON.parse(bound); }
    catch { value = undefined; }
  }
  return isDialoguePortrait(value) ? <DialoguePortraitImage portrait={value}
    style={{
      display: 'block',
      width: '100%',
      height: '100%',
      objectFit: 'contain',
      borderRadius: 0,
      background: 'rgba(10, 12, 16, 0.85)',
      border: '1.5px solid #ffffff',
      boxSizing: 'border-box',
    }} /> : null;
}

// eslint-disable-next-line react-refresh/only-export-components
const metadata = dialogueUiMetadata('portrait', '头像', { width: 390, height: 560 },
  { ...sharpMetalProps, accent: '#ffffff', fontSize: 112 });
export const ui = {
  ...metadata,
  bindableFields: [...metadata.bindableFields ?? [], { key: 'portrait', label: '对白头像（JSON）', propertyPath: 'portrait', valueType: 'string' as const }],
};
