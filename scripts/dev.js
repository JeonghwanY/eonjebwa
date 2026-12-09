import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import worker from '../src/worker.js';
import { openDatabase } from './local-db.js';

const port = Number(process.env.PORT ?? 8787);
const origin = `http://localhost:${port}`;
await mkdir(new URL('../.local/', import.meta.url), { recursive: true });
const dbPath = fileURLToPath(new URL('../.local/moimnal.sqlite', import.meta.url));
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
]);

const env = {
  DB: openDatabase(dbPath),
  ASSETS: {
    async fetch(request) {
      const asset = files.get(new URL(request.url).pathname);
      if (!asset) return new Response('페이지를 찾을 수 없어요.', { status: 404 });
      if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
      const [name, type] = asset;
      const body = request.method === 'HEAD' ? null : await readFile(new URL('../public/' + name, import.meta.url));
      return new Response(body, { headers: { 'Content-Type': type } });
    },
  },
};

createServer(async (incoming, outgoing) => {
  try {
    const { method, headers } = incoming;
    const body = ['GET', 'HEAD'].includes(method) ? undefined : Readable.toWeb(incoming);
    const url = new URL(origin);
    const queryStart = incoming.url.indexOf('?');
    url.pathname = queryStart < 0 ? incoming.url : incoming.url.slice(0, queryStart);
    if (queryStart >= 0) url.search = incoming.url.slice(queryStart);
    const request = new Request(url, { method, headers, body, duplex: 'half' });
    const response = await worker.fetch(request, env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`언제봐: http://127.0.0.1:${port}`));
