import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const preference = 'scene-environment-lab:auto-apply';
function readPreference() {
  try { return localStorage.getItem(preference) === 'true'; } catch { return false; }
}

export function InspectorActions({ enabled, revision, label, apply, discard }: {
  enabled: boolean; revision: string; label: string; apply(): void; discard(): void;
}) {
  const [auto, setAuto] = useState(readPreference);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bar = useRef<HTMLDivElement>(null);
  const attempted = useRef('');
  const latest = useRef(apply);
  useLayoutEffect(() => { latest.current = apply; });
  const submit = () => {
    attempted.current = revision;
    try { latest.current(); setError(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  };
  useEffect(() => {
    const pane = bar.current!.closest('aside')!;
    const begin = () => setBusy(true);
    const end = () => setBusy(false);
    pane.addEventListener('compositionstart', begin);
    pane.addEventListener('compositionend', end);
    pane.addEventListener('pointerdown', begin);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
    return () => {
      pane.removeEventListener('compositionstart', begin);
      pane.removeEventListener('compositionend', end);
      pane.removeEventListener('pointerdown', begin);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', end);
    };
  }, []);
  useEffect(() => { attempted.current = ''; setError(''); }, [revision]);
  useEffect(() => {
    if (!enabled || busy || !auto || !revision || attempted.current === revision) return;
    const timer = window.setTimeout(submit, 650);
    return () => clearTimeout(timer);
  }, [enabled, busy, auto, revision]);
  return <div className="inspector-actions">
    {error && <div role="alert">{error}</div>}
    <div ref={bar}>
      <button disabled={!enabled || !revision} onClick={submit}>{label}</button>
      <button disabled={!enabled || !revision} onClick={discard}>放弃输入</button>
      <label title="停止输入 650 毫秒后更新草稿，不写入预设文件">
        <input type="checkbox" checked={auto} onChange={e => {
          const checked = e.currentTarget.checked;
          setAuto(checked);
          try { localStorage.setItem(preference, String(checked)); } catch { /* Session only. */ }
        }} />自动应用
      </label>
    </div>
  </div>;
}

// A validated preset change remounts the form. Keep the same field in view.
export function useInspectorPosition(identity: string, version: unknown, enabled: boolean) {
  const saved = useRef<{ identity: string; top: number; field?: string; caret?: number | null; details: boolean[] } | null>(null);
  useLayoutEffect(() => {
    const pane = document.querySelector<HTMLElement>('#scene-inspector .editor-inspector-scroll');
    if (!pane) return;
    const previous = saved.current;
    if (previous?.identity === identity) {
      pane.querySelectorAll('details').forEach((el,i) => { if (previous.details[i] !== undefined) el.open = previous.details[i]; });
      pane.scrollTop = previous.top;
      if (enabled && previous.field && document.activeElement === document.body) {
        const field = pane.querySelector<HTMLInputElement>('[aria-label="' + CSS.escape(previous.field) + '"]');
        field?.focus({ preventScroll: true });
        if (field && previous.caret != null && field.selectionStart != null) field.setSelectionRange(previous.caret, previous.caret);
      }
    }
    if (!enabled) return;
    const remember = () => {
      const active = document.activeElement;
      const input = active instanceof HTMLElement && pane.contains(active) ? active : undefined;
      saved.current = { identity, top: pane.scrollTop, field: input?.getAttribute('aria-label') ?? undefined,
        caret: input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement ? input.selectionStart : null,
        details: [...pane.querySelectorAll('details')].map(el => el.open) };
    };
    // React may detach the old form before layout cleanup. Capture while it is still mounted.
    const events = ['scroll', 'focusin', 'input', 'keyup', 'pointerup', 'toggle'];
    events.forEach(type => pane.addEventListener(type, remember, true));
    return () => events.forEach(type => pane.removeEventListener(type, remember, true));
  }, [identity, version, enabled]);
}
