import { serve, staticFile, reply } from '../server/http.mjs';
import { labFiles } from './lab-files.mjs';

const output = new URL('../dist/', import.meta.url);
const assets = new Map(['index.html', ...labFiles].map(file => [`/${file}`, new URL(file, output)]));
assets.set('/', assets.get('/index.html'));
serve(Number(process.env.ETHOS_LAB_PORT ?? '4174'), (req, res, path) => {
  if (req.method !== 'GET') return reply(res, 405, { error: '공개 실험실은 정적 페이지입니다.' });
  return staticFile(res, assets, path);
});
