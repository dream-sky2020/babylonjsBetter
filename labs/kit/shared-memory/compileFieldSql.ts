export const SQL_FIELD_COLUMNS = ['key', 'label', 'path', 'value', 'type'] as const;
export type SqlFieldColumn = typeof SQL_FIELD_COLUMNS[number];

type Scalar = string | number | boolean | null;
type Row = Record<SqlFieldColumn, Scalar>;
type ReadSelection = (selection: Selection) => Scalar;
type Operand = (read: ReadSelection) => Scalar;
type Condition = (read: ReadSelection) => boolean | null;
type Token = { text: string; offset: number };
type Aggregate = 'count' | 'sum' | 'avg';
type Selection =
  | { kind: 'column'; field: SqlFieldColumn }
  | { kind: 'aggregate'; aggregate: Aggregate; field: SqlFieldColumn | '*' };
type SelectionReference = { selection: Selection; offset: number };
type Projection = SelectionReference & { alias?: string };
type SortField = { selection: Selection; descending: boolean; offset: number };

const scalarOrder = { boolean: 0, number: 1, string: 2 } as const;

const sqlToken = /\s*('(?:[^']|'')*'|[a-z_][a-z_\d]*|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|<>|!=|<=|>=|[=<>*,();])/iy;

function fail(offset: number, message: string): never {
  throw new Error(`第 ${offset + 1} 列：${message}`);
}

function compare(op: string, left: Scalar, right: Scalar): boolean | null {
  if (left === null || right === null || typeof left !== typeof right) return null;
  if (op === '=') return left === right;
  if (op === '<>' || op === '!=') return left !== right;
  if (typeof left === 'boolean' || typeof right === 'boolean') return null;
  switch (op) {
    case '<': return left < right;
    case '<=': return left <= right;
    case '>': return left > right;
    case '>=': return left >= right;
    default: return null;
  }
}

/** Match SQL wildcards against Unicode characters, retrying only at the last %. */
function matchesLike(value: string, pattern: string): boolean {
  const chars = Array.from(value);
  const tokens = Array.from(pattern);
  let index = 0;
  let token = 0;
  let wildcard = -1;
  let matched = 0;
  while (index < chars.length) {
    if (tokens[token] === '%') {
      wildcard = token++;
      matched = index;
    } else if (tokens[token] === '_' || tokens[token] === chars[index]) {
      token += 1;
      index += 1;
    } else if (wildcard >= 0) {
      token = wildcard + 1;
      index = ++matched;
    } else {
      return false;
    }
  }
  while (tokens[token] === '%') token += 1;
  return token === tokens.length;
}

function compareRows(left: readonly Scalar[], right: readonly Scalar[], fields: readonly SortField[]): number {
  for (let index = 0; index < fields.length; index += 1) {
    const a = left[index];
    const b = right[index];
    if (a === b) continue;
    if (a === null) return 1;
    if (b === null) return -1;
    const aType = typeof a as keyof typeof scalarOrder;
    const bType = typeof b as keyof typeof scalarOrder;
    const rank = scalarOrder[aType] - scalarOrder[bType];
    const order = rank || (a < b ? -1 : 1);
    return fields[index].descending ? -order : order;
  }
  return 0;
}

function aggregateValue(selection: Extract<Selection, { kind: 'aggregate' }>, rows: readonly Row[]): Scalar {
  const { aggregate, field } = selection;
  if (field === '*') return rows.length;
  let count = 0;
  let sum = 0;
  for (const row of rows) {
    const value = row[field];
    if (aggregate === 'count') {
      if (value !== null) count += 1;
    } else if (typeof value === 'number') {
      count += 1;
      sum += value;
    }
  }
  if (aggregate === 'count') return count;
  if (!count) return null;
  return aggregate === 'sum' ? sum : sum / count;
}

function groupRows(rows: readonly Row[], groupFields: readonly SqlFieldColumn[]): Row[][] {
  if (!groupFields.length) return [[...rows]];
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = JSON.stringify(groupFields.map(field => row[field]));
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return Array.from(groups.values());
}

/** Parses a read-only SELECT over the current Lab field rows. */
export function compileFieldSql(source: string) {
  if (source.length > 2048) fail(2048, 'SQL 查询最多 2048 个字符。');
  const lexer = new RegExp(sqlToken);
  const tokens: Token[] = [];
  let offset = 0;
  while (source.slice(offset).trim()) {
    lexer.lastIndex = offset;
    const match = lexer.exec(source);
    if (!match) fail(offset + (source.slice(offset).match(/^\s*/)?.[0].length ?? 0), '无法识别的 SQL 符号。');
    offset = lexer.lastIndex;
    tokens.push({ text: match[1], offset: offset - match[1].length });
    if (tokens.length > 256) fail(offset, 'SQL 查询包含过多运算项。');
  }
  tokens.push({ text: '', offset: source.length });
  let cursor = 0;
  const peek = () => tokens[cursor];
  const take = (expected: string) => {
    if (peek().text.toLowerCase() !== expected) return false;
    cursor += 1;
    return true;
  };
  const expect = (expected: string) => {
    if (!take(expected)) fail(peek().offset, `需要 ${expected.toUpperCase()}。`);
  };
  const column = (): SqlFieldColumn => {
    const token = peek();
    const name = SQL_FIELD_COLUMNS.find(field => field === token.text.toLowerCase());
    if (!name) fail(token.offset, `未知字段「${token.text}」。可用字段为 ${SQL_FIELD_COLUMNS.join('、')}。`);
    cursor += 1;
    return name;
  };
  const operand = (reference: () => Selection): Operand => {
    const { text, offset } = peek();
    if (text.startsWith("'")) {
      cursor += 1;
      const literal = text.slice(1, -1).replaceAll("''", "'");
      return () => literal;
    }
    if (take('true')) return () => true;
    if (take('false')) return () => false;
    if (take('null')) return () => null;
    if (/^[+\-.\d]/.test(text)) {
      const numeric = Number(text);
      if (!Number.isFinite(numeric)) fail(offset, '数字超出范围。');
      cursor += 1;
      return () => numeric;
    }
    const item = reference();
    return read => read(item);
  };
  const predicate = (reference: () => Selection, depth: number): Condition => {
    if (depth >= 64) fail(peek().offset, '筛选条件嵌套过深。');
    if (take('not')) {
      const condition = predicate(reference, depth + 1);
      return read => { const value = condition(read); return value === null ? null : !value; };
    }
    if (take('(')) {
      const condition = disjunction(reference, depth + 1);
      expect(')');
      return condition;
    }
    const left = operand(reference);
    if (take('is')) {
      const negated = take('not');
      expect('null');
      return read => (left(read) === null) !== negated;
    }
    const negated = take('not');
    if (take('like')) {
      const right = operand(reference);
      return read => {
        const value = left(read);
        const pattern = right(read);
        if (typeof value !== 'string' || typeof pattern !== 'string') return null;
        return matchesLike(value, pattern) !== negated;
      };
    }
    if (take('in')) {
      expect('(');
      const entries = [operand(reference)];
      while (take(',')) entries.push(operand(reference));
      expect(')');
      return read => {
        const value = left(read);
        let unknown = false;
        for (const entry of entries) {
          const equal = compare('=', value, entry(read));
          if (equal === true) return !negated;
          if (equal === null) unknown = true;
        }
        return unknown ? null : negated;
      };
    }
    if (negated) fail(peek().offset, 'NOT 后需要 IN 或 LIKE。');
    const op = peek().text.toLowerCase();
    if (['', ')', ';', 'and', 'or', 'group', 'having', 'order', 'limit'].includes(op)) return read => {
      const value = left(read);
      return typeof value === 'boolean' ? value : null;
    };
    if (!['=', '<>', '!=', '<', '<=', '>', '>='].includes(op)) fail(peek().offset, '需要比较运算符、IN、LIKE 或 IS NULL。');
    cursor += 1;
    const right = operand(reference);
    return read => compare(op, left(read), right(read));
  };
  const combine = (first: Condition, next: Condition, stop: boolean): Condition => read => {
    const left = first(read);
    if (left === stop) return stop;
    const right = next(read);
    if (right === stop) return stop;
    return left === null || right === null ? null : !stop;
  };
  const conjunction = (reference: () => Selection, depth: number) => {
    let condition = predicate(reference, depth);
    while (take('and')) condition = combine(condition, predicate(reference, depth), false);
    return condition;
  };
  const disjunction = (reference: () => Selection, depth: number) => {
    let condition = conjunction(reference, depth);
    while (take('or')) condition = combine(condition, conjunction(reference, depth), true);
    return condition;
  };

  const selection = (): Selection => {
    const name = peek().text.toLowerCase();
    if (name !== 'count' && name !== 'sum' && name !== 'avg') return { kind: 'column', field: column() };
    cursor += 1;
    expect('(');
    const field = name === 'count' && take('*') ? '*' : column();
    expect(')');
    return { kind: 'aggregate', aggregate: name, field };
  };
  const projection = (): Projection => {
    const offset = peek().offset;
    const item = selection();
    if (!take('as')) return { selection: item, offset };
    const alias = peek();
    if (!/^[a-z_][a-z_\d]*$/i.test(alias.text)) fail(alias.offset, 'AS 后需要列别名。');
    cursor += 1;
    return { selection: item, alias: alias.text, offset };
  };

  expect('select');
  const distinct = take('distinct');
  const projections: Projection[] = [];
  if (take('*')) {
    for (const field of SQL_FIELD_COLUMNS) projections.push({ selection: { kind: 'column', field }, offset: 0 });
  } else {
    do { projections.push(projection()); } while (take(','));
  }
  expect('from');
  expect('shared_fields');
  const where = take('where') ? disjunction(() => ({ kind: 'column', field: column() }), 0) : () => true;
  const matchesWhere = (row: Row) => where(item => item.kind === 'column' ? row[item.field] : null) === true;
  const groupFields: SqlFieldColumn[] = [];
  if (take('group')) {
    expect('by');
    do { groupFields.push(column()); } while (take(','));
  }
  const havingFields: SelectionReference[] = [];
  const having = take('having') ? disjunction(() => {
    const offset = peek().offset;
    const item = selection();
    havingFields.push({ selection: item, offset });
    return item;
  }, 0) : undefined;
  const sortFields: SortField[] = [];
  if (take('order')) {
    expect('by');
    do {
      const { text, offset } = peek();
      const alias = projections.find(item => item.alias?.toLowerCase() === text.toLowerCase());
      if (alias) cursor += 1;
      const item = alias?.selection ?? selection();
      if (distinct && !projections.some(({ selection: selected }) =>
        selected.field === item.field && (item.kind === 'column'
          ? selected.kind === 'column'
          : selected.kind === 'aggregate' && selected.aggregate === item.aggregate))) {
        fail(offset, 'SELECT DISTINCT 的 ORDER BY 只能使用已选列或其别名。');
      }
      const descending = take('desc');
      if (!descending) take('asc');
      sortFields.push({ selection: item, descending, offset });
    } while (take(','));
  }
  let limit: number | undefined;
  if (take('limit')) {
    const { text, offset } = peek();
    const count = Number(text);
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(count)) fail(offset, 'LIMIT 需要非负整数。');
    limit = count;
    cursor += 1;
  }
  take(';');
  if (peek().text) fail(peek().offset, '需要 GROUP BY、HAVING、ORDER BY、LIMIT 或查询结束。');

  const selectedFields = [...projections, ...havingFields, ...sortFields];
  const grouped = groupFields.length > 0 || !!having || selectedFields.some(item => item.selection.kind === 'aggregate');
  if (grouped) {
    for (const { selection: item, offset } of selectedFields) {
      if (item.kind === 'column' && !groupFields.includes(item.field)) {
        fail(offset, `字段「${item.field}」需要加入 GROUP BY，或放入聚合函数。`);
      }
    }
  }
  const columns = projections.map(({ selection: item, alias }) =>
    alias ?? (item.kind === 'column' ? item.field : `${item.aggregate.toUpperCase()}(${item.field})`));
  return {
    columns,
    run<T>(rows: readonly T[], toSqlRow: (row: T) => Row, displayField?: (row: T, field: SqlFieldColumn) => Scalar): Scalar[][] {
      if (limit === 0) return [];
      const results: { values: Scalar[]; order: Scalar[] }[] = [];
      const seen = new Set<string>();
      const keep = (values: Scalar[]) => {
        if (!distinct) return true;
        // Keep numeric values distinct from display text and non-finite aggregates distinct from NULL.
        const key = JSON.stringify(values.map(value =>
          typeof value === 'number' && !Number.isFinite(value) ? [String(value)] : value));
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      };
      if (grouped) {
        const rowsForGrouping = rows.map(toSqlRow).filter(matchesWhere);
        for (const group of groupRows(rowsForGrouping, groupFields)) {
          const read = (item: Selection) => item.kind === 'column' ? group[0][item.field] : aggregateValue(item, group);
          if (having && having(read) !== true) continue;
          const values = projections.map(item => read(item.selection));
          if (!keep(values)) continue;
          results.push({ values, order: sortFields.map(item => read(item.selection)) });
        }
      } else {
        for (const row of rows) {
          const fields = toSqlRow(row);
          if (!matchesWhere(fields)) continue;
          const rawValues = projections.map(({ selection: item }) => fields[item.field as SqlFieldColumn]);
          if (!keep(rawValues)) continue;
          const values = displayField
            ? projections.map(({ selection: item }) => displayField(row, item.field as SqlFieldColumn))
            : rawValues;
          results.push({ values, order: sortFields.map(({ selection: item }) => fields[item.field as SqlFieldColumn]) });
          if (!sortFields.length && results.length === limit) break;
        }
      }
      if (sortFields.length) results.sort((left, right) => compareRows(left.order, right.order, sortFields));
      return results.slice(0, limit).map(({ values }) => values);
    },
  };
}
