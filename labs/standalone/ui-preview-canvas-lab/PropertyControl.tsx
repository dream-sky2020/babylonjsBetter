import type { UiNode, UiPropertyField } from '@/core/ui-document';
import { NumberField } from './Numeric';
import { AssetControl, ColorControl } from './VisualControls';
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const getProp = (node: UiNode, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (value, key) => (value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined),
      node.props,
    );
export const setProp = (node: UiNode, path: string, value: unknown) => {
  if (path === 'src' && node.props.src !== value) {
    delete node.props.sourceRect;
    delete node.props.spriteName;
  }
  const parts = path.split('.');
  let target = node.props;
  parts.slice(0, -1).forEach((part) => {
    if (!target[part] || typeof target[part] !== 'object') target[part] = {};
    target = target[part] as Record<string, unknown>;
  });
  target[parts.at(-1) ?? path] = value;
};

export const PropertyControl = ({
  defaults,
  field,
  node,
  update,
  mixed,
  relative,
}: {
  defaults: Record<string, unknown>;
  mixed?: boolean;
  relative?(s: string): void;
  field: UiPropertyField;
  node: UiNode;
  update(value: unknown): void;
}) => {
  const value =
    (field.path === 'viewport' && node.props.clipChildren && !node.props.viewport
      ? 'clip'
      : getProp(node, field.path)) ?? defaults[field.path];
  if (field.control === 'image' || field.control === 'font')
    return <AssetControl label={field.label} kind={field.control} value={String(value ?? '')} update={update} />;
  if (field.control === 'textarea')
    return (
      <label className="text-field">
        <span>{field.label}</span>
        <textarea rows={4} value={String(value ?? '')} onChange={(event) => update(event.target.value)} />
      </label>
    );
  if (field.path === 'imageMode')
    return (
      <div className="ui-image-modes" role="group" aria-label="图片显示模式">
        {field.options?.map((option) => (
          <button
            type="button"
            key={option.value}
            aria-pressed={value === option.value}
            onClick={() => update(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    );
  if (field.control === 'select')
    return (
      <label className="select-field">
        <span>{field.label}</span>
        <select value={String(value ?? '')} onChange={(event) => update(event.target.value)}>
          {field.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    );
  if (field.control === 'color')
    return <ColorControl label={field.label} value={String(value ?? '#000000')} update={update} />;
  if (field.control === 'checkbox')
    return (
      <label className="select-field">
        <span>{field.label}</span>
        <input
          type="checkbox"
          ref={(input) => {
            if (input) input.indeterminate = !!mixed;
          }}
          checked={!mixed && Boolean(value)}
          onChange={(event) => update(event.target.checked)}
        />
      </label>
    );
  if (field.control === 'number')
    return (
      <NumberField
        label={field.label}
        relative={relative}
        value={mixed ? '' : Number(value ?? 0)}
        min={field.min}
        max={field.max}
        step={field.step}
        onChange={(n) => update(clamp(n, field.min ?? -Infinity, field.max ?? Infinity))}
      />
    );
  return (
    <label className="text-field">
      <span>{field.label}</span>
      <input value={String(value ?? '')} onChange={(event) => update(event.target.value)} />
    </label>
  );
};
