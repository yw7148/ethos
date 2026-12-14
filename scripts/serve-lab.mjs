import { serve, staticFile, reply } from '../server/http.mjs';
import { keywordRewrite } from '../server/lab-rewrite.mjs';
import { labFiles } from './lab-files.mjs';

const output = new URL('../dist/', import.meta.url);
const assets = new Map(['index.html', ...labFiles].map(file => [`/${file}`, new URL(file, output)]));
assets.set('/', assets.get('/index.html'));
const port = Number(process.env.ETHOS_LAB_PORT ?? '4174');
const legacyPort = Number(process.env.ETHOS_PORT ?? '4173');
const rewrite = keywordRewrite(process.env.ETHOS_OLLAMA_URL, process.env.ETHOS_OLLAMA_MODEL);
serve(port, (req, res, path, origin) => {
  if (path === '/api/rewrite') return rewrite(req, res, origin);
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply(res, 405, { error: '지원하지 않는 요청입니다.' });
  return staticFile(res, assets, path);
});
if (legacyPort && legacyPort !== port) {
  serve(legacyPort, (req, res, path) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || path !== '/') return reply(res, 404, { error: '페이지를 찾을 수 없습니다.' });
    res.writeHead(302, { Location: `http://127.0.0.1:${port}/#` });
    res.end();
  });
}
