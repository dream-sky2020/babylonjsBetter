import type { Mount } from '../ui-script/index.ts';
import type { UiDocument } from './uiDocument.types.ts';

export function subtreeScripts(doc: UiDocument, ids: Set<string>): Mount[] {
  const scripts = doc.metadata?.scripts;
  return Array.isArray(scripts) ? structuredClone(scripts.filter((m) => m?.node && ids.has(m.node))) : [];
}
export function pasteScripts(doc: UiDocument, ids: Map<string, string>, scripts: Mount[]) {
  if (!scripts.length) return;
  const current = Array.isArray(doc.metadata?.scripts) ? (doc.metadata.scripts as Mount[]) : [];
  const used = new Set(current.map((s) => s.id)),
    aliases = new Map<string, string>();
  for (const script of scripts) {
    let id = script.id,
      i = 1;
    while (used.has(id)) id = script.id + '_' + ++i;
    aliases.set(script.id, id);
    used.add(id);
  }
  const retarget = (key: string) => ids.get(key) ?? aliases.get(key) ?? key;
  for (const m of structuredClone(scripts)) {
    if (!m.node || !ids.has(m.node)) continue;
    m.id = aliases.get(m.id)!;
    m.node = ids.get(m.node);
    for (const [field, value] of Object.entries(m.references ?? {}))
      m.references![field] = Array.isArray(value) ? value.map(retarget) : retarget(value);
    current.push(m);
  }
  (doc.metadata ??= {}).scripts = current;
  remapScriptPaths(doc, ids, aliases);
}
export function remapScriptPaths(doc: UiDocument, ids: Map<string, string>, aliases: Map<string, string>) {
  function remap(value: string) {
    const index = value.indexOf('.');
    const prefix = aliases.get(value.slice(0, index));
    return index > 0 && prefix ? prefix + value.slice(index) : value;
  }
  for (const id of ids.values()) {
    const n = doc.nodes[id];
    for (const b of Object.values(n.bindings ?? {})) b.source = remap(b.source);
    if (n.props.listInputs && typeof n.props.listInputs === 'object') {
      n.props.listInputs = Object.fromEntries(
        Object.entries(n.props.listInputs).map(([k, v]) => [remap(k), typeof v === 'string' ? remap(v) : v]),
      );
    }
    for (const k of ['action', 'listSource']) if (typeof n.props[k] === 'string') n.props[k] = remap(n.props[k]);
  }
}
