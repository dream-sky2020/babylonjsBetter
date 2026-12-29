import type { UiReactComponentProps } from '../../../../core/ui-document/uiDocument.types.ts';

export type ViewProps = Pick<UiReactComponentProps, 'node' | 'runtime'>;
export function reader({ node, runtime }: ViewProps) {
  return (key: string, fallback: unknown = node.props[key], source = '') => {
    const b = node.bindings?.[key];
    return runtime.resolveBinding(b?.source ?? source, b?.fallback ?? fallback) ?? fallback;
  };
}
export function decode(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}
export function textRows(raw: unknown) {
  const rows = decode(raw);
  return Array.isArray(rows)
    ? rows.filter(
        (v): v is { id: string; text: string } => !!v && typeof v.id === 'string' && typeof v.text === 'string',
      )
    : [];
}
