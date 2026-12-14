import { cleanKeyword } from '../app/lab-keywords.mjs';
import { reply } from './http.mjs';

const system = 'Ethos 가치 지도의 한국어 키워드 하나를 요청한 느낌으로 바꾸세요. 현재 키워드의 핵심 개념은 유지하고, 자연스러운 짧은 명사구를 사용하세요. 이름은 24자 이내로 제한하고 keyword 필드만 반환하세요.';
const format = {
  type: 'object', properties: { keyword: { type: 'string' } }, required: ['keyword'], additionalProperties: false,
};

async function payload(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 2048) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString());
    if (!value || typeof value !== 'object' || Object.keys(value).length !== 2) return null;
    const keyword = cleanKeyword(value.keyword);
    const prompt = typeof value.prompt === 'string' && value.prompt.trim();
    if (keyword && prompt && prompt.length <= 180 && !/[\p{Cc}\p{Cf}]/u.test(prompt)) return { keyword, prompt };
  } catch { /* An invalid request cannot reach the model. */ }
  return null;
}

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
    const input = await payload(req);
    if (!input) return reply(res, 400, { error: '키워드와 짧은 요청을 보내세요.' });
    if (!endpoint) return reply(res, 503, { error: 'Qwen이 연결되지 않았습니다.' });
    if (generating) return reply(res, 503, { error: 'Qwen이 다른 키워드를 작업 중입니다.' });

    generating = true;
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
        signal: AbortSignal.timeout(10500),
        body: JSON.stringify({
          model, stream: false, think: false, keep_alive: '10m', format,
          options: { temperature: 0.25, num_predict: 64, num_ctx: 1024 },
          messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(input) }],
        }),
      });
      if (!response.ok) throw new Error('Model unavailable');
      const result = await response.json();
      const keyword = cleanKeyword(JSON.parse(result.message.content).keyword);
      if (!keyword || keyword === input.keyword) throw new Error('No rewrite');
      return reply(res, 200, { keyword, source: 'qwen' });
    } catch {
      return reply(res, 503, { error: 'Qwen의 바꾼 이름을 받지 못했습니다.' });
    } finally {
      generating = false;
    }
  };
}
