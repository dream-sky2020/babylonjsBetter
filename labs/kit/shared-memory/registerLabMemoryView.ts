import { defineLabMemoryType, defineLabSharedData, type LabMemoryScope } from './LabMemory.ts';

type LabMemoryView = Readonly<{ read(): unknown }>;

/** Registers an inspection view without transferring ownership of the source state. */
export function registerLabMemoryView(memory: LabMemoryScope, key: string, label: string, read: () => unknown) {
  const handle = memory.acquire(defineLabSharedData({
    key, label,
    type: defineLabMemoryType(`${key}.view`, (value): value is LabMemoryView | null =>
      value === null || (typeof value === 'object' && typeof (value as Partial<LabMemoryView>).read === 'function')),
    create: () => null,
    inspect: view => view?.read() ?? null,
  }));
  handle.replace(Object.freeze({ read }));
  return {
    markChanged: handle.markChanged,
    dispose: () => { handle.replace(null); },
  };
}
