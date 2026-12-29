import { UIScript, Input, State, Computed, Action, Expose, UIEmitter, UIEvent } from '@/core/ui-script';
import { readSaveModel, saveView, type LabSaveListModel } from './save.logic.ts';

export default class SaveMenu extends UIScript {
  @State() name = '';
  @State() pending: string | null = null;
  @Input({ optional: true }) data?: LabSaveListModel;
  @UIEvent() requested = new UIEmitter<string>();
  get model() {
    return this.data ?? readSaveModel(this.ui.context['lab-save.model']);
  }
  @Computed() get view() {
    return saveView(this.model, this.name, this.pending);
  }
  @Expose() setName(value: string) {
    this.name = value.slice(0, 80);
  }
  private request(action: string) {
    this.requested.emit(action);
    this.ui.send(action);
  }
  @Action() beginDelete() {
    const { selected, filesDisabled } = this.view;
    if (selected && !filesDisabled) this.pending = selected.id;
  }
  @Action() cancelDelete() {
    this.pending = null;
  }
  @Action() confirmDelete() {
    const { pendingDelete, filesDisabled } = this.view;
    if (!pendingDelete || filesDisabled) return;
    this.pending = null;
    this.request('delete:' + pendingDelete.id);
  }
  @Action() create() {
    if (!this.view.filesDisabled && !this.view.pendingDelete) this.request('create:' + this.name.trim());
  }
  @Action() input(value: string) {
    this.setName(value);
  }
  onAction(action: string) {
    if (
      !['close', 'choose-directory', 'refresh', 'load', 'overwrite'].includes(action) &&
      !action.startsWith('select:')
    )
      return false;
    const { model, disabled, filesDisabled, selected, pendingDelete } = this.view;
    if (disabled) return true;
    if (action === 'close') this.request(action);
    else if (!pendingDelete) {
      if (action === 'choose-directory' && model.canChooseDirectory) this.request(action);
      else if (
        !filesDisabled &&
        (action === 'refresh' ||
          (selected && ['load', 'overwrite'].includes(action)) ||
          (action.startsWith('select:') && model.rows.some((r) => r.id === action.slice(7))))
      )
        this.request(action);
    }
    return true;
  }
}
