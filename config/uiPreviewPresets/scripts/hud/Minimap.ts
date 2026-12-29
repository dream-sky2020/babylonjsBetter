import { UIScript, Input, Action, Expose } from '@/core/ui-script';
import { flipDungeonMinimap, type DungeonMinimapModel } from '../../../../core/dungeon-minimap/dungeonMinimap.ts';
import { readModel } from './minimap.logic.ts';
export default class Minimap extends UIScript {
  @Input({ optional: true }) sourceModel?: DungeonMinimapModel | null;
  @Input() horizontal = false;
  @Input() vertical = false;
  @Input() settings: Record<string, number> = {};
  @Action({ label: '水平翻转' }) @Expose() mirror() {
    this.horizontal = !this.horizontal;
  }
  @Expose() zoom(percent: number) {
    this.settings = { ...this.settings, 'minimap.scalePercent': percent };
  }
  bindings() {
    const model = this.sourceModel === undefined ? readModel(this.ui.context['minimap.model']) : this.sourceModel;
    if (!model && this.sourceModel === undefined) return this.settings;
    return {
      ...this.settings,
      'minimap.model': model
        ? JSON.stringify(flipDungeonMinimap(model, { horizontal: this.horizontal, vertical: this.vertical }))
        : '',
    };
  }
}
