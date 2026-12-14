import { inferRewrite, readRewriteInput, setModelTiming } from './lab-inference.mjs';
import { reply } from './http.mjs';

export function keywordRewrite(address, model = 'qwen3:4b') {
  let endpoint;
  if (address) {
    const url = new URL(address);
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('ETHOS_OLLAMA_URL은 포트가 있는 127.0.0.1 HTTP 주소여야 합니다.');
    }
    if (!/^qwen[\w.:-]*$/iu.test(model) || /cloud/iu.test(model)) throw new Error('로컬 Qwen 모델 이름을 지정하세요.');
    endpoint = new URL('/api/chat', url);
  }
  let generating = false;

  return async (req, res, origin) => {
    if (req.method !== 'POST') return reply(res, 405, { error: 'POST 요청이 필요합니다.' });
    if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') {
      return reply(res, 403, { error: '현재 실험실에서만 요청할 수 있습니다.' });
    }
    const { input } = await readRewriteInput(req);
    if (!input) return reply(res, 400, { error: '키워드와 짧은 요청을 보내세요.' });
    if (!endpoint) return reply(res, 503, { error: 'Ethos AI가 연결되지 않았습니다.' });
    if (generating) return reply(res, 503, { error: 'Ethos AI가 다른 키워드를 작업 중입니다.' });

    generating = true;
    try {
      const { keyword, timings } = await inferRewrite(endpoint, model, input, AbortSignal.timeout(30_000));
      if (keyword === undefined) return reply(res, 503, { error: 'Ethos AI 응답을 받지 못했습니다.' });
      setModelTiming(res, timings);
      if (!keyword) return reply(res, 422, { error: 'Ethos AI가 새 이름을 제안하지 못했습니다.' });
      return reply(res, 200, { keyword, source: 'qwen' });
    } catch {
      return reply(res, 503, { error: 'Ethos AI 응답을 받지 못했습니다.' });
    } finally {
      generating = false;
    }
  };
}
