import { InspectorSection } from '@/core/ui/editor-kit';
import type { ResizeBounds } from './modelResize';
import type { SceneEnvironmentModel } from '@/core/scene/sceneEnvironment.types';
import { continuousSize, modelDimensions, planModelSize } from './modelResize';

const display = (n: number) => String(Number(n.toFixed(5)));

export function ModelSizeSection({ model, bounds, disabled, pending, draft, setDraft, submit }: {
  model: SceneEnvironmentModel; bounds: ResizeBounds; disabled: boolean; pending: boolean;
  draft: Record<number,string>; setDraft(value: Record<number,string>): void; submit(): void;
}) {
  const snap = model.array && !continuousSize(model.array);
  const actual = modelDimensions(model, bounds);
  if (!actual.every(Number.isFinite)) return null;
  const dirty = Object.keys(draft).length > 0;
  let plan: ReturnType<typeof planModelSize> | undefined;
  let error = '';
  try {
    plan = planModelSize(model, bounds, actual.map((_, i) => draft[i] === undefined ? undefined : Number(draft[i])));
  } catch (e) { error = (e as Error).message; }
  let hint = '按模型原点调整，纹理重复次数保持不变。';
  if (snap) hint = '普通阵列或自定义间距按整格调整。';
  else if (model.array?.mode === 'slice') hint = model.array.fill === 'stretch'
    ? '四角固定，中心连续拉伸。' : '四角固定，末格裁切至指定尺寸。';
  else if (model.array) hint = '保留端柱或四角，末段按剩余尺寸缩放。';
  return <InspectorSection title="尺寸 · Size" subtitle="局部轴 · 场景单位">
    <fieldset className="environment-fields model-size" disabled={disabled || pending}>
      <div className="model-size-inputs">
        {['宽 X', '高 Y', '深 Z'].map((label, i) => {
          const step = Math.abs((bounds.stride?.[i] ?? 0) * (model.scaling?.[i] ?? 1));
          const fixed = (model.array ? step : actual[i]) < 1e-6;
          return <label key={label}><span>{label}</span>
            <input type="number" min={model.array && snap ? display(Math.max(0, actual[i] - step * (model.array.count[i] - (model.array.mode ? 3 : 1)))) : 0} step={snap && !fixed ? step : 'any'} aria-label={'尺寸 ' + label}
              title={fixed ? '该轴没有厚度或可重复的模块' : undefined} disabled={fixed}
              value={draft[i] ?? display(actual[i])}
              onChange={e => { setDraft({ ...draft, [i]: e.target.value }); }}
              onKeyDown={e => {
                if (e.key === 'Enter' && plan && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
                if (e.key === 'Escape') { setDraft({}); }
              }} />
          </label>;
        })}
      </div>
      {plan && model.array && <div className="size-result">
        {dirty ? '可铺尺寸 ' : '当前尺寸 '}{plan.size.map(display).join(' × ')}{snap && ' · ' + plan.next.array!.count.join(' × ') + ' 件'}
      </div>}
    </fieldset>
    {error && <p role="alert" style={{ color: '#ff9d9d' }}>{error}</p>}
    <p>{pending ? '请先应用或放弃下方的声明修改。' : hint}</p>
  </InspectorSection>;
}

