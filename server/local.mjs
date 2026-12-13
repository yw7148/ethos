import { InputError } from '../app/model.mjs';
import { openStudio, RevisionError } from './store.mjs';
import { reply, serve, staticFile } from './http.mjs';

const appFiles = ['studio.mjs', 'style.css', 'checks.mjs', 'model.mjs', 'graph.mjs', 'local.mjs'];
const assets = new Map(appFiles.map(file => [`/app/${file}`, new URL(`../app/${file}`, import.meta.url)]));
assets.set('/', new URL('./studio.html', import.meta.url));
const port = Number(process.env.ETHOS_PORT ?? '4173');
const labPort = Number(process.env.ETHOS_LAB_PORT ?? '4174');
const studio = openStudio();

serve(port, async (req, res, pathname, origin) => {
  if (pathname === '/api/studio' && req.method === 'GET') {
    if (req.headers['sec-fetch-site'] === 'cross-site') return reply(res, 403, { error: '로컬 화면에서 요청하세요.' });
    return reply(res, 200, { state: studio.read(), lab: `http://127.0.0.1:${labPort}/` });
  }
  if (pathname === '/api/studio' && req.method === 'POST') {
    if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') {
      return reply(res, 403, { error: '로컬 화면에서 변경하세요.' });
    }
    try {
      const chunks = [];
      let length = 0;
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        length += chunk.length;
        if (length > 16000) {
          req.resume();
          return reply(res, 413, { error: '입력이 너무 깁니다.' });
        }
        chunks.push(chunk);
      }
      const change = JSON.parse(Buffer.concat(chunks).toString());
      return reply(res, 200, studio.change(change?.revision, change?.action));
    } catch (error) {
      if (error instanceof RevisionError) return reply(res, 409, { error: error.message });
      if (error instanceof InputError || error instanceof SyntaxError) return reply(res, 400, { error: error.message });
      throw error;
    }
  }
  if (req.method !== 'GET') return reply(res, 405, { error: '지원하지 않는 요청입니다.' });
  return staticFile(res, assets, pathname);
});
