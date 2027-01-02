import { useState } from 'react';
import type { SceneEnvironmentPreset } from '../scene/sceneEnvironment.types.ts';
import {
  environmentFields,
  environmentTarget,
  fieldValue,
  formatField,
  assign,
  parseField,
} from './sceneEnvironmentFields.ts';
import { VisualProperty } from './VisualProperty.tsx';
import { liveField } from './sceneDraft.ts';

// Only edit fields which can be synchronized without replacing a live node.
export function LiveVisualInspector({
  preset,
  id,
  disabled,
  write,
}: {
  preset: SceneEnvironmentPreset;
  id: string;
  disabled: boolean;
  write(p: SceneEnvironmentPreset): void;
}) {
  const fields = environmentFields(preset, id, []).filter((f) => liveField(id, f.path));
  const [changes, change] = useState<Record<string, string>>({});
  const [error, fail] = useState('');
  const target = environmentTarget(preset, id);
  return (
    <fieldset disabled={disabled} className="environment-fields">
      <legend>{id.startsWith('light:') ? '光源' : '材质'}</legend>
      {fields.map((f) => (
        <VisualProperty
          key={f.path}
          field={f}
          value={changes[f.path] ?? formatField(fieldValue(target, f.path), f.type)}
          onChange={(text) => change((prev) => ({ ...prev, [f.path]: text }))}
        />
      ))}
      {error && <small role="alert">{error}</small>}
      <button
        type="button"
        disabled={!Object.keys(changes).length}
        onClick={() => {
          try {
            const next = structuredClone(preset),
              node = environmentTarget(next, id);
            for (const f of fields)
              if (f.path in changes) assign(node, f.path.split('.'), parseField(f, changes[f.path].trim()));
            write(next);
            change({});
            fail('');
          } catch (e) {
            fail(String(e));
          }
        }}
      >
        应用并预览
      </button>
    </fieldset>
  );
}
