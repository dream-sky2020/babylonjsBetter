type Props = {
  value: unknown;
  label: string;
  checkClass: string;
  onChange(value: unknown): void;
};

export function VisualObjectsField({ value, label, checkClass, onChange }: Props) {
  const objects = Array.isArray(value) ? value : [];
  const json = JSON.stringify(value, null, 2) ?? '';
  return <div>
    {objects.map((object, index) => {
      if (object?.kind !== 'model' && object?.kind !== 'sphere') return null;
      return <label className={checkClass} key={index}>
        <input type="checkbox" checked={object.followStackPriority !== false} onChange={event => {
          const followStackPriority = event.currentTarget.checked;
          onChange(objects.map((entry, i) => i === index ? { ...entry, followStackPriority } : entry));
        }} />
        <span>{String(object.name ?? index + 1)} · 跟随实体堆叠优先级</span>
      </label>;
    })}
    <label><span>{label}</span>
      <textarea key={json} rows={5} defaultValue={json}
        onInput={event => event.currentTarget.setCustomValidity('')}
        onBlur={event => {
          const input = event.currentTarget;
          if (input.value === json) return;
          let next: unknown;
          try { next = input.value.trim() ? JSON.parse(input.value) : undefined; }
          catch {
            input.setCustomValidity('请输入合法 JSON');
            input.reportValidity();
            return;
          }
          onChange(next);
        }} />
    </label>
  </div>;
}
