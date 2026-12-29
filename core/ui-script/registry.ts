import { mounts, UIScript, UIPreviewScript, type ScriptClass } from './index.ts';
import { ScriptRuntime, type Diagnostic, type Entry } from './runtime.ts';
import type { UiRuntimeTree } from '../ui-document/uiRuntimeTree.ts';
import type { UiDocument } from '../ui-document/uiDocument.types.ts';
import type { UiValues } from '../ui-document/uiRuntimeView.ts';

const files = import.meta.glob<{ default: ScriptClass }>('../../config/uiPreviewPresets/scripts/**/*.ts');
export const scriptFiles = Object.keys(files).map((path) => path.split('/scripts/')[1]);
let revision = 0;
export function invalidateScripts() {
  revision = Date.now();
}
export async function loadScript(source: string): Promise<ScriptClass> {
  if (!/^(?:[\w-]+\/)*[\w-]+\.ts$/.test(source)) throw Error('无效脚本路径 ' + source);
  const path = '../../config/uiPreviewPresets/scripts/' + source;
  const mod = import.meta.env.DEV
    ? await import(
        /* @vite-ignore */ '/config/uiPreviewPresets/scripts/' + source + (revision ? '?t=' + revision : '')
      )
    : await files[path]?.();
  if (!(mod?.default?.prototype instanceof UIScript)) throw Error('找不到默认导出的 UIScript ' + source);
  return mod.default;
}
export async function startScripts(
  doc: UiDocument,
  tree: UiRuntimeTree,
  preview: boolean,
  inputs: UiValues,
  report: (d: Diagnostic) => void,
  aborted: () => boolean,
  hostAction?: ScriptRuntime['hostAction'],
) {
  const entries: Entry[] = [];
  for (const mount of mounts(doc)) {
    if (mount.enabled === false || (mount.preview && !preview)) continue;
    try {
      const type = await loadScript(mount.source);
      if (Boolean(mount.preview) !== type.prototype instanceof UIPreviewScript)
        throw Error('挂载位置与预览脚本类型不匹配 ' + mount.source);
      entries.push({ mount, type });
    } catch (e) {
      report({ level: '错误', message: String(e), id: mount.id, time: 0 });
    }
    if (aborted()) return;
  }
  if (!entries.length || aborted()) return;
  const runtime = new ScriptRuntime(tree, report);
  runtime.preview = preview;
  if (!preview) runtime.hostAction = hostAction;
  runtime.tracing = preview;
  runtime.mount(entries, inputs);
  return runtime;
}
