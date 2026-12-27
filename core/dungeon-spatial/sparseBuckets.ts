/** Logical array of writable sets/maps. Only nonempty buckets belong to the index.
 * Direct [i] remains compatible with existing tools; hot reads use peekBucket.
 */
type Bucket = Set<string> | Map<string, string | number>;
const tables = new WeakMap<object, Map<number, Bucket>>();

// Core writers bypass the compatibility handles, especially when rebuilding a path.
export function occupy(rows: readonly Set<string>[], index: number, id: string) {
  const table = tables.get(rows);
  if (!table) { rows[index]?.add(id); return; }
  if (!validSlot(rows,index)) return;
  let set = table.get(index) as Set<string> | undefined;
  if (!set) table.set(index, set = new Set());
  set.add(id);
}

export function reserve<T extends string | number>(rows: readonly Map<string,T>[], index: number, id: string, value: T) {
  const table = tables.get(rows);
  if (!table) { rows[index]?.set(id,value); return; }
  if (!validSlot(rows,index)) return;
  let map = table.get(index) as Map<string,T> | undefined;
  if (!map) table.set(index, map = new Map());
  map.set(id,value);
}

export function release(rows: readonly Bucket[], index: number, id: string) {
  const table = tables.get(rows);
  const bucket = table ? table.get(index) : rows[index];
  if (bucket?.delete(id) && !bucket.size) table?.delete(index);
}

export function validSlot(rows: readonly unknown[], index: number) {
  return Number.isInteger(index) && index >= 0 && index < rows.length;
}

export function peekBucket<B extends Bucket>(rows: readonly B[], index: number): B | undefined {
  const active = tables.get(rows);
  return active ? active.get(index) as B | undefined : rows[index];
}

// Preserve ascending tile order in inspectors. Plain arrays from external hosts remain supported.
export function bucketEntries<B extends Bucket>(rows: readonly B[]): Iterable<[number,B]> {
  const active = tables.get(rows) as Map<number,B> | undefined;
  return active ? [...active].sort(([a],[b]) => a-b) : rows.entries();
}

function sparse<B extends Bucket>(count: number, create: () => B): readonly B[] {
  if (!Number.isSafeInteger(count) || count < 0 || count > 0xffffffff) throw RangeError('Invalid spatial slot count');
  const active = new Map<number, B>();
  const handles = new WeakMap<B, B>();
  const empty = create();
  Object.freeze(empty);

  // A retained handle must keep working after clear/reuse, including when another
  // consumer populated the same slot. Never expose the shared empty collection.
  function handle(index: number): B {
    const populated = active.get(index);
    const cached = populated && handles.get(populated);
    if (cached) return cached;
    const view: B = new Proxy(empty, {
      get(_, key) {
        const current = () => active.get(index) ?? empty;
        if (key === 'size') return current().size;
        if (key === 'valueOf') return () => view;
        const method = Reflect.get(empty, key);
        if (typeof method !== 'function' || key === 'constructor') return method;
        if (key === 'forEach') return (fn: (value: string | number, id: string, rows: B) => void, receiver?: unknown) =>
          current().forEach((value, id) => fn.call(receiver, value, id, view));
        return (...args: unknown[]) => {
          const write = key === 'set' || key === 'add';
          const bucket = active.get(index) ?? (write ? create() : empty);
          const result = Reflect.apply(method, bucket, args);
          if (write) {
            active.set(index, bucket);
            handles.set(bucket, view);
            return view;
          }
          if ((key === 'delete' || key === 'clear') && !bucket.size) {
            active.delete(index);
            handles.delete(bucket);
          }
          return result;
        };
      },
    });
    return view;
  }

  const slot = (key: PropertyKey) => typeof key === 'string' && String(+key) === key
    && Number.isInteger(+key) && +key >= 0 && +key < count ? +key : -1;
  const rows = new Proxy<B[]>([], {
    get(array, key, receiver) {
      if (key === 'length') return count;
      const index = slot(key);
      return index < 0 ? Reflect.get(array,key,receiver) : handle(index);
    },
    has: (array,key) => slot(key) >= 0 || Reflect.has(array,key),
    set: (array,key,value) => key !== "length" && slot(key) < 0 && Reflect.set(array,key,value),
  });
  tables.set(rows,active);
  return rows;
}

export const sparseOccupants = (count: number) => sparse(count, () => new Set<string>());
export const sparseReservations = <T extends number | string>(count: number) =>
  sparse(count, () => new Map<string,T>());
