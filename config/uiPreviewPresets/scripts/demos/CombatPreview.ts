import type InteractiveSurface from '../shared/InteractiveSurface.ts';
import { UIPreviewScript } from '../../../../core/ui-script/index.ts';
import { createCombatPreview, runCombatPreview, combatPreviewContext } from './combatPreview.logic.ts';

export default class CombatDemo extends UIPreviewScript<InteractiveSurface> {
  private state = createCombatPreview();
  resetLabel = '重置战斗演示';
  bindings() {
    const ctx = combatPreviewContext(this.state);

    return { ...ctx, ...this.target?.model };
  }
  onAction(action: string) {
    this.state = runCombatPreview(this.state, action);
    this.ui.flush();
    return true;
  }
}
