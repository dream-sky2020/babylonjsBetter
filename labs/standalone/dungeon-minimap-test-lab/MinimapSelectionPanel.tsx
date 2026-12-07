import { useEffect, useRef, useState } from 'react';
import { exportMinimapSelection, readMinimapSelection, resolveMinimapPasteRegion, type BoardRegion } from './minimapSelection';

type SelectionPanelProps = {
  blocked: ReadonlySet<number>;
  columns: number;
  rows: number;
  selection: BoardRegion | null;
  onImport: (region: BoardRegion, blockedTiles: readonly number[]) => void;
};

export function MinimapSelectionPanel({ blocked, columns, rows, selection, onImport }: SelectionPanelProps) {
  const [message, setMessage] = useState('');
  const active = useRef(true);
  const clipboardRequest = useRef(0);
  const manual = useRef<HTMLDetailsElement>(null);
  const textBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const showTextBox = () => {
    if (!manual.current || !textBox.current) return;
    manual.current.open = true;
    textBox.current.focus();
    textBox.current.select();
  };

  const copy = async () => {
    if (!selection) return;
    const text = JSON.stringify(exportMinimapSelection(blocked, columns, selection), null, 2);
    if (textBox.current) textBox.current.value = text;
    const request = ++clipboardRequest.current;
    try {
      await navigator.clipboard.writeText(text);
      if (active.current && request === clipboardRequest.current) setMessage('选区已复制到剪贴板。');
    } catch {
      if (!active.current || request !== clipboardRequest.current) return;
      showTextBox();
      setMessage('浏览器无法直接写入剪贴板。JSON 已选中，可以按 Ctrl+C 复制。');
    }
  };

  const importText = (text: string) => {
    try {
      const source = readMinimapSelection(text);
      const region = resolveMinimapPasteRegion(source, selection, columns, rows);
      onImport(region, source.blockedTiles);
      setMessage(`已导入 ${region.width}×${region.height} 格，起点 (${region.x}, ${region.y})。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '选区数据无法导入。');
    }
  };

  const paste = async () => {
    const request = ++clipboardRequest.current;
    showTextBox();
    setMessage('等待读取剪贴板。也可按 Ctrl+V 粘贴后点击「从文本导入」。');
    try {
      const text = await navigator.clipboard.readText();
      if (!active.current || request !== clipboardRequest.current) return;
      if (textBox.current) textBox.current.value = text;
      importText(text);
    } catch {
      if (!active.current || request !== clipboardRequest.current) return;
      setMessage('浏览器无法直接读取剪贴板。请按 Ctrl+V 粘贴到文本框，然后从文本导入。');
    }
  };

  return <fieldset className="selection-panel">
    <legend>Debug 选区</legend>
    <p>{selection ? `起点 (${selection.x}, ${selection.y}) · ${selection.width}×${selection.height} 格` : '尚未框选格子'}</p>
    <div className="selection-actions">
      <button type="button" disabled={!selection} onClick={copy}>复制选区</button>
      <button type="button" onClick={paste}>从剪贴板导入</button>
    </div>
    <p>导入从所选区域左上角开始。没有选区时，使用 JSON 里的原坐标。目标范围会被替换。</p>
    <details ref={manual}>
      <summary>选区 JSON</summary>
      <textarea ref={textBox} rows={5} aria-label="选区 JSON" spellCheck={false} onInput={() => { clipboardRequest.current += 1; }} />
      <button type="button" onClick={() => {
        clipboardRequest.current += 1;
        importText(textBox.current?.value ?? '');
      }}>从文本导入</button>
    </details>
    {message && <p className="selection-message" role="status">{message}</p>}
  </fieldset>;
}
