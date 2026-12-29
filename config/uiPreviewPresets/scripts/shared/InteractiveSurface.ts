import { UIScript, Input, Expose, UIEvent, UIEmitter } from '@/core/ui-script';
import type { UiItemScope } from '../../../../core/ui-document/uiRuntimeView.ts';
export default class InteractiveSurface extends UIScript {
  @Input() model: Record<string, unknown> = {};
  @UIEvent() command = new UIEmitter<{ path: string; value?: string; item?: UiItemScope }>();
  @Expose() patch(fields: Record<string, unknown>) {
    this.model = { ...this.model, ...fields };
  }
  @Expose() reset() {
    this.model = {};
  }
  bindings() {
    return this.model;
  }
  onAction(path: string, value?: string, item?: UiItemScope) {
    this.command.emit({ path, value, item });
    // Continue to the preview handler or the original overlay callback.
    return false;
  }
}
