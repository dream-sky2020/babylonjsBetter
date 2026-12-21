import { createRoot } from 'react-dom/client';
import { UiDocumentView } from '@/core/ui-document/UiDocumentView';
import { resolveUiPresentation } from '@/core/ui-document/uiDocument.presentation';
import { createReactUiDefinitionRegistry } from '@/core/ui-document/react/uiReactDefinitions';
import { loadDialoguePreviewPresetLibrary } from '@/core/dialogue-preview/dialoguePreviewPresetRepository';
import type { LabContext, LabModule } from '@/labs/kit';
import { LAB_UI_RUNTIME, type LabUiOverlay, type LabUiOverlayOptions, type LabUiRuntimeService } from './uiRuntime.service';

/** Provides a UI surface; callers own bindings, actions and their overlay handles. */
export function createLabUiRuntime(context: {
  viewport: Pick<LabContext['viewport'], 'openHtmlLayer'>;
  ui: Pick<LabContext['ui'], 'setStatus'>;
}, loadPresets = loadDialoguePreviewPresetLibrary) {
    const registry = createReactUiDefinitionRegistry();
    const active = new Set<LabUiOverlay>(); const pending = new Set<string>();
    let disposed = false;
    const service: LabUiRuntimeService = { async open(options: LabUiOverlayOptions) {
      const id = options.id.trim();
      if (disposed || !id || pending.has(id) || activeIds.has(id)) throw new Error(`UI 覆盖层 ID 无效或重复：${id}`);
      pending.add(id);
      try {
        const { followAnchor } = options;
        const library = !options.presetDocument || followAnchor ? await loadPresets() : undefined;
        const document = options.presetDocument ?? library?.[options.presetKey];
        const fallback = followAnchor ? library?.[followAnchor.fallbackPresetKey] : undefined;
        if (disposed) throw new Error('UI 运行模块已释放。');
        if (!document || document.presetKey !== options.presetKey) throw new Error(`UI 预设不存在：${options.presetKey}`);
        options.validatePreset?.(document);
        if (followAnchor && !fallback) throw new Error('气泡的备用 UI 预设不存在。');
        if (fallback) options.validatePreset?.(fallback);
        const passthrough = options.inputMode !== 'modal';
        const layer = context.viewport.openHtmlLayer({ id: `ui:${id}`, title: document.name, mode: 'overlay', inputMode: passthrough ? 'passthrough' : 'modal', chrome: false, initiallyVisible: true });
        const surface = followAnchor ? window.document.createElement('div') : layer.content;
        if (followAnchor) {
          Object.assign(surface.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
          layer.content.append(surface);
        }
        const root = createRoot(surface); let values = options.context ?? {}; let closed = false;
        let point = followAnchor?.read(), frame = 0, bubbleWidth = 0, bubbleHeight = 0;
        const placeBubble = () => {
          if (!followAnchor) return;
          if (!point) {
            surface.style.transform = '';
            return;
          }
          const { clientWidth: width, clientHeight: height } = layer.content;
          const x = Math.max(0, Math.min(width - bubbleWidth, point.x * width - bubbleWidth / 2));
          const anchorY = point.y * height;
          const above = anchorY - bubbleHeight - 8;
          const y = Math.max(0, Math.min(height - bubbleHeight, above >= 0 ? above : anchorY + 8));
          surface.style.transform = 'translate3d(' + Math.round(x) + 'px, ' + Math.round(y) + 'px, 0)';
        };
        layer.content.style.padding = '0'; layer.content.style.overflow = 'hidden';
        const displayMode = options.displayMode ?? 'fit';
        layer.content.dataset.uiDisplayMode = displayMode;
        const render = () => {
          if (closed) return;
          const viewport = displayMode === 'viewport' ? layer.content.getBoundingClientRect()
            : { width: layer.content.clientWidth, height: layer.content.clientHeight };
          if (displayMode === 'viewport' && (!viewport.width || !viewport.height)) return;
          const layoutDocument = followAnchor && !point ? fallback! : document;
          const drawingMode = point ? 'fit' : displayMode;
          const presentation = resolveUiPresentation(layoutDocument, viewport, {
            displayMode: drawingMode, anchor: point ? 'top-left' : options.anchor, devicePixelRatio: window.devicePixelRatio,
          });
          bubbleWidth = document.canvas.width * presentation.scale;
          bubbleHeight = document.canvas.height * presentation.scale;
          placeBubble();
          const onAction = (action: string) => { try { Promise.resolve(options.onAction?.(action)).catch(error => context.ui.setStatus(String(error), true)); } catch (error) { context.ui.setStatus(String(error), true); } };
          root.render(<UiDocumentView document={presentation.document} registry={registry} runtimeContext={values}
            onAction={onAction} passthrough={passthrough} pixelRatio={presentation.pixelRatio} style={{
              position: 'absolute', left: presentation.left, top: presentation.top, transformOrigin: 'top left',
              transform: drawingMode === 'fit' ? `scale(${presentation.scale})` : undefined,
              background: 'transparent', pointerEvents: 'none',
            }} />);
        };
        const followFrame = () => {
          if (closed) return;
          const anchored = !!point;
          point = followAnchor?.read();
          if (!!point !== anchored) render();
          else placeBubble();
          frame = requestAnimationFrame(followFrame);
        };
        if (followAnchor) frame = requestAnimationFrame(followFrame);
        const observer = new ResizeObserver(render); observer.observe(layer.content);
        let resolution: MediaQueryList | undefined;
        const observePixelRatio = () => {
          resolution?.removeEventListener('change', observePixelRatio);
          resolution = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
          resolution.addEventListener('change', observePixelRatio);
          render();
        };
        const handle: LabUiOverlay = {
          update(next) { if (!closed) { values = next; render(); } },
          show() { if (!closed) { layer.show(); render(); } },
          hide() { if (!closed) layer.hide(); },
          dispose() {
            if (closed) return;
            closed = true;
            if (followAnchor) cancelAnimationFrame(frame);
            observer.disconnect();
            resolution?.removeEventListener('change', observePixelRatio);
            root.unmount();
            layer.dispose();
            active.delete(handle);
            activeIds.delete(id);
          },
        };
        active.add(handle); activeIds.add(id);
        if (displayMode === 'viewport') observePixelRatio(); else render();
        return handle;
      } finally { pending.delete(id); }
    } };
    const activeIds = new Set<string>();
    return { service, dispose() { disposed = true; for (const overlay of [...active]) overlay.dispose(); } };
}

export const uiRuntimeLabModule: LabModule = {
  id: 'ui-runtime',
  setup(context) {
    const runtime = createLabUiRuntime(context);
    context.services.set(LAB_UI_RUNTIME, runtime.service);
    return runtime.dispose;
  },
};
