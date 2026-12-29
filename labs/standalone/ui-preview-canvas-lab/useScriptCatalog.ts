import { useEffect, useState } from 'react';
import { mounts, type UIScript } from '@/core/ui-script';
import { ScriptRuntime, type Entry } from '@/core/ui-script/runtime';
import { loadScript } from '@/core/ui-script/registry';
import { UiRuntimeTree, type UiDocument, type RuntimeView } from '@/core/ui-document';

export function useScriptCatalog(doc: UiDocument | undefined, edit: boolean, revision: number, enabled: boolean) {
  const [catalog, setCatalog] = useState<{ entries: Entry[]; info: Record<string, UIScript>; errors: string[] }>({
    entries: [],
    info: {},
    errors: [],
  });
  const [view, setView] = useState<RuntimeView>();
  const serialized = JSON.stringify(doc ? mounts(doc) : []);
  useEffect(() => {
    let stop = false;
    const entries: Entry[] = [],
      info: Record<string, UIScript> = {},
      errors: string[] = [];
    void (async () => {
      for (const m of JSON.parse(serialized)) {
        try {
          const type = await loadScript(m.source);
          if (stop) return;
          info[m.id] = new type();
          if (m.enabled !== false && Object.hasOwn(type, 'editMode')) entries.push({ mount: m, type });
        } catch (e) {
          errors.push(m.id + ' · ' + String(e));
        }
      }
      if (!stop) setCatalog({ entries, info, errors });
    })();
    return () => {
      stop = true;
    };
  }, [serialized, revision]);
  useEffect(() => {
    setView(undefined);
    if (!doc || !enabled || !edit || !catalog.entries.length) return;
    const tree = new UiRuntimeTree(doc, doc.previewContext, true);
    const scripts = new ScriptRuntime(tree, (d) => console.warn(d.message));
    scripts.mount(catalog.entries);
    const update = () => setView(tree.getSnapshot());
    const off = tree.subscribe(update);
    update();
    return () => {
      off();
      scripts.dispose();
      tree.dispose();
    };
  }, [catalog, doc, enabled, edit]);
  return { ...catalog, view };
}
