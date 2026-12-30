import { readdir, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';

const route = '/api/lab-module-sources';
const styles = 'kit/styles.css';

export function isLabSource(name: string) {
  return name === styles || /^modules\/(?:[\p{L}\p{N}_-]+\/)+[\p{L}\p{N}_-][\p{L}\p{N}_. -]*\.(?:tsx?|m?js|css)$/u.test(name);
}

// Only regular source files under labs/modules and the shared panel stylesheet.
export async function listLabSources(root: string) {
  const paths: string[] = [];
  async function scan(dir: string) {
    const entries = await readdir(path.join(root, dir), { withFileTypes: true });
    await Promise.all(entries.map(async entry => {
      const name = dir + '/' + entry.name;
      if (entry.isDirectory() && /^[\p{L}\p{N}_-]+$/u.test(entry.name)) await scan(name);
      else if (entry.isFile() && isLabSource(name)) paths.push(name);
    }));
  }
  await scan('modules');
  if ((await readdir(path.join(root, 'kit'), { withFileTypes: true })).some(file => file.name === 'styles.css' && file.isFile())) paths.push(styles);
  return paths.sort();
}

export function labSourceViewer(): Plugin {
  return {
    name: 'lab-module-source-viewer',
    apply: 'serve',
    configureServer(server) {
      const root = path.resolve(server.config.root, 'labs');
      const notify = (event: string, file: string) => {
        if (!['add', 'change', 'unlink'].includes(event)) return;
        const name = path.relative(root, file).split(path.sep).join('/');
        if (isLabSource(name)) server.ws.send({ type: 'custom', event: 'lab:source', data: { event, name } });
      };
      server.watcher.on('all', notify);
      server.httpServer?.once('close', () => server.watcher.off('all', notify));

      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split('?')[0] !== route) return next();
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (req.method !== 'GET' || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
          res.statusCode = 403;
          return res.end();
        }
        const name = new URL(req.url, 'http://localhost').searchParams.get('file');
        try {
          if (name === null) return res.end(JSON.stringify(await listLabSources(root)));
          if (isLabSource(name)) {
            const file = path.resolve(root, name);
            if (await realpath(file) === file) return res.end(JSON.stringify(await readFile(file, 'utf8')));
          }
          res.statusCode = 404;
        } catch (error) {
          res.statusCode = (error as NodeJS.ErrnoException).code === 'ENOENT' ? 404 : 500;
        }
        res.end();
      });
    },
  };
}
