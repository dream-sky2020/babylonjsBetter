import { createLab } from '@/labs/kit';
import type { LabModule } from '@/labs/kit/labKit.types';
import { skillEffectLabModule } from '@/labs/modules/shared/skill-effect';
import { stage } from '@/core/skill-effect/projection.js';
import '@/labs/kit/styles.css';
import './stage.css';

const testStage: LabModule = {
  id: 'skill-effect-stage',
  setup({ scene, viewport }) {
    const original = scene.clearColor.clone();
    const layer = viewport.openHtmlLayer({ id: 'skill-effect-stage', title: '特效参考画面',
      mode: 'overlay', inputMode: 'passthrough', chrome: false, initiallyVisible: true });
    const view = layer.content;
    view.classList.add('effect-stage');
    view.innerHTML = `
      <div class="effect-frame"><span>816 × 624</span></div>
      <div class="effect-stage-bar">
        <span>预览背景</span>
        <button data-tone="0.055" aria-pressed="true">深色</button>
        <button data-tone="0.45">中灰</button>
        <button data-tone="0.94">浅色</button>
        <label><input type="checkbox" checked>参考网格</label>
      </div>`;
    const frame = view.querySelector<HTMLElement>('.effect-frame')!;
    const checkbox = view.querySelector('input')!;
    checkbox.onchange = () => { frame.hidden = !checkbox.checked; };
    const buttons = view.querySelectorAll<HTMLButtonElement>('button');
    for (const button of buttons) button.onclick = () => {
      const tone = Number(button.dataset.tone);
      scene.clearColor.set(tone, tone, tone, 1);
      view.classList.toggle('light', tone > .4);
      for (const other of buttons) other.setAttribute('aria-pressed', String(button === other));
    };
    buttons[0].click();
    const resize = new ResizeObserver(() => {
      const scale = Math.min(view.clientWidth / stage.width, view.clientHeight / stage.height);
      frame.style.width = stage.width * scale + 'px';
      frame.style.height = stage.height * scale + 'px';
      frame.style.setProperty('--cell', 48 * scale + 'px');
    });
    resize.observe(view);
    return { dispose() { resize.disconnect(); layer.dispose(); scene.clearColor.copyFrom(original); } };
  },
};
const host = await createLab({
  labId: 'skill-effect-test-lab', root: document.getElementById('root')!, title: '技能特效测试 Lab',
  initialWorkspace: { objectsOpen: false, rightWidth: 368 },
  description: '选择特效配置，点击画面指定播放位置。通过面板调整参数、种子和倍速，观察并发实例。',
  modules: [skillEffectLabModule.id, testStage.id],
  catalog: { [skillEffectLabModule.id]: skillEffectLabModule, [testStage.id]: testStage },
});
window.addEventListener('pagehide', event => { if (!event.persisted) host.dispose(); });
