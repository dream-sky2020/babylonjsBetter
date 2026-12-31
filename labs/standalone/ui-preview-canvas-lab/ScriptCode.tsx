import { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/language/typescript/monaco.contribution';
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution';
import TsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import api from '@/core/ui-script/index.ts?raw';
import instances from '@/core/ui-script/instances.ts?raw';
import runtime from '@/core/ui-script/runtime.ts?raw';

const ts = monaco.languages.typescript;
self.MonacoEnvironment = {
  getWorker: (_, label) => (label === 'typescript' ? new TsWorker() : new EditorWorker()),
};
ts.typescriptDefaults.setCompilerOptions({
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.NodeJs,
  strict: true,
  noEmit: true,
  baseUrl: 'file:///',
  paths: { '@/*': ['*'] },
  allowImportingTsExtensions: true,
});
ts.typescriptDefaults.setDiagnosticsOptions({ diagnosticCodesToIgnore: [2307, 5097] });
ts.typescriptDefaults.addExtraLib(api, 'file:///core/ui-script/index.ts');
ts.typescriptDefaults.addExtraLib(instances, 'file:///core/ui-script/instances.ts');
ts.typescriptDefaults.addExtraLib(runtime, 'file:///core/ui-script/runtime.ts');
type Props = { file: string; code: string; symbol: string; change: (v: string) => void; save: () => void };
export default function ScriptCode(props: Props) {
  const el = useRef<HTMLDivElement>(null),
    current = useRef(props);
  current.current = props;
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  useEffect(() => {
    const model = monaco.editor.createModel(
      current.current.code,
      'typescript',
      monaco.Uri.parse('file:///config/uiPreviewPresets/scripts/' + props.file),
    );
    const ed = monaco.editor.create(el.current!, {
      model,
      automaticLayout: true,
      theme: 'vs-dark',
      minimap: { enabled: false },
      fontSize: 14,
      scrollBeyondLastLine: false,
    });
    editor.current = ed;
    ed.onDidChangeModelContent(() => current.current.change(model.getValue()));
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => current.current.save());
    return () => {
      ed.dispose();
      model.dispose();
    };
  }, [props.file]);
  useEffect(() => {
    const ed = editor.current;
    if (!props.symbol || !ed) return;
    if (props.symbol.startsWith('#')) {
      const lineNumber = Number(props.symbol.slice(1));
      ed.revealLineInCenter(lineNumber);
      ed.setPosition({ lineNumber, column: 1 });
      return;
    }
    const result = ed.getModel()?.findMatches(props.symbol, false, false, true, null, false)[0];
    if (result) {
      ed.revealRangeInCenter(result.range);
      ed.setSelection(result.range);
    }
  }, [props.file, props.symbol]);
  return <div ref={el} style={{ height: '100%', minHeight: 0 }} />;
}
