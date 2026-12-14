import type { LabMemoryRegistry } from './LabMemory';
import { evaluateDialogueFormula } from '../../../core/dialogue-map/dialogueFormula.ts';
import { compileFieldFilter } from './compileFieldFilter.ts';
import { compileFieldSql } from './compileFieldSql.ts';
import { collectSharedDataRows, type SharedDataLeaf } from './flattenSharedData.ts';
import { createSharedDataInspector } from './sharedDataInspector.ts';
import type { LabViewportManager } from '../labViewportManager';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};

const button = (text: string, action: () => void) => {
  const node = el('button', text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
};

const searchInput = (label: string) => {
  const node = el('input');
  node.type = 'search';
  node.placeholder = label;
  node.setAttribute('aria-label', label);
  return node;
};

export function createLabMemoryTable(
  viewport: LabViewportManager, memory: LabMemoryRegistry, openGraph: (key: string) => void,
) {
  const layer = viewport.openHtmlLayer({
    id: 'lab:memory-table', title: 'Lab 共享内存数据表', mode: 'exclusive',
    initiallyVisible: false, interactive: true, fullWindow: true, pauseBabylonRendering: false,
  });
  layer.root.classList.add('lab-memory-overlay');
  layer.content.classList.add('lab-performance-workspace', 'lab-memory-table');
  const toolbar = el('div'); toolbar.className = 'lab-performance-toolbar';
  const search = searchInput('搜索数据名称、键、类型或模块');
  const sort = el('select');
  sort.setAttribute('aria-label', '共享内存排序');
  for (const [value, title] of [['key', '按数据键'], ['creator', '按创建模块'], ['revision', '按数据修订号']]) {
    const option = el('option', title); option.value = value; sort.append(option);
  }
  const spreadsheet = createLabMemorySpreadsheet(viewport, memory, () => {
    open();
    showSpreadsheet.focus();
  });
  const showSpreadsheet = button('打开字段表格', spreadsheet.open);
  toolbar.append(el('strong', '当前 Lab 的共享内存'), search, sort, showSpreadsheet);
  const summary = el('p');
  const split = el('div'); split.className = 'lab-memory-table-split';
  const list = el('div'); list.className = 'lab-memory-table-list';
  const table = el('table'); table.setAttribute('aria-label', '当前 Lab 的共享内存');
  const head = table.createTHead().insertRow();
  for (const title of ['共享数据', '类型 / 版本', '首次创建模块', '申请模块', '修订号', '详情']) {
    const cell = el('th', title); cell.scope = 'col'; head.append(cell);
  }
  const body = table.createTBody();
  list.append(table);

  const detail = el('aside'); detail.className = 'lab-memory-table-detail'; detail.setAttribute('aria-label', '共享内存详情');
  const heading = el('h3', '选择一条共享内存');
  const meta = el('p', '点击「查看数据」，可浏览该条目的实时字段。');
  const actions = el('div'); actions.className = 'lab-memory-table-actions'; actions.hidden = true;
  const fieldSearch = searchInput('筛选字段路径或值');
  const inspector = createSharedDataInspector(); inspector.root.hidden = true;
  const refresh = button('刷新数据', () => { render(); sample(); });
  const showGraph = button('在关系图中查看', () => {
    if (!selectedKey) return;
    layer.hide(); stopSampling(); openGraph(selectedKey);
  });
  actions.append(fieldSearch, refresh, showGraph);
  detail.append(heading, meta, actions, inspector.root);
  split.append(list, detail); layer.content.append(toolbar, summary, split);

  let selectedKey: string | undefined;
  let frame = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let tableSignature = '';
  const visibleRows = new Map<string, { row: HTMLTableRowElement; revision: HTMLTableCellElement; select: HTMLButtonElement }>();
  const sample = () => {
    if (!layer.visible || !selectedKey) return;
    try { inspector.update(memory.inspectValue(selectedKey), fieldSearch.value); }
    catch (error) { inspector.update({ 读取失败: error instanceof Error ? error.message : String(error) }); }
  };
  const selectEntry = (key: string) => {
    if (selectedKey !== key) {
      selectedKey = key;
      fieldSearch.value = '';
      inspector.reset();
    }
    render(); sample();
  };
  const render = () => {
    if (!layer.visible) return;
    const entries = memory.inspect();
    const query = search.value.trim().toLowerCase();
    const matches = entries.filter(entry => [entry.key, entry.label, entry.typeId, entry.createdBy, ...entry.modules]
      .some(value => value.toLowerCase().includes(query)));
    matches.sort((a, b) => (sort.value === 'creator' ? a.createdBy.localeCompare(b.createdBy)
      : sort.value === 'revision' ? b.revision - a.revision : 0) || a.key.localeCompare(b.key));
    const nextSignature = JSON.stringify(matches.map(({ key, label, typeId, version, createdBy, modules }) =>
      [key, label, typeId, version, createdBy, modules]));
    if (tableSignature !== nextSignature) {
      tableSignature = nextSignature;
      visibleRows.clear();
      body.replaceChildren(...matches.map(entry => {
        const row = el('tr'); row.dataset.memoryKey = entry.key;
        const key = el('th'); key.scope = 'row'; key.append(el('strong', entry.label), el('code', entry.key));
        const type = el('td'); type.append(el('code', `${entry.typeId}@${entry.version}`));
        const creator = el('td'); creator.append(el('code', entry.createdBy));
        const modules = el('td');
        for (const module of entry.modules) modules.append(el('code', module));
        if (!entry.modules.length) modules.textContent = '—';
        const revision = el('td');
        const action = el('td');
        const select = button('查看数据', () => selectEntry(entry.key));
        select.setAttribute('aria-label', `查看 ${entry.key} 的数据`);
        action.append(select); row.append(key, type, creator, modules, revision, action);
        visibleRows.set(entry.key, { row, revision, select });
        return row;
      }));
      if (!matches.length) {
        const cell = body.insertRow().insertCell(); cell.colSpan = head.cells.length;
        cell.textContent = '没有匹配的共享内存。';
      }
    }
    summary.textContent = `共 ${entries.length} 块共享内存 · 显示 ${matches.length} 块`;
    for (const entry of matches) {
      const { row, revision, select } = visibleRows.get(entry.key)!;
      const selected = selectedKey === entry.key;
      row.classList.toggle('is-selected', selected);
      select.setAttribute('aria-pressed', String(selected));
      if (revision.textContent !== String(entry.revision)) revision.textContent = String(entry.revision);
    }
    const entry = entries.find(item => item.key === selectedKey);
    if (!entry) selectedKey = undefined;
    heading.textContent = entry?.label ?? '选择一条共享内存';
    meta.textContent = entry ? `${entry.key} · ${entry.typeId}@${entry.version} · 修订 ${entry.revision}`
      : '点击「查看数据」，可浏览该条目的实时字段。';
    actions.hidden = inspector.root.hidden = !entry;
  };
  const stopSampling = () => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };
  const visibility = new MutationObserver(() => { if (!layer.visible) stopSampling(); });
  visibility.observe(layer.root, { attributes: true, attributeFilter: ['hidden'] });
  const unsubscribe = memory.subscribe(() => {
    if (!layer.visible || frame) return;
    frame = requestAnimationFrame(() => { frame = 0; render(); });
  });
  search.addEventListener('input', render);
  sort.addEventListener('change', render);
  fieldSearch.addEventListener('input', sample);

  function open() {
    layer.show();
    render(); sample();
    timer ??= setInterval(sample, 250);
  }

  return {
    open,
    dispose() {
      unsubscribe(); visibility.disconnect(); stopSampling();
      if (frame) cancelAnimationFrame(frame);
      spreadsheet.dispose();
      layer.dispose();
    },
  };
}

type SpreadsheetRow = SharedDataLeaf & { key: string; label: string };
const FIELD_PAGE_SIZE = 200;
const DEFAULT_FIELD_HEADINGS = ['共享数据', '字段路径', '当前值'];
const fieldType = (row: SpreadsheetRow) => row.scalar === null ? 'null' : typeof row.scalar;

function updateQueryStatus(control: HTMLElement, status: HTMLElement, message: string, invalid = false) {
  if (status.textContent !== message) status.textContent = message;
  if (invalid && control.getAttribute('aria-invalid') !== 'true') control.setAttribute('aria-invalid', 'true');
  if (!invalid) control.removeAttribute('aria-invalid');
}

function createLabMemorySpreadsheet(
  viewport: LabViewportManager, memory: LabMemoryRegistry, openDetails: () => void,
) {
  const layer = viewport.openHtmlLayer({
    id: 'lab:memory-spreadsheet', title: 'Lab 共享内存字段表格', mode: 'exclusive',
    initiallyVisible: false, interactive: true, fullWindow: true, pauseBabylonRendering: false,
  });
  layer.root.classList.add('lab-memory-overlay');
  layer.content.classList.add('lab-performance-workspace', 'lab-memory-spreadsheet');

  const toolbar = el('div');
  toolbar.className = 'lab-performance-toolbar';
  const mode = el('select');
  mode.setAttribute('aria-label', '字段筛选方式');
  for (const [value, label] of [['search', '文字搜索'], ['formula', '公式筛选（Power Query M）'], ['sql', 'SQL 查询']]) {
    const option = el('option', label);
    option.value = value;
    mode.append(option);
  }
  const search = searchInput('搜索共享数据、字段路径或值');
  const formula = searchInput('例如 each [key] = "dungeon.obstacle-state"');
  formula.setAttribute('aria-label', '字段筛选公式');
  formula.setAttribute('aria-describedby', 'lab-memory-formula-status');
  formula.maxLength = 2048;
  formula.hidden = true;
  const formulaStatus = el('span');
  formulaStatus.id = 'lab-memory-formula-status';
  formulaStatus.className = 'lab-memory-spreadsheet-formula-status';
  formulaStatus.setAttribute('role', 'status');
  formulaStatus.hidden = true;
  const sql = el('textarea');
  sql.rows = 3;
  sql.spellcheck = false;
  sql.maxLength = 2048;
  sql.placeholder = "SELECT key, path, value FROM shared_fields\nWHERE type = 'number' ORDER BY value DESC LIMIT 10";
  sql.setAttribute('aria-label', '共享字段 SQL 查询');
  sql.setAttribute('aria-describedby', 'lab-memory-sql-status');
  sql.hidden = true;
  const sqlStatus = el('span');
  sqlStatus.id = 'lab-memory-sql-status';
  sqlStatus.className = 'lab-memory-spreadsheet-formula-status';
  sqlStatus.setAttribute('role', 'status');
  sqlStatus.hidden = true;
  const refreshOptions = el('div');
  refreshOptions.className = 'lab-memory-refresh-options';
  const autoRefresh = el('input');
  autoRefresh.type = 'checkbox';
  const autoRefreshLabel = el('label');
  autoRefreshLabel.append(autoRefresh, '自动刷新');
  const frameInterval = el('input');
  frameInterval.type = 'number';
  frameInterval.min = '1';
  frameInterval.step = '1';
  frameInterval.value = '60';
  frameInterval.disabled = true;
  frameInterval.setAttribute('aria-label', '刷新帧间隔');
  const intervalLabel = el('label');
  intervalLabel.append('每', frameInterval, '帧');
  refreshOptions.append(autoRefreshLabel, intervalLabel);
  const back = button('返回数据表', openDetails);
  toolbar.append(el('strong', '当前 Lab 的共享内存字段'), mode, search, formula,
    button('刷新数据', refresh), refreshOptions, back, formulaStatus, sql, sqlStatus);

  const scroll = el('div');
  scroll.className = 'lab-memory-spreadsheet-scroll';
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', '共享字段表格滚动区域');
  const table = el('table');
  table.setAttribute('aria-label', '共享内存字段表格');
  const head = table.createTHead().insertRow();
  const body = table.createTBody();
  scroll.append(table);

  const pager = el('div');
  pager.className = 'lab-memory-spreadsheet-pager';
  const summary = el('span');
  summary.setAttribute('role', 'status');
  const previous = button('上一页', () => goToPage(page - 1));
  const next = button('下一页', () => goToPage(page + 1));
  pager.append(summary, previous, next);
  layer.content.append(toolbar, scroll, pager);

  let rows: SpreadsheetRow[] = [];
  let matches: SpreadsheetRow[] = [];
  let page = 0;
  let entryCount = 0;
  let sqlResult: { columns: string[]; rows: string[][] } | undefined;
  let headingSignature = '';
  let bodySignature = '';
  let samplingFrame: number | undefined;
  let elapsedFrames = 0;
  let framesPerRefresh = 60;

  function syncSampling() {
    if (layer.visible && autoRefresh.checked) {
      samplingFrame ??= requestAnimationFrame(sampleFrame);
    } else {
      if (samplingFrame !== undefined) cancelAnimationFrame(samplingFrame);
      samplingFrame = undefined;
      elapsedFrames = 0;
    }
  }

  function sampleFrame() {
    samplingFrame = undefined;
    if (!layer.visible || !autoRefresh.checked) return;
    elapsedFrames += 1;
    if (elapsedFrames >= framesPerRefresh) {
      elapsedFrames = 0;
      refresh();
    }
    syncSampling();
  }

  function refresh() {
    const entries = [...memory.inspect()].sort((a, b) => a.key.localeCompare(b.key));
    entryCount = entries.length;
    rows = entries.flatMap(({ key, label }) => {
      let fields: SharedDataLeaf[];
      try { fields = collectSharedDataRows(memory.inspectValue(key)); }
      catch (error) { fields = [{ path: '读取失败', value: error instanceof Error ? error.message : String(error) }]; }
      return fields.map(field => ({ ...field, key, label }));
    });
    filterRows(false);
  }

  function filterRows(resetScroll = true) {
    sqlResult = undefined;
    if (mode.value === 'formula') {
      matches = filterByFormula();
    } else if (mode.value === 'sql') {
      matches = filterBySql();
    } else {
      const query = search.value.trim().toLowerCase();
      matches = query ? rows.filter(({ key, label, path, value }) =>
        [key, label, path, value].some(text => text.toLowerCase().includes(query))) : rows;
    }
    goToPage(page, resetScroll);
  }

  function filterByFormula() {
    const source = formula.value;
    const hint = '从 each 开始，可用 [key]、[label]、[path]、[value]、[type]。例如 each [type] = "number" and [value] > 10。';
    if (!source.trim()) {
      updateQueryStatus(formula, formulaStatus, hint);
      return rows;
    }

    let predicate;
    try {
      predicate = compileFieldFilter(source);
    } catch (error) {
      updateQueryStatus(formula, formulaStatus, error instanceof Error ? error.message : String(error), true);
      return [];
    }

    let errors = 0;
    const result = rows.filter(row => {
      const values = { key: row.key, label: row.label, path: row.path, value: row.scalar, type: fieldType(row) };
      try {
        return evaluateDialogueFormula(predicate, (_binding, name) => values[name as keyof typeof values]);
      } catch {
        errors += 1;
        return false;
      }
    });
    updateQueryStatus(formula, formulaStatus, errors ? `${errors} 行无法求值。可用 [type] 限定值类型。` : hint);
    return result;
  }

  function filterBySql() {
    const hint = '查询 shared_fields，可选列 key、label、path、value、type。支持 IN、LIKE、DISTINCT、GROUP BY、HAVING、COUNT、SUM、AVG、ORDER BY 和 LIMIT。';
    if (!sql.value.trim()) {
      updateQueryStatus(sql, sqlStatus, hint);
      return rows;
    }
    try {
      const query = compileFieldSql(sql.value);
      const values = query.run(rows, row => ({
        key: row.key, label: row.label, path: row.path, value: row.scalar ?? null, type: fieldType(row),
      }), (row, field) => field === 'type' ? fieldType(row) : row[field]);
      sqlResult = { columns: query.columns, rows: values.map(row => row.map(value => value === null ? 'NULL' : String(value))) };
      updateQueryStatus(sql, sqlStatus, hint);
      return [];
    } catch (error) {
      updateQueryStatus(sql, sqlStatus, error instanceof Error ? error.message : String(error), true);
      return [];
    }
  }

  function goToPage(requested: number, resetScroll = true) {
    const headings = sqlResult?.columns ?? DEFAULT_FIELD_HEADINGS;
    const signature = JSON.stringify([!!sqlResult, headings]);
    if (headingSignature !== signature) {
      headingSignature = signature;
      table.classList.toggle('has-sql-columns', !!sqlResult);
      head.replaceChildren(...headings.map(title => {
        const cell = el('th', title);
        cell.scope = 'col';
        return cell;
      }));
    }
    const rowCount = sqlResult?.rows.length ?? matches.length;
    const pageCount = Math.max(1, Math.ceil(rowCount / FIELD_PAGE_SIZE));
    page = Math.max(0, Math.min(requested, pageCount - 1));
    const start = page * FIELD_PAGE_SIZE;
    const end = Math.min(start + FIELD_PAGE_SIZE, rowCount);
    const displayed = sqlResult ? sqlResult.rows.slice(start, end)
      : matches.slice(start, end).map(({ key, label, path, value }) => [key, label, path, value]);
    let emptyMessage = '';
    if (!displayed.length) {
      const invalidSql = mode.value === 'sql' && sql.getAttribute('aria-invalid') === 'true';
      const invalidFormula = mode.value === 'formula' && formula.getAttribute('aria-invalid') === 'true';
      emptyMessage = invalidSql ? '请修正 SQL 查询。' : invalidFormula ? '请修正筛选公式。'
        : entryCount ? '没有匹配的字段。' : '当前 Lab 尚无共享数据。';
    }
    const nextBody = JSON.stringify([signature, displayed, emptyMessage]);
    if (nextBody !== bodySignature) {
      bodySignature = nextBody;
      const oldScrollTop = scroll.scrollTop;
      body.replaceChildren(...displayed.map(values => {
        const row = el('tr');
        if (sqlResult) {
          for (const value of values) row.append(el('td', value));
        } else {
          const [key, label, path, value] = values;
          const source = el('td');
          source.append(el('strong', label), el('code', key));
          const field = el('th');
          field.scope = 'row';
          field.append(el('code', path));
          row.append(source, field, el('td', value));
        }
        return row;
      }));
      if (emptyMessage) {
        const cell = body.insertRow().insertCell();
        cell.colSpan = head.cells.length;
        cell.textContent = emptyMessage;
      }
      scroll.scrollTop = oldScrollTop;
    }
    const summaryText = displayed.length
      ? `共 ${entryCount} 块共享数据 · 显示第 ${start + 1}–${end} 行 / 共 ${rowCount} 行`
      : `共 ${entryCount} 块共享数据 · 0 行`;
    if (summary.textContent !== summaryText) summary.textContent = summaryText;
    previous.disabled = page === 0;
    next.disabled = page === pageCount - 1;
    if (resetScroll || page !== requested) scroll.scrollTop = 0;
  }

  const resetFilter = () => { page = 0; filterRows(); };
  search.addEventListener('input', resetFilter);
  formula.addEventListener('input', resetFilter);
  sql.addEventListener('input', resetFilter);
  autoRefresh.addEventListener('change', () => {
    frameInterval.disabled = !autoRefresh.checked;
    syncSampling();
  });
  frameInterval.addEventListener('change', () => {
    const input = frameInterval.valueAsNumber;
    framesPerRefresh = Number.isFinite(input) ? Math.max(1, Math.floor(input)) : 1;
    frameInterval.value = String(framesPerRefresh);
    elapsedFrames = 0;
  });
  mode.addEventListener('change', () => {
    search.hidden = mode.value !== 'search';
    formula.hidden = formulaStatus.hidden = mode.value !== 'formula';
    sql.hidden = sqlStatus.hidden = mode.value !== 'sql';
    resetFilter();
  });
  const visibility = new MutationObserver(syncSampling);
  visibility.observe(layer.root, { attributes: true, attributeFilter: ['hidden'] });
  return {
    open() {
      layer.show();
      refresh();
      syncSampling();
      back.focus();
    },
    dispose() {
      visibility.disconnect();
      if (samplingFrame !== undefined) cancelAnimationFrame(samplingFrame);
      samplingFrame = undefined;
      layer.dispose();
    },
  };
}
