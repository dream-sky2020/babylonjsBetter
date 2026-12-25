import { parseDeclarations, formatBindings } from '../inputs/definitions.js';
import type { DialogueTextBindings } from './dialogueMap.types.ts';

export function parseBindings(text: string): DialogueTextBindings {
  return parseDeclarations(text) as DialogueTextBindings;
}

export { formatBindings };

// An external edit or a paste operation may change bindings without changing the author's source.
export function bindingSource(bindings: DialogueTextBindings, source?: string) {
  const generated = formatBindings(bindings);
  if (source !== undefined) {
    try { if (formatBindings(parseBindings(source)) === generated) return source; } catch { /* use the stored bindings */ }
  }
  return generated;
}
