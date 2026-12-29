import { decode, reader, type ViewProps } from '../shared/fields.logic.ts';
export type LabSaveListRow = {
  id: string;
  name: string;
  map: string | null;
  version: number;
  createdAt: string;
  runTimeMs: number | null;
  saveCount: number | null;
};

export type LabSaveListModel = {
  rows: LabSaveListRow[];
  directory: string;
  directoryReady: boolean;
  canChooseDirectory: boolean;
  selected: string | null;
  busy: boolean;
  message: string;
};

const empty: LabSaveListModel = {
  rows: [],
  directory: '',
  directoryReady: false,
  canChooseDirectory: false,
  selected: null,
  busy: false,
  message: '',
};
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });

function duration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—';
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');
}

const savedTime = (date: string) => (Number.isFinite(Date.parse(date)) ? dateFormat.format(new Date(date)) : '—');

export function readSaveModel(raw: unknown): LabSaveListModel {
  const parsed = decode(raw) as LabSaveListModel | null;
  if (!parsed || !Array.isArray(parsed.rows)) return empty;
  return {
    ...empty,
    ...parsed,
    rows: parsed.rows.filter((row) => row && typeof row.id === 'string' && typeof row.name === 'string'),
  };
}
export function saveView(model: LabSaveListModel, name: string, deleteId: string | null, interactive = true) {
  const disabled = model.busy || !interactive;
  const filesDisabled = disabled || !model.directoryReady;
  const selected = model.rows.find((row) => row.id === model.selected);
  const pendingDelete = selected?.id === deleteId ? selected : undefined;
  const emptyText = model.busy
    ? '正在准备存档列表……'
    : model.directoryReady
      ? '这个目录还没有当前 Lab 的存档。'
      : model.canChooseDirectory
        ? '先选择或重新授权一个目录，即可查看和保存存档。'
        : model.directory;
  const rows = model.rows.map((row) => ({
    ...row,
    selected: row.id === selected?.id,
    duration: duration(row.runTimeMs),
    savedTime: savedTime(row.createdAt),
    count: row.saveCount ?? '—',
    action: 'select:' + row.id,
  }));
  return {
    model: { ...model, rows },
    name,
    disabled,
    filesDisabled,
    selected,
    pendingDelete,
    emptyText,
    selectionDisabled: disabled || Boolean(pendingDelete),
    requiresSelectionDisabled: filesDisabled || !selected,
  };
}
export function savePresentation(p: ViewProps, interactive: boolean) {
  const view = p.runtime.resolveBinding('save.view', undefined) as ReturnType<typeof saveView> | undefined;
  return view ?? saveView(readSaveModel(reader(p)('model', '')), '', null, interactive);
}
