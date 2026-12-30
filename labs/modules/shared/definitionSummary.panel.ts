import type { LabContext } from '../../kit/labKit.types';

export function mountDefinitionSummary(
  ui: LabContext['ui'],
  definition: { key: string; label: string },
  summary: string,
) {
  const panel = ui.addPanel(definition.key, definition.label, { category: 'modules' });
  panel.content.textContent = summary;
  return () => panel.root.remove();
}
