#!/usr/bin/env node
// Static server for the Steam UI harness (issue #49). No dependencies beyond Node.
//
//   /__harness/*  → harness/ (our bootstrap page and fakes)
//   /__portal/*   → dist/ (the built plugin, loaded exactly as Decky does)
//   /__dfl/*      → node_modules/@decky/ui/dist (Decky exposes this as window.DFL)
//   /__shim/*     → generated ES modules that re-export Steam's React (see shimModule)
//   everything else → the cached Steam UI bundle (scripts/steamui/fetch.mjs)
//
// Steam's bundle is served at the root because its chunks load from absolute paths.
//
// Usage: node harness/server.mjs [--port 5173]
// Gets the bundle path from scripts/steamui/fetch.mjs (downloads only on a new client).

import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(repo, 'package.json'));

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: process.env.HARNESS_PORT ?? '5173' },
  },
});

const steamui = execFileSync(process.execPath, [path.join(repo, 'scripts/steamui/fetch.mjs')], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit'],
}).trim();

const mounts = [
  ['/__harness/', path.join(repo, 'harness')],
  ['/__portal/', path.join(repo, 'dist')],
  ['/__dfl/', path.join(path.dirname(require.resolve('@decky/ui/package.json')), 'dist')],
  ['/', steamui],
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
};

// Named exports for the React shims come from the installed react/react-dom packages. Steam's
// React is the same major today; anything Steam lacks is simply undefined at runtime.
const exportNames = (pkg) =>
  Object.keys(require(pkg)).filter((key) => /^[A-Za-z_$][\w$]*$/.test(key) && key !== 'default');

const shimModule = (globalName, names) =>
  [
    `const m = window.${globalName};`,
    `if (!m) throw new Error('harness: window.${globalName} is not set yet');`,
    'export default m;',
    ...names.map((name) => `export const ${name} = m.${name};`),
  ].join('\n');

const shims = {
  'react.js': () => shimModule('SP_REACT', exportNames('react')),
  'react-dom.js': () => shimModule('SP_REACTDOM', exportNames('react-dom')),
  'jsx-runtime.js': () => shimModule('SP_JSX', ['jsx', 'jsxs', 'Fragment']),
};

const resolveFile = (urlPath) => {
  for (const [prefix, dir] of mounts) {
    if (!urlPath.startsWith(prefix)) continue;
    const rel = decodeURIComponent(urlPath.slice(prefix.length)) || 'index.html';
    const file = path.resolve(dir, rel);
    if (file !== dir && !file.startsWith(dir + path.sep)) return null; // no escaping the mount
    if (existsSync(file) && statSync(file).isDirectory()) return path.join(file, 'index.html');
    return file;
  }
  return null;
};

const server = createServer((req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');

  if (pathname.startsWith('/__shim/')) {
    const make = shims[pathname.slice('/__shim/'.length)];
    if (!make) return void res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store' });
    return void res.end(make());
  }

  const file = resolveFile(pathname);

  // @decky/ui's dist uses extension-less and directory imports ('./components'). Redirect to the
  // real file so the browser also gets the right base URL for that module's own relative imports.
  if (file && pathname.startsWith('/__dfl/') && !existsSync(file)) {
    const base = file.endsWith(path.sep + 'index.html') ? path.dirname(file) : file;
    for (const suffix of ['.js', '/index.js']) {
      if (existsSync(base + suffix)) {
        const target = pathname.replace(/\/(index\.html)?$/, '') + suffix;
        return void res.writeHead(302, { Location: target }).end();
      }
    }
  }

  if (!file || !existsSync(file) || !statSync(file).isFile()) {
    // Steam's client serves a few files itself (e.g. /custom_fonts/); only our own misses matter.
    if (pathname.startsWith('/__')) console.error(`[harness] 404 ${pathname}`);
    return void res.writeHead(404, { 'Content-Type': MIME['.txt'] }).end(`not found: ${pathname}`);
  }
  // @decky/ui only scans modules served from the Steam client's own origin; here that's us.
  if (pathname === '/__dfl/module-system.js') {
    res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store' });
    return void res.end(
      readFileSync(file, 'utf8').replaceAll(
        'https://steamloopback.host',
        `http://${req.headers.host}`,
      ),
    );
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  createReadStream(file).pipe(res);
});

server.listen(Number(values.port), '127.0.0.1', () => {
  console.error(`[harness] serving ${steamui}`);
  console.error(`[harness] listening on ${values.port}; boots only inside Playwright (pnpm harness)`);
});
