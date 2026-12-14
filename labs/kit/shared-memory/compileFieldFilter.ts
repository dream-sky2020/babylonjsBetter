import { compileDialogueFormula } from '../../../core/dialogue-map/dialogueFormula.ts';

const bindings = {
  key: { key: 'key', path: [] },
  label: { key: 'label', path: [] },
  path: { key: 'path', path: [] },
  value: { key: 'value', path: [] },
  type: { key: 'type', path: [] },
};

const operators = new Map([
  ['=', '=='], ['<>', '!='], ['and', '&&'], ['or', '||'], ['not', '!'],
]);
const mToken = /\s*(\[\s*[a-z][a-z0-9_]*\s*\]|"(?:[^"\r\n]|"")*"|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|(?:true|false|null|and|or|not)\b|<>|<=|>=|[=<>()+*/-])/y;

const compile = (expression: string) => compileDialogueFormula(expression, bindings, binding =>
  !binding.source && binding.key !== 'value' ? 'string' : undefined);

/** Compiles the row-condition subset of Power Query M, or a legacy Lab formula. */
export function compileFieldFilter(source: string) {
  const each = /^\s*each\b/.exec(source);
  if (!each) return compile(source);

  const lexer = new RegExp(mToken);
  let cursor = each[0].length;
  let translated = '';
  const columns: number[] = [];
  while (cursor < source.length && source.slice(cursor).trim()) {
    lexer.lastIndex = cursor;
    const match = lexer.exec(source);
    if (!match) {
      const column = cursor + (source.slice(cursor).match(/^\s*/)?.[0].length ?? 0) + 1;
      throw new Error(`第 ${column} 列：无法识别的 M 筛选符号。`);
    }
    const token = match[1];
    cursor = lexer.lastIndex;
    const column = cursor - token.length + 1;
    let translatedToken = operators.get(token) ?? token;
    if (token.startsWith('[')) {
      translatedToken = `{${token.slice(1, -1).trim()}}`;
    } else if (token.startsWith('"')) {
      const content = token.slice(1, -1).replaceAll('""', '"');
      if (content.includes('#(')) throw new Error(`第 ${column} 列：筛选文本支持双引号转义，请直接输入普通字符。`);
      translatedToken = JSON.stringify(content);
    }
    translated += `${translatedToken} `;
    for (let index = 0; index <= translatedToken.length; index += 1) columns.push(column);
  }
  try { return compile(translated); }
  catch (error) {
    if (!(error instanceof Error)) throw error;
    throw new Error(error.message.replace(/^第 (\d+) 列/, (_match, column: string) =>
      `第 ${columns[Number(column) - 1] ?? source.length + 1} 列`));
  }
}
