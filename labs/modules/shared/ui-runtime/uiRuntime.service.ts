import type {UiRuntimeTree} from '@/core/ui-document/uiRuntimeTree';
import type {UiItemScope} from '@/core/ui-document/uiRuntimeView';
import { createServiceToken } from '@/core/system-runtime/ServiceToken';
import type { UiDocument } from '@/core/ui-document/uiDocument.types';
import type { UiDisplayMode } from '@/core/ui-document/uiDocument.presentation';

export type LabUiOverlay = {
  readonly scripts?: import('@/core/ui-script/runtime').ScriptRuntime;
  setInputs(values:Record<string,unknown>,id?:string):void;
  call(path:string,...args:unknown[]):unknown;
  on<T>(path:string,listener:(v:T)=>void):()=>void;
  readonly nodes: UiRuntimeTree;
  update(context: Record<string, unknown>): void;
  show(): void;
  hide(): void;
  dispose(): void;
};
export type LabUiFollowAnchor = {
  /** Live point in normalized viewport coordinates, or undefined when outside the camera. */
  read(): { x: number; y: number } | undefined;
  fallbackPresetKey: string;
};

export type LabUiOverlayOptions = {
  id: string;
  presetKey: string;
  /** Ready-to-render document when the caller has already resolved the selected preset. */
  presetDocument?: UiDocument;
  inputs?:Record<string,unknown>;
  context?: Record<string, unknown>;
  followAnchor?: LabUiFollowAnchor;
  onAction?(action: string,value?:string,item?:UiItemScope): void | Promise<void>;
  /** Preview a list entry on pointer hover or keyboard focus, without activating it. */
  onItemFocus?(item?: UiItemScope): void;
  /** Modal captures the viewport and pauses scene input; HUD passes empty space through. */
  inputMode?: 'passthrough' | 'modal';
  /** Defaults to fit. Viewport mode resolves anchors against the available space. */
  displayMode?: UiDisplayMode;
  /** In fit mode, a top-left design canvas only scales down when needed. */
  anchor?: 'top-left';
  validatePreset?(document: UiDocument): void;
};
export type LabUiRuntimeService = { open(options: LabUiOverlayOptions): Promise<LabUiOverlay> };
export const LAB_UI_RUNTIME = createServiceToken<LabUiRuntimeService>('lab.ui-runtime');
