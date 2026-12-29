import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import ts from 'typescript';

const valid = /^(?:[\w-]+\/)*[\w-]+(?:\.logic)?\.ts$/;
function check(file: string, code: string, inspect = false) {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true,
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    types: ['vite/client'],
    jsx: ts.JsxEmit.ReactJSX,
    paths: { '@/*': ['./*'] },
  };
  const host = ts.createCompilerHost(options),
    read = host.readFile;
  host.readFile = (name) => (path.resolve(name) === file ? code : read(name));
  const program = ts.createProgram([file], options, host);
  const source = program.getSourceFile(file)!;
  if (inspect) {
    const checker = program.getTypeChecker();
    const members: Record<string, { line: number; type: string; choices?: string[] }> = {};
    for (const node of source.statements) {
      if (!ts.isClassDeclaration(node)) continue;
      for (const m of node.members) {
        if (!m.name || !ts.isIdentifier(m.name)) continue;
        const type = checker.getTypeAtLocation(m.name);
        const choices =
          type.isUnion() && type.types.every((t) => t.isStringLiteral())
            ? type.types.map((t) => (t as ts.StringLiteralType).value)
            : undefined;
        members[m.name.text] = {
          line: source.getLineAndCharacterOfPosition(m.name.getStart(source)).line + 1,
          type: checker.typeToString(type),
          choices,
        };
      }
    }
    return members;
  }
  const errors = [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)];
  if (errors.length)
    throw Error(
      errors
        .slice(0, 6)
        .map((d) => {
          const pos = source.getLineAndCharacterOfPosition(d.start ?? 0);
          return (
            pos.line + 1 + ':' + (pos.character + 1) + ' ' + ts.flattenDiagnosticMessageText(d.messageText, ' ')
          );
        })
        .join('\n'),
    );
}
// Development only. Never accept executable uploads from cross-origin pages or remote clients.
export async function uiScriptStore(req: IncomingMessage, res: ServerResponse, root: string) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
      !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '')
    )
      throw Error('脚本编辑仅限本机');
    const name = new URL(req.url!, 'http://localhost').searchParams.get('file');
    if (!name && req.method === 'GET') {
      const files = fs.existsSync(root)
        ? fs
            .readdirSync(root, { recursive: true, encoding: 'utf8' })
            .map((s) => s.replaceAll('\\', '/'))
            .filter((s) => valid.test(s))
        : [];
      res.end(JSON.stringify({ files }));
      return;
    }
    if (!name || !valid.test(name)) throw Error('请使用相对路径，例如 shared/MyScript.ts');
    const file = path.join(root, name);
    for (let part = file; part !== path.dirname(root); part = path.dirname(part)) {
      if (fs.lstatSync(part, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error('不支持脚本目录中的链接');
      if (part === root) break;
    }
    if (req.method === 'GET' && req.url?.includes('&inspect=1')) {
      res.end(JSON.stringify({ members: check(file, fs.readFileSync(file, 'utf8'), true) }));
      return;
    }
    if (req.method === 'PUT') {
      if (
        req.headers.origin !== 'http://' + req.headers.host ||
        req.headers['content-type'] !== 'application/json'
      )
        throw Error('来源无效');
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024 * 1024) throw Error('脚本过大');
        chunks.push(chunk);
      }
      const { code, base } = JSON.parse(Buffer.concat(chunks).toString());
      if (typeof code !== 'string' || !code.trim()) throw Error('脚本不能为空');
      if ((fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null) !== base)
        throw Error('文件已在别处修改，请重新打开并合并');
      check(file, code);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temp = file + '.' + crypto.randomUUID() + '.tmp';
      fs.writeFileSync(temp, code, { flag: 'wx' });
      fs.renameSync(temp, file);
    } else if (req.method !== 'GET') throw Error('不支持该方法');
    res.end(JSON.stringify({ code: fs.readFileSync(file, 'utf8') }));
  } catch (error) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: String(error) }));
  }
}
