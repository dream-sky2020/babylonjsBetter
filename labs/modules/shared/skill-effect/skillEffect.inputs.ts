import { stringify } from 'smol-toml';
import type { SkillEffectInputs } from './skillEffect.service';

/** Build only from declarations. References are local test values, never writes to Lab memory. */
export function mountTestInputs(container: HTMLElement, specs: SkillEffectInputs, values?: Record<string, unknown>) {
  const fields: (() => [string, unknown] | undefined)[] = [];
  container.replaceChildren();
  for (const [name, spec] of Object.entries(specs)) {
    const label = document.createElement('label');
    label.textContent = name + (spec.ref ? ' · 模拟引用' : spec.type ? ' · ' + spec.type : '');
    container.append(label);
    if (spec.key) {
      label.append(' · 读取 ' + [spec.key, spec.path].flat().filter(Boolean).join('.'));
      continue;
    }
    const structured = spec.type === 'toml' || spec.type === 'json';
    const control = document.createElement(structured ? 'textarea' : 'input');
    control.dataset.fxInput = name;
    control.setAttribute('aria-label', name);
    if (control instanceof HTMLTextAreaElement) {
      control.rows = Math.min(8, Math.max(3, String(spec.default ?? '').split('\n').length));
      control.spellcheck = false;
    } else if (spec.type === 'boolean') {
      control.type = 'checkbox';
      control.checked = spec.default === true;
    } else if (spec.type === 'number' || spec.type === 'integer') {
      control.type = 'number';
      control.step = spec.type === 'integer' ? '1' : 'any';
    }
    control.value = String(spec.default ?? (spec.ref && spec.type === 'integer' ? 0 : ''));
    label.append(control);
    const auto = document.createElement('input');
    if (spec.random !== undefined) {
      auto.type = 'checkbox';
      auto.checked = control.disabled = true;
      auto.onchange = () => { control.disabled = auto.checked; };
      const row = document.createElement('label');
      row.append(auto, ' 按种子生成 ' + name);
      row.title = spec.random;
      container.append(row);
    }
    if (values && Object.hasOwn(values, name)) {
      const initial = values[name];
      if (control instanceof HTMLInputElement && control.type === 'checkbox') control.checked = initial === true;
      else control.value = structured ? (spec.type === 'toml' ? stringify(initial as Record<string, unknown>) : JSON.stringify(initial, null, 2)) : String(initial);
      auto.checked = control.disabled = false;
    }
    fields.push(() => {
      if (auto.checked) return;
      let value: unknown = control.value;
      if (control instanceof HTMLInputElement) {
        if (control.type === 'checkbox') value = control.checked;
        if (control.type === 'number') {
          if (!control.value || !control.checkValidity()) throw Error('请检查输入 ' + name);
          value = control.valueAsNumber;
        }
      }
      return [name, spec.ref ? { kind: 'shared-variable', variableId: 'test.' + name,
        valueType: spec.type, read: () => value } : value];
    });
  }
  return () => Object.fromEntries(fields.flatMap(read => {
    const pair = read();
    return pair ? [pair] : [];
  }));
}
