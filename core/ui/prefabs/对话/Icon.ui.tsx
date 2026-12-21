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

export default function Icon(props: UiReactComponentProps) {
  return <UiDialogueComponent {...props} node={{ ...props.node, props: { ...props.node.props, ...sharpMetalProps } }} />;
}

// eslint-disable-next-line react-refresh/only-export-components
export const ui = dialogueUiMetadata('icon', '图标', { width: 48, height: 48 },
  { ...sharpMetalProps, fontSize: 20 });
