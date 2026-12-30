import type { LabContext } from '../../../kit/labKit.types.ts';
import { moduleId, runFramePatterns, isRunFramePattern, minAnimationFps, maxAnimationFps, isAnimationFps, animationSpeedFields, isIdleCycleCount, defaultSampling, prescaleFactors, maxOffsetPercent, centeredOffsets, type PlayerAppearanceConfig, offsetField, offsetAxes } from './playerAppearance.config';
import { createLabField, createLabStatus, createLabSwitch } from '@/labs/kit/labUi';

export function createPlayerAppearancePanel(context: LabContext, appearance: PlayerAppearanceConfig, config: LabContext['config'], setBlinkRange: (minimum: number, maximum: number) => void) {
  const panel = context.ui.addPanel(moduleId, '玩家外观');
  for (const { key, label } of animationSpeedFields) {
    const input = document.createElement('input');
    input.type = 'number';
    input.min = String(minAnimationFps);
    input.max = String(maxAnimationFps);
    input.step = 'any';
    input.dataset.labSetting = key;
    input.value = String(appearance[key]);
    input.addEventListener('change', () => {
      const value = input.valueAsNumber;
      if (isAnimationFps(value)) {
        if (config) config.update(moduleId, { [key]: value });
        else appearance[key] = value;
      }
      input.value = String(appearance[key]);
    });
    panel.content.append(createLabField(label, input));
  }
  const previewRun = createLabSwitch('移动时播放跑步动画', appearance['preview-run']);
  previewRun.input.dataset.labSetting = 'preview-run';
  previewRun.input.addEventListener('change', () => {
    const enabled = previewRun.input.checked;
    if (config) config.update(moduleId, { 'preview-run': enabled });
    else appearance['preview-run'] = enabled;
  });
  const runFramePicker = document.createElement('select');
  runFramePicker.dataset.labSetting = 'run-frame-parity';
  for (const [key, { label, rows }] of Object.entries(runFramePatterns)) {
    const order = key === 'alternating' ? '奇数一轮 → 偶数一轮' : rows.map(row => row + 1).join('、');
    runFramePicker.add(new Option(`${label}（${order}）`, key));
  }
  runFramePicker.value = appearance['run-frame-parity'];
  runFramePicker.addEventListener('change', () => {
    const value = runFramePicker.value;
    if (!isRunFramePattern(value)) return;
    if (config) config.update(moduleId, { 'run-frame-parity': value });
    else appearance['run-frame-parity'] = value;
  });
  panel.content.append(previewRun.row, createLabField('跑步取帧', runFramePicker));
  const blinkFields = [
    { key: 'blink-min-cycles', label: '眨眼间隔 · 最少待机轮数' },
    { key: 'blink-max-cycles', label: '眨眼间隔 · 最多待机轮数' },
  ] as const;
  const blinkControls = blinkFields.map(({ key, label }) => {
    const input = document.createElement('input');
    input.type = 'number';
    input.step = '1';
    input.dataset.labSetting = key;
    input.addEventListener('change', () => {
      const value = input.valueAsNumber;
      if (isIdleCycleCount(value)) {
        setBlinkRange(
          key === 'blink-min-cycles' ? value : appearance['blink-min-cycles'],
          key === 'blink-max-cycles' ? value : appearance['blink-max-cycles'],
        );
      }
      syncBlinkControls();
    });
    panel.content.append(createLabField(label, input));
    return { key, input };
  });
  function syncBlinkControls() {
    for (const { key, input } of blinkControls) {
      input.min = String(key === 'blink-max-cycles' ? appearance['blink-min-cycles'] : 1);
      input.value = String(appearance[key]);
    }
  }
  syncBlinkControls();
  const samplingRow = document.createElement('label');
  samplingRow.className = 'lab-field';
  samplingRow.textContent = '贴图采样';
  const sampling = document.createElement('select');
  sampling.dataset.labSetting = 'texture-sampling';
  sampling.append(
    new Option('默认三线性', defaultSampling),
    ...Object.entries(prescaleFactors).map(([value, factor]) => new Option(`最近邻预放大 ${factor}× + 三线性`, value)),
  );
  sampling.value = appearance['texture-sampling'];
  samplingRow.append(sampling);
  const samplingStatus = createLabStatus('');
  samplingStatus.setAttribute('role', 'status');
  samplingStatus.hidden = true;
  const debugDirections = createLabSwitch('调试：对比四方向精灵', appearance['debug-directions']);
  debugDirections.input.dataset.labSetting = 'debug-directions';
  const debugComparison = createLabSwitch('调试：角色图对比', appearance['debug-compare-atlases']);
  debugComparison.input.dataset.labSetting = 'debug-compare-atlases';
  const comparisonLayoutRow = document.createElement('label');
  comparisonLayoutRow.className = 'lab-field';
  comparisonLayoutRow.textContent = '对比布局';
  const comparisonLayout = document.createElement('select');
  comparisonLayout.dataset.labSetting = 'comparison-layout';
  comparisonLayout.append(
    new Option('右侧三行四列', 'rows'),
    new Option('左侧三行四列', 'left-rows'),
    new Option('左、右、上各一组四方向', 'crosses'),
  );
  comparisonLayout.value = appearance['comparison-layout'];
  comparisonLayoutRow.append(comparisonLayout);
  comparisonLayoutRow.hidden = !debugComparison.input.checked;
  const comparisonStatus = createLabStatus('');
  comparisonStatus.hidden = !debugComparison.input.checked;
  panel.content.append(samplingRow, samplingStatus, debugDirections.row, debugComparison.row, comparisonLayoutRow, comparisonStatus);
  const readout = createLabStatus('');
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = '恢复脚底居中';

  const controls = offsetAxes.map(({ key, label }) => {
    const row = document.createElement('div');
    row.className = 'lab-field';
    const caption = document.createElement('span');
    caption.textContent = label;
    const inputs = document.createElement('div');
    inputs.className = 'player-appearance-offset-inputs';

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.dataset.labSetting = key;
    slider.setAttribute('aria-label', `${label}滑块`);
    const number = document.createElement('input');
    number.type = 'number';
    number.inputMode = 'decimal';
    number.dataset.footOffsetInput = key;
    number.setAttribute('aria-label', `${label}百分比`);
    for (const control of [slider, number]) {
      control.min = String(-maxOffsetPercent);
      control.max = String(maxOffsetPercent);
      control.step = 'any';
    }

    // 拖动仍以整数百分比调整，滑块也能显示输入框设置的小数值。
    slider.addEventListener('input', () => setOffsets({ [key]: Math.round(slider.valueAsNumber) }));
    number.addEventListener('input', () => {
      const value = number.valueAsNumber;
      if (offsetField.valid(value)) setOffsets({ [key]: value }, number);
    });
    const commit = () => {
      const value = number.valueAsNumber;
      if (Number.isFinite(value)) {
        setOffsets({ [key]: Math.max(-maxOffsetPercent, Math.min(maxOffsetPercent, value)) });
      } else {
        number.value = String(appearance[key]);
      }
    };
    number.addEventListener('blur', commit);
    number.addEventListener('keydown', event => {
      if (event.key === 'Enter') commit();
    });

    inputs.append(slider, number);
    row.append(caption, inputs);
    panel.content.append(row);
    return { key, slider, number };
  });

  function syncControls(activeInput?: HTMLInputElement) {
    for (const { key, slider, number } of controls) {
      const value = String(appearance[key]);
      slider.value = value;
      slider.setAttribute('aria-valuetext', `${value}%`);
      if (number !== activeInput) number.value = value;
    }
    readout.textContent = `格面宽度的 ${appearance['foot-offset-x']}%，深度的 ${appearance['foot-offset-z']}%`;
  }

  function setOffsets(patch: Partial<typeof centeredOffsets>, activeInput?: HTMLInputElement) {
    if (config) config.update(moduleId, patch);
    else Object.assign(appearance, patch);
    syncControls(activeInput);
  }

  reset.addEventListener('click', () => setOffsets(centeredOffsets));
  panel.content.append(readout, reset);
  syncControls();
  return {
    debugDirections, samplingStatus, comparisonStatus, debugComparison, comparisonLayoutRow,
    comparisonLayout, sampling,
  };
}
