import {startScripts} from '@/core/ui-script/registry';
import {mounts} from '@/core/ui-script';
import {UiRuntimeTree} from '@/core/ui-document/uiRuntimeTree';
import {runtimeView,type UiItemScope} from '@/core/ui-document/uiRuntimeView';
import { createRoot } from 'react-dom/client';
import { UiDocumentView } from '@/core/ui-document/UiDocumentView';
import { resolveUiPresentation } from '@/core/ui-document/uiDocument.presentation';
import { createReactUiDefinitionRegistry } from '@/core/ui-document/react/uiReactDefinitions';
import { loadDialoguePreviewPresetLibrary } from '@/core/dialogue-preview/dialoguePreviewPresetRepository';
import type { LabContext, LabModule } from '@/labs/kit';
import { LAB_UI_RUNTIME, type LabUiOverlay, type LabUiOverlayOptions, type LabUiRuntimeService } from './uiRuntime.service';

/** Provides a UI surface; callers own bindings, actions and their overlay handles. */
export function createLabUiRuntime(context: {
  previewRoot?: HTMLElement;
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
        const nodes=new UiRuntimeTree(document,options.context);
        const scripts=mounts(document).length?await startScripts(document,nodes,false,options.inputs??{},d=>{
          if(d.level!=='跟踪')context.ui.setStatus(d.id+' · '+d.message,true);
        },()=>disposed,options.onAction):undefined;
        if(disposed){scripts?.dispose();nodes.dispose();throw Error('UI 运行模块已释放')}
        const passthrough = options.inputMode !== 'modal';
        const layer = context.viewport.openHtmlLayer({ id: `ui:${id}`, title: document.name, mode: 'overlay', inputMode: passthrough ? 'passthrough' : 'modal', chrome: false, initiallyVisible: true });
        const surface = followAnchor ? window.document.createElement('div') : layer.content;
        if (followAnchor) {
          Object.assign(surface.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
          layer.content.append(surface);
        }
        scripts?.connect(surface);
        const root = createRoot(surface); let closed = false;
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
        let lastWarning='';
        const render = () => {
          if (closed) return;
          const mode = context.previewRoot ? (context.previewRoot.dataset.logicalViewport === 'viewport' ? 'viewport' : 'fit') : displayMode;
          layer.content.dataset.uiDisplayMode = mode;
          const viewport = mode === 'viewport' && !context.previewRoot ? layer.content.getBoundingClientRect()
            : { width: layer.content.clientWidth, height: layer.content.clientHeight };
          if (mode === 'viewport' && (!viewport.width || !viewport.height)) return;
          const current=nodes.getSnapshot();
          const view=followAnchor&&!point?runtimeView(fallback!,current.values):current;
          const layoutDocument=view.document;
          const notices=view.warnings.join('；');
          if(notices&&notices!==lastWarning)context.ui.setStatus(notices,true);
          lastWarning=notices;
          const drawingMode = point ? 'fit' : mode;
          const presentation = resolveUiPresentation(layoutDocument, viewport, {
            displayMode: drawingMode, anchor: point ? 'top-left' : options.anchor, devicePixelRatio: window.devicePixelRatio,
          });
          bubbleWidth = document.canvas.width * presentation.scale;
          bubbleHeight = document.canvas.height * presentation.scale;
          placeBubble();
          const onAction = (action: string,value?:string,item?:UiItemScope) => { try { if(scripts?.action(action,value,item))return; Promise.resolve(options.onAction?.(action,value,item)).catch(error => context.ui.setStatus(String(error), true)); } catch (error) { context.ui.setStatus(String(error), true); } };
          root.render(<UiDocumentView document={presentation.document} registry={registry} itemScopes={view.items} runtimeContext={view.values}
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
        const layoutObserver = context.previewRoot ? new window.MutationObserver(render) : undefined;
        if (context.previewRoot) layoutObserver?.observe(context.previewRoot,{attributes:true,attributeFilter:['data-logical-viewport']});
        const observer = new ResizeObserver(render); observer.observe(layer.content);
        let resolution: MediaQueryList | undefined;
        const observePixelRatio = () => {
          resolution?.removeEventListener('change', observePixelRatio);
          resolution = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
          resolution.addEventListener('change', observePixelRatio);
          render();
        };
        const focusEvents = options.onItemFocus ? new AbortController() : undefined;
        if (focusEvents && options.onItemFocus) {
          const notify = options.onItemFocus;
          const itemAt = (target: EventTarget | null) => {
            if (!(target instanceof Element) || !surface.contains(target)) return;
            const id = target.closest('[data-ui-node]')?.getAttribute('data-ui-node');
            return id ? nodes.getSnapshot().items.get(id) : undefined;
          };
          const listener = { signal: focusEvents.signal };
          surface.addEventListener('pointerover', e => notify(itemAt(e.target) ?? itemAt(surface.ownerDocument.activeElement)), listener);
          surface.addEventListener('pointerout', e => {
            if (!itemAt(e.relatedTarget)) notify(itemAt(surface.ownerDocument.activeElement));
          }, listener);
          surface.addEventListener('focusin', e => notify(itemAt(e.target)), listener);
          surface.addEventListener('focusout', e => {
            if (!itemAt(e.relatedTarget)) notify();
          }, listener);
        }
        nodes.subscribe(render);
        const handle: LabUiOverlay = {
          nodes,scripts,
          setInputs(values,id){if(!closed)scripts?.setInputs(values,id)},
          call(path,...args){if(!scripts||closed)throw Error('脚本不可用');return scripts.call(path,...args)},
          on(path,listener){if(!scripts||closed)throw Error('脚本不可用');return scripts.on(path,listener)},
          update(next) { if (!closed) {if(scripts)scripts.update(next);else nodes.update(next)} },
          show() { if (!closed) { layer.show(); scripts?.show(); render(); } },
          hide() { if (!closed) {scripts?.hide();layer.hide();} },
          dispose() {
            if (closed) return;
            closed = true;
            focusEvents?.abort();
            if (followAnchor) cancelAnimationFrame(frame);
            layoutObserver?.disconnect();
            observer.disconnect();
            resolution?.removeEventListener('change', observePixelRatio);
            scripts?.dispose();
            root.unmount();
            nodes.dispose();
            layer.dispose();
            active.delete(handle);
            activeIds.delete(id);
          },
        };
        for(const member of scripts?.controller?.members??[]){
          if(member.kind!=='expose')continue;
          if(member.name in handle||member.name==='then'){
            context.ui.setStatus('公开方法与覆盖层接口重名，请使用 call 调用 '+member.name,true);
          }else Object.defineProperty(handle,member.name,{value:(...args:unknown[])=>handle.call(member.name,...args)});
        }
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
