import type InteractiveSurface from '../shared/InteractiveSurface.ts';
import { UIPreviewScript, ExecuteInEditMode } from '../../../../core/ui-script/index.ts';
import { createEquipmentPreview, runEquipmentPreview, equipmentPreviewContext } from './equipmentPreview.logic.ts';

@ExecuteInEditMode()
export default class EquipmentDemo extends UIPreviewScript<InteractiveSurface> {
  private state = createEquipmentPreview();
  resetLabel = '重置演示';
  bindings() {
    const ctx = equipmentPreviewContext(this.state);
    this.status = [ctx['actor.name'], ctx['selection.name'], this.state.message].join(' · ');
    return { ...ctx, ...this.target?.model };
  }
  onAction(action: string) {
    this.state = runEquipmentPreview(this.state, action);
    this.ui.flush();
    return true;
  }
}
