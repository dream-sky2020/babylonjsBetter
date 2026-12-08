import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import presetJson from '@/config/uiPreviewPresets/bottom_pixel_panel.json';
import { parseUiDocument } from '@/core/ui-document';
import { UiDocumentView } from '@/core/ui-document/UiDocumentView';
import { UiDefinitionRegistry } from '@/core/ui-document/uiDefinition.registry';
import BottomPixelPanel, { ui } from '@/core/ui/prefabs/基础/BottomPixelPanel.ui';
import { pixelPanelScale } from '@/core/ui/prefabs/基础/pixelPanelGrid';
import {
  getPixelPanelFrame, getPixelPanelFrameUrl, getPixelPanelSampling, normalizePixelPanelScale,
  pixelPanelFrames, pixelPanelSamplingOptions,
} from '@/core/ui/prefabs/基础/pixelPanelFrames';
import './style.css';

const preset = parseUiDocument(presetJson, presetJson.presetKey);
const panel = preset.nodes['bottom-panel'];
if (panel.layout.mode !== 'rect-transform') throw new Error('底部像素面板预设必须使用锚点布局。');
const layout = panel.layout;
const registry = new UiDefinitionRegistry();
registry.register({ ...ui, component: BottomPixelPanel });

function BottomPixelPanelTestLab() {
  const [frame, setFrame] = useState(getPixelPanelFrame(panel.props.frame).id);
  const [widthPercent, setWidthPercent] = useState(92);
  const [height, setHeight] = useState(layout.sizeDelta.y);
  const [pixelScale, setPixelScale] = useState(normalizePixelPanelScale(panel.props.pixelScale));
  const [sampling, setSampling] = useState(getPixelPanelSampling(panel.props.sampling).value);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const viewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!viewport.current) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) });
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);

  const widthDelta = -Math.round(size.width * (100 - widthPercent) / 100);
  const viewportMinHeight = height - layout.anchoredPosition.y + 2;
  const document = {
    ...preset,
    canvas: { ...preset.canvas, ...size },
    nodes: { ...preset.nodes, [panel.id]: {
      ...panel,
      layout: { ...layout, sizeDelta: { x: widthDelta, y: height } },
      props: { ...panel.props, frame, pixelScale, sampling },
    } },
  };

  return <main>
    <header>
      <h1>底部像素面板测试 Lab</h1>
      <nav aria-label="相关页面">
        <a href="../ui-preview-canvas-lab/index.html?preset=bottom_pixel_panel">在布局编辑器中打开预设</a>
        <a href="../../../index.html">Lab 首页</a>
      </nav>
    </header>
    <div className="viewport" ref={viewport} aria-label="底部面板预览" style={{ minHeight: viewportMinHeight }}>
      {size.width > 0 && <UiDocumentView document={document} registry={registry} mode="preview" />}
    </div>
    <div className="preview-controls">
      <label>面板宽度 <output>{widthPercent}%</output>
        <input type="range" min={30} max={100} value={widthPercent} onChange={event => setWidthPercent(event.currentTarget.valueAsNumber)} />
      </label>
      <label>面板高度 <output>{height}px</output>
        <input type="range" min={40} max={320} value={height} onChange={event => setHeight(event.currentTarget.valueAsNumber)} />
      </label>
      <label>像素倍率 <output>{pixelScale}×</output>
        <input type="range" min={pixelPanelScale.min} max={pixelPanelScale.max} step={pixelPanelScale.step}
          value={pixelScale} onChange={event => setPixelScale(event.currentTarget.valueAsNumber)} />
      </label>
      <label>贴图采样
        <select value={sampling} onChange={event => setSampling(event.currentTarget.value)}>
          {pixelPanelSamplingOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
    </div>
    <section aria-labelledby="frame-heading">
      <h2 id="frame-heading">边框样式</h2>
      <div className="frame-gallery">
        {pixelPanelFrames.map(option => <button key={option.id} type="button" aria-pressed={frame === option.id}
          onClick={() => setFrame(option.id)}>
          <img src={getPixelPanelFrameUrl(option)} alt="" width={100} height={100} />
          <span>{option.label}</span>
        </button>)}
      </div>
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<BottomPixelPanelTestLab />);
