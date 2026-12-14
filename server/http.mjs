import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8' };

export function reply(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

export async function staticFile(res, assets, pathname) {
  const file = assets.get(pathname);
  if (!file) return reply(res, 404, { error: '페이지를 찾을 수 없습니다.' });
  const data = await readFile(file);
  res.writeHead(200, { 'Content-Type': types[extname(file.pathname)] });
  res.end(data);
}

export function serve(port, handler) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('포트 번호를 확인하세요.');
  const host = `127.0.0.1:${port}`;
  const origin = `http://${host}`;
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin)) {
      return reply(res, 403, { error: '로컬 주소에서 열어주세요.' });
    }
    try {
      const { pathname } = new URL(req.url, origin);
      await handler(req, res, pathname, origin);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) reply(res, 500, { error: '로컬 서버에서 요청을 처리하지 못했습니다.' });
      else res.end();
    }
  });
  server.listen(port, '127.0.0.1', () => console.log(origin));
}
